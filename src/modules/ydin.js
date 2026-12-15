// Ydinmoduuli: latausdatan tarkistus, pelitilan globaalit muuttujat ja kartan peruselementit.
const N=window.NATIONS,R=window.REGIONS;
if(!N||!R)throw new Error('Nation and region data failed to load. Make sure maatiedot.js loads before app.js.');
const FORMABLE_NATIONS=window.FORMABLE_NATIONS;
const isValidFormableNation=nation=>nation&&typeof nation.name==='string'&&nation.name.trim()
  &&typeof nation.color==='string'&&nation.color
  &&typeof nation.flagTag==='string'&&nation.flagTag
  &&Array.isArray(nation.coreNations)&&nation.coreNations.length>0;
if(!FORMABLE_NATIONS||!Object.keys(FORMABLE_NATIONS).length||!Object.values(FORMABLE_NATIONS).every(isValidFormableNation)){
  throw new Error('Formable-nation data failed to load. Make sure muodostuvat_valtiot.js loads before ydin.js.');
}
const MAPW=2600,MAPH=2540;
const MIN_MAP_ZOOM_WIDTH=40;
const CAPITAL_MARKER_RADIUS=2.5,MINOR_CITY_MARKER_RADIUS=2.25;
const CITY_SHRINK_START_WIDTH=400,CITY_SHRINK_END_WIDTH=50;
const COUNTRY_LABEL_CLOSE_ZOOM_SHRINK=0.15;
const CONSTRUCTION_TYPES=Object.freeze({
  factory:{name:'Factory',scope:'state',cost:450000,days:20,monthlyIncome:35000,effect:'Produces manufactured goods.',maxLevel:10},
  farm:{name:'Farm',scope:'state',cost:200000,days:15,monthlyIncome:20000,effect:'+0.05 percentage points annual population growth per level.',maxLevel:10},
  development:{name:'Development',scope:'state',cost:400000,days:25,effect:'+10% state and city income per level.',maxLevel:10},
  market:{name:'Market',scope:'state',cost:350000,days:20,monthlyIncome:20000,effect:'Supports local trade.',maxLevel:10},
  mine:{name:'Mine',scope:'state',cost:300000,days:20,monthlyIncome:25000,effect:'Produces raw materials.',maxLevel:10},
  solar:{name:'Solar power plant',scope:'state',cost:300000,flatCost:true,days:20,monthlyIncome:25000,effect:'Produces renewable energy.',maxLevel:10},
  barracks:{name:'Barracks',scope:'state',cost:450000,days:25,effect:'Reduces infantry recruitment cost by 5% per level in this state.',maxLevel:10},
  railway:{name:'Railway',scope:'state',cost:600000,days:30,effect:'+15% ground movement speed per level through this state.',maxLevel:10},
  nuclear:{name:'Nuclear power plant',scope:'state',cost:900000,days:45,monthlyIncome:50000,effect:'Produces energy.',maxLevel:10},
  commercial:{name:'Commercial district',scope:'city',cost:400000,days:20,monthlyIncome:40000,effect:'Supports city businesses.',maxLevel:10},
  bank:{name:'Bank',scope:'city',cost:450000,days:25,monthlyIncome:45000,effect:'Adds €500k of national credit per level.',maxLevel:10},
  hospital:{name:'Hospital',scope:'city',cost:450000,days:25,effect:'Reduces expected deaths in this city by 5% per level.',maxLevel:10},
  airport:{name:'Airport',scope:'city',cost:600000,days:30,monthlyIncome:3000,effect:'Enables fast troop movement between airports.',maxLevel:10},
  port:{name:'Port',scope:'city',cost:500000,days:25,monthlyIncome:5000,effect:'Enables fast troop movement between ports.',maxLevel:10}
});
const LOAN_LIMIT_PER_BANK_LEVEL=500000;
const LOAN_MONTHLY_INTEREST_RATE=0.01;
const CONSTRUCTION_ICONS=Object.freeze({
  factory:'factory.jpg.jpg',farm:'farm.jpg',development:'developement.jpg',
  market:'market.jpg',mine:'mine.jpg',solar:'solarpowerplant.jpg',
  barracks:'barracks.jpg',railway:'railway.jpg',nuclear:'nuclearpowerplant.jpg',
  commercial:'Commercialdistrict.webp',bank:'bank,jpg.jpg',hospital:'hospital.jpg',
  airport:'airport.jpg',port:'port.svg'
});
const isMapPreview=new URLSearchParams(window.location.search).get('preview')==='1';
const home=id=>R[id].owner||id;
const nationIds=Object.keys(N);
const ids=Object.keys(R),$=i=>document.getElementById(i);
const formableCoreNationIds=[...new Set(Object.values(FORMABLE_NATIONS).flatMap(nation=>nation.coreNations))];
const regionsByCoreNation=new Map(formableCoreNationIds.map(id=>[id,[]]));
const cityIdFor=(country,city)=>`${country.trim().toLocaleLowerCase('en')}:${city.trim().toLocaleLowerCase('en')}`;
ids.forEach(id=>{
  const coreRegions=regionsByCoreNation.get(R[id].core);
  if(coreRegions)coreRegions.push(id);
});
// Muodostetut valtiot: muodostettavan valtion avain -> valtio, joka sen muodosti.
const formedNationByKey=new Map();
const formedKeyByNation=new Map();
function rebuildFormedIndex(){
  formedKeyByNation.clear();
  for(const key of Object.keys(FORMABLE_NATIONS)){
    const nationId=formedNationByKey.get(key);
    if(nationId&&!formedKeyByNation.has(nationId))formedKeyByNation.set(nationId,key);
  }
}
function setNationFormed(key,nationId){
  formedNationByKey.set(key,nationId);
  rebuildFormedIndex();
}
function resetFormedNations(){
  formedNationByKey.clear();
  formedKeyByNation.clear();
}
const formedIdentity=id=>{
  const key=formedKeyByNation.get(id);
  return key?FORMABLE_NATIONS[key]:null;
};
const nationName=id=>(formedIdentity(id)||N[id]).name;
const nationColor=id=>(formedIdentity(id)||N[id]).color;
const nationLabelText=id=>id==='ba'&&!formedIdentity('ba')?'Bosnia':nationName(id);
function refreshNationLabels(){
  labelRecords.forEach(record=>{record.label.textContent=nationLabelText(record.id)});
}
function getNationFlagTag(nationId){
  return formedIdentity(nationId)?.flagTag||N[nationId]?.flagTag||nationId;
}
function getNationFlagPath(nationId){
  const tag=getNationFlagTag(nationId);
  const extension=tag==='yug'||tag==='nord'?'png':'jpg';
  return `../flags/${tag}_flag.${extension}`;
}
const svg=$('map'),land=$('land'),tip=$('tip'),cityLayer=$('cities'),labels=$('labels');
const troopLayer=$('troops-layer');
const constructionLayer=$('construction-layer'),constructionOverlay=$('construction-interface');
const constructionMarkers=new Map();
const constructionPositions=new Map(),constructionPurchases=new Map(),constructionIncome=new Map();
const CONSTRUCTION_MOVE_COST=500000;
let activeConstruction=null,constructionReturnFocus=null;
let pendingConstructionPlacement=null;
const combatToast=$('combat-toast');
const timeGui=$('time-gui');
const lawsOverlay=$('laws-overlay'),lawsFrame=$('laws-frame');
const troopInterfaceOverlay=$('troop-interface'),troopInterfaceFrame=$('troop-interface-frame');
const warWidget=$('war-widget'),warSurrenderProgress=$('war-surrender-progress');
const warEnemyButton=$('war-enemy-button'),warEnemyFlag=$('war-enemy-flag');
const peaceOptions=$('peace-options'),whitePeace=$('white-peace'),forceDemands=$('force-demands');
const peaceClose=$('peace-close'),surrenderButton=$('surrender');
let activeTroopRegion=null;
const svgNamespace='http://www.w3.org/2000/svg';

function validateMapData(borderElements){
  const errors=[];
  const regionIdSet=new Set(ids);
  const nationIdSet=new Set(nationIds);
  for(const [name,formableNation] of Object.entries(FORMABLE_NATIONS)){
    for(const id of formableNation.coreNations){
      if(!nationIdSet.has(id))errors.push(`Formable nation "${name}" references unknown core nation "${id}".`);
    }
    const decision=formableNation.decision;
    if(decision){
      const allowed=decision.nations;
      if(allowed!=='core'&&!(Array.isArray(allowed)&&allowed.length&&allowed.every(id=>nationIdSet.has(id)))){
        errors.push(`Formable nation "${name}" has a decision with an invalid "nations" list.`);
      }
      ['eyebrow','title','button','formedButton','formedStatus'].forEach(field=>{
        if(typeof decision[field]!=='string'||!decision[field].trim())errors.push(`Formable nation "${name}" decision is missing "${field}".`);
      });
    }
  }
  const paths=[...land.querySelectorAll('.r')];
  const pathIds=paths.map(path=>path.id);
  const pathIdSet=new Set(pathIds);
  if(pathIds.length!==pathIdSet.size)errors.push('The SVG contains duplicate region path IDs.');
  if(pathIdSet.size!==regionIdSet.size)errors.push(`The SVG has ${pathIdSet.size} region paths but the data has ${regionIdSet.size} regions.`);
  for(const id of regionIdSet)if(!pathIdSet.has(id))errors.push(`Region "${id}" has no SVG path.`);
  for(const id of pathIdSet)if(!regionIdSet.has(id))errors.push(`SVG region "${id}" has no region data.`);

  for(const [id,nation] of Object.entries(N)){
    if(typeof nation.name!=='string'||!nation.name.trim())errors.push(`Nation "${id}" has no name.`);
    if(typeof nation.color!=='string'||!nation.color)errors.push(`Nation "${id}" has no color.`);
    if(Object.prototype.hasOwnProperty.call(nation,'owner'))errors.push(`Nation "${id}" contains region ownership data.`);
    if(!Array.isArray(nation.n))errors.push(`Nation "${id}" has no neighbor list.`);
    else{
      const neighborIds=nation.virtual?nationIdSet:regionIdSet;
      for(const neighbor of nation.n)if(!neighborIds.has(neighbor))errors.push(`Nation "${id}" references unknown ${nation.virtual?'nation':'region'} neighbor "${neighbor}".`);
    }
    if(!nation.virtual&&(!R[id]||R[id].owner!==id))errors.push(`Shaped nation "${id}" has no self-owned region.`);
  }

  for(const [id,region] of Object.entries(R)){
    if(typeof region.name!=='string'||!region.name.trim())errors.push(`Region "${id}" has no name.`);
    if(!nationIdSet.has(region.owner))errors.push(`Region "${id}" has unknown owner "${region.owner}".`);
    if(!nationIdSet.has(region.core))errors.push(`Region "${id}" has unknown core nation "${region.core}".`);
    if(region.core!==region.owner)errors.push(`Region "${id}" must be cored by its original owner.`);
    if(!Array.isArray(region.n))errors.push(`Region "${id}" has no neighbor list.`);
    else for(const neighbor of region.n)if(!regionIdSet.has(neighbor))errors.push(`Region "${id}" references unknown region neighbor "${neighbor}".`);
    if(!Array.isArray(region.lp)||region.lp.length!==2||!region.lp.every(Number.isFinite))errors.push(`Region "${id}" has an invalid label anchor.`);
    if(!Number.isFinite(region.area)||region.area<=0)errors.push(`Region "${id}" has an invalid area.`);
  }
  const regionCounts={};
  const coreCounts={};
  for(const region of Object.values(R)){
    regionCounts[region.owner]=(regionCounts[region.owner]||0)+1;
    coreCounts[region.core]=(coreCounts[region.core]||0)+1;
  }
  for(const [id,nation] of Object.entries(N)){
    if(nation.count!==undefined&&nation.count!==regionCounts[id])errors.push(`Nation "${id}" has an incorrect region count.`);
  }
  for(const [name,formableNation] of Object.entries(FORMABLE_NATIONS)){
    for(const id of formableNation.coreNations){
      if(!coreCounts[id])errors.push(`Formable nation "${name}" has no core regions for "${id}".`);
    }
  }

  for(const edge of borderElements){
    if(!regionIdSet.has(edge.dataset.a))errors.push(`Border references unknown region "${edge.dataset.a}".`);
    if(!regionIdSet.has(edge.dataset.b))errors.push(`Border references unknown region "${edge.dataset.b}".`);
  }
  if(errors.length){
    const message=`Map data validation failed:\n- ${errors.join('\n- ')}`;
    console.error(message);
    throw new Error(message);
  }
}

const borderElements=[...document.querySelectorAll('#borders .b')];
validateMapData(borderElements);

function buildCoastline(){
  const fragment=document.createDocumentFragment();
  land.querySelectorAll('.r').forEach(region=>{
    const outline=document.createElementNS(svgNamespace,'path');
    outline.setAttribute('d',region.getAttribute('d'));
    fragment.appendChild(outline);
  });
  $('coast').appendChild(fragment);
}
buildCoastline();

const cityMarkers=[];
CITIES.forEach(({country,city,capital,x,y})=>{
  const cityId=cityIdFor(country,city);
  const group=document.createElementNS(svgNamespace,'g');
  const marker=document.createElementNS(svgNamespace,'circle');
  marker.setAttribute('cx',x);
  marker.setAttribute('cy',y);
  marker.setAttribute('r',capital?CAPITAL_MARKER_RADIUS:MINOR_CITY_MARKER_RADIUS);
  marker.dataset.cityId=cityId;
  marker.setAttribute('tabindex','0');
  marker.setAttribute('role','button');
  marker.setAttribute('aria-label',`Select ${city}, ${country}`);
  marker.classList.add('city-dot');
  if(capital)marker.classList.add('capital');

  const label=document.createElementNS(svgNamespace,'text');
  label.setAttribute('x',x);
  label.setAttribute('y',y);
  label.setAttribute('dominant-baseline','central');
  label.dataset.cityId=cityId;
  label.classList.add('city-label');
  if(capital)label.classList.add('capital');
  label.textContent=city;

  const title=document.createElementNS(svgNamespace,'title');
  title.textContent=`${city}, ${country}`;

  group.append(title,marker,label);
  cityLayer.appendChild(group);
  cityMarkers.push({group,marker,label,capital,x,y});
});

function updateCityLabelSizes(){
  const scale=Math.abs(svg.getScreenCTM()?.a||0);
  if(!scale)return;
  const cityZoomProgress=Math.max(0,Math.min(1,
    (CITY_SHRINK_START_WIDTH-vb.w)/(CITY_SHRINK_START_WIDTH-CITY_SHRINK_END_WIDTH)
  ));
  const easedCityZoomProgress=cityZoomProgress*cityZoomProgress*(3-2*cityZoomProgress);
  cityMarkers.forEach(({group,marker,label,capital,x,y})=>{
    const size=capital?14:12;
    const paddingX=(label.textContent.length*size+25)/scale+CAPITAL_MARKER_RADIUS;
    const paddingY=25/scale+CAPITAL_MARKER_RADIUS;
    const visible=x>=vb.x-paddingX&&x<=vb.x+vb.w+paddingX
      &&y>=vb.y-paddingY&&y<=vb.y+vb.h+paddingY;
    group.style.display=visible?'':'none';
    if(!visible)return;
    const baseRadius=capital?CAPITAL_MARKER_RADIUS:MINOR_CITY_MARKER_RADIUS;
    const radius=vb.w<CITY_SHRINK_START_WIDTH
      ?baseRadius*(vb.w/CITY_SHRINK_START_WIDTH)*(1-0.2*easedCityZoomProgress)
      :baseRadius;
    marker.setAttribute('r',radius);
    label.setAttribute('x',x+radius+2/scale);
    label.setAttribute('y',y);
    label.style.fontSize=`${size/scale}px`;
    label.style.strokeWidth=`${1/scale}px`;
  });
}

// Pelitila: jokaisella alueella on omistava valtio ja oma värisävy.
const owner={},initialOwner={},initialCount={};
const regionIdsByOwner=new Map(nationIds.map(id=>[id,new Set()]));
const troopsByRegion=new Map(ids.map(id=>[id,[]]));
const troopRegionById=new Map();
function registerTroopRegion(troop,regionId){
  if(troop?.id!==undefined)troopRegionById.set(troop.id,regionId);
}
function unregisterTroopRegion(troop){
  if(troop?.id!==undefined)troopRegionById.delete(troop.id);
}
function rebuildTroopRegionIndex(){
  troopRegionById.clear();
  troopsByRegion.forEach((troops,regionId)=>troops.forEach(troop=>registerTroopRegion(troop,regionId)));
}
let nextTroopId=1;
let troopMoveSelection=null;
const troopMovements=new Map();
const selectedTroopIds=new Set();
const selectedAircraftIds=new Set(),selectedShipIds=new Set();
const entrenchmentByRegion=new Map(ids.map(id=>[id,0]));
const RECRUITMENT_TRAINING_DAYS=30;
const troopRecruitmentQueue=[];
const frontlineAssignments=new Map();
let frontlineEnabledEnemyId=null;
let autoAdvanceEnabled=false;
const CONSCRIPTION_LEVELS=new Map([
  [1,0],[2,0],[3,0],[5,15],[10,36],[15,57]
]);
const TAXATION_REVENUE_PER_100K=new Map([
  [10,4],[15,7],[20,10],[25,14],[30,18],[40,26]
]);
const CORPORATE_TAX_LEVELS=Object.freeze([0,...TAXATION_REVENUE_PER_100K.keys()]);
const laws={conscription:3,taxation:20,corporateTax:0};
// Käytetty miesvoima parannettaessa täyttyy uudelleen vain asevelvollisuuslain muuttuessa.
let manpowerSpent=0;
const REGEN_HEALTH_PER_DAY=0.015;
const activeWars=new Map();
const justifiedWarGoals=new Map();
const warGoalJustifications=new Map();
const warCasualties=new Map(nationIds.map(nationId=>[nationId,0]));
ids.forEach(id=>{
  const initial=R[id].owner||id;
  owner[id]=initialOwner[id]=initial;
  initialCount[initial]=(initialCount[initial]||0)+1;
  regionIdsByOwner.get(initial).add(id);
});
const regions=new Map(ids.map(id=>[id,$(id)]));
const cityRegionPaths=ids.map(id=>[id,regions.get(id)]);
const citiesByRegion=new Map(ids.map(id=>[id,[]]));
const coastlineByRegion=new Map();
function getCoastalBoundaryPoints(regionId){
  if(coastlineByRegion.has(regionId))return coastlineByRegion.get(regionId);
  const path=regions.get(regionId);
  const neighborPaths=R[regionId].n.map(id=>regions.get(id));
  const length=path.getTotalLength();
  const coastPoints=[];
  for(let distance=1;distance<length;distance+=8){
    const point=path.getPointAtLength(distance);
    const before=path.getPointAtLength(Math.max(0,distance-1));
    const after=path.getPointAtLength(Math.min(length,distance+1));
    const tangentX=after.x-before.x,tangentY=after.y-before.y;
    const tangentLength=Math.hypot(tangentX,tangentY);
    if(!tangentLength)continue;
    const normalX=-tangentY/tangentLength,normalY=tangentX/tangentLength;
    const firstSide=new DOMPoint(point.x+normalX*2,point.y+normalY*2);
    const secondSide=new DOMPoint(point.x-normalX*2,point.y-normalY*2);
    const firstInside=path.isPointInFill(firstSide);
    const secondInside=path.isPointInFill(secondSide);
    if(firstInside===secondInside)continue;
    const outside=firstInside?secondSide:firstSide;
    if(!neighborPaths.some(neighbor=>neighbor.isPointInFill(outside)))coastPoints.push(point);
  }
  coastlineByRegion.set(regionId,coastPoints);
  return coastPoints;
}
function isCoastalCity(city,regionId){
  const maxCoastDistance=12;
  return getCoastalBoundaryPoints(regionId).some(point=>Math.hypot(city.x-point.x,city.y-point.y)<=maxCoastDistance);
}
CITIES.forEach(cityData=>{
  const {city,x,y}=cityData;
  const point=new DOMPoint(x,y);
  const countryRegions=cityRegionPaths.filter(([id])=>owner[id]===cityData.countryId);
  if(!countryRegions.length)throw new Error(`City "${city}" has no regions in its country.`);
  const cityRegion=countryRegions.find(([,path])=>path.isPointInFill(point))
    ||countryRegions.reduce((nearest,candidate)=>{
      const nearestAnchor=R[nearest[0]].lp,candidateAnchor=R[candidate[0]].lp;
      const nearestDistance=(nearestAnchor[0]-x)**2+(nearestAnchor[1]-y)**2;
      const candidateDistance=(candidateAnchor[0]-x)**2+(candidateAnchor[1]-y)**2;
      return candidateDistance<nearestDistance?candidate:nearest;
    });
  cityData.id=cityIdFor(cityData.country,city);
  cityData.regionId=cityRegion[0];
  cityData.coastal=isCoastalCity(cityData,cityRegion[0]);
  citiesByRegion.get(cityRegion[0]).push(cityData);
});
const cityById=new Map(CITIES.map(city=>[city.id,city]));
const treasury=window.ECONOMY.createLedger(CITIES,ids,owner);
const cityRegionByName=new Map(CITIES.map(city=>[city.city,city.regionId]));
const regionBuildings=new Map(ids.map(id=>[id,{
  factory:0,
  farm:0,
  development:0,
  market:0,
  mine:0,
  solar:0,
  barracks:0,
  railway:0,
  nuclear:0,
  port:0
}]));
const cityBuildings=new Map(CITIES.map(city=>[city.id,{
  airport:0,port:0,commercial:0,bank:city.capital?1:0,hospital:0
}]));
const loanBalances=new Map(nationIds.map(id=>[id,0]));
const loanInterestBalances=new Map(nationIds.map(id=>[id,0]));
const aircraft=[],ships=[];
let nextAircraftId=1,nextShipId=1;
const constructionQueue=[];
let nextConstructionId=1;