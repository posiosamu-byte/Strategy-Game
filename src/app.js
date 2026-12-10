const N=window.NATIONS,R=window.REGIONS;
if(!N||!R)throw new Error('Nation and region data failed to load. Make sure country.js loads before app.js.');
const FORMABLE_NATIONS=window.FORMABLE_NATIONS;
const SOVIET_UNION=FORMABLE_NATIONS&&FORMABLE_NATIONS.sovietUnion;
const GERMAN_REICH=FORMABLE_NATIONS&&FORMABLE_NATIONS.germanReich;
const CZECHOSLOVAKIA=FORMABLE_NATIONS&&FORMABLE_NATIONS.czechoslovakia;
const YUGOSLAVIA=FORMABLE_NATIONS&&FORMABLE_NATIONS.yugoslavia;
const NORDIC=FORMABLE_NATIONS&&FORMABLE_NATIONS.nordic;
const isValidFormableNation=nation=>nation&&typeof nation.name==='string'&&nation.name.trim()
  &&typeof nation.color==='string'&&nation.color
  &&typeof nation.flagTag==='string'&&nation.flagTag
  &&Array.isArray(nation.coreNations)&&nation.coreNations.length>0;
if(!isValidFormableNation(SOVIET_UNION)||!isValidFormableNation(GERMAN_REICH)||!isValidFormableNation(CZECHOSLOVAKIA)||!isValidFormableNation(YUGOSLAVIA)||!isValidFormableNation(NORDIC)){
  throw new Error('Formable-nation data failed to load. Make sure formable_nations.js loads before app.js.');
}
const MAPW=2600,MAPH=2540;
const MIN_MAP_ZOOM_WIDTH=40;
const CAPITAL_MARKER_RADIUS=2.5,MINOR_CITY_MARKER_RADIUS=2.25;
const CITY_SHRINK_START_WIDTH=400,CITY_SHRINK_END_WIDTH=50;
const COUNTRY_LABEL_CLOSE_ZOOM_SHRINK=0.15;
const CONSTRUCTION_TYPES=Object.freeze({
  factory:{name:'Factory',scope:'state',cost:450000,days:20,monthlyIncome:50000,effect:'Produces manufactured goods.',maxLevel:10},
  farm:{name:'Farm',scope:'state',cost:200000,days:15,monthlyIncome:20000,effect:'+0.05 percentage points annual population growth per level.',maxLevel:10},
  development:{name:'Development',scope:'state',cost:400000,days:25,effect:'+10% state and city income per level.',maxLevel:10},
  market:{name:'Market',scope:'state',cost:350000,days:20,monthlyIncome:35000,effect:'Supports local trade.',maxLevel:10},
  mine:{name:'Mine',scope:'state',cost:300000,days:20,monthlyIncome:30000,effect:'Produces raw materials.',maxLevel:10},
  solar:{name:'Solar power plant',scope:'state',cost:260000,days:20,monthlyIncome:25000,effect:'Produces renewable energy.',maxLevel:10},
  barracks:{name:'Barracks',scope:'state',cost:450000,days:25,effect:'Reduces infantry recruitment cost by 5% per level in this state.',maxLevel:10},
  railway:{name:'Railway',scope:'state',cost:600000,days:30,effect:'+15% ground movement speed per level through this state.',maxLevel:10},
  nuclear:{name:'Nuclear power plant',scope:'state',cost:900000,days:45,monthlyIncome:50000,effect:'Produces energy.',maxLevel:10},
  commercial:{name:'Commercial district',scope:'city',cost:400000,days:20,monthlyIncome:40000,effect:'Supports city businesses.',maxLevel:10},
  bank:{name:'Bank',scope:'city',cost:450000,days:25,monthlyIncome:45000,effect:'Supports financial services.',maxLevel:10},
  hospital:{name:'Hospital',scope:'city',cost:450000,days:25,effect:'Reduces expected deaths in this city by 5% per level.',maxLevel:10},
  airport:{name:'Airport',scope:'city',cost:600000,days:30,monthlyIncome:3000,effect:'Enables fast troop movement between airports.',maxLevel:10},
  port:{name:'Port',scope:'city',cost:500000,days:25,monthlyIncome:5000,effect:'Enables fast troop movement between ports.',maxLevel:10}
});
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
let sovietUnionFormed=false;
let germanReichFormed=false;
let czechoslovakiaFormed=false;
let yugoslaviaFormed=false;
let yugoslaviaPlayerId=null;
let nordicUnionFormed=false;
let nordicUnionPlayerId=null;
const nationName=id=>id==='ru'&&sovietUnionFormed?SOVIET_UNION.name
  :id==='de'&&germanReichFormed?GERMAN_REICH.name
  :id==='cz'&&czechoslovakiaFormed?CZECHOSLOVAKIA.name
  :id===yugoslaviaPlayerId&&yugoslaviaFormed?YUGOSLAVIA.name
  :id===nordicUnionPlayerId&&nordicUnionFormed?NORDIC.name:N[id].name;
const nationColor=id=>id==='ru'&&sovietUnionFormed?SOVIET_UNION.color
  :id==='de'&&germanReichFormed?GERMAN_REICH.color
  :id==='cz'&&czechoslovakiaFormed?CZECHOSLOVAKIA.color
  :id===yugoslaviaPlayerId&&yugoslaviaFormed?YUGOSLAVIA.color
  :id===nordicUnionPlayerId&&nordicUnionFormed?NORDIC.color:N[id].color;
function getNationFlagTag(nationId){
  if(nationId==='ru'&&sovietUnionFormed)return SOVIET_UNION.flagTag;
  if(nationId==='de'&&germanReichFormed)return GERMAN_REICH.flagTag;
  if(nationId==='cz'&&czechoslovakiaFormed)return CZECHOSLOVAKIA.flagTag;
  if(nationId===yugoslaviaPlayerId&&yugoslaviaFormed)return YUGOSLAVIA.flagTag;
  if(nationId===nordicUnionPlayerId&&nordicUnionFormed)return NORDIC.flagTag;
  return N[nationId]?.flagTag||nationId;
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
const superEventOverlay=$('super-event'),superEventTitle=$('super-event-title'),superEventSubtitle=$('super-event-subtitle');
const superEventStory=$('super-event-story'),superEventVideo=$('super-event-video'),superEventVideoSource=$('super-event-video-source');
const superEventVideoPlaceholder=$('super-event-video-placeholder');
const superEventVideoPath=$('super-event-video-path'),superEventAudio=$('super-event-audio');
const warWidget=$('war-widget'),warSurrenderProgress=$('war-surrender-progress');
const warEnemyButton=$('war-enemy-button'),warEnemyFlag=$('war-enemy-flag');
const peaceOptions=$('peace-options'),whitePeace=$('white-peace'),forceDemands=$('force-demands');
const superEventMusicButton=$('super-event-music'),superEventMusicStatus=$('super-event-music-status');
let activeSuperEvent=null,superEventMusicAttempt=0;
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

CITIES.forEach(({country,city,capital,x,y})=>{
  const cityId=cityIdFor(country,city);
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

  cityLayer.append(title,marker,label);
});

function updateCityLabelSizes(){
  const cityZoomProgress=Math.max(0,Math.min(1,
    (CITY_SHRINK_START_WIDTH-vb.w)/(CITY_SHRINK_START_WIDTH-CITY_SHRINK_END_WIDTH)
  ));
  const easedCityZoomProgress=cityZoomProgress*cityZoomProgress*(3-2*cityZoomProgress);
  cityLayer.querySelectorAll('.city-dot').forEach(marker=>{
    const baseRadius=marker.classList.contains('capital')?CAPITAL_MARKER_RADIUS:MINOR_CITY_MARKER_RADIUS;
    const radius=vb.w<CITY_SHRINK_START_WIDTH
      ?baseRadius*(vb.w/CITY_SHRINK_START_WIDTH)*(1-0.2*easedCityZoomProgress)
      :baseRadius;
    marker.setAttribute('r',radius);
  });
  const scale=svg.getScreenCTM()?.a;
  if(!scale)return;
  cityLayer.querySelectorAll('.city-label').forEach(label=>{
    const size=label.classList.contains('capital')?14:12;
    const marker=label.previousElementSibling;
    const radius=Number(marker.getAttribute('r'));
    label.setAttribute('x',Number(marker.getAttribute('cx'))+radius+2/scale);
    label.setAttribute('y',marker.getAttribute('cy'));
    label.style.fontSize=`${size/scale}px`;
    label.style.strokeWidth=`${1/scale}px`;
  });
}

// Pelitila: jokaisella alueella on omistava valtio ja oma värisävy.
const owner={},initialOwner={},initialCount={};
const regionIdsByOwner=new Map(nationIds.map(id=>[id,new Set()]));
const troopsByRegion=new Map(ids.map(id=>[id,[]]));
let nextTroopId=1;
let troopMoveSelection=null;
const troopMovements=new Map();
const selectedTroopIds=new Set();
const entrenchmentByRegion=new Map(ids.map(id=>[id,0]));
const frontlineAssignments=new Map();
let frontlineEnabledEnemyId=null;
let autoAdvanceEnabled=false;
const CONSCRIPTION_LEVELS=new Map([
  [1,0],[3,0],[5,5],[10,12],[20,25],[40,45]
]);
const TAXATION_REVENUE_PER_100K=new Map([
  [10,4],[15,7],[20,10],[25,14],[30,18],[40,26]
]);
const laws={conscription:3,taxation:20};
// Manpower consumed by healing; it only refills when the conscription law changes.
let manpowerSpent=0;
const REGEN_HEALTH_PER_DAY=0.03;
const activeWars=new Map();
const justifiedWarGoals=new Map();
const warGoalJustifications=new Map();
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
  nuclear:0
}]));
const cityBuildings=new Map(CITIES.map(city=>[city.id,{airport:0,port:0,commercial:0,bank:0,hospital:0}]));
const constructionQueue=[];
let nextConstructionId=1;
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
const edges=borderElements.map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
const edgesByRegion=new Map(ids.map(id=>[id,[]]));
const neighborsByRegion=new Map(ids.map(id=>[id,new Set()]));
edges.forEach(edge=>{
  edgesByRegion.get(edge.a).push(edge);
  edgesByRegion.get(edge.b).push(edge);
  neighborsByRegion.get(edge.a).add(edge.b);
  neighborsByRegion.get(edge.b).add(edge.a);
});
function hasAdjacentTerritory(id,nationId){
  for(const neighbor of neighborsByRegion.get(id))if(owner[neighbor]===nationId)return true;
  return false;
}
function isAtWarWith(nationId){
  return activeWars.has(nationId);
}
function getEnemyRegions(nationId){
  return [...regionIdsByOwner.get(nationId)].map(id=>({id,name:R[id].name}));
}
function getWarGoal(nationId){
  return justifiedWarGoals.get(nationId)||null;
}
function resolveCityNationId(countryName){
  const normalize=value=>String(value||'')
    .toLowerCase()
    .replace(/[^a-z]/g,'');
  const aliases={
    unitedkindom:'gb',
    unitedkingdom:'gb',
    czechrepublic:'cz',
    belarus:'by'
  };
  const normalized=normalize(countryName);
  if(aliases[normalized])return aliases[normalized];
  const direct=nationIds.find(id=>normalize(N[id].name)===normalized);
  if(direct)return direct;
  return nationIds.find(id=>normalize(id)===normalized)||null;
}
function getNationCities(nationId){
  return CITIES.filter(city=>{
    const cityNationId=resolveCityNationId(city.country);
    return cityNationId===nationId;
  });
}
function calculateSurrenderProgress(nationId){
  const cities=getNationCities(nationId);
  if(!cities.length)return 0;
  let progress=0;
  const capital=cities.find(city=>city.capital);
  if(capital){
    const capitalRegion=cityRegionByName.get(capital.city);
    if(capitalRegion&&owner[capitalRegion]===me)progress+=50;
  }
  const nonCapitalCities=cities.filter(city=>!city.capital);
  if(nonCapitalCities.length){
    const cityShare=50/nonCapitalCities.length;
    nonCapitalCities.forEach(city=>{
      const regionId=cityRegionByName.get(city.city);
      if(regionId&&owner[regionId]===me)progress+=cityShare;
    });
  }else if(!capital&&cities.length){
    const cityShare=100/cities.length;
    cities.forEach(city=>{
      const regionId=cityRegionByName.get(city.city);
      if(regionId&&owner[regionId]===me)progress+=cityShare;
    });
  }
  return Math.min(100,Math.round(progress));
}
function getShortestOwnedPath(sourceId,destinationId){
  if(!regions.has(sourceId)||!regions.has(destinationId)||owner[sourceId]!==me||owner[destinationId]!==me)return null;
  if(hasTransportLink(sourceId,destinationId))return [sourceId,destinationId];
  const queue=[sourceId],previous=new Map([[sourceId,null]]);
  for(let index=0;index<queue.length;index++){
    const regionId=queue[index];
    if(regionId===destinationId){
      const path=[];
      let cursor=destinationId;
      while(cursor!==null){
        path.unshift(cursor);
        cursor=previous.get(cursor);
      }
      return path;
    }
    for(const neighbor of neighborsByRegion.get(regionId)){
      if(owner[neighbor]===me&&!previous.has(neighbor)){
        previous.set(neighbor,regionId);
        queue.push(neighbor);
      }
    }
  }
  return null;
}
function getOwnedMoveTargets(sourceId){
  if(owner[sourceId]!==me)return [];
  const targets=[],queue=[sourceId],visited=new Set(queue);
  for(let index=0;index<queue.length;index++){
    const regionId=queue[index];
    for(const neighbor of neighborsByRegion.get(regionId)){
      if(owner[neighbor]===me&&!visited.has(neighbor)){
        visited.add(neighbor);
        queue.push(neighbor);
        targets.push(neighbor);
      }
    }
  }
  ids.forEach(regionId=>{
    if(owner[regionId]===me&&hasTransportLink(sourceId,regionId)&&!visited.has(regionId)){
      visited.add(regionId);
      targets.push(regionId);
    }
  });
  return targets;
}
function getWarMoveTargets(sourceId){
  const targets=new Set();
  for(const neighbor of neighborsByRegion.get(sourceId)){
    if(owner[neighbor]!==me&&isAtWarWith(owner[neighbor])){
      targets.add(neighbor);
    }
  }
  ids.forEach(regionId=>{
    if(owner[regionId]!==me&&isAtWarWith(owner[regionId])&&hasTransportLink(sourceId,regionId)){
      targets.add(regionId);
    }
  });
  return [...targets];
}
function createTroop(type,count=1){
  const definition=GROUND_UNITS[type];
  if(!definition)throw new Error(`Cannot create unknown troop type "${type}".`);
  const quantity=Math.max(1,Math.floor(count));
  return {
    id:nextTroopId++,
    type,
    count:quantity,
    health:definition.maxHealth*quantity,
    maxHealth:definition.maxHealth*quantity
  };
}
function getGarrisonSize(regionId,nationId){
  const capital=CITIES.find(city=>city.capital&&resolveCityNationId(city.country)===nationId);
  if(capital&&cityRegionByName.get(capital.city)===regionId)return 2;
  if((citiesByRegion.get(regionId)||[]).length>0)return 1;
  return 0;
}
function initializeTroopGarrisons(){
  troopsByRegion.forEach(troops=>troops.length=0);
  entrenchmentByRegion.forEach((value,id)=>entrenchmentByRegion.set(id,0));
  nextTroopId=1;
  nationIds.forEach(nationId=>{
    if(!regionIdsByOwner.get(nationId).size)return;
    regionIdsByOwner.get(nationId).forEach(regionId=>{
      const garrisonSize=getGarrisonSize(regionId,nationId);
      if(garrisonSize>0)troopsByRegion.get(regionId).push(createTroop('infantry',garrisonSize));
    });
  });
}
function getTroopSpeed(troop){
  const definition=GROUND_UNITS[troop.type];
  return definition&&Number.isFinite(definition.speed)&&definition.speed>0?definition.speed:1;
}
function getTroopCount(troop){
  return Math.max(0,Number.isFinite(troop.count)?Math.floor(troop.count):1);
}
function getTroopHealth(troop){
  const definition=GROUND_UNITS[troop.type];
  if(!definition)return 0;
  const expectedHealth=definition.maxHealth*getTroopCount(troop);
  return Math.max(0,Number.isFinite(troop.health)?troop.health:expectedHealth);
}
function getTroopMaxHealth(troop){
  const definition=GROUND_UNITS[troop.type];
  if(!definition)return 0;
  const expectedHealth=definition.maxHealth*getTroopCount(troop);
  return Math.max(expectedHealth,Number.isFinite(troop.maxHealth)?troop.maxHealth:expectedHealth);
}
function getStackCombatPower(troops,stat){
  return troops.reduce((total,troop)=>{
    const definition=GROUND_UNITS[troop.type];
    if(!definition)return total;
    const maxHealth=getTroopMaxHealth(troop);
    if(maxHealth<=0)return total;
    const healthRatio=getTroopHealth(troop)/maxHealth;
    return total+(Number(definition[stat])||0)*(maxHealth/definition.maxHealth)*healthRatio;
  },0);
}
function applyStackDamage(troops,damage){
  let remaining=Math.max(0,damage);
  const living=troops.filter(troop=>getTroopHealth(troop)>0);
  const totalHealth=living.reduce((total,troop)=>total+getTroopHealth(troop),0);
  if(totalHealth<=0)return;
  living.forEach(troop=>{
    if(remaining<=0)return;
    const health=getTroopHealth(troop);
    const share=Math.min(health,damage*(health/totalHealth));
    troop.health=Math.max(0,health-share);
    remaining-=share;
    const definition=GROUND_UNITS[troop.type];
    troop.count=Math.max(0,Math.ceil(troop.health/definition.maxHealth));
    if(!troop.count){
      troop.health=0;
      troopMovements.delete(troop.id);
    }
  });
}
function removeDestroyedTroops(troops){
  for(let index=troops.length-1;index>=0;index--){
    if(getTroopHealth(troops[index])<=0||getTroopCount(troops[index])<=0)troops.splice(index,1);
  }
}
function isTroopBelowCombatThreshold(troop){
  const maxHealth=getTroopMaxHealth(troop);
  return maxHealth>0&&getTroopHealth(troop)<=maxHealth*0.1;
}
function resolveTroopBattleRound(attackers,defenders,battleDays=0,regionEntrenchment=0){
  const attackPower=getStackCombatPower(attackers,'attack');
  const attackerUnits=getStackUnitCount(attackers);
  const defenderUnits=getStackUnitCount(defenders);
  const parityBonus=attackerUnits>0&&defenderUnits>0&&attackerUnits>=defenderUnits*0.8
    &&attackerUnits<=defenderUnits*1.2?2.0:1.35;
  const entrenchmentBonus=1+Math.min(1.5,regionEntrenchment)
    +Math.min(0.8,(Math.max(0,battleDays)+1)*0.06);
  const defencePower=getStackCombatPower(defenders,'defence')*parityBonus*entrenchmentBonus;
  const defenderAttackPower=getStackCombatPower(defenders,'attack')*1.25*entrenchmentBonus;
  const attackerDefencePower=getStackCombatPower(attackers,'defence');
  const attackDamage=attackPower*0.3*(attackPower/(attackPower+defencePower||1));
  const defenceDamage=defenderAttackPower*0.3*(defenderAttackPower/(defenderAttackPower+attackerDefencePower||1));
  applyStackDamage(defenders,attackDamage);
  applyStackDamage(attackers,defenceDamage);
  return {
    attackerWithdraw:attackers.some(isTroopBelowCombatThreshold),
    defendersRetreating:defenders.filter(isTroopBelowCombatThreshold),
    attackDamage,
    defenceDamage
  };
}
function getStackUnitCount(troops){
  return troops.reduce((total,troop)=>{
    const definition=GROUND_UNITS[troop.type];
    if(!definition)return total;
    return total+getTroopMaxHealth(troop)/definition.maxHealth;
  },0);
}
let combatToastTimer=null;
function ensureEnemyDefenders(regionId){
  const defenders=troopsByRegion.get(regionId);
  if(!defenders.length){
    const defenderOwner=owner[regionId];
    const garrisonSize=getGarrisonSize(regionId,defenderOwner);
    if(garrisonSize>0)defenders.push(createTroop('infantry',garrisonSize));
  }
  return defenders;
}
function findTroopRegion(troopId){
  for(const [regionId,troops] of troopsByRegion){
    const troop=troops.find(unit=>unit.id===troopId);
    if(troop)return {regionId,troops,troop};
  }
  return null;
}
function getDefenderRetreatRegion(regionId,defenderOwner,attackerRegions){
  return [...neighborsByRegion.get(regionId)].find(neighborId=>
    owner[neighborId]===defenderOwner&&!attackerRegions.has(neighborId)
  )||null;
}
function getTroopTravelSchedule(troop,path){
  if(hasTransportLink(path[0],path[path.length-1])){
    return {hopDays:[1],totalDays:1};
  }
  const hopDays=path.slice(1).map((regionId,index)=>{
    const previousRegionId=path[index];
    const railwayLevel=Math.max(
      regionBuildings.get(previousRegionId).railway,
      regionBuildings.get(regionId).railway
    );
    return 5/getTroopSpeed(troop)/(1+railwayLevel*0.15);
  });
  return {
    hopDays,
    totalDays:Math.max(1,Math.ceil(hopDays.reduce((total,days)=>total+days,0)))
  };
}
function startTroopMovementToOwnedRegion(troop,fromRegionId,destinationId){
  if(!troop||owner[fromRegionId]!==me||owner[destinationId]!==me||fromRegionId===destinationId)return false;
  const path=getShortestOwnedPath(fromRegionId,destinationId);
  if(!path)return false;
  cancelTroopMovement(troop);
  const travelSchedule=getTroopTravelSchedule(troop,path);
  const movement={
    fromRegionId,
    destinationId,
    path,
    hopDays:travelSchedule.hopDays,
    totalDays:travelSchedule.totalDays,
    elapsedDays:0,
    remainingDays:travelSchedule.totalDays,
    currentRegionId:fromRegionId,
    currentRegionName:R[fromRegionId].name,
    destinationRegionName:R[destinationId].name,
    enemyCapture:false
  };
  troop.movement=movement;
  troopMovements.set(troop.id,movement);
  return true;
}
function startTroopAdvanceAgainst(troop,fromRegionId,enemyId){
  if(!troop||owner[fromRegionId]!==me||!isAtWarWith(enemyId))return false;
  const destinationId=[...neighborsByRegion.get(fromRegionId)].find(id=>owner[id]===enemyId);
  if(!destinationId)return false;
  cancelTroopMovement(troop);
  const path=[fromRegionId,destinationId];
  const movement={
    fromRegionId,
    destinationId,
    path,
    hopDays:[1],
    totalDays:Math.max(1,Math.ceil(5/getTroopSpeed(troop))),
    elapsedDays:0,
    remainingDays:Math.max(1,Math.ceil(5/getTroopSpeed(troop))),
    currentRegionId:fromRegionId,
    currentRegionName:R[fromRegionId].name,
    destinationRegionName:R[destinationId].name,
    enemyCapture:true
  };
  troop.movement=movement;
  troopMovements.set(troop.id,movement);
  return true;
}
function cancelTroopMovement(troop){
  if(!troop||!troop.movement)return false;
  troopMovements.delete(troop.id);
  delete troop.movement;
  return true;
}
function processTroopMovements(){
  let changed=processTroopRegeneration();
  const capturedRegions=new Set();
  for(const [troopId,movement] of [...troopMovements]){
    const located=findTroopRegion(troopId);
    if(!located||located.regionId!==movement.fromRegionId){
      troopMovements.delete(troopId);
      changed=true;
      continue;
    }
    const {troops:sourceTroops,troop}=located;
    if(owner[movement.fromRegionId]!==me
      ||(!movement.enemyCapture&&owner[movement.destinationId]!==me)
      ||(movement.enemyCapture&&owner[movement.destinationId]===me)){
      cancelTroopMovement(troop);
      changed=true;
      continue;
    }
    if(movement.battling)continue;
    movement.elapsedDays=(movement.elapsedDays||0)+1;
    movement.remainingDays=Math.max(0,movement.totalDays-movement.elapsedDays);
    let pathIndex=0,elapsedForHop=0;
    movement.hopDays.forEach(days=>{
      elapsedForHop+=days;
      if(movement.elapsedDays>=elapsedForHop)pathIndex+=1;
    });
    pathIndex=Math.min(movement.path.length-1,pathIndex);
    if(movement.enemyCapture)pathIndex=0;
    movement.currentRegionId=movement.path[pathIndex];
    movement.currentRegionName=R[movement.currentRegionId].name;
    troop.movement.remainingDays=movement.remainingDays;
    troop.movement.currentRegionId=movement.currentRegionId;
    troop.movement.currentRegionName=movement.currentRegionName;
    if(movement.remainingDays>0)continue;
    const troopIndex=sourceTroops.indexOf(troop);
    if(movement.enemyCapture){
      ensureEnemyDefenders(movement.destinationId);
      movement.battling=true;
      movement.battleDays=0;
      movement.currentRegionId=movement.fromRegionId;
      movement.currentRegionName=R[movement.fromRegionId].name;
      troop.movement.currentRegionId=movement.fromRegionId;
      troop.movement.currentRegionName=R[movement.fromRegionId].name;
      changed=true;
      continue;
    }else{
      if(troopIndex>=0)sourceTroops.splice(troopIndex,1);
      troopsByRegion.get(movement.destinationId).push(troop);
      delete troop.movement;
      troopMovements.delete(troopId);
      const autoEnemy=frontlineAssignments.get(troop.id);
      if(autoAdvanceEnabled&&autoEnemy&&autoEnemy===frontlineEnabledEnemyId){
        startTroopAdvanceAgainst(troop,movement.destinationId,autoEnemy);
      }
    }
    changed=true;
  }
  const battles=new Map();
  troopMovements.forEach((movement,troopId)=>{
    if(!movement.enemyCapture||!movement.battling)return;
    const located=findTroopRegion(troopId);
    if(!located||located.regionId!==movement.fromRegionId)return;
    if(!battles.has(movement.destinationId))battles.set(movement.destinationId,[]);
    battles.get(movement.destinationId).push({...located,movement});
  });
  battles.forEach((attackEntries,destinationId)=>{
    const defenders=troopsByRegion.get(destinationId);
    const attackers=attackEntries.map(entry=>entry.troop);
    const formerOwner=owner[destinationId];
    if(!attackers.length||owner[destinationId]===me)return;
    if(!defenders.length){
      if(captureBattledRegion(destinationId,attackEntries,formerOwner))capturedRegions.add(destinationId);
      changed=true;
      return;
    }
    const round=resolveTroopBattleRound(
      attackers,
      defenders,
      Math.max(...attackEntries.map(({movement})=>movement.battleDays||0)),
      entrenchmentByRegion.get(destinationId)||0
    );
    attackEntries.forEach(({movement})=>{
      movement.battleDays=(movement.battleDays||0)+1;
    });
    removeDestroyedTroops(defenders);
    attackEntries.forEach(({troops})=>removeDestroyedTroops(troops));
    const destroyedAttackers=attackEntries.filter(entry=>getTroopHealth(entry.troop)<=0);
    destroyedAttackers.forEach(({troop})=>{
      troopMovements.delete(troop.id);
      delete troop.movement;
    });
    if(round.attackerWithdraw||!defenders.length){
      const attackersRemain=attackEntries.filter(entry=>getTroopHealth(entry.troop)>0);
      if(round.attackerWithdraw&&attackersRemain.length){
        attackersRemain.forEach(({troop})=>{
          troopMovements.delete(troop.id);
          delete troop.movement;
        });
        showBattleMessage(destinationId,`Attackers withdrew from ${R[destinationId].name} at 10% strength.`);
      }else if(!defenders.length){
        if(captureBattledRegion(destinationId,attackEntries,formerOwner))capturedRegions.add(destinationId);
      }
      changed=true;
      return;
    }
    const attackerRegions=new Set(attackEntries.map(entry=>entry.regionId));
    let retreated=false;
    for(const defender of round.defendersRetreating){
      if(getTroopHealth(defender)<=0)continue;
      const retreatRegionId=getDefenderRetreatRegion(destinationId,formerOwner,attackerRegions);
      if(retreatRegionId){
        const index=defenders.indexOf(defender);
        if(index>=0)defenders.splice(index,1);
        troopsByRegion.get(retreatRegionId).push(defender);
        retreated=true;
      }else{
        defender.health=0;
        defender.count=0;
        const index=defenders.indexOf(defender);
        if(index>=0)defenders.splice(index,1);
      }
    }
    if(retreated)showBattleMessage(destinationId,`Defenders withdrew from ${R[destinationId].name} to hold the next state.`);
    if(!defenders.length){
      if(captureBattledRegion(destinationId,attackEntries,formerOwner))capturedRegions.add(destinationId);
    }
    changed=true;
  });
  if(changed)render({
    regionIds:[...capturedRegions],
    updateBorders:capturedRegions.size>0,
    updateLabels:capturedRegions.size>0
  });
}
function showBattleMessage(regionId,message){
  if(!combatToast)return;
  combatToast.textContent=message;
  combatToast.hidden=false;
  clearTimeout(combatToastTimer);
  combatToastTimer=setTimeout(()=>{combatToast.hidden=true;},6000);
}
function captureBattledRegion(destinationId,attackEntries,formerOwner){
  const surviving=attackEntries.filter(entry=>getTroopHealth(entry.troop)>0);
  if(!surviving.length)return;
  setRegionOwner(destinationId,me);
  if(window.POPULATION_DATA&&typeof window.POPULATION_DATA.updateControlledPopulations==='function'){
    window.POPULATION_DATA.updateControlledPopulations(owner);
  }
  postEconomyState();
  surviving.forEach(({troops,troop})=>{
    const index=troops.indexOf(troop);
    if(index>=0)troops.splice(index,1);
    troopsByRegion.get(destinationId).push(troop);
    troopMovements.delete(troop.id);
    delete troop.movement;
    const autoEnemy=frontlineAssignments.get(troop.id);
    if(autoAdvanceEnabled&&autoEnemy===formerOwner&&isAtWarWith(formerOwner)){
      startTroopAdvanceAgainst(troop,destinationId,formerOwner);
    }
  });
  attackEntries.filter(entry=>!surviving.includes(entry)).forEach(({troop})=>{
    troopMovements.delete(troop.id);
    delete troop.movement;
  });
  showBattleMessage(destinationId,`Victory at ${R[destinationId].name}. Enemy forces are gone and the state is occupied.`);
  return true;
}
function processWarGoalJustifications(){
  let changed=false;
  warGoalJustifications.forEach((justification,nationId)=>{
    if(justification.complete)return;
    justification.elapsedDays+=1;
    justification.remainingDays=Math.max(0,justification.totalDays-justification.elapsedDays);
    if(justification.remainingDays===0){
      justification.complete=true;
      justifiedWarGoals.set(nationId,{
        regionIds:justification.regionIds,
        annexFully:justification.annexFully
      });
    }
    changed=true;
  });
  if(changed)render({regionIds:[],updateBorders:false,updateLabels:false});
}
function getCoreProgress(formableNation,playerId){
  return formableNation.coreNations.map(id=>{
    const coreRegions=regionsByCoreNation.get(id);
    const owned=coreRegions.filter(regionId=>owner[regionId]===playerId).length;
    return {id,name:nationName(id),owned,total:coreRegions.length,complete:owned===coreRegions.length};
  });
}
function getSovietCoreProgress(){
  return getCoreProgress(SOVIET_UNION,'ru');
}
function getGermanReichCoreProgress(){
  return getCoreProgress(GERMAN_REICH,'de');
}
function getCzechoslovakiaCoreProgress(){
  return getCoreProgress(CZECHOSLOVAKIA,'cz');
}
function getYugoslaviaCoreProgress(playerId=me){
  return getCoreProgress(YUGOSLAVIA,playerId);
}
function getNordicCoreProgress(playerId=me){
  return getCoreProgress(NORDIC,playerId);
}
function canReformSovietUnion(){
  return me==='ru'&&!sovietUnionFormed&&getSovietCoreProgress().every(core=>core.complete);
}
function canReformGermanReich(){
  return me==='de'&&!germanReichFormed&&getGermanReichCoreProgress().every(core=>core.complete);
}
function canReformCzechoslovakia(){
  return me==='cz'&&!czechoslovakiaFormed&&getCzechoslovakiaCoreProgress().every(core=>core.complete);
}
function canReformYugoslavia(){
  return YUGOSLAVIA.coreNations.includes(me)&&!yugoslaviaFormed&&getYugoslaviaCoreProgress(me).every(core=>core.complete);
}
function canFormNordicUnion(){
  return NORDIC.coreNations.includes(me)&&!nordicUnionFormed&&getNordicCoreProgress(me).every(core=>core.complete);
}
// A virtual nation is never captured itself; it just keeps owning whatever states are left to it.
nationIds.filter(id=>N[id].virtual).forEach(id=>{owner[id]=initialOwner[id]=id});
function updateControlledPopulations(resetChange=false){
  if(window.POPULATION_DATA&&typeof window.POPULATION_DATA.updateControlledPopulations==='function'){
    window.POPULATION_DATA.updateControlledPopulations(owner,resetChange);
  }else{
    nationIds.forEach(id=>{
      if(!Number.isFinite(N[id].population))N[id].population=0;
      if(!Number.isFinite(N[id].populationChangePercent))N[id].populationChangePercent=0;
    });
  }
}
updateControlledPopulations(true);
const col=id=>nationColor(owner[id]);
function setRegionOwner(id,nextOwner){
  const previousOwner=owner[id];
  if(previousOwner===nextOwner)return;
  regionIdsByOwner.get(previousOwner).delete(id);
  regionIdsByOwner.get(nextOwner).add(id);
  owner[id]=nextOwner;
  dirtyLabels.add(previousOwner);
  dirtyLabels.add(nextOwner);
  entrenchmentByRegion.set(id,0);
  refreshAllBorders();
  if(pendingConstructionPlacement&&pendingConstructionPlacement.regionId===id&&nextOwner!==me){
    cancelConstructionPlacement();
    reportConstructionResult(false,'Placement cancelled because you no longer control this territory.');
  }
  constructionMarkers.forEach(marker=>{
    if(marker.dataset.region===id)syncConstructionMarker(id,marker.dataset.building,marker.dataset.cityId||null);
  });
  updateConstructionInterface();
}
function refreshAllBorders(){
  edges.forEach(({el,a,b})=>{
    const ownersMatch=owner[a]===owner[b];
    el.classList.toggle('off',ownersMatch);
    el.classList.toggle('hot',!ownersMatch&&(owner[a]===me||owner[b]===me));
  });
}
const requestedCountry=new URLSearchParams(window.location.search).get('country');
let me='de',sel=null,selectedCityId=null;
if(requestedCountry){
  if(N[requestedCountry])me=requestedCountry;
  else console.error(`Unknown playable country "${requestedCountry}".`);
}
function getControlledPopulation(){
  return Math.max(0,Math.floor(N[me].population||0));
}
function getManpowerCapacity(){
  return Math.floor(getControlledPopulation()*laws.conscription/100);
}
function calculateManpowerUsed(){
  let used=0;
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]!==me)return;
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition||!Number.isFinite(definition.manpower))return;
      used+=definition.manpower*getTroopCount(troop);
    });
  });
  return used;
}
function getAvailableManpower(){
  return Math.max(0,getManpowerCapacity()-calculateManpowerUsed()-manpowerSpent);
}
function processTroopRegeneration(){
  let changed=false;
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]!==me)return;
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      const movement=troopMovements.get(troop.id);
      if(!definition||(movement&&movement.battling))return;
      const maxHealth=getTroopMaxHealth(troop);
      const health=getTroopHealth(troop);
      if(health<=0||health>=maxHealth)return;
      const manpowerPerHealth=definition.manpower/definition.maxHealth;
      const available=getAvailableManpower();
      const heal=Math.min(
        maxHealth-health,
        maxHealth*REGEN_HEALTH_PER_DAY,
        manpowerPerHealth>0?available/manpowerPerHealth:Infinity
      );
      if(heal<=0)return;
      troop.health=health+heal;
      manpowerSpent+=heal*manpowerPerHealth;
      changed=true;
    });
  });
  return changed;
}
function processEntrenchment(){
  let changed=false;
  troopsByRegion.forEach((troops,regionId)=>{
    if(!owner[regionId]||troops.length===0)return;
    const dugIn=troops.some(troop=>!troop.movement);
    if(!dugIn)return;
    const next=Math.min(1.5,(entrenchmentByRegion.get(regionId)||0)+0.05);
    if(next!==entrenchmentByRegion.get(regionId)){
      entrenchmentByRegion.set(regionId,next);
      changed=true;
    }
  });
  return changed;
}
function calculateTroopUpkeep(nationId){
  let upkeep=0;
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]!==nationId)return;
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition||!Number.isFinite(definition.upkeep))return;
      upkeep+=definition.upkeep*getTroopCount(troop);
    });
  });
  return Math.max(0,upkeep);
}
function calculateMonthlyEconomy(nationId=me,trackConstructionIncome=false){
  const credits=new Map();
  const ownedCities=[];
  const incomeParts=[];
  for(const regionId of regionIdsByOwner.get(nationId)){
    const cities=citiesByRegion.get(regionId);
    const baseIncome=cities.reduce((sum,city)=>sum+(city.capital?2000:1000),0);
    const regionIncome=getRegionMonthlyIncome(regionId,baseIncome);
    if(trackConstructionIncome){
      const parts=[{key:null,amount:baseIncome}];
      const addBuildings=(buildings,cityId)=>{
        Object.entries(buildings).forEach(([buildingId,level])=>{
          const amount=level*(CONSTRUCTION_TYPES[buildingId].monthlyIncome||0);
          if(amount)parts.push({key:constructionMarkerKey(regionId,buildingId,cityId),amount});
        });
      };
      addBuildings(regionBuildings.get(regionId),null);
      cities.forEach(city=>addBuildings(cityBuildings.get(city.id),city.id));
      const shares=window.ECONOMY.allocate(regionIncome,parts.map(part=>part.amount));
      parts.forEach((part,index)=>incomeParts.push({key:part.key,amount:shares[index]}));
    }
    if(cities.length){
      const weights=cities.map(city=>(city.capital?2000:1000)
        +getBuildingIncome(cityBuildings.get(city.id)));
      const shares=window.ECONOMY.allocate(regionIncome,weights);
      cities.forEach((city,index)=>{
        credits.set(city.id,shares[index]);
        ownedCities.push(city);
      });
    }else{
      credits.set(`region:${regionId}`,regionIncome);
    }
  }
  const population=ownedCities.reduce((sum,city)=>sum+city.population,0);
  const taxation=nationId===me?laws.taxation:20;
  const conscription=nationId===me?laws.conscription:3;
  const tax=Math.floor(population/100000)*TAXATION_REVENUE_PER_100K.get(taxation);
  if(trackConstructionIncome)incomeParts.push({key:null,amount:tax});
  if(tax){
    const shares=window.ECONOMY.allocate(tax,ownedCities.map(city=>city.population));
    ownedCities.forEach((city,index)=>credits.set(city.id,credits.get(city.id)+shares[index]));
  }
  const rawIncome=[...credits.values()].reduce((sum,value)=>sum+value,0);
  const income=Math.round(rawIncome*(1-CONSCRIPTION_LEVELS.get(conscription)/100));
  const adjusted=window.ECONOMY.allocate(income,[...credits.values()]);
  [...credits.keys()].forEach((id,index)=>credits.set(id,adjusted[index]));
  const upkeep=calculateTroopUpkeep(nationId);
  const constructionCredits=new Map();
  if(trackConstructionIncome){
    const shares=window.ECONOMY.allocate(income,incomeParts.map(part=>part.amount));
    incomeParts.forEach((part,index)=>{
      if(part.key)constructionCredits.set(part.key,shares[index]);
    });
  }
  return {income,upkeep,netIncome:income-upkeep,credits,constructionCredits};
}
function postLawsState(){
  if(!lawsFrame.contentWindow)return;
  const {netIncome}=calculateMonthlyEconomy();
  lawsFrame.contentWindow.postMessage({
    type:'laws-state',
    nationName:nationName(me),
    population:getControlledPopulation(),
    manpower:getAvailableManpower(),
    manpowerCapacity:getManpowerCapacity(),
    conscription:laws.conscription,
    conscriptionPenalty:CONSCRIPTION_LEVELS.get(laws.conscription),
    taxation:laws.taxation,
    netIncome
  },'*');
}
function openLaws(){
  lawsOverlay.hidden=false;
  postLawsState();
}
function closeLaws(){
  lawsOverlay.hidden=true;
}
function getBuildingIncome(buildings){
  return Object.entries(buildings).reduce((total,[id,level])=>
    total+level*(CONSTRUCTION_TYPES[id].monthlyIncome||0),0);
}
function getRegionMonthlyIncome(regionId,baseIncome){
  const buildings=regionBuildings.get(regionId);
  const cityBuildingIncome=citiesByRegion.get(regionId).reduce(
    (total,city)=>total+getBuildingIncome(cityBuildings.get(city.id)),0
  );
  const buildingIncome=getBuildingIncome(buildings)+cityBuildingIncome;
  return Math.round((baseIncome+buildingIncome)*(1+(buildings.development||0)*0.1));
}
function getInfantryRecruitmentCost(regionId,baseCost=GROUND_UNITS.infantry.money){
  const discount=Math.min(0.5,regionBuildings.get(regionId).barracks*0.05);
  return Math.round(baseCost*(1-discount));
}
function getFarmGrowthBonuses(){
  return Object.fromEntries(ids.map(id=>[id,regionBuildings.get(id).farm*0.05]));
}
function getHospitalDeathReductions(){
  return Object.fromEntries(CITIES.map(city=>[city.id,cityBuildings.get(city.id).hospital*5]));
}
function hasCityBuilding(regionId,buildingId){
  return citiesByRegion.get(regionId).some(city=>cityBuildings.get(city.id)[buildingId]>0);
}
function hasTransportLink(sourceId,destinationId){
  if(sourceId===destinationId)return false;
  return (hasCityBuilding(sourceId,'airport')&&hasCityBuilding(destinationId,'airport'))
    ||(hasCityBuilding(sourceId,'port')&&hasCityBuilding(destinationId,'port'));
}
function getConstructionOption(regionId,buildingId,cityId=null){
  const definition=CONSTRUCTION_TYPES[buildingId];
  if(!definition)return null;
  const buildings=definition.scope==='state'
    ?regionBuildings.get(regionId)
    :cityBuildings.get(cityId);
  if(!buildings)return null;
  const level=buildings[buildingId]||0;
  const queued=constructionQueue.filter(project=>project.regionId===regionId
    &&project.buildingId===buildingId&&project.cityId===cityId).length;
  return {
    id:buildingId,
    name:definition.name,
    scope:definition.scope,
    cost:definition.cost*(level+queued+1),
    days:definition.days,
    effect:definition.effect,
    monthlyIncome:definition.monthlyIncome||0,
    level,
    queued,
    maxLevel:definition.maxLevel,
    disabled:level+queued>=definition.maxLevel
  };
}
function getRegionConstructionProjects(regionId){
  return constructionQueue.filter(project=>project.regionId===regionId);
}
function getConstructionData(regionId){
  return {
    canBuild:owner[regionId]===me,
    treasury:treasury.total(me),
    stateOptions:Object.keys(CONSTRUCTION_TYPES)
      .filter(id=>CONSTRUCTION_TYPES[id].scope==='state')
      .map(id=>getConstructionOption(regionId,id)),
    cities:citiesByRegion.get(regionId).map(city=>({
      id:city.id,
      name:city.city,
      population:city.population,
      treasury:treasury.accounts.get(city.id).balance,
      coastal:city.coastal,
      selected:city.id===selectedCityId,
      buildings:{...cityBuildings.get(city.id)},
      options:['commercial','bank','hospital','airport',...(city.coastal?['port']:[])]
        .map(id=>getConstructionOption(regionId,id,city.id))
    })),
    projects:getRegionConstructionProjects(regionId)
      .map((project,index)=>({
        buildingId:project.buildingId,
        cityId:project.cityId,
        name:CONSTRUCTION_TYPES[project.buildingId].name,
        location:project.cityId?cityById.get(project.cityId).city:R[regionId].name,
        remainingDays:project.remainingDays,
        totalDays:project.totalDays,
        queuePosition:index+1
      }))
  };
}
function reportConstructionResult(success,message){
  console[success?'info':'error'](message);
  controlPanel.contentWindow.postMessage({type:'construction-result',success,message},'*');
  if(!success&&pendingConstructionPlacement)$('construction-placement-message').textContent=message;
}
function startConstruction(regionId,buildingId,cityId,position=null){
  const definition=CONSTRUCTION_TYPES[buildingId];
  if(!definition||!regions.has(regionId)||regionId!==sel||owner[regionId]!==me){
    reportConstructionResult(false,'Construction is only available in your selected territory.');
    return;
  }
  const city=cityId?cityById.get(cityId):null;
  if(definition.scope==='city'&&(!city||city.regionId!==regionId)){
    reportConstructionResult(false,'Select a valid city for this construction.');
    return;
  }
  if(definition.scope==='state'&&cityId){
    reportConstructionResult(false,'This construction must be placed in a state.');
    return;
  }
  if(buildingId==='port'&&!city.coastal){
    reportConstructionResult(false,'Ports can only be built in coastal cities.');
    return;
  }

  const buildings=definition.scope==='state'
    ?regionBuildings.get(regionId)
    :cityBuildings.get(cityId);
  const queued=constructionQueue.filter(project=>project.regionId===regionId
    &&project.buildingId===buildingId&&project.cityId===(city?city.id:null)).length;
  const level=buildings[buildingId]||0;
  if(level+queued>=definition.maxLevel){
    reportConstructionResult(false,`${definition.name} has reached its maximum level.`);
    return;
  }
  const cost=definition.cost*(level+queued+1);
  if(treasury.total(me)<cost){
    reportConstructionResult(false,`Not enough money. ${definition.name} costs €${window.ECONOMY.formatMoney(cost)}.`);
    return false;
  }
  const key=constructionMarkerKey(regionId,buildingId,cityId);
  if(!constructionPositions.has(key)&&!position){
    if(pendingConstructionPlacement){
      reportConstructionResult(false,'Finish or cancel the current placement first.');
      return false;
    }
    beginConstructionPlacement({mode:'build',regionId,buildingId,cityId});
    reportConstructionResult(true,`Choose a location for ${definition.name} in ${R[regionId].name}.`);
    return false;
  }
  if(!treasury.spend(me,cost)){
    reportConstructionResult(false,`Not enough money. ${definition.name} costs €${window.ECONOMY.formatMoney(cost)}.`);
    return;
  }

  if(position)constructionPositions.set(key,position);
  const waiting=getRegionConstructionProjects(regionId).length>0;
  constructionQueue.push({
    id:nextConstructionId++,
    regionId,
    buildingId,
    cityId:city?city.id:null,
    cost,
    remainingDays:definition.days,
    totalDays:definition.days
  });
  syncConstructionMarker(regionId,buildingId,cityId);
  reportConstructionResult(true,waiting
    ?`${definition.name} added to the construction queue (${definition.days} days).`
    :`${definition.name} construction started (${definition.days} days).`);
  postEconomyState();
  postControlState();
  return true;
}
function advanceConstruction(){
  const activeByRegion=new Map();
  constructionQueue.forEach(project=>{
    if(!activeByRegion.has(project.regionId))activeByRegion.set(project.regionId,project);
  });
  for(const project of activeByRegion.values()){
    project.remainingDays-=1;
    if(project.remainingDays>0){
      syncConstructionMarker(project.regionId,project.buildingId,project.cityId);
      continue;
    }
    const buildings=project.cityId
      ?cityBuildings.get(project.cityId)
      :regionBuildings.get(project.regionId);
    buildings[project.buildingId]+=1;
    const key=constructionMarkerKey(project.regionId,project.buildingId,project.cityId);
    if(!constructionPurchases.has(key))constructionPurchases.set(key,[]);
    constructionPurchases.get(key).push({id:project.id,cost:project.cost});
    constructionPurchases.get(key).sort((a,b)=>a.id-b.id);
    constructionQueue.splice(constructionQueue.indexOf(project),1);
    syncConstructionMarker(project.regionId,project.buildingId,project.cityId);
    const next=getRegionConstructionProjects(project.regionId)[0];
    if(next)syncConstructionMarker(next.regionId,next.buildingId,next.cityId);
    if(activeConstruction&&activeConstruction.regionId===project.regionId
      &&activeConstruction.buildingId===project.buildingId&&activeConstruction.cityId===project.cityId){
      $('construction-notice').textContent=`${CONSTRUCTION_TYPES[project.buildingId].name} upgrade completed.`;
    }
    reportConstructionResult(true,`${CONSTRUCTION_TYPES[project.buildingId].name} completed.`);
  }
}
function resetConstruction(){
  regionBuildings.forEach(buildings=>{
    Object.keys(buildings).forEach(id=>{ buildings[id]=0; });
  });
  cityBuildings.forEach(buildings=>{
    Object.keys(buildings).forEach(id=>{ buildings[id]=0; });
  });
  constructionQueue.length=0;
  nextConstructionId=1;
  cancelConstructionPlacement();
  constructionPositions.clear();
  constructionPurchases.clear();
  constructionIncome.clear();
  constructionMarkers.forEach(marker=>marker.remove());
  constructionMarkers.clear();
  closeConstructionInterface();
}
initializeTroopGarrisons();
const nationGui=$('nation-gui');
const controlPanel=$('control-panel');

function postEconomyState(){
  postTimeState();
  postLawsState();
  updateConstructionInterface();
}

function updateNationFlag(){
  nationGui.contentWindow.postMessage({
    type:'controlled-nation',
    flagTag:me==='ru'&&sovietUnionFormed?SOVIET_UNION.flagTag
      :me==='de'&&germanReichFormed?GERMAN_REICH.flagTag
      :me==='cz'&&czechoslovakiaFormed?CZECHOSLOVAKIA.flagTag
      :me===yugoslaviaPlayerId&&yugoslaviaFormed?YUGOSLAVIA.flagTag
      :me===nordicUnionPlayerId&&nordicUnionFormed?NORDIC.flagTag:N[me].flagTag||me,
    name:nationName(me)
  },'*');
  postTimeState();
}
nationGui.addEventListener('load',updateNationFlag);
lawsFrame.addEventListener('load',postLawsState);

function postTimeState(){
  if(!timeGui.contentWindow)return;
  const nation=N[me];
  const {income,upkeep,netIncome}=calculateMonthlyEconomy();
  const moneyBalance=treasury.total(me);
  if(!Number.isFinite(nation.population)||!Number.isFinite(nation.populationChangePercent)
    ||!Number.isSafeInteger(moneyBalance)||moneyBalance<0){
    throw new Error(`Population or treasury data is unavailable for controlled nation "${me}".`);
  }
  timeGui.contentWindow.postMessage({
    type:'time-state',
    ...GameTime.state,
    money:moneyBalance,
    income,upkeep,netIncome,
    population:nation.population,
    populationChangePercent:nation.populationChangePercent
  },'*');
}
timeGui.addEventListener('load',postTimeState);
window.addEventListener('message',event=>{
  if(event.source!==timeGui.contentWindow||!event.data||event.data.type!=='time-control')return;
  const {action,speed}=event.data;
  if(action==='toggle')GameTime.toggle();
  else if(action==='speed')GameTime.setSpeed(speed);
  postTimeState();
});
window.addEventListener('message',event=>{
  if(event.source===nationGui.contentWindow&&event.data&&event.data.type==='open-laws'){
    openLaws();
    return;
  }
  if(event.source!==lawsFrame.contentWindow||!event.data||event.data.type!=='laws-action')return;
  if(event.data.action!=='set-law'){
    console.error(`Laws screen requested unknown action "${event.data.action}".`);
    return;
  }
  const value=Number(event.data.value);
  if(event.data.category==='conscription'){
    if(!CONSCRIPTION_LEVELS.has(value)){
      console.error(`Laws screen requested invalid conscription level "${event.data.value}".`);
      return;
    }
    if(laws.conscription!==value)manpowerSpent=0;
    laws.conscription=value;
  }else if(event.data.category==='taxation'){
    if(!TAXATION_REVENUE_PER_100K.has(value)){
      console.error(`Laws screen requested invalid taxation level "${event.data.value}".`);
      return;
    }
    laws.taxation=value;
  }else{
    console.error(`Laws screen requested unknown category "${event.data.category}".`);
    return;
  }
  postLawsState();
  postTimeState();
  updateConstructionInterface();
});
GameTime.onDay(date=>{
  const hasConstruction=constructionQueue.length>0;
  const isMonthlyIncomeDay=date.getUTCDate()===1;
  advanceConstruction();
  if(window.POPULATION_DATA&&typeof window.POPULATION_DATA.updateDaily==='function'){
    window.POPULATION_DATA.updateDaily(date,owner,getFarmGrowthBonuses(),getHospitalDeathReductions());
  }
  if(isMonthlyIncomeDay){
    nationIds.forEach(nationId=>{
      const {credits,upkeep,constructionCredits}=calculateMonthlyEconomy(nationId,true);
      treasury.credit(credits);
      constructionCredits.forEach((amount,key)=>{
        const total=(constructionIncome.get(key)||0)+amount;
        if(!Number.isSafeInteger(total))throw new Error(`Construction income exceeds the safe integer limit: ${key}`);
        constructionIncome.set(key,total);
      });
      treasury.spend(nationId,Math.min(upkeep,treasury.total(nationId)));
    });
  }
  postEconomyState();
  if(hasConstruction||isMonthlyIncomeDay)postControlState();
});
GameTime.onDay(processTroopMovements);
GameTime.onDay(processEntrenchment);
GameTime.onDay(processWarGoalJustifications);
setInterval(()=>{if(GameTime.tick(!!activeSuperEvent))postTimeState();},100);

function playSuperEventMusic(){
  const event=activeSuperEvent;
  if(!event)return;
  const attempt=++superEventMusicAttempt;
  const isCurrentAttempt=()=>activeSuperEvent===event&&superEventMusicAttempt===attempt;
  const startSeconds=event.musicStartSeconds===undefined?0:event.musicStartSeconds;
  if(!Number.isFinite(startSeconds)||startSeconds<0){
    console.error('Super-event music has an invalid start time.');
    superEventMusicStatus.textContent='Event music has an invalid start time.';
    return;
  }
  const startLabel=`${Math.floor(startSeconds/60)}:${String(Math.floor(startSeconds%60)).padStart(2,'0')}`;
  superEventMusicButton.hidden=true;
  const beginPlayback=()=>{
    if(!isCurrentAttempt())return;
    const playback=superEventAudio.play();
    if(!playback||typeof playback.then!=='function'){
      superEventMusicButton.hidden=false;
      superEventMusicStatus.textContent=`Select Start music to play the soundtrack from ${startLabel}.`;
      return;
    }
    playback.then(()=>{
      if(!isCurrentAttempt())return;
      superEventMusicStatus.textContent=`Event music is playing from ${startLabel}.`;
    }).catch(error=>{
      console.warn('Super-event music could not start automatically.',error);
      if(!isCurrentAttempt())return;
      if(superEventAudio.error){
        superEventMusicStatus.textContent=`Music unavailable. Add src/${event.musicSrc}.`;
        return;
      }
      superEventMusicButton.hidden=false;
      superEventMusicButton.textContent='Start music';
      superEventMusicStatus.textContent=`Your browser blocked automatic playback. Select Start music to play from ${startLabel}.`;
    });
  };
  const seekAndPlay=()=>{
    if(!isCurrentAttempt()||superEventAudio.error)return;
    if(Number.isFinite(superEventAudio.duration)&&superEventAudio.duration<=startSeconds){
      console.error(`Super-event music is too short to start at ${startLabel}.`);
      superEventMusicStatus.textContent=`The anthem is too short to start at ${startLabel}.`;
      return;
    }
    if(Math.abs(superEventAudio.currentTime-startSeconds)>=0.05){
      try{
        superEventAudio.currentTime=startSeconds;
      }catch(error){
        console.error(`Could not seek super-event music to ${startLabel}.`,error);
        superEventMusicStatus.textContent=`Could not seek the anthem to ${startLabel}.`;
        return;
      }
    }
    beginPlayback();
  };
  if(superEventAudio.readyState>=1)seekAndPlay();
  else superEventAudio.addEventListener('loadedmetadata',seekAndPlay,{once:true});
}

function closeSuperEvent(){
  superEventMusicAttempt++;
  activeSuperEvent=null;
  superEventOverlay.hidden=true;
  superEventVideo.pause();
  superEventVideoSource.removeAttribute('src');
  superEventVideo.load();
  superEventAudio.pause();
  superEventAudio.removeAttribute('src');
  superEventAudio.load();
}

function showSuperEvent(event){
  if(!event||['title','subtitle','story','videoSrc','musicSrc'].some(key=>typeof event[key]!=='string'||!event[key].trim())){
    console.error('Cannot show the event because its content or media paths are invalid.');
    return;
  }
  activeSuperEvent=event;
  superEventTitle.textContent=event.title;
  superEventSubtitle.textContent=event.subtitle;
  superEventStory.textContent=event.story;
  superEventVideo.hidden=false;
  superEventVideo.muted=true;
  superEventVideo.defaultMuted=true;
  superEventVideo.volume=0;
  superEventVideoPlaceholder.hidden=true;
  superEventVideoPath.textContent=`Add src/${event.videoSrc} to enable the event video.`;
  superEventMusicButton.hidden=true;
  superEventMusicButton.disabled=false;
  superEventMusicButton.textContent='Start music';
  const startSeconds=event.musicStartSeconds===undefined?0:event.musicStartSeconds;
  const startLabel=`${Math.floor(startSeconds/60)}:${String(Math.floor(startSeconds%60)).padStart(2,'0')}`;
  superEventMusicStatus.textContent=`Starting event music at ${startLabel}...`;
  superEventAudio.autoplay=false;
  superEventAudio.muted=false;
  superEventAudio.volume=1;
  superEventVideo.onerror=()=>{
    if(!activeSuperEvent)return;
    superEventVideo.hidden=true;
    superEventVideoPlaceholder.hidden=false;
  };
  superEventAudio.onerror=()=>{
    if(!activeSuperEvent)return;
    superEventMusicButton.disabled=true;
    superEventMusicStatus.textContent=`Music unavailable. Add src/${activeSuperEvent.musicSrc}.`;
  };
  superEventOverlay.hidden=false;
  superEventVideoSource.src=event.videoSrc;
  superEventAudio.src=event.musicSrc;
  superEventVideo.load();
  superEventAudio.load();
  const videoPlayback=superEventVideo.play();
  if(videoPlayback&&typeof videoPlayback.catch==='function'){
    videoPlayback.catch(error=>console.warn('Super-event video autoplay could not start.',error));
  }
  playSuperEventMusic();
  $('super-event-continue').focus();
}

$('super-event-continue').addEventListener('click',closeSuperEvent);
superEventMusicButton.addEventListener('click',()=>{
  playSuperEventMusic();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!superEventOverlay.hidden)closeSuperEvent();
  else if(event.key==='Escape'&&!troopInterfaceOverlay.hidden)closeTroopInterface();
  else if(event.key==='Escape'&&!lawsOverlay.hidden)closeLaws();
});

let activeWarWidgetNation=null;
function updateWarWidget(){
  const activeWar=activeWars.size?[...activeWars.keys()][0]:null;
  activeWarWidgetNation=activeWar;
  if(!activeWar){
    warWidget.hidden=true;
    peaceOptions.hidden=true;
    warSurrenderProgress.value=0;
    return;
  }
  const progress=calculateSurrenderProgress(activeWar);
  warWidget.hidden=false;
  warSurrenderProgress.value=progress;
  warEnemyButton.title=`${nationName(activeWar)} surrender progress: ${progress}%`;
  warEnemyFlag.alt=`${nationName(activeWar)} flag`;
  warEnemyFlag.onerror=()=>{
    warEnemyFlag.hidden=true;
  };
  const flagTag=N[activeWar]?.flagTag||activeWar;
  if(!/^[a-z0-9_]+$/i.test(flagTag)){
    warEnemyFlag.hidden=true;
  }else{
    warEnemyFlag.hidden=false;
    warEnemyFlag.src=`../flags/${flagTag}_flag.jpg`;
  }
  whitePeace.disabled=false;
  forceDemands.disabled=progress<80;
}
warEnemyButton.addEventListener('click',()=>{
  peaceOptions.hidden=!peaceOptions.hidden;
});
whitePeace.addEventListener('click',()=>{
  if(!activeWarWidgetNation)return;
  const enemyId=activeWarWidgetNation;
  activeWars.delete(enemyId);
  justifiedWarGoals.delete(enemyId);
  warGoalJustifications.delete(enemyId);
  peaceOptions.hidden=true;
  render({regionIds:[],updateBorders:false,updateLabels:false});
});
forceDemands.addEventListener('click',()=>{
  if(!activeWarWidgetNation)return;
  const progress=calculateSurrenderProgress(activeWarWidgetNation);
  if(progress<80){
    console.error('Force demands requires at least 80% enemy surrender progress.');
    return;
  }
  const enemyId=activeWarWidgetNation;
  const war=activeWars.get(enemyId);
  const goal=war?.goal||getWarGoal(enemyId);
  const claimedRegions=goal
    ?(goal.annexFully?[...regionIdsByOwner.get(enemyId)]:[...goal.regionIds])
    :[];
  claimedRegions.forEach(regionId=>setRegionOwner(regionId,me));
  window.POPULATION_DATA.updateControlledPopulations(owner);
  activeWars.delete(enemyId);
  justifiedWarGoals.delete(enemyId);
  warGoalJustifications.delete(enemyId);
  peaceOptions.hidden=true;
  render({regionIds:claimedRegions,updateBorders:true,updateLabels:true});
});

function postControlState(){
  const selectedNeighbors=sel?[...neighborsByRegion.get(sel)]:[];
  const sovietCoreProgress=me==='ru'?getSovietCoreProgress():[];
  const germanCoreProgress=me==='de'?getGermanReichCoreProgress():[];
  const selectedOwner=sel?owner[sel]:null;
  const warGoal=selectedOwner&&selectedOwner!==me?getWarGoal(selectedOwner):null;
  const justification=selectedOwner&&selectedOwner!==me?warGoalJustifications.get(selectedOwner)||null:null;
  const enemyTreasury=selectedOwner&&selectedOwner!==me?treasury.total(selectedOwner):0;
  const selected=sel?{
    id:sel,
    name:R[sel].name,
    cityId:selectedCityId,
    coreName:nationName(R[sel].core),
    ownerId:owner[sel],
    ownerName:nationName(owner[sel]),
    recruitmentCost:owner[sel]===me?getInfantryRecruitmentCost(sel):null,
    availableManpower:owner[sel]===me?getAvailableManpower():0,
    canAnnex:owner[sel]!==me&&hasAdjacentTerritory(sel,me),
    canAnnexNation:owner[sel]!==me,
    annexNationRegionCount:regionIdsByOwner.get(owner[sel]).size,
    enemyRegions:owner[sel]!==me?getEnemyRegions(owner[sel]):[],
    enemyTreasury,
    atWar:isAtWarWith(owner[sel]),
    warGoal:warGoal?{regionIds:[...warGoal.regionIds],annexFully:warGoal.annexFully}:null,
    justification:justification?{
      elapsedDays:justification.elapsedDays,
      remainingDays:justification.remainingDays,
      totalDays:justification.totalDays,
      complete:justification.complete
    }:null,
    troops:troopsByRegion.get(sel),
    movingTroopId:troopMoveSelection&&troopMoveSelection.fromRegionId===sel?troopMoveSelection.unitId:null,
    moveTargets:owner[sel]===me
      ?[...getOwnedMoveTargets(sel),...getWarMoveTargets(sel)].map(id=>({id,name:R[id].name,enemy:owner[id]!==me}))
      :[],
    neighbors:selectedNeighbors.map(id=>({
      id,
      name:R[id].name+(home(id)!==home(sel)?` (${nationName(home(id))})`:'' ),
      ownerName:nationName(owner[id]),
      color:col(id)
    })),
    construction:getConstructionData(sel)
  }:null;
  controlPanel.contentWindow.postMessage({
    type:'control-state',
    playerId:me,
    playerName:nationName(me),
    moneyBalance:treasury.total(me),
    heldCount:regionIdsByOwner.get(me).size,
    totalRegions:ids.length,
    military:{
      totalUnits:[...troopsByRegion.entries()].reduce((total,[regionId,troops])=>{
        if(owner[regionId]!==me)return total;
        return total+troops.reduce((sum,troop)=>sum+getTroopCount(troop),0);
      },0),
      selectedUnits:[...selectedTroopIds].reduce((total,troopId)=>{
        const located=findTroopRegion(troopId);
        if(!located||owner[located.regionId]!==me)return total;
        return total+getTroopCount(located.troop);
      },0)
    },
    sovietUnionFormed,
    canReformSovietUnion:canReformSovietUnion(),
    sovietCoreProgress,
    germanReichFormed,
    canReformGermanReich:canReformGermanReich(),
    germanCoreProgress,
    czechoslovakiaFormed,
    canReformCzechoslovakia:canReformCzechoslovakia(),
    czechCoreProgress:getCzechoslovakiaCoreProgress(),
    yugoslaviaFormed,
    canReformYugoslavia:canReformYugoslavia(),
    yugoslavCoreProgress:getYugoslaviaCoreProgress(me),
    nordicUnionFormed,
    canFormNordicUnion:canFormNordicUnion(),
    nordicCoreProgress:getNordicCoreProgress(me),
    warJustifications:[...warGoalJustifications.entries()].map(([nationId,justification])=>({
      nationId,
      nationName:nationName(nationId),
      elapsedDays:justification.elapsedDays,
      remainingDays:justification.remainingDays,
      totalDays:justification.totalDays,
      complete:justification.complete
    })),
    selected
  },'*');
}
controlPanel.addEventListener('load',postControlState);
window.addEventListener('message',event=>{
  if(event.source===troopInterfaceFrame.contentWindow&&event.data&&event.data.type==='troop-interface-action'){
    const {action,regionId,unitId}=event.data;
    if(regionId!==activeTroopRegion||!regions.has(regionId)||owner[regionId]!==me){
      console.error('Troop interface requested an action for a state the player does not control.');
      return;
    }
    const troops=troopsByRegion.get(regionId);
    if(action==='divide-unit'){
      const troop=troops.find(unit=>unit.id===unitId);
      if(!troop||troop.movement||(troop.count||1)<2){
        console.error('Troop interface requested a division that cannot be performed.');
        return;
      }
      const count=troop.count||1;
      const definition=GROUND_UNITS[troop.type];
      if(!definition)return;
      const healthPerUnit=Math.max(0,getTroopHealth(troop)/count);
      const remainingCount=count-1;
      troop.count=count-1;
      troop.health=remainingCount*healthPerUnit;
      troop.maxHealth=definition.maxHealth*remainingCount;
      const divided=createTroop(troop.type,1);
      divided.health=healthPerUnit;
      divided.maxHealth=definition.maxHealth;
      troops.push(divided);
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='set-frontline'){
      const adjacentEnemy=[...neighborsByRegion.get(regionId)]
        .map(id=>owner[id])
        .find(ownerId=>ownerId!==me)||null;
      const enemyId=adjacentEnemy;
      if(!enemyId){
        console.error('Frontline requires an active war.');
        return;
      }
      const borderRegions=[...regionIdsByOwner.get(me)].filter(friendlyId=>{
        return [...neighborsByRegion.get(friendlyId)].some(enemyRegionId=>owner[enemyRegionId]===enemyId);
      });
      if(!borderRegions.length){
        console.error('No reachable frontline border exists for this enemy nation.');
        return;
      }
      const sourceEntries=selectedTroopIds.size
        ?[...selectedTroopIds].map(troopId=>findTroopRegion(troopId)).filter(entry=>entry&&owner[entry.regionId]===me)
        :[...troopsByRegion.entries()].flatMap(([sourceRegionId,sourceTroops])=>{
          if(owner[sourceRegionId]!==me)return[];
          return sourceTroops.map(troop=>({regionId:sourceRegionId,troops:sourceTroops,troop}));
        });
      const unitsByBorderRegion=new Map(borderRegions.map(id=>[id,[]]));
      let borderIndex=0;
      sourceEntries.forEach(({troop})=>{
        const count=getTroopCount(troop);
        for(let unitIndex=0;unitIndex<count;unitIndex++){
          const destinationId=borderRegions[borderIndex%borderRegions.length];
          unitsByBorderRegion.get(destinationId).push({
            type:troop.type,
            health:Math.max(0,getTroopHealth(troop)/count)
          });
          borderIndex++;
        }
      });
      sourceEntries.forEach(({regionId:sourceRegionId,troop})=>{
        const sourceTroops=troopsByRegion.get(sourceRegionId);
        cancelTroopMovement(troop);
        const troopIndex=sourceTroops.indexOf(troop);
        if(troopIndex>=0)sourceTroops.splice(troopIndex,1);
      });
      borderRegions.forEach(targetId=>{
        const units=unitsByBorderRegion.get(targetId);
        const byType=new Map();
        units.forEach(unit=>{
          if(!byType.has(unit.type))byType.set(unit.type,{count:0,health:0});
          const group=byType.get(unit.type);
          group.count++;
          group.health+=unit.health;
        });
        byType.forEach((group,type)=>{
          const split=createTroop(type,group.count);
          split.health=Math.max(0,group.health);
          split.maxHealth=GROUND_UNITS[type].maxHealth*group.count;
          troopsByRegion.get(targetId).push(split);
          frontlineAssignments.set(split.id,enemyId);
        });
      });
      frontlineEnabledEnemyId=enemyId;
      autoAdvanceEnabled=false;
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='auto-advance'){
      if(!frontlineEnabledEnemyId){
        console.error('Auto Advance requires a frontline.');
        return;
      }
      autoAdvanceEnabled=true;
      let started=0;
      frontlineAssignments.forEach((enemyId,troopId)=>{
        if(enemyId!==frontlineEnabledEnemyId)return;
        const located=findTroopRegion(troopId);
        if(!located||located.regionId===undefined)return;
        if(startTroopAdvanceAgainst(located.troop,located.regionId,enemyId))started++;
      });
      render({regionIds:[],updateBorders:false,updateLabels:false});
      if(started===0)console.error('No frontline troops can advance against adjacent enemy states.');
      return;
    }
    const troop=troops.find(unit=>unit.id===unitId);
    if(!troop){
      console.error('Troop interface requested an action for a unit not stationed in this state.');
      return;
    }
    if(action==='disband-unit'){
      troops.splice(troops.indexOf(troop),1);
      if(!troops.length)closeTroopInterface();
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='cancel-troop-movement'){
      if(!cancelTroopMovement(troop)){
        console.error('Troop interface requested cancellation for a troop that is not moving.');
        return;
      }
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='merge-units'){
      const sameType=troops.filter(unit=>unit.type===troop.type);
      if(sameType.length<2){
        console.error('Troop interface requested a merge without another matching unit.');
        return;
      }
      troop.count=sameType.reduce((total,unit)=>total+(unit.count||1),0);
      troop.health=sameType.reduce((total,unit)=>total+getTroopHealth(unit),0);
      troop.maxHealth=sameType.reduce((total,unit)=>total+getTroopMaxHealth(unit),0);
      const mergedUnits=new Set(sameType.filter(unit=>unit!==troop));
      for(let index=troops.length-1;index>=0;index--){
        if(mergedUnits.has(troops[index]))troops.splice(index,1);
      }
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='begin-troop-move'){
      if(troop.movement){
        console.error('Troop interface requested a move while the troop is already marching.');
        return;
      }
      if(getOwnedMoveTargets(regionId).length===0&&getWarMoveTargets(regionId).length===0){
        console.error('Troop interface requested a move with no reachable owned state.');
        return;
      }
      troopMoveSelection=null;
      select(regionId);
      troopMoveSelection={unitId:troop.id,fromRegionId:regionId};
      closeTroopInterface();
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else{
      console.error(`Troop interface requested unknown action "${action}".`);
    }
    return;
  }
  if(event.source!==controlPanel.contentWindow||!event.data)return;
  if(event.data.type==='control-ready'){
    postControlState();
    return;
  }
  if(event.data.type!=='control-action')return;
  const {action,id}=event.data;
  if(action==='select'){
    if(typeof id!=='string'||!regions.has(id)){
      console.error('Control panel requested an unknown region.');
      return;
    }
    select(id);
  }else if(action==='select-all-units'){
    selectedTroopIds.clear();
    troopsByRegion.forEach((troops,regionId)=>{
      if(owner[regionId]!==me)return;
      troops.forEach(troop=>selectedTroopIds.add(troop.id));
    });
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='merge-selected-units'){
    const selected=[...selectedTroopIds].map(troopId=>findTroopRegion(troopId)).filter(Boolean);
    let merged=0;
    const groups=new Map();
    selected.forEach(entry=>{
      if(!groups.has(entry.troop.type))groups.set(entry.troop.type,[]);
      groups.get(entry.troop.type).push(entry);
    });
    groups.forEach(entries=>{
      if(entries.length<2)return;
      const primary=entries[0];
      const totalCount=entries.reduce((sum,entry)=>sum+getTroopCount(entry.troop),0);
      const totalHealth=entries.reduce((sum,entry)=>sum+getTroopHealth(entry.troop),0);
      const definition=GROUND_UNITS[primary.troop.type];
      if(!definition)return;
      entries.forEach(entry=>cancelTroopMovement(entry.troop));
      if(!troopsByRegion.get(primary.regionId).includes(primary.troop)){
        troopsByRegion.get(primary.regionId).push(primary.troop);
      }
      primary.troop.count=totalCount;
      primary.troop.health=totalHealth;
      primary.troop.maxHealth=definition.maxHealth*totalCount;
      entries.slice(1).forEach(entry=>{
        const index=entry.troops.indexOf(entry.troop);
        if(index>=0)entry.troops.splice(index,1);
        selectedTroopIds.delete(entry.troop.id);
      });
      merged++;
    });
    if(!merged)console.error('No selected matching troops could be merged.');
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='move-selected-units'){
    if(selectedTroopIds.size===0){
      console.error('Move selected units requires at least one selected unit.');
      return;
    }
    const firstId=[...selectedTroopIds].map(troopId=>findTroopRegion(troopId)).find(Boolean);
    if(!firstId){
      console.error('Selected units are no longer available.');
      return;
    }
    troopMoveSelection=null;
    select(firstId.regionId);
    troopMoveSelection={unitId:firstId.troop.id,fromRegionId:firstId.regionId,selectedIds:[...selectedTroopIds]};
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='select-city'){
    const city=cityById.get(event.data.cityId);
    if(!sel||owner[sel]!==me||!city||city.regionId!==sel){
      console.error('Control panel requested an invalid city selection.');
      return;
    }
    select(sel,city.id);
  }else if(action==='start-construction'){
    startConstruction(sel,event.data.buildingId,event.data.cityId||null);
  }else if(action==='justify-war-goal'){
    if(!sel||owner[sel]===me||typeof id!=='string'||owner[sel]!==id
      ||!Array.isArray(event.data.regionIds)){
      console.error('Control panel requested an invalid war-goal justification.');
      return;
    }
    const regionIds=new Set(event.data.regionIds.filter(regionId=>owner[regionId]===id));
    if(!regionIds.size){
      console.error('Control panel requested an empty war goal.');
      return;
    }
    justifiedWarGoals.set(id,{
      regionIds,
      annexFully:Boolean(event.data.annexFully)
    });
    warGoalJustifications.set(id,{
      regionIds,
      annexFully:Boolean(event.data.annexFully),
      totalDays:90,
      elapsedDays:0,
      remainingDays:90,
      complete:false
    });
    justifiedWarGoals.delete(id);
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='declare-war'){
    if(!sel||owner[sel]===me||typeof id!=='string'||owner[sel]!==id
      ||!justifiedWarGoals.has(id)){
      console.error('Control panel requested an invalid war declaration.');
      return;
    }
    activeWars.set(id,{
      opponentId:id,
      goal:justifiedWarGoals.get(id)
    });
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='annex'){
    if(!sel||owner[sel]===me||!hasAdjacentTerritory(sel,me)){
      console.error('Control panel requested an invalid annexation.');
      return;
    }
    setRegionOwner(sel,me);
    updateControlledPopulations();
    postEconomyState();
    render({regionIds:[sel]});
  }else if(action==='annex-nation'){
    if(!sel||owner[sel]===me){
      console.error('Control panel requested an invalid nation annexation.');
      return;
    }
    const formerOwner=owner[sel];
    const annexedRegions=[...regionIdsByOwner.get(formerOwner)];
    annexedRegions.forEach(id=>setRegionOwner(id,me));
    updateControlledPopulations();
    postEconomyState();
    render({regionIds:annexedRegions});
  }else if(action==='recruit-unit'){
    const unit=GROUND_UNITS[event.data.unitId];
    if(!sel||id!==sel||owner[sel]!==me||!unit){
      console.error('Control panel requested an invalid troop recruitment.');
      return;
    }
    if(!Number.isFinite(unit.money)||unit.money<0){
      console.error(`Troop "${event.data.unitId}" has an invalid recruitment cost.`);
      return;
    }
    const recruitmentCost=event.data.unitId==='infantry'
      ?getInfantryRecruitmentCost(sel,unit.money):unit.money;
    if(treasury.total(me)<recruitmentCost){
      controlPanel.contentWindow.postMessage({
        type:'recruitment-result',
        success:false,
        reason:'insufficient-funds',
        cost:recruitmentCost,
        balance:treasury.total(me),
        unitId:event.data.unitId
      },'*');
      return;
    }
    const manpowerCost=Math.max(0,Math.floor(unit.manpower||0));
    if(getAvailableManpower()<manpowerCost){
      controlPanel.contentWindow.postMessage({
        type:'recruitment-result',
        success:false,
        reason:'insufficient-manpower',
        cost:recruitmentCost,
        balance:treasury.total(me),
        manpower: getAvailableManpower(),
        manpowerCost,
        unitId:event.data.unitId
      },'*');
      return;
    }
    treasury.spend(me,recruitmentCost);
    troopsByRegion.get(sel).push(createTroop(event.data.unitId));
    render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({
      type:'recruitment-result',
      success:true,
      cost:recruitmentCost,
      balance:treasury.total(me),
      unitId:event.data.unitId
    },'*');
  }else if(action==='begin-troop-move'){
    const troop=sel&&troopsByRegion.get(sel).find(unit=>unit.id===event.data.unitId);
    if(!sel||id!==sel||owner[sel]!==me||!troop){
      console.error('Control panel requested an invalid troop move.');
      return;
    }
    if(troop.movement){
      console.error('Control panel requested a move while the troop is already marching.');
      return;
    }
    troopMoveSelection={unitId:troop.id,fromRegionId:sel};
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='cancel-troop-move'){
    if(!troopMoveSelection||id!==troopMoveSelection.fromRegionId||event.data.unitId!==troopMoveSelection.unitId){
      console.error('Control panel requested an invalid troop-move cancellation.');
      return;
    }
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='cancel-troop-movement'){
    const troop=sel&&troopsByRegion.get(sel).find(unit=>unit.id===event.data.unitId);
    if(!troop||!cancelTroopMovement(troop)){
      console.error('Control panel requested an invalid troop-movement cancellation.');
      return;
    }
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='reset'){
    resetGame();
  }else if(action==='reform-soviet-union'){
    if(!canReformSovietUnion()){
      console.error('Control panel requested an invalid Soviet Union reform.');
      return;
    }
    sovietUnionFormed=true;
    labelRecords.forEach(record=>{record.label.textContent=record.id==='ba'?'Bosnia':nationName(record.id)});
    updateNationFlag();
    render({regionIds:[...regionIdsByOwner.get('ru')]});
    showSuperEvent(window.RU_SUPER_EVENT);
  }else if(action==='reform-german-reich'){
    if(!canReformGermanReich()){
      console.error('Control panel requested an invalid German Reich reform.');
      return;
    }
    germanReichFormed=true;
    labelRecords.forEach(record=>{record.label.textContent=record.id==='ba'?'Bosnia':nationName(record.id)});
    updateNationFlag();
    render({regionIds:[...regionIdsByOwner.get('de')]});
    showSuperEvent(window.GERMAN_REICH_EVENT);
  }else if(action==='reform-czechoslovakia'){
    if(!canReformCzechoslovakia()){
      console.error('Control panel requested an invalid Czechoslovakia reform.');
      return;
    }
    czechoslovakiaFormed=true;
    labelRecords.forEach(record=>{record.label.textContent=nationName(record.id)});
    updateNationFlag();
    render({regionIds:[...regionIdsByOwner.get('cz')]});
  }else if(action==='reform-yugoslavia'){
    if(!canReformYugoslavia()){
      console.error('Control panel requested an invalid Yugoslavia reform.');
      return;
    }
    yugoslaviaFormed=true;
    yugoslaviaPlayerId=me;
    labelRecords.forEach(record=>{record.label.textContent=nationName(record.id)});
    updateNationFlag();
    render({regionIds:[...regionIdsByOwner.get(me)]});
  }else if(action==='form-nordic-union'){
    if(!canFormNordicUnion()){
      console.error('Control panel requested an invalid Nordic Union formation.');
      return;
    }
    nordicUnionFormed=true;
    nordicUnionPlayerId=me;
    labelRecords.forEach(record=>{record.label.textContent=nationName(record.id)});
    updateNationFlag();
    render({regionIds:[...regionIdsByOwner.get(me)]});
  }else{
    console.error(`Unknown control panel action "${action}".`);
  }
});

// Label anchor point and area of every region are precomputed in country.js ("lp" and "area").
const regionGeometry=new Map(ids.map(id=>[id,{id,path:regions.get(id),point:{x:R[id].lp[0],y:R[id].lp[1]},area:R[id].area}]));
const labelRecords=[];
nationIds.forEach(id=>{
  const label=document.createElement('span');
  label.classList.add('map-label');
  label.dataset.id=id;
  label.textContent=id==='ba'?'Bosnia':nationName(id);
  labels.appendChild(label);
  labelRecords.push({id,label,area:0,point:null,baseFontSize:9});
});

const dirtyLabels=new Set(labelRecords.map(record=>record.id));
function updateLabelTerritories(){
  labelRecords.forEach(record=>{
    const {id,label}=record;
    if(!dirtyLabels.has(id))return;
    const parts=[...regionIdsByOwner.get(id)].map(regionId=>regionGeometry.get(regionId));
    if(!parts.length){
      record.area=0;record.point=null;record.baseFontSize=12;
      return;
    }
    const area=parts.reduce((sum,part)=>sum+part.area,0);
    const center=parts.reduce((sum,part)=>({x:sum.x+part.point.x*part.area/area,y:sum.y+part.point.y*part.area/area}),{x:0,y:0});
    const candidate=svg.createSVGPoint();
    candidate.x=center.x;candidate.y=center.y;
    const containing=parts.find(part=>part.path.isPointInFill(candidate));
    const nearest=containing||parts.reduce((best,part)=>
      Math.hypot(part.point.x-center.x,part.point.y-center.y)<Math.hypot(best.point.x-center.x,best.point.y-center.y)?part:best
    );
    const holdsOnlyOwn=parts.length===initialCount[id]&&parts.every(part=>initialOwner[part.id]===id);
    let point=containing?center:nearest.point;
    if(holdsOnlyOwn&&N[id].lp)point={x:N[id].lp[0],y:N[id].lp[1]};
    record.area=area;
    record.point=point;
    record.baseFontSize=Math.max(12,Math.min(46,15.5*Math.sqrt(area/42000)));
  });
  dirtyLabels.clear();
}

function layoutLabels(){
  const stage=svg.getBoundingClientRect(),placed=[];
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const zoomScale=2050/Math.max(vb.w,CITY_SHRINK_START_WIDTH);
  const labelZoomProgress=Math.max(0,Math.min(1,
    (CITY_SHRINK_START_WIDTH-vb.w)/(CITY_SHRINK_START_WIDTH-CITY_SHRINK_END_WIDTH)
  ));
  const easedLabelZoomProgress=labelZoomProgress*labelZoomProgress*(3-2*labelZoomProgress);
  const labelZoomFactor=1-COUNTRY_LABEL_CLOSE_ZOOM_SHRINK*easedLabelZoomProgress;
  labelRecords.slice().sort((a,b)=>b.area-a.area).forEach(({id,label,point,baseFontSize})=>{
    label.style.fontSize=`${Math.min(96,baseFontSize*zoomScale)*labelZoomFactor}px`;
    if(vb.w<=MIN_MAP_ZOOM_WIDTH||!point||(isMapPreview&&id!==me)){
      label.style.display='none';
      return;
    }
    const screen=svg.createSVGPoint();
    screen.x=point.x;screen.y=point.y;
    const position=screen.matrixTransform(matrix);
    label.style.display='block';
    label.style.left=`${position.x-stage.left}px`;
    label.style.top=`${position.y-stage.top}px`;
    const r=label.getBoundingClientRect();
    if(!r.width||r.right<stage.left||r.left>stage.right||r.bottom<stage.top||r.top>stage.bottom){
      label.style.display='none';
      return;
    }
    const bounds={left:r.left-2,right:r.right+2,top:r.top-1,bottom:r.bottom+1};
    if(placed.some(p=>bounds.left<p.right&&bounds.right>p.left&&bounds.top<p.bottom&&bounds.bottom>p.top)){
      label.style.display='none';
      return;
    }
    placed.push(bounds);
  });
}

function renderTroopMarkers(){
  troopLayer.replaceChildren();
  const markerGroups=new Map();
  troopsByRegion.forEach((troops,id)=>{
    const troopOwner=owner[id];
    troops.forEach(unit=>{
      if(troopOwner!==me&&!isAtWarWith(troopOwner)){
        return;
      }
      const renderRegionId=unit.movement
        ?(unit.movement.currentRegionId||id)
        :id;
      const groupKey=`${renderRegionId}|${id}|${unit.type}`;
      if(!markerGroups.has(groupKey)){
        markerGroups.set(groupKey,{
          renderRegionId,
          sourceRegionId:id,
          destinationRegionId:unit.movement?.destinationId||null,
          type:unit.type,
          count:0,
          health:0,
          maxHealth:0,
          ownerId:owner[id],
          marching:Boolean(unit.movement)
        });
      }
      const group=markerGroups.get(groupKey);
      group.count+=(unit.count||1);
      group.health+=getTroopHealth(unit);
      group.maxHealth+=getTroopMaxHealth(unit);
      group.marching=group.marching||Boolean(unit.movement);
      group.battling=group.battling||Boolean(unit.movement?.battling);
    });
  });
  markerGroups.forEach((group)=>{
    const {renderRegionId,sourceRegionId,destinationRegionId,type,count,marching}=group;
    if(!GROUND_UNITS[type]){
      console.error(`Cannot render unknown troop type "${type}".`);
      return;
    }
    const [x,y]=R[renderRegionId].lp;
    const sameRegionGroups=[...markerGroups.values()].filter(candidate=>candidate.renderRegionId===renderRegionId);
    const index=sameRegionGroups.indexOf(group);
    const offset=(index-(sameRegionGroups.length-1)/2)*19;
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('troop-marker');
    marker.classList.toggle('enemy',group.ownerId!==me);
    marker.classList.toggle('selected',group.ownerId===me&&[...selectedTroopIds].some(troopId=>{
      const located=findTroopRegion(troopId);
      return located&&located.regionId===sourceRegionId;
    }));
    marker.setAttribute('transform',`translate(${x+offset} ${y})`);
    marker.setAttribute('data-region',sourceRegionId);
    marker.dataset.renderRegion=renderRegionId;
    marker.dataset.offset=String(offset);
    marker.setAttribute('role','button');
    marker.setAttribute('tabindex','0');
    if(marching)marker.classList.add('marching');
    if(group.battling)marker.classList.add('battling');
    marker.setAttribute('aria-label',`Manage ${count} ${GROUND_UNITS[type].name}${count===1?'':' units'}${marching
      ?` marching from ${R[sourceRegionId].name} to ${R[destinationRegionId].name}`
      :` in ${R[sourceRegionId].name}`}`);
    const title=document.createElementNS(svgNamespace,'title');
    title.textContent=`${count} ${GROUND_UNITS[type].name}${count===1?'':' units'} ${marching?'marching from':'stationed in'} ${R[sourceRegionId].name}`;
    const hitArea=document.createElementNS(svgNamespace,'rect');
    hitArea.classList.add('troop-hit-area');
    hitArea.setAttribute('x','-13');
    hitArea.setAttribute('y','-13');
    hitArea.setAttribute('width','26');
    hitArea.setAttribute('height','26');
    const tile=document.createElementNS(svgNamespace,'rect');
    tile.classList.add('troop-tile');
    tile.setAttribute('x','-8.5');
    tile.setAttribute('y','-8.5');
    tile.setAttribute('width','17');
    tile.setAttribute('height','17');
    tile.setAttribute('rx','4');
    const image=document.createElementNS(svgNamespace,'image');
    image.setAttribute('x','-7');
    image.setAttribute('y','-7');
    image.setAttribute('width','14');
    image.setAttribute('height','14');
    image.setAttribute('href',getNationFlagPath(group.ownerId));
    image.setAttribute('preserveAspectRatio','xMidYMid meet');
    const healthTrack=document.createElementNS(svgNamespace,'rect');
    healthTrack.classList.add('troop-health-track');
    healthTrack.setAttribute('x','-8.5');
    healthTrack.setAttribute('y','-12.5');
    healthTrack.setAttribute('width','17');
    healthTrack.setAttribute('height','2.5');
    healthTrack.setAttribute('rx','1.25');
    const healthBar=document.createElementNS(svgNamespace,'rect');
    healthBar.classList.add('troop-health-bar');
    healthBar.setAttribute('x','-8.5');
    healthBar.setAttribute('y','-12.5');
    healthBar.setAttribute('width',String(17*Math.max(0,Math.min(1,group.health/group.maxHealth))));
    healthBar.setAttribute('height','2.5');
    healthBar.setAttribute('rx','1.25');
    marker.append(title,hitArea,healthTrack,healthBar,tile,image);
    if(count>1){
      const quantity=document.createElementNS(svgNamespace,'text');
      quantity.classList.add('troop-count');
      quantity.setAttribute('x','8');
      quantity.setAttribute('y','-5');
      quantity.textContent=String(count);
      marker.appendChild(quantity);
    }
    troopLayer.appendChild(marker);
  });
  updateTroopMarkerSizes();
}

function updateTroopMarkerSizes(){
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=Math.min(1,40/(17*Math.abs(matrix.a)));
  troopLayer.querySelectorAll('.troop-marker').forEach(marker=>{
    const [x,y]=R[marker.dataset.renderRegion].lp;
    const offset=Number(marker.dataset.offset)*scale;
    marker.setAttribute('transform',`translate(${x+offset} ${y}) scale(${scale})`);
  });
}

const constructionMarkerKey=(regionId,buildingId,cityId)=>JSON.stringify([regionId,buildingId,cityId]);
function getConstructionLocation(regionId,cityId){
  if(!cityId)return R[regionId].name;
  const city=cityById.get(cityId).city,region=R[regionId].name;
  return city===region?`${city} (city)`:`${city}, ${region}`;
}

function updateConstructionMarkerSizes(){
  if(!constructionMarkers.size)return;
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=1/Math.abs(matrix.a);
  const zoomProgress=Math.max(0,Math.min(1,1-vb.w/getMaxViewWidth()));
  const markerScale=1+1.1*zoomProgress;
  constructionMarkers.forEach((marker,key)=>{
    const {x,y}=constructionPositions.get(key);
    marker.setAttribute('transform',`translate(${x} ${y}) scale(${scale*markerScale})`);
  });
}

function getConstructionProjects(regionId,buildingId,cityId){
  return constructionQueue.filter(project=>project.regionId===regionId
    &&project.buildingId===buildingId&&project.cityId===cityId);
}

function syncConstructionMarker(regionId,buildingId,cityId=null){
  const option=getConstructionOption(regionId,buildingId,cityId);
  const key=constructionMarkerKey(regionId,buildingId,cityId);
  const projects=getConstructionProjects(regionId,buildingId,cityId);
  let marker=constructionMarkers.get(key);
  if((!option.level&&!projects.length)||isMapPreview){
    if(marker)marker.remove();
    constructionMarkers.delete(key);
    updateConstructionMarkerSizes();
    return;
  }
  if(!marker){
    marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('construction-marker');
    marker.dataset.region=regionId;
    marker.dataset.building=buildingId;
    if(cityId)marker.dataset.cityId=cityId;
    marker.setAttribute('role','button');
    marker.setAttribute('tabindex','0');
    const title=document.createElementNS(svgNamespace,'title');
    const tile=document.createElementNS(svgNamespace,'rect');
    tile.setAttribute('x','-10');
    tile.setAttribute('y','-10');
    tile.setAttribute('width','20');
    tile.setAttribute('height','20');
    tile.setAttribute('rx','3');
    const image=document.createElementNS(svgNamespace,'image');
    image.setAttribute('x','-8');
    image.setAttribute('y','-8');
    image.setAttribute('width','16');
    image.setAttribute('height','16');
    image.setAttribute('href',`../construction icons/${CONSTRUCTION_ICONS[buildingId]}`);
    const count=document.createElementNS(svgNamespace,'text');
    count.classList.add('construction-count');
    count.setAttribute('x','7');
    count.setAttribute('y','-7');
    const progress=document.createElementNS(svgNamespace,'text');
    progress.classList.add('construction-progress');
    progress.setAttribute('x','12');
    progress.setAttribute('y','3');
    marker.append(title,tile,image,count,progress);
    constructionLayer.appendChild(marker);
    constructionMarkers.set(key,marker);
  }
  const location=getConstructionLocation(regionId,cityId);
  const active=getRegionConstructionProjects(regionId)[0];
  const activeProject=projects.includes(active)?active:null;
  const percent=activeProject
    ?Math.floor(100*(activeProject.totalDays-activeProject.remainingDays)/activeProject.totalDays):null;
  const label=`${option.name} level ${option.level} in ${location}, owned by ${nationName(owner[regionId])}`
    +(percent!==null?`, construction ${percent}% complete`:projects.length?', queued for construction':'');
  marker.setAttribute('aria-label',label);
  marker.querySelector('title').textContent=label;
  marker.querySelector('.construction-count').textContent=`×${option.level}`;
  marker.querySelector('.construction-progress').textContent=percent!==null?`${percent}%`:projects.length?'Queued':'';
  updateConstructionMarkerSizes();
}

function beginConstructionPlacement(placement){
  pendingConstructionPlacement=placement;
  if(troopMoveSelection){
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }
  svg.classList.add('placing-construction');
  $('construction-placement').hidden=false;
  $('construction-placement-message').textContent=`Click a location in ${R[placement.regionId].name} for ${CONSTRUCTION_TYPES[placement.buildingId].name}.`;
  $('construction-placement-cancel').focus();
}

function cancelConstructionPlacement(notify=false){
  const wasPending=Boolean(pendingConstructionPlacement);
  pendingConstructionPlacement=null;
  svg.classList.remove('placing-construction');
  $('construction-placement').hidden=true;
  if(notify&&wasPending)reportConstructionResult(true,'Placement cancelled. No money was spent.');
}

function finishConstructionPlacement(point){
  const placement=pendingConstructionPlacement;
  if(!placement)return;
  const {mode,regionId,buildingId,cityId}=placement;
  if(owner[regionId]!==me){
    reportConstructionResult(false,'You no longer control this territory.');
    cancelConstructionPlacement();
    return;
  }
  if(!regions.get(regionId).isPointInFill(point)){
    $('construction-placement-message').textContent=`Choose a location inside ${R[regionId].name}, or cancel.`;
    return;
  }
  const position={x:point.x,y:point.y};
  if(mode==='build'){
    if(sel!==regionId||selectedCityId!==cityId)select(regionId,cityId);
    if(!startConstruction(regionId,buildingId,cityId,position))return;
  }else{
    const key=constructionMarkerKey(regionId,buildingId,cityId);
    if(!constructionPositions.has(key)){
      reportConstructionResult(false,'This building no longer exists.');
      cancelConstructionPlacement();
      return;
    }
    if(!treasury.spend(me,CONSTRUCTION_MOVE_COST)){
      reportConstructionResult(false,'Not enough money to move this building (€500k).');
      return;
    }
    constructionPositions.set(key,position);
    syncConstructionMarker(regionId,buildingId,cityId);
    reportConstructionResult(true,`${CONSTRUCTION_TYPES[buildingId].name} moved for €500k.`);
    postEconomyState();
    postControlState();
  }
  cancelConstructionPlacement();
}

function sellConstructionLevel(){
  if(!activeConstruction)return;
  const {regionId,buildingId,cityId}=activeConstruction;
  const option=getConstructionOption(regionId,buildingId,cityId);
  const key=constructionMarkerKey(regionId,buildingId,cityId);
  const purchases=constructionPurchases.get(key);
  if(owner[regionId]!==me||!option.level||!purchases||!purchases.length){
    const message='Cannot sell this building: ownership or purchase records have changed.';
    reportConstructionResult(false,message);
    $('construction-notice').textContent=message;
    updateConstructionInterface();
    return;
  }
  const refund=Math.floor(purchases[purchases.length-1].cost*0.4);
  treasury.credit(new Map([[cityId||`region:${regionId}`,refund]]));
  purchases.pop();
  if(!purchases.length)constructionPurchases.delete(key);
  const buildings=cityId?cityBuildings.get(cityId):regionBuildings.get(regionId);
  buildings[buildingId]-=1;
  if(!buildings[buildingId]&&!getConstructionProjects(regionId,buildingId,cityId).length){
    constructionPositions.delete(key);
    constructionIncome.delete(key);
  }
  syncConstructionMarker(regionId,buildingId,cityId);
  const message=`Sold one ${option.name} level for €${window.ECONOMY.formatMoney(refund)}.`;
  reportConstructionResult(true,message);
  if(constructionMarkers.has(key))$('construction-notice').textContent=message;
  else closeConstructionInterface();
  postEconomyState();
  postControlState();
}

function updateConstructionInterface(){
  if(!activeConstruction)return;
  const {regionId,buildingId,cityId}=activeConstruction;
  const option=getConstructionOption(regionId,buildingId,cityId);
  const controlled=owner[regionId]===me;
  const development=regionBuildings.get(regionId).development*10;
  const penalty=CONSCRIPTION_LEVELS.get(controlled?laws.conscription:3);
  const base=option.level*option.monthlyIncome;
  const estimated=Math.round(base*(1+development/100)*(1-penalty/100));
  const money=value=>`€${value.toLocaleString('en-US')}`;
  const projects=getConstructionProjects(regionId,buildingId,cityId);
  const regionProjects=getRegionConstructionProjects(regionId);
  const location=getConstructionLocation(regionId,cityId);
  $('construction-title').textContent=option.name;
  $('construction-location').textContent=`${location} · ${nationName(owner[regionId])}`;
  $('construction-effect').textContent=option.effect;
  $('construction-level').textContent=`${option.level} / ${option.maxLevel}`;
  $('construction-base-income').textContent=`${money(base)} / month`;
  $('construction-adjusted-income').textContent=`≈${money(estimated)} / month`;
  $('construction-total-income').textContent=money(constructionIncome.get(constructionMarkerKey(regionId,buildingId,cityId))||0);
  $('construction-modifiers').textContent=`+${development}% / −${penalty}%`;
  $('construction-treasury').textContent=controlled?money(treasury.total(me)):'Not controlled';
  $('construction-projects').textContent=projects.length
    ?`Construction: ${projects.map(project=>{
      const position=regionProjects.indexOf(project)+1;
      return position===1?`In progress: ${project.remainingDays} days left`
        :`Queued #${position}: ${project.totalDays} days to build`;
    }).join('; ')}`
    :'No construction projects.';
  const upgrade=$('construction-upgrade');
  upgrade.disabled=!controlled||option.disabled||treasury.total(me)<option.cost;
  upgrade.textContent=option.disabled?'Maximum level reached'
    :`Upgrade for ${money(option.cost)} (${option.days} days)`;
  const purchases=constructionPurchases.get(constructionMarkerKey(regionId,buildingId,cityId));
  const sell=$('construction-sell');
  sell.disabled=!controlled||!option.level||!purchases||!purchases.length;
  sell.textContent=purchases&&purchases.length
    ?`Sell one level · ${money(Math.floor(purchases[purchases.length-1].cost*0.4))}`
    :'Sell one level';
  $('construction-move').disabled=!controlled||treasury.total(me)<CONSTRUCTION_MOVE_COST;
  $('construction-availability').textContent=!controlled?'You can only upgrade buildings in your territory.'
    :option.disabled?'':treasury.total(me)<option.cost?'Not enough money for the next upgrade.':'';
}

function openConstructionInterface(regionId,buildingId,cityId=null){
  if(!regions.has(regionId))return;
  const marker=constructionMarkers.get(constructionMarkerKey(regionId,buildingId,cityId));
  if(!marker)return;
  constructionReturnFocus=marker;
  activeConstruction={regionId,buildingId,cityId};
  select(regionId,cityId);
  $('construction-notice').textContent='';
  updateConstructionInterface();
  constructionOverlay.hidden=false;
  $('construction-close').focus();
}

function closeConstructionInterface(){
  constructionOverlay.hidden=true;
  activeConstruction=null;
  if(constructionReturnFocus&&constructionReturnFocus.isConnected)constructionReturnFocus.focus();
  constructionReturnFocus=null;
}

function postTroopInterfaceState(){
  if(!activeTroopRegion)return;
  const troops=troopsByRegion.get(activeTroopRegion);
  if(!troops)return;
  const adjacentEnemy=[...neighborsByRegion.get(activeTroopRegion)]
    .map(id=>owner[id])
    .find(ownerId=>ownerId!==me)||null;
  const frontlineTargetId=adjacentEnemy||[...activeWars.keys()][0]||null;
  const frontlineReady=frontlineEnabledEnemyId===frontlineTargetId
    &&[...frontlineAssignments.values()].includes(frontlineTargetId)
    &&isAtWarWith(frontlineTargetId);
  troopInterfaceFrame.contentWindow.postMessage({
    type:'troop-interface-state',
    regionId:activeTroopRegion,
    name:R[activeTroopRegion].name,
    units:troops,
    controllable:owner[activeTroopRegion]===me,
    ownerName:nationName(owner[activeTroopRegion]),
    movingTroopId:troopMoveSelection&&troopMoveSelection.fromRegionId===activeTroopRegion
      ?troopMoveSelection.unitId
      :null,
    moveTargets:[...getOwnedMoveTargets(activeTroopRegion),...getWarMoveTargets(activeTroopRegion)]
      .map(id=>({id,name:R[id].name,enemy:owner[id]!==me})),
    frontlineTargetId,
    frontlineTargetName:frontlineTargetId?nationName(frontlineTargetId):null,
    frontlineReady
  },'*');
}

function openTroopInterface(regionId){
  if(!regions.has(regionId)||!troopsByRegion.get(regionId).length)return;
  activeTroopRegion=regionId;
  troopInterfaceOverlay.hidden=false;
  select(regionId);
  postTroopInterfaceState();
}

function closeTroopInterface(){
  troopInterfaceOverlay.hidden=true;
  activeTroopRegion=null;
}

// ---- Pelitilan päivitys ja SVG:n piirtäminen ----
function render({regionIds=ids,updateBorders=true,updateLabels=true}={}){
  regionIds.forEach(id=>{
    const e=regions.get(id);
    e.style.fill=col(id);
    e.classList.toggle('sel',id===sel);
    e.classList.toggle('mine',owner[id]===me);
  });
  if(updateBorders){
    const changedEdges=new Set();
    regionIds.forEach(id=>edgesByRegion.get(id).forEach(edge=>changedEdges.add(edge)));
    changedEdges.forEach(({el,a,b})=>{
      const oa=owner[a],ob=owner[b];
      el.classList.toggle('off',oa===ob);
      el.classList.toggle('hot',oa!==ob&&(oa===me||ob===me));
    });
  }
  ids.forEach(id=>{
    const reachable=troopMoveSelection
      ?(owner[id]===me
          ?getShortestOwnedPath(troopMoveSelection.fromRegionId,id)!==null
          :getWarMoveTargets(troopMoveSelection.fromRegionId).includes(id))
      :false;
    regions.get(id).classList.toggle(
      'move-target',
      Boolean(troopMoveSelection
        && reachable
        && id!==troopMoveSelection.fromRegionId)
    );
  });
  renderTroopMarkers();
  postLawsState();
  postEconomyState();
  updateWarWidget();
  postControlState();
  postTroopInterfaceState();
  if(updateLabels){
    updateLabelTerritories();
    layoutLabels();
  }
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id,cityId=null){
  if(troopMoveSelection&&id!==troopMoveSelection.fromRegionId)troopMoveSelection=null;
  const previous=sel;
  sel=id;
  selectedCityId=cityId;
  land.appendChild(regions.get(id));
  const regionIds=previous&&previous!==id?[previous,id]:[id];
  render({regionIds,updateBorders:false,updateLabels:false});
}

function moveSelectedTroop(destinationId){
  if(!troopMoveSelection||destinationId===troopMoveSelection.fromRegionId){
    return false;
  }
  if(troopMoveSelection.selectedIds){
    const selectedIds=[...troopMoveSelection.selectedIds];
    let moved=0;
    selectedIds.forEach(troopId=>{
      const located=findTroopRegion(troopId);
      if(!located||located.regionId===destinationId||owner[located.regionId]!==me)return;
      troopMoveSelection={unitId:troopId,fromRegionId:located.regionId};
      if(moveSelectedTroop(destinationId))moved++;
    });
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    return moved>0;
  }
  let path;
  let enemyCapture=false;
  let enemyOwner=null;
  if(owner[destinationId]===me){
    path=getShortestOwnedPath(troopMoveSelection.fromRegionId,destinationId);
  }else{
    enemyOwner=owner[destinationId];
    const hasLandRoute=neighborsByRegion.get(troopMoveSelection.fromRegionId).has(destinationId);
    if(!isAtWarWith(enemyOwner)
      ||(!hasLandRoute&&!hasTransportLink(troopMoveSelection.fromRegionId,destinationId))){
      return false;
    }
    path=[troopMoveSelection.fromRegionId,destinationId];
    enemyCapture=true;
  }
  if(!path)return false;
  const sourceTroops=troopsByRegion.get(troopMoveSelection.fromRegionId);
  const troopIndex=sourceTroops.findIndex(unit=>unit.id===troopMoveSelection.unitId);
  if(troopIndex<0){
    console.error('Selected troop is no longer stationed in its source state.');
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    return false;
  }
  const troop=sourceTroops[troopIndex];
  const travelSchedule=getTroopTravelSchedule(troop,path);
  const totalDays=enemyCapture
    ?Math.max(1,Math.ceil(5/getTroopSpeed(troop)))
    :travelSchedule.totalDays;
  if(!totalDays){
    troopMoveSelection=null;
    return false;
  }
  const movement={
    fromRegionId:troopMoveSelection.fromRegionId,
    destinationId,
    path,
    hopDays:travelSchedule.hopDays,
    totalDays,
    elapsedDays:0,
    remainingDays:totalDays,
    currentRegionId:troopMoveSelection.fromRegionId,
    currentRegionName:R[troopMoveSelection.fromRegionId].name,
    destinationRegionName:R[destinationId].name,
    enemyCapture
  };
  troop.movement=movement;
  troopMovements.set(troop.id,movement);
  troopMoveSelection=null;
  render({regionIds:[],updateBorders:false,updateLabels:false});
  return true;
}

// Palauttaa kaikki omistukset alkuasentoon.
function resetGame(){
  troopMoveSelection=null;
  troopMovements.clear();
  selectedTroopIds.clear();
  frontlineAssignments.clear();
  frontlineEnabledEnemyId=null;
  autoAdvanceEnabled=false;
  activeWars.clear();
  justifiedWarGoals.clear();
  warGoalJustifications.clear();
  troopsByRegion.forEach(troops=>troops.length=0);
  nextTroopId=1;
  regionIdsByOwner.forEach(regions=>regions.clear());
  ids.forEach(id=>{
    owner[id]=initialOwner[id];
    regionIdsByOwner.get(owner[id]).add(id);
  });
  laws.conscription=3;
  laws.taxation=20;
  manpowerSpent=0;
  initializeTroopGarrisons();
  updateControlledPopulations(true);
  resetConstruction();
  treasury.reset();
  sovietUnionFormed=false;
  germanReichFormed=false;
  czechoslovakiaFormed=false;
  yugoslaviaFormed=false;
  yugoslaviaPlayerId=null;
  nordicUnionFormed=false;
  nordicUnionPlayerId=null;
  labelRecords.forEach(record=>{
    record.label.textContent=record.id==='ba'?'Bosnia':nationName(record.id);
    dirtyLabels.add(record.id);
  });
  sel=null;
  selectedCityId=null;
  updateNationFlag();
  render();
}

updateNationFlag();

// ---- Zoomaus, panorointi ja kartalla klikkaaminen ----
const vb={x:0,y:0,w:MAPW,h:MAPH};
function getMapAspect(){
  const {width,height}=svg.getBoundingClientRect();
  return width>0&&height>0?width/height:MAPW/MAPH;
}
function getMaxViewWidth(aspect=getMapAspect()){
  return Math.min(MAPW,MAPH*aspect);
}
function resetMapView(){
  const aspect=getMapAspect();
  vb.w=getMaxViewWidth(aspect);
  vb.h=vb.w/aspect;
  vb.x=(MAPW-vb.w)/2;
  vb.y=(MAPH-vb.h)/2;
  apply();
}
function resizeMapView(){
  const centerX=vb.x+vb.w/2,centerY=vb.y+vb.h/2;
  const wasFullyZoomedOut=Math.abs(vb.w-getMaxViewWidth(vb.w/vb.h))<0.001;
  const aspect=getMapAspect();
  const maxWidth=getMaxViewWidth(aspect);
  vb.w=wasFullyZoomedOut?maxWidth:Math.min(vb.w,maxWidth);
  vb.h=vb.w/aspect;
  vb.x=centerX-vb.w/2;
  vb.y=centerY-vb.h/2;
  apply();
}
// Muuttaa SVG:n näkyvää aluetta (viewBox).
const apply=()=>{
  vb.x=Math.max(0,Math.min(MAPW-vb.w,vb.x));
  vb.y=Math.max(0,Math.min(MAPH-vb.h,vb.y));
  svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  cityLayer.classList.toggle('labels-visible',vb.w<=650);
  cityLayer.classList.toggle('minor-cities-visible',vb.w<=500);
  updateCityLabelSizes();
  updateTroopMarkerSizes();
  updateConstructionMarkerSizes();
  layoutLabels();
};
function getCountryView(countryId){
  const countryRegions=ids.filter(id=>owner[id]===countryId);
  if(!countryRegions.length){
    console.error(`Map has no regions for nation "${countryId}".`);
    return null;
  }

  let minX=MAPW,minY=MAPH,maxX=0,maxY=0;
  countryRegions.forEach(id=>{
    const bounds=regions.get(id).getBBox();
    minX=Math.min(minX,bounds.x);
    minY=Math.min(minY,bounds.y);
    maxX=Math.max(maxX,bounds.x+bounds.width);
    maxY=Math.max(maxY,bounds.y+bounds.height);
  });

  const centerX=(minX+maxX)/2,centerY=(minY+maxY)/2;
  const padding=Math.max(35,Math.max(maxX-minX,maxY-minY)*0.16);
  const stage=svg.getBoundingClientRect();
  const aspect=stage.width/stage.height;
  let width=Math.max(maxX-minX+padding*2,220);
  let height=Math.max(maxY-minY+padding*2,175);
  if(width/height<aspect)width=height*aspect;
  else height=width/aspect;
  if(width>MAPW||height>MAPH){
    const scale=Math.min(MAPW/width,MAPH/height);
    width*=scale;
    height*=scale;
  }

  return {x:centerX-width/2,y:centerY-height/2,w:width,h:height};
}
function updatePreviewCountry(countryId){
  me=countryId;
  const view=getCountryView(countryId);
  if(!view)return;
  Object.assign(vb,view);
  labelRecords.forEach(({id,label})=>{
    label.classList.toggle('preview-country-label',id===countryId);
  });
  apply();
}
let campaignZoomFrame=null;
function cancelCampaignZoom(){
  if(campaignZoomFrame!==null)cancelAnimationFrame(campaignZoomFrame);
  campaignZoomFrame=null;
}
function startCampaignZoom(){
  cancelCampaignZoom();
  resetMapView();
  const target=getCountryView(me);
  if(!target)return;
  const start={...vb},duration=2000;
  let startTime=null;
  function animate(time){
    if(startTime===null)startTime=time;
    const progress=Math.min(1,(time-startTime)/duration);
    const eased=progress*progress*(3-2*progress);
    for(const key of ['x','y','w','h'])vb[key]=start[key]+(target[key]-start[key])*eased;
    apply();
    campaignZoomFrame=progress<1?requestAnimationFrame(animate):null;
  }
  campaignZoomFrame=requestAnimationFrame(animate);
}
function zoom(f,cx,cy){
  const p=new DOMPoint(cx,cy).matrixTransform(svg.getScreenCTM().inverse());
  const maxWidth=getMaxViewWidth();
  const nw=Math.min(maxWidth,Math.max(Math.min(MIN_MAP_ZOOM_WIDTH,maxWidth),vb.w*f));f=nw/vb.w;
  vb.x=p.x-(p.x-vb.x)*f;vb.y=p.y-(p.y-vb.y)*f;vb.w=nw;vb.h*=f;apply();
}
svg.addEventListener('wheel',e=>{e.preventDefault();cancelCampaignZoom();zoom(e.deltaY>0?1.15:1/1.15,e.clientX,e.clientY)},{passive:false});
document.querySelectorAll('#zoom button').forEach(b=>b.onclick=()=>{
  cancelCampaignZoom();
  const z=+b.dataset.z,r=svg.getBoundingClientRect();
  if(!z)resetMapView();else zoom(z,r.left+r.width/2,r.top+r.height/2)});

// P tallentaa jokaisen aktiivisen hiiren tai sormen koordinaatit.
const P=new Map();let moved=0,last=0;
const dist=()=>{const v=[...P.values()];return v.length===2?Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y):0};
svg.addEventListener('pointerdown',e=>{cancelCampaignZoom();P.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;last=dist()});
const hoverOutline=document.createElementNS('http://www.w3.org/2000/svg','path');
hoverOutline.id='hover-outline';
document.getElementById('borders').parentNode.appendChild(hoverOutline);
let hoveredRegionId=null;
function setHoveredRegion(id){
  if(id===hoveredRegionId)return;
  hoveredRegionId=id;
  if(id)hoverOutline.setAttribute('d',regions.get(id).getAttribute('d'));
  else hoverOutline.removeAttribute('d');
}
svg.addEventListener('pointermove',e=>{
  const p=P.get(e.pointerId);
  if(!p){
    // Hiirikohdistuksen päällä oleva maa näytetään pienenä vihjeenä.
    const t=e.target.closest('.r');
    setHoveredRegion(t?t.id:null);
    if(!t){tip.hidden=true;return}
    const id=t.id;tip.textContent=R[id].name+(home(id)!==id?`, ${nationName(home(id))}`:'')+(owner[id]!==home(id)?` (held by ${nationName(owner[id])})`:'');
    tip.style.left=e.clientX+14+'px';tip.style.top=e.clientY+14+'px';tip.hidden=false;return;
  }
  const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
  if(P.size===1){
    // Yksi osoitin siirtää karttaa; pieni liike ei siirrä, vaan valitsee maan.
    moved+=Math.abs(dx)+Math.abs(dy);
    if(moved>6){const k=svg.getScreenCTM().inverse().a;vb.x-=dx*k;vb.y-=dy*k;apply();tip.hidden=true}
  }else if(P.size===2){
    // Kaksi osoitinta mittaavat välimatkan muutoksen ja zoomaavat keskikohdan suhteen.
    moved=99;const d=dist(),v=[...P.values()];
    if(last&&d)zoom(last/d,(v[0].x+v[1].x)/2,(v[0].y+v[1].y)/2);last=d;
  }
});
const up=e=>{
  if(!P.has(e.pointerId))return;
  if(P.size===1&&moved<=6&&e.type==='pointerup'){
    if(pendingConstructionPlacement){
      const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      finishConstructionPlacement(point);
      P.delete(e.pointerId);
      return;
    }
    const cityTarget=e.target.closest('.city-dot,.city-label');
    const marker=e.target.closest('.troop-marker');
    const construction=e.target.closest('.construction-marker');
    const t=e.target.closest('.r');
    if(troopMoveSelection){
      const destinationId=cityTarget
        ?cityById.get(cityTarget.dataset.cityId).regionId
        :marker?marker.dataset.region:construction?construction.dataset.region:t&&t.id;
      if(destinationId)moveSelectedTroop(destinationId);
    }else if(cityTarget){
      const city=cityById.get(cityTarget.dataset.cityId);
      if(city)select(city.regionId,city.id);
    }else if(marker){
      openTroopInterface(marker.dataset.region);
    }else if(construction){
      openConstructionInterface(construction.dataset.region,construction.dataset.building,construction.dataset.cityId||null);
    }else if(t)select(t.id);else{
      const previous=sel;
      sel=null;
      selectedCityId=null;
      render({regionIds:previous?[previous]:[],updateBorders:false,updateLabels:false});
    }
  }
  P.delete(e.pointerId);
};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('pointerleave',()=>{tip.hidden=true;setHoveredRegion(null)});
svg.addEventListener('keydown',event=>{
  if(pendingConstructionPlacement)return;
  const city=event.target.closest('.city-dot,.city-label');
  if(city&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    const selectedCity=cityById.get(city.dataset.cityId);
    if(selectedCity)select(selectedCity.regionId,selectedCity.id);
    return;
  }
  const marker=event.target.closest('.troop-marker');
  if(marker&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    openTroopInterface(marker.dataset.region);
    return;
  }
  const construction=event.target.closest('.construction-marker');
  if(construction&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    if(troopMoveSelection)moveSelectedTroop(construction.dataset.region);
    else openConstructionInterface(construction.dataset.region,construction.dataset.building,construction.dataset.cityId||null);
  }
});
$('construction-upgrade').addEventListener('click',()=>{
  if(!activeConstruction)return;
  const {regionId,buildingId,cityId}=activeConstruction;
  if(owner[regionId]===me&&(sel!==regionId||selectedCityId!==cityId))select(regionId,cityId);
  const success=startConstruction(regionId,buildingId,cityId);
  $('construction-notice').textContent=success?`${CONSTRUCTION_TYPES[buildingId].name} upgrade started.`
    :'Unable to start the upgrade. Check ownership, level and available money.';
  updateConstructionInterface();
});
$('construction-close').addEventListener('click',closeConstructionInterface);
$('construction-sell').addEventListener('click',sellConstructionLevel);
$('construction-move').addEventListener('click',()=>{
  if(!activeConstruction)return;
  const {regionId,buildingId,cityId}=activeConstruction;
  if(owner[regionId]!==me||treasury.total(me)<CONSTRUCTION_MOVE_COST){
    $('construction-notice').textContent='You must control this building and have €500k to move it.';
    console.error('Cannot move construction: ownership or available money changed.');
    updateConstructionInterface();
    return;
  }
  if(pendingConstructionPlacement){
    $('construction-notice').textContent='Finish or cancel the current placement first.';
    console.error('Cannot move construction while another placement is pending.');
    return;
  }
  closeConstructionInterface();
  beginConstructionPlacement({mode:'move',regionId,buildingId,cityId});
});
$('construction-placement-cancel').addEventListener('click',()=>cancelConstructionPlacement(true));
constructionOverlay.addEventListener('click',event=>{
  if(event.target===constructionOverlay)closeConstructionInterface();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&pendingConstructionPlacement){
    event.preventDefault();
    cancelConstructionPlacement(true);
    return;
  }
  if(constructionOverlay.hidden)return;
  if(event.key==='Escape'){
    event.preventDefault();
    closeConstructionInterface();
  }else if(event.key==='Tab'){
    const buttons=['construction-close','construction-upgrade','construction-sell','construction-move']
      .map($).filter(button=>!button.disabled);
    if(event.shiftKey&&document.activeElement===buttons[0]){
      event.preventDefault();
      buttons[buttons.length-1].focus();
    }else if(!event.shiftKey&&document.activeElement===buttons[buttons.length-1]){
      event.preventDefault();
      buttons[0].focus();
    }
  }
});
troopInterfaceFrame.addEventListener('load',postTroopInterfaceState);
$('troop-interface-close').addEventListener('click',closeTroopInterface);
$('laws-close').addEventListener('click',closeLaws);
lawsOverlay.addEventListener('click',event=>{
  if(event.target===lawsOverlay)closeLaws();
});
troopInterfaceOverlay.addEventListener('click',event=>{
  if(event.target===troopInterfaceOverlay)closeTroopInterface();
});
if(isMapPreview){
  updatePreviewCountry(me);
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||event.origin!==window.location.origin)return;
    const message=event.data;
    if(!message||message.type!=='preview-country')return;
    if(typeof message.country!=='string'||!N[message.country]){
      console.error('Map preview received an unknown nation.');
      return;
    }
    updatePreviewCountry(message.country);
    render();
  });
}else{
  resetMapView();
  window.addEventListener('message',event=>{
    if(event.source!==window.parent||event.origin!==window.location.origin)return;
    if(event.data&&event.data.type==='start-campaign-zoom')startCampaignZoom();
  });
}
render();


// === VÄLIAIKAINEN KOORDINAATTITYÖKALU: poista koko lohko, kun kaupungit on lisätty ===

function copyCoordinatesFallback(text){
  const textarea=document.createElement('textarea');
  textarea.value=text;
  textarea.setAttribute('readonly','');
  textarea.style.position='fixed';
  textarea.style.left='-9999px';
  document.body.appendChild(textarea);
  try{
    textarea.select();
    if(!document.execCommand('copy'))throw new Error('The browser could not copy coordinates.');
  }finally{
    textarea.remove();
  }
}

async function copyMapCoordinates(event){
  const svgEl = /** @type {SVGSVGElement} */ (svg);
  const pt = svgEl.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;

  const svgCoords = pt.matrixTransform(svgEl.getScreenCTM().inverse());
  const x = Math.round(svgCoords.x);
  const y = Math.round(svgCoords.y);

  const text = `${x}, ${y}`; // jos haluat ilman pilkkua, käytä `${x} ${y}`
  let copied=false;
  if(navigator.clipboard?.writeText){
    try{
      await navigator.clipboard.writeText(text);
      copied=true;
    }catch(error){
      console.warn('Clipboard API failed; trying coordinate-copy fallback.',error);
    }
  }
  if(!copied){
    try{
      copyCoordinatesFallback(text);
    }catch(error){
      console.error('Could not copy map coordinates.',error);
      return;
    }
  }
  console.log('Kopioitu:', text);
}

svg.addEventListener('pointerup',event=>{
  if(P.has(event.pointerId)&&P.size===1&&moved<=6)void copyMapCoordinates(event);
},true);
// === VÄLIAIKAISEN KOORDINAATTITYÖKALUN LOPPU ===

window.addEventListener('resize',()=>{cancelCampaignZoom();resizeMapView();});
render();
