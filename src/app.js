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
  airport:{name:'Airport',scope:'city',cost:600000,days:30,monthlyIncome:3000,effect:'Enables troop transport and aircraft recruitment.',maxLevel:10},
  port:{name:'Port',scope:'city',cost:500000,days:25,monthlyIncome:5000,effect:'Enables troop transport and warship recruitment.',maxLevel:10}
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
let activeConstruction=null,constructionReturnFocus=null,shipManagementOpen=false,aircraftManagementOpen=false;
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
  nuclear:0,
  port:0
}]));
const cityBuildings=new Map(CITIES.map(city=>[city.id,{airport:0,port:0,commercial:0,bank:0,hospital:0}]));
const statePortPositions=new Map();
const statePortId=regionId=>`region:${regionId}`;
function getPort(portId){
  const city=cityById.get(portId);
  if(city)return city;
  if(!portId||!portId.startsWith('region:'))return null;
  const regionId=portId.slice('region:'.length),position=statePortPositions.get(regionId);
  return R[regionId]&&position?{id:portId,regionId,city:R[regionId].name,...position}:null;
}
function getPortLevel(portId){
  const port=getPort(portId);
  if(!port)return 0;
  return portId===statePortId(port.regionId)
    ?regionBuildings.get(port.regionId).port:cityBuildings.get(portId).port;
}
function statePortInUse(regionId){
  const portId=statePortId(regionId);
  return ships.some(ship=>ship.baseCityId===portId||ship.returningPortId===portId||ship.dockedPortId===portId);
}
const ships=[],shipLayer=$('ships-layer'),shipDestinationLayer=$('ship-destinations'),shipRangeLayer=$('ship-range');
const shipDestinationMarkers=new Map();
let nextShipId=1,selectedShipId=null,waterGrid=null;
function isWaterPoint(point){
  if(point.x<0||point.y<0||point.x>MAPW||point.y>MAPH)return false;
  const cellSize=50;
  if(!waterGrid){
    waterGrid=new Map();
    regions.forEach(path=>{
      const box=path.getBBox();
      for(let x=Math.floor(box.x/cellSize);x<=Math.floor((box.x+box.width)/cellSize);x++){
        for(let y=Math.floor(box.y/cellSize);y<=Math.floor((box.y+box.height)/cellSize);y++){
          const key=`${x},${y}`;
          if(!waterGrid.has(key))waterGrid.set(key,[]);
          waterGrid.get(key).push(path);
        }
      }
    });
  }
  const paths=waterGrid.get(`${Math.floor(point.x/cellSize)},${Math.floor(point.y/cellSize)}`)||[];
  const svgPoint=new DOMPoint(point.x,point.y);
  return !paths.some(path=>path.isPointInFill(svgPoint));
}
function getPortLaunchPoint(city){
  const candidates=[];
  getCoastalBoundaryPoints(city.regionId).forEach(coast=>{
    if(Math.hypot(coast.x-city.x,coast.y-city.y)>15)return;
    for(const radius of [2,4,6]){
      for(let i=0;i<16;i++){
        const angle=i*Math.PI/8;
        const point={x:coast.x+Math.cos(angle)*radius,y:coast.y+Math.sin(angle)*radius};
        if(isWaterPoint(point))candidates.push(point);
      }
    }
  });
  candidates.sort((a,b)=>Math.hypot(a.x-city.x,a.y-city.y)-Math.hypot(b.x-city.x,b.y-city.y));
  return candidates[0]||null;
}
function renderShipMarkers(){
  if(isMapPreview)return;
  syncShipDestinations();
  shipLayer.replaceChildren();
  shipRangeLayer.replaceChildren();
  ships.filter(ship=>!ship.dockedPortId&&(ship.ownerId===me||isAtWarWith(ship.ownerId))).forEach(ship=>{
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('ship-marker');
    marker.classList.toggle('enemy',ship.ownerId!==me);
    if(ship.id===selectedShipId)marker.classList.add('selected');
    marker.dataset.shipId=String(ship.id);
    marker.setAttribute('role','button');
    marker.setAttribute('tabindex','0');
    const shipLabel=`${NAVAL_ASSETS[ship.type].name}, health ${Math.ceil(ship.health)} of ${NAVAL_ASSETS[ship.type].maxHealth}`;
    marker.setAttribute('aria-label',ship.ownerId===me
      ?`${shipLabel}. Select to choose a destination.`
      :`Enemy ${shipLabel}.`);
    const title=document.createElementNS(svgNamespace,'title');
    title.textContent=ship.ownerId===me?`${shipLabel} — click, then click water to move`:`Enemy ${shipLabel}`;
    const circle=document.createElementNS(svgNamespace,'circle');
    circle.setAttribute('r','9');
    const icon=document.createElementNS(svgNamespace,'path');
    icon.setAttribute('d','M-6 2 H6 L4 5 H-4 Z M-3 1 V-2 H0 V-5 H2 V1 Z');
    marker.append(title,circle,icon);
    shipLayer.appendChild(marker);
  });
  const selected=ships.find(ship=>ship.id===selectedShipId&&ship.ownerId===me&&!ship.dockedPortId);
  if(selected){
    const base=getPort(selected.baseCityId);
    const circle=document.createElementNS(svgNamespace,'circle');
    circle.classList.add('ship-range-circle');
    circle.setAttribute('cx',base.x);
    circle.setAttribute('cy',base.y);
    circle.setAttribute('r',NAVAL_ASSETS[selected.type].range);
    shipRangeLayer.appendChild(circle);
  }
  updateShipMarkerSizes();
}
function updateShipMarkerSizes(){
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=Math.min(1,28/(18*Math.abs(matrix.a)));
  shipLayer.querySelectorAll('.ship-marker').forEach(marker=>{
    const ship=ships.find(item=>item.id===Number(marker.dataset.shipId));
    if(ship)marker.setAttribute('transform',`translate(${ship.x} ${ship.y}) scale(${scale})`);
  });
  updateShipDestinationSizes();
}
function syncShipDestinations(){
  const movingShips=ships.filter(ship=>ship.ownerId===me&&ship.route.length);
  const activeIds=new Set(movingShips.map(ship=>ship.id));
  shipDestinationMarkers.forEach((marker,id)=>{
    if(!activeIds.has(id)){
      marker.remove();
      shipDestinationMarkers.delete(id);
    }
  });
  movingShips.forEach(ship=>{
    if(shipDestinationMarkers.has(ship.id))return;
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('ship-destination');
    const ring=document.createElementNS(svgNamespace,'circle');
    ring.classList.add('ship-destination-pulse');
    ring.setAttribute('r','4');
    const dot=document.createElementNS(svgNamespace,'circle');
    dot.classList.add('ship-destination-dot');
    dot.setAttribute('r','3');
    marker.append(ring,dot);
    shipDestinationLayer.appendChild(marker);
    shipDestinationMarkers.set(ship.id,marker);
  });
}
function updateShipDestinationSizes(){
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=1/Math.abs(matrix.a);
  ships.forEach(ship=>{
    const marker=shipDestinationMarkers.get(ship.id);
    if(!marker||!ship.route.length)return;
    const destination=ship.route[ship.route.length-1];
    marker.setAttribute('transform',`translate(${destination.x} ${destination.y}) scale(${scale})`);
  });
}
function selectShip(shipId){
  const clicked=ships.find(ship=>ship.id===shipId&&ship.ownerId===me&&!ship.dockedPortId);
  if(!clicked)return;
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=Math.min(1,28/(18*Math.abs(matrix.a)));
  const nearby=ships.filter(ship=>ship.ownerId===me&&!ship.dockedPortId&&Math.hypot(ship.x-clicked.x,ship.y-clicked.y)<18*scale);
  const current=nearby.findIndex(ship=>ship.id===selectedShipId);
  selectedShipId=nearby[(current+1)%nearby.length].id;
  selectedAircraftId=null;
  troopMoveSelection=null;
  render({regionIds:[],updateBorders:false,updateLabels:false});
  showBattleMessage(null,`${NAVAL_ASSETS[ships.find(ship=>ship.id===selectedShipId).type].name} selected. Click water to move or an enemy coastal state to bombard. Esc cancels.`);
}
function processShipMovements(){
  let changed=false,docked=false,bombarded=false;
  ships.forEach(ship=>{
    let remaining=NAVAL_ASSETS[ship.type].speed;
    while(remaining>0&&ship.route.length){
      const target=ship.route[0],distance=Math.hypot(target.x-ship.x,target.y-ship.y);
      if(distance<=remaining){
        ship.x=target.x;ship.y=target.y;remaining-=distance;ship.route.shift();
      }else{
        ship.x+=(target.x-ship.x)*remaining/distance;
        ship.y+=(target.y-ship.y)*remaining/distance;
        remaining=0;
      }
      changed=true;
    }
    if(ship.returningPortId&&!ship.route.length){
      ship.dockedPortId=ship.returningPortId;
      ship.baseCityId=ship.returningPortId;
      ship.returningPortId=null;
      docked=true;
    }
    if(ship.attackRegionId&&processShipBombardment(ship))bombarded=true;
  });
  if(bombarded)render({regionIds:[],updateBorders:false,updateLabels:false});
  else if(changed)renderShipMarkers();
  if(docked)updateShipManagement();
}
const constructionQueue=[];
const constructionDamage=new Map();
const AIR_STRIKE_BUILDING_HEALTH=2000;
let nextConstructionId=1;
const aircraft=[],aircraftLayer=$('aircraft-layer'),aircraftRangeLayer=$('aircraft-range');
const aircraftDestinationMarkers=new Map();
let nextAircraftId=1,selectedAircraftId=null;
function recruitAircraft(regionId,unitId,cityId){
  const definition=Object.prototype.hasOwnProperty.call(AIR_UNITS,unitId)?AIR_UNITS[unitId]:null;
  const city=cityById.get(cityId);
  if(!definition||!city||!sel||regionId!==sel||city.regionId!==sel||owner[sel]!==me||cityBuildings.get(cityId).airport<1)
    return {success:false,message:'Choose a completed airport in a state you control.'};
  if(treasury.total(me)<definition.money)return {success:false,message:'Not enough money for this aircraft.'};
  if(getAvailableManpower()<definition.manpower)return {success:false,message:'Not enough manpower for this aircraft.'};
  treasury.spend(me,definition.money);
  aircraft.push({id:nextAircraftId++,type:unitId,ownerId:me,baseCityId:cityId,x:city.x,y:city.y,
    target:null,returnCityId:null,grounded:false,cargo:[]});
  return {success:true,message:`${definition.name} recruited at ${city.city}.`};
}
function aircraftInRange(plane,point){
  const base=cityById.get(plane.baseCityId);
  return point.x>=0&&point.x<=MAPW&&point.y>=0&&point.y<=MAPH
    &&Math.hypot(point.x-base.x,point.y-base.y)<=AIR_UNITS[plane.type].range;
}
function renderAircraftMarkers(){
  if(isMapPreview)return;
  syncAircraftDestinations();
  aircraftLayer.replaceChildren();
  aircraftRangeLayer.replaceChildren();
  aircraft.filter(plane=>plane.ownerId===me&&!plane.grounded).forEach(plane=>{
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('aircraft-marker');
    if(plane.id===selectedAircraftId)marker.classList.add('selected');
    if(plane.attack)marker.classList.add('attacking');
    marker.dataset.aircraftId=String(plane.id);
    marker.setAttribute('role','button');
    marker.setAttribute('tabindex','0');
    marker.setAttribute('aria-label',`${AIR_UNITS[plane.type].name}${plane.attack?', attacking':''}. Select to give an order.`);
    const circle=document.createElementNS(svgNamespace,'circle');
    circle.setAttribute('r','9');
    const icon=document.createElementNS(svgNamespace,'path');
    icon.setAttribute('d','M0 -7 L2 -2 L7 1 L7 3 L2 2 L2 6 L4 7 L4 8 L0 7 L-4 8 L-4 7 L-2 6 L-2 2 L-7 3 L-7 1 L-2 -2 Z');
    marker.append(circle,icon);
    aircraftLayer.appendChild(marker);
  });
  const selected=aircraft.find(plane=>plane.id===selectedAircraftId&&plane.ownerId===me&&!plane.grounded);
  if(selected){
    const base=cityById.get(selected.baseCityId);
    const circle=document.createElementNS(svgNamespace,'circle');
    circle.classList.add('aircraft-range-circle');
    circle.setAttribute('cx',base.x);
    circle.setAttribute('cy',base.y);
    circle.setAttribute('r',AIR_UNITS[selected.type].range);
    aircraftRangeLayer.appendChild(circle);
  }
  updateAircraftMarkerSizes();
}
function updateAircraftMarkerSizes(){
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=Math.min(1,28/(18*Math.abs(matrix.a)));
  aircraftLayer.querySelectorAll('.aircraft-marker').forEach(marker=>{
    const plane=aircraft.find(item=>item.id===Number(marker.dataset.aircraftId));
    if(plane){
      const base=cityById.get(plane.baseCityId);
      const offset=plane.attack&&!plane.target?24/Math.abs(matrix.a)
        :base&&Math.hypot(plane.x-base.x,plane.y-base.y)<0.01?24*scale:0;
      marker.setAttribute('transform',`translate(${plane.x+offset} ${plane.y}) scale(${scale})`);
    }
  });
  aircraft.forEach(plane=>{
    const marker=aircraftDestinationMarkers.get(plane.id);
    if(marker&&plane.target)marker.setAttribute('transform',`translate(${plane.target.x} ${plane.target.y}) scale(${1/Math.abs(matrix.a)})`);
  });
}
function syncAircraftDestinations(){
  const moving=aircraft.filter(plane=>plane.ownerId===me&&!plane.grounded&&plane.target);
  const activeIds=new Set(moving.map(plane=>plane.id));
  aircraftDestinationMarkers.forEach((marker,id)=>{
    if(!activeIds.has(id)){
      marker.remove();
      aircraftDestinationMarkers.delete(id);
    }
  });
  moving.forEach(plane=>{
    if(aircraftDestinationMarkers.has(plane.id))return;
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('ship-destination');
    const ring=document.createElementNS(svgNamespace,'circle');
    ring.classList.add('ship-destination-pulse');
    ring.setAttribute('r','4');
    const dot=document.createElementNS(svgNamespace,'circle');
    dot.classList.add('ship-destination-dot');
    dot.setAttribute('r','3');
    marker.append(ring,dot);
    shipDestinationLayer.appendChild(marker);
    aircraftDestinationMarkers.set(plane.id,marker);
  });
}
function selectAircraft(aircraftId){
  const clicked=aircraft.find(plane=>plane.id===aircraftId&&plane.ownerId===me&&!plane.grounded);
  const matrix=svg.getScreenCTM();
  if(!clicked||!matrix||!matrix.a)return;
  const scale=Math.min(1,28/(18*Math.abs(matrix.a)));
  const nearby=aircraft.filter(plane=>plane.ownerId===me&&!plane.grounded&&Math.hypot(plane.x-clicked.x,plane.y-clicked.y)<18*scale);
  const current=nearby.findIndex(plane=>plane.id===selectedAircraftId);
  selectedAircraftId=nearby[(current+1)%nearby.length].id;
  selectedShipId=null;
  troopMoveSelection=null;
  render({regionIds:[],updateBorders:false,updateLabels:false});
  showBattleMessage(null,'Click a destination or an enemy troop, ship or building to attack. Esc cancels.');
}
function getAircraftAttackTarget(attack){
  if(!attack||!isAtWarWith(attack.ownerId))return null;
  if(attack.kind==='troops'){
    const units=attack.unitIds.map(id=>findTroopRegion(id)).filter(located=>
      located&&owner[located.regionId]===attack.ownerId);
    if(!units.length)return null;
    const regionId=units[0].troop.movement?.currentRegionId||units[0].regionId;
    const [x,y]=R[regionId].lp;
    return {x,y,units:units.filter(located=>(located.troop.movement?.currentRegionId||located.regionId)===regionId)};
  }
  if(attack.kind==='ship'){
    const ship=ships.find(item=>item.id===attack.shipId&&item.ownerId===attack.ownerId&&!item.dockedPortId);
    return ship?{x:ship.x,y:ship.y,ship}:null;
  }
  if(attack.kind==='building'){
    if(owner[attack.regionId]!==attack.ownerId)return null;
    const buildings=attack.cityId?cityBuildings.get(attack.cityId):regionBuildings.get(attack.regionId);
    const key=constructionMarkerKey(attack.regionId,attack.buildingId,attack.cityId);
    const position=constructionPositions.get(key);
    return buildings&&buildings[attack.buildingId]>0&&position?{...position,buildings,key}:null;
  }
  return null;
}
function orderAircraftAttack(plane,attack){
  if(!plane||plane.ownerId!==me||plane.grounded||!AIR_UNITS[plane.type].attack)
    return {success:false,message:'This aircraft cannot attack ground or naval targets.'};
  const target=getAircraftAttackTarget(attack);
  if(!target)return {success:false,message:'Choose an available enemy target while at war.'};
  if(!aircraftInRange(plane,target))return {success:false,message:'The target is outside the aircraft base range.'};
  plane.attack=attack;
  plane.target={x:target.x,y:target.y};
  plane.returnCityId=null;
  return {success:true,message:`${AIR_UNITS[plane.type].name} is attacking until ordered elsewhere.`};
}
function applyAircraftStrike(plane,target){
  const damage=AIR_UNITS[plane.type].attack;
  const attack=plane.attack;
  if(attack.kind==='troops'){
    applyStackDamage(target.units.map(unit=>unit.troop),damage);
    new Set(target.units.map(unit=>unit.troops)).forEach(removeDestroyedTroops);
  }else if(attack.kind==='ship'){
    const ship=target.ship;
    ship.health=Math.max(0,ship.health-damage);
    if(!ship.health){
      ships.splice(ships.indexOf(ship),1);
      showBattleMessage(null,`${NAVAL_ASSETS[ship.type].name} was sunk.`);
    }
  }else{
    const threshold=AIR_STRIKE_BUILDING_HEALTH;
    let accumulated=(constructionDamage.get(target.key)||0)+damage;
    while(accumulated>=threshold&&target.buildings[attack.buildingId]>0){
      accumulated-=threshold;
      target.buildings[attack.buildingId]--;
      const purchases=constructionPurchases.get(target.key);
      if(purchases&&purchases.length){
        purchases.pop();
        if(!purchases.length)constructionPurchases.delete(target.key);
      }
      showBattleMessage(attack.regionId,`${CONSTRUCTION_TYPES[attack.buildingId].name} lost one level to an air strike.`);
    }
    if(target.buildings[attack.buildingId]){
      constructionDamage.set(target.key,accumulated);
    }else{
      constructionDamage.delete(target.key);
      if(attack.buildingId==='port')releasePortShips(attack.cityId||statePortId(attack.regionId),attack.ownerId);
      if(attack.buildingId==='airport')releaseAirportAircraft(attack.cityId,attack.ownerId);
      if(!getConstructionProjects(attack.regionId,attack.buildingId,attack.cityId).length){
        constructionPositions.delete(target.key);
        constructionIncome.delete(target.key);
      }
    }
    syncConstructionMarker(attack.regionId,attack.buildingId,attack.cityId);
  }
}
function processAircraftMovements(){
  let changed=false,arrived=false,struck=false;
  aircraft.forEach(plane=>{
    if(plane.attack){
      const target=getAircraftAttackTarget(plane.attack);
      if(!target||!aircraftInRange(plane,target)){
        plane.attack=null;plane.target=null;
        showBattleMessage(null,'Air attack stopped: the target is no longer available or in range.');
        changed=true;arrived=true;
        return;
      }
      plane.target={x:target.x,y:target.y};
    }
    if(!plane.target)return;
    const distance=Math.hypot(plane.target.x-plane.x,plane.target.y-plane.y);
    const speed=AIR_UNITS[plane.type].speed;
    if(distance<=speed){
      plane.x=plane.target.x;plane.y=plane.target.y;plane.target=null;
      if(plane.returnCityId){
        plane.baseCityId=plane.returnCityId;
        plane.returnCityId=null;
        plane.grounded=true;
      }
      if(plane.attack){
        const target=getAircraftAttackTarget(plane.attack);
        if(target){applyAircraftStrike(plane,target);struck=true;}
      }
      arrived=true;
    }else{
      plane.x+=(plane.target.x-plane.x)*speed/distance;
      plane.y+=(plane.target.y-plane.y)*speed/distance;
    }
    changed=true;
  });
  if(struck){
    render({regionIds:[],updateBorders:false,updateLabels:false});
    updateConstructionInterface();
    updateAircraftManagement();
  }
  else if(changed)renderAircraftMarkers();
  if(arrived)updateAircraftManagement();
}
function releaseAirportAircraft(cityId,ownerId){
  let changed=0;
  aircraft.forEach(plane=>{
    if(plane.ownerId!==ownerId)return;
    if(plane.baseCityId===cityId&&plane.grounded){plane.grounded=false;changed++;}
    if(plane.returnCityId===cityId){plane.target=null;plane.returnCityId=null;changed++;}
  });
  return changed;
}
function loadAircraftTroops(plane,cityId,troopId,amount){
  const city=cityById.get(cityId),definition=AIR_UNITS[plane.type];
  if(!city||!definition.capacity||plane.ownerId!==me||owner[city.regionId]!==me
    ||cityBuildings.get(cityId).airport<1||plane.baseCityId!==cityId||plane.target
    ||Math.hypot(plane.x-city.x,plane.y-city.y)>0.01)
    return {success:false,message:'The transport aircraft must be at its controlled base airport.'};
  const located=findTroopRegion(troopId);
  const used=plane.cargo.reduce((sum,troop)=>sum+getTroopCount(troop),0);
  if(!located||located.regionId!==city.regionId||located.troop.movement||!Number.isInteger(amount)
    ||amount<1||amount>getTroopCount(located.troop)||used+amount>definition.capacity)
    return {success:false,message:'Choose stationary troops at this airport, up to five units in total.'};
  const troop=located.troop,count=getTroopCount(troop);
  let loaded=troop;
  if(amount<count){
    const health=getTroopHealth(troop)*amount/count;
    const maxHealth=getTroopMaxHealth(troop)*amount/count;
    loaded=createTroop(troop.type,amount);
    loaded.health=health;loaded.maxHealth=maxHealth;
    troop.count-=amount;troop.health-=health;troop.maxHealth-=maxHealth;
  }else{
    located.troops.splice(located.troops.indexOf(troop),1);
    selectedTroopIds.delete(troop.id);
    frontlineAssignments.delete(troop.id);
  }
  plane.cargo.push(loaded);
  return {success:true,message:`Loaded ${amount} unit(s).`};
}
function dropAircraftTroops(plane){
  if(plane.ownerId!==me||!plane.cargo.length||plane.target)
    return {success:false,message:'The aircraft must be stationary and carrying troops.'};
  const base=cityById.get(plane.baseCityId);
  const point=new DOMPoint(plane.x,plane.y);
  let regionId=Math.hypot(plane.x-base.x,plane.y-base.y)<0.01?base.regionId:null;
  if(!regionId){
    for(const [id,path] of regions){
      if(path.isPointInFill(point)){regionId=id;break;}
    }
  }
  if(!regionId||!(owner[regionId]===me||isAtWarWith(owner[regionId])))
    return {success:false,message:'Drop troops on your own land or in a state of an enemy at war.'};
  if(owner[regionId]===me){
    troopsByRegion.get(regionId).push(...plane.cargo);
  }else{
    const sourceId=owner[base.regionId]===me?base.regionId:[...regionIdsByOwner.get(me)][0];
    if(!sourceId)return {success:false,message:'No controlled state is available for the landing force.'};
    const defenders=ensureEnemyDefenders(regionId);
    if(!defenders.length)defenders.push(createTroop('infantry'));
    plane.cargo.forEach(troop=>{
      troopsByRegion.get(sourceId).push(troop);
      const movement={fromRegionId:sourceId,destinationId:regionId,path:[sourceId,regionId],hopDays:[1],
        totalDays:1,elapsedDays:1,remainingDays:0,currentRegionId:sourceId,
        currentRegionName:R[sourceId].name,destinationRegionName:R[regionId].name,
        enemyCapture:true,battling:true,battleDays:0,airborne:true};
      troop.movement=movement;
      troopMovements.set(troop.id,movement);
    });
  }
  plane.cargo=[];
  return {success:true,message:owner[regionId]===me?'Troops deployed.':'Troops landed and entered the existing ground battle.'};
}
function manageAircraft(planeId,cityId,action,troopId,amount){
  const city=cityById.get(cityId),plane=aircraft.find(item=>item.id===planeId&&item.ownerId===me);
  if(!city||!plane||owner[city.regionId]!==me||cityBuildings.get(cityId).airport<1)
    return {success:false,message:'This aircraft or airport is no longer available.'};
  if(action==='load')return loadAircraftTroops(plane,cityId,troopId,amount);
  if(action==='drop')return dropAircraftTroops(plane);
  if(action==='deploy'){
    if(!plane.grounded||plane.baseCityId!==cityId)return {success:false,message:'Aircraft is not at this airport.'};
    plane.grounded=false;
    return {success:true,message:'Aircraft deployed to the map.'};
  }
  if(action==='recall'){
    if(plane.grounded)return {success:false,message:'Deploy the aircraft at its current airport first.'};
    if(!aircraftInRange(plane,city))return {success:false,message:'This airport is outside the aircraft base range.'};
    plane.target={x:city.x,y:city.y};
    plane.attack=null;
    plane.returnCityId=cityId;
    if(selectedAircraftId===plane.id)selectedAircraftId=null;
    return {success:true,message:`Aircraft returning to ${city.city}.`};
  }
  return {success:false,message:'Unknown aircraft action.'};
}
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
      ||(movement.enemyCapture&&owner[movement.destinationId]===me)
      ||(movement.airborne&&!isAtWarWith(owner[movement.destinationId]))){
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
  if(previousOwner===me&&nextOwner!==me){
    const newSource=[...regionIdsByOwner.get(me)][0];
    if(newSource){
      const troops=troopsByRegion.get(id);
      troops.filter(troop=>troop.movement&&troop.movement.airborne).forEach(troop=>{
        troops.splice(troops.indexOf(troop),1);
        troopsByRegion.get(newSource).push(troop);
        const movement=troop.movement;
        movement.fromRegionId=newSource;
        movement.currentRegionId=newSource;
        movement.currentRegionName=R[newSource].name;
        movement.path[0]=newSource;
      });
    }
  }
  let releasedShips=0;
  releasedShips+=releasePortShips(statePortId(id),previousOwner);
  (citiesByRegion.get(id)||[]).forEach(city=>{releasedShips+=releasePortShips(city.id,previousOwner);});
  if(releasedShips){
    renderShipMarkers();
    showBattleMessage(id,'Port control lost: ships were released and return orders cancelled.');
  }
  let releasedAircraft=0;
  (citiesByRegion.get(id)||[]).forEach(city=>{releasedAircraft+=releaseAirportAircraft(city.id,previousOwner);});
  if(releasedAircraft){
    renderAircraftMarkers();
    showBattleMessage(id,'Airport control lost: aircraft were released and return orders cancelled.');
  }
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
  ships.forEach(ship=>{if(ship.ownerId===me)used+=NAVAL_ASSETS[ship.type].manpower;});
  aircraft.forEach(plane=>{
    if(plane.ownerId!==me)return;
    used+=AIR_UNITS[plane.type].manpower;
    plane.cargo.forEach(troop=>{used+=GROUND_UNITS[troop.type].manpower*getTroopCount(troop);});
  });
  return used;
}
function getAvailableManpower(){
  return Math.max(0,getManpowerCapacity()-calculateManpowerUsed()-manpowerSpent);
}
function recruitShip(regionId,unitId,cityId){
  const unit=Object.prototype.hasOwnProperty.call(NAVAL_ASSETS,unitId)?NAVAL_ASSETS[unitId]:null;
  const city=getPort(cityId);
  if(!unit||!city||!sel||regionId!==sel||city.regionId!==sel||owner[sel]!==me||getPortLevel(cityId)<1){
    return {success:false,message:'Choose a completed port in a state you control.'};
  }
  if(treasury.total(me)<unit.money){
    return {success:false,message:`Not enough money. ${unit.name} costs €${window.ECONOMY.formatMoney(unit.money)}.`};
  }
  if(getAvailableManpower()<unit.manpower){
    return {success:false,message:`Not enough manpower. ${unit.name} requires ${unit.manpower}.`};
  }
  const launch=getPortLaunchPoint(city);
  if(!launch)return {success:false,message:`No water launch point could be found near ${city.city}.`};
  treasury.spend(me,unit.money);
  ships.push({id:nextShipId++,type:unitId,ownerId:me,homeRegionId:regionId,baseCityId:cityId,
    dockedPortId:null,returningPortId:null,x:launch.x,y:launch.y,route:[],health:unit.maxHealth});
  return {success:true,message:`${unit.name} recruited at ${city.city}. Select it on the map, then click water to move.`};
}
function shipInRange(ship,point){
  const base=getPort(ship.baseCityId);
  return Math.hypot(point.x-base.x,point.y-base.y)<=NAVAL_ASSETS[ship.type].range;
}
function getShipWaterRoute(ship,point){
  if(!shipInRange(ship,point))return null;
  const navigablePoint=position=>shipInRange(ship,position)&&isWaterPoint(position);
  for(const spacing of [2,12,8,4]){
    const route=window.NAVAL_NAVIGATION.findWaterRoute(ship,point,navigablePoint,MAPW,MAPH,spacing,spacing===2?3000:Infinity);
    if(route)return route;
  }
  return null;
}
function orderShipBombardment(ship,regionId){
  if(!ship||ship.ownerId!==me||ship.dockedPortId||!R[regionId]||!isAtWarWith(owner[regionId]))
    return {success:false,message:'Choose an enemy state while at war.'};
  const coast=getCoastalBoundaryPoints(regionId);
  if(!coast.length)return {success:false,message:'Warships can only bombard coastal states.'};
  if(!troopsByRegion.get(regionId).length)return {success:false,message:'There are no enemy troops in this state to bombard.'};
  const candidates=[...coast].sort((a,b)=>Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y));
  for(const point of candidates.slice(0,8)){
    const destination=getPortLaunchPoint({regionId,x:point.x,y:point.y});
    if(!destination||!shipInRange(ship,destination))continue;
    const route=getShipWaterRoute(ship,destination);
    if(!route)continue;
    ship.route=route;
    ship.returningPortId=null;
    ship.attackRegionId=regionId;
    ship.attackOwnerId=owner[regionId];
    return {success:true,message:`${NAVAL_ASSETS[ship.type].name} is moving to bombard ${R[regionId].name}.`};
  }
  return {success:false,message:'No coastal water route within the ship base range was found.'};
}
function processShipBombardment(ship){
  const regionId=ship.attackRegionId;
  const defenders=troopsByRegion.get(regionId);
  if(owner[regionId]!==ship.attackOwnerId||!isAtWarWith(ship.attackOwnerId)||!defenders||!defenders.length){
    ship.attackRegionId=null;
    ship.attackOwnerId=null;
    ship.route=[];
    showBattleMessage(regionId,'Naval bombardment stopped: the target is no longer available.');
    return true;
  }
  if(ship.route.length)return false;
  applyStackDamage(defenders,NAVAL_ASSETS[ship.type].attack);
  removeDestroyedTroops(defenders);
  if(!defenders.length){
    ship.attackRegionId=null;
    ship.attackOwnerId=null;
    showBattleMessage(regionId,`Naval bombardment ended: no troops remain in ${R[regionId].name}.`);
  }
  return true;
}
function manageShipAtPort(shipId,cityId,action){
  const city=getPort(cityId);
  const ship=ships.find(item=>item.id===shipId&&item.ownerId===me);
  if(!city||!ship||owner[city.regionId]!==me||getPortLevel(cityId)<1){
    return {success:false,message:'This ship or port is no longer available.'};
  }
  if(action==='deploy'){
    if(ship.dockedPortId!==cityId)return {success:false,message:'This ship is not docked at this port.'};
    ship.dockedPortId=null;
    return {success:true,message:`${NAVAL_ASSETS[ship.type].name} is available on the map.`};
  }
  if(action!=='recall'||ship.dockedPortId){
    return {success:false,message:'This ship cannot be recalled.'};
  }
  const destination=getPortLaunchPoint(city);
  if(!destination)return {success:false,message:`No water launch point could be found near ${city.city}.`};
  if(!shipInRange(ship,destination))return {success:false,message:'This port is outside the ship base range.'};
  const route=getShipWaterRoute(ship,destination);
  if(!route)return {success:false,message:'No navigable water route to this port was found.'};
  ship.route=route;
  ship.attackRegionId=null;
  ship.attackOwnerId=null;
  ship.returningPortId=cityId;
  if(selectedShipId===ship.id)selectedShipId=null;
  return {success:true,message:`${NAVAL_ASSETS[ship.type].name} is returning to ${city.city}.`};
}
function releasePortShips(cityId,ownerId){
  let released=0;
  ships.forEach(ship=>{
    if(ship.ownerId!==ownerId)return;
    if(ship.dockedPortId===cityId){ship.dockedPortId=null;released++;}
    if(ship.returningPortId===cityId){ship.returningPortId=null;ship.route=[];released++;}
  });
  return released;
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
  ships.forEach(ship=>{if(ship.ownerId===nationId)upkeep+=NAVAL_ASSETS[ship.type].upkeep;});
  aircraft.forEach(plane=>{
    if(plane.ownerId!==nationId)return;
    upkeep+=AIR_UNITS[plane.type].upkeep;
    plane.cargo.forEach(troop=>{upkeep+=GROUND_UNITS[troop.type].upkeep*getTroopCount(troop);});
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
  const hasPort=id=>regionBuildings.get(id).port>0||hasCityBuilding(id,'port');
  return (hasCityBuilding(sourceId,'airport')&&hasCityBuilding(destinationId,'airport'))
    ||(hasPort(sourceId)&&hasPort(destinationId));
}
function getConstructionOption(regionId,buildingId,cityId=null){
  const definition=CONSTRUCTION_TYPES[buildingId];
  if(!definition)return null;
  const buildings=definition.scope==='state'||(buildingId==='port'&&!cityId)
    ?regionBuildings.get(regionId)
    :cityBuildings.get(cityId);
  if(!buildings)return null;
  const level=buildings[buildingId]||0;
  const queued=constructionQueue.filter(project=>project.regionId===regionId
    &&project.buildingId===buildingId&&project.cityId===cityId).length;
  return {
    id:buildingId,
    name:definition.name,
    scope:buildingId==='port'&&!cityId?'state':definition.scope,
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
      .filter(id=>CONSTRUCTION_TYPES[id].scope==='state'||(id==='port'&&getCoastalBoundaryPoints(regionId).length))
      .map(id=>getConstructionOption(regionId,id)),
    statePort:regionBuildings.get(regionId).port>0
      ?{id:statePortId(regionId),name:R[regionId].name}:null,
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
  if(definition.scope==='city'&&!(buildingId==='port'&&!cityId)&&(!city||city.regionId!==regionId)){
    reportConstructionResult(false,'Select a valid city for this construction.');
    return;
  }
  if(definition.scope==='state'&&cityId){
    reportConstructionResult(false,'This construction must be placed in a state.');
    return;
  }
  if(buildingId==='port'&&(city?!city.coastal:!getCoastalBoundaryPoints(regionId).length)){
    reportConstructionResult(false,'Ports can only be built in coastal states or coastal cities.');
    return;
  }
  if(buildingId==='port'&&!cityId){
    const previous=statePortPositions.get(regionId);
    if(!position&&previous&&statePortInUse(regionId))position=previous;
    if(position&&statePortInUse(regionId)&&previous
      &&(position.x!==previous.x||position.y!==previous.y)){
      reportConstructionResult(false,'Rebase ships before relocating their port.');
      return;
    }
    if(position&&(!getCoastalBoundaryPoints(regionId).some(coast=>Math.hypot(coast.x-position.x,coast.y-position.y)<=12)
      ||!getPortLaunchPoint({regionId,...position}))){
      reportConstructionResult(false,'Choose a coastal location with nearby water for this port.');
      return;
    }
  }

  const buildings=definition.scope==='state'||(buildingId==='port'&&!cityId)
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

  if(position){
    constructionPositions.set(key,position);
    if(buildingId==='port'&&!cityId)statePortPositions.set(regionId,position);
  }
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
  statePortPositions.clear();
  nextConstructionId=1;
  cancelConstructionPlacement();
  constructionPositions.clear();
  constructionPurchases.clear();
  constructionDamage.clear();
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
GameTime.onDay(processShipMovements);
GameTime.onDay(processAircraftMovements);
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
  }else if(action==='recruit-aircraft'){
    const result=recruitAircraft(id,event.data.unitId,event.data.cityId);
    if(result.success)render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({type:'aircraft-recruitment-result',...result},'*');
  }else if(action==='recruit-ship'){
    const result=recruitShip(id,event.data.unitId,event.data.cityId);
    if(result.success)render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({type:'naval-recruitment-result',...result},'*');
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
    selectedShipId=null;
    selectedAircraftId=null;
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
          unitIds:[],
          count:0,
          health:0,
          maxHealth:0,
          ownerId:owner[id],
          marching:Boolean(unit.movement)
        });
      }
      const group=markerGroups.get(groupKey);
      group.unitIds.push(unit.id);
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
    marker.dataset.unitIds=group.unitIds.join(',');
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
  marker.setAttribute('display',owner[regionId]===me||isAtWarWith(owner[regionId])?'inline':'none');
  const active=getRegionConstructionProjects(regionId)[0];
  const activeProject=projects.includes(active)?active:null;
  const percent=activeProject
    ?Math.floor(100*(activeProject.totalDays-activeProject.remainingDays)/activeProject.totalDays):null;
  const label=`${option.name} level ${option.level} in ${location}, owned by ${nationName(owner[regionId])}`
    +(constructionDamage.has(key)?`, damage ${Math.round(constructionDamage.get(key)/AIR_STRIKE_BUILDING_HEALTH*100)}% toward next level`:'')
    +(percent!==null?`, construction ${percent}% complete`:projects.length?', queued for construction':'');
  marker.setAttribute('aria-label',label);
  marker.querySelector('title').textContent=label;
  marker.querySelector('.construction-count').textContent=`×${option.level}`;
  marker.querySelector('.construction-progress').textContent=percent!==null?`${percent}%`:projects.length?'Queued':'';
  updateConstructionMarkerSizes();
}

function beginConstructionPlacement(placement){
  pendingConstructionPlacement=placement;
  if(troopMoveSelection||selectedShipId!==null||selectedAircraftId!==null){
    troopMoveSelection=null;
    selectedShipId=null;
    selectedAircraftId=null;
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
  if(buildingId==='port'&&!cityId){
    if(mode==='move'&&statePortInUse(regionId)){
      reportConstructionResult(false,'Rebase ships before relocating their port.');
      return;
    }
    if(!getCoastalBoundaryPoints(regionId).some(coast=>Math.hypot(coast.x-point.x,coast.y-point.y)<=12)
      ||!getPortLaunchPoint({regionId,x:point.x,y:point.y})){
      reportConstructionResult(false,'Choose a coastal location with nearby water for this port.');
      return;
    }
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
    if(buildingId==='port'&&!cityId)statePortPositions.set(regionId,position);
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
  constructionDamage.delete(key);
  if(!purchases.length)constructionPurchases.delete(key);
  const buildings=cityId?cityBuildings.get(cityId):regionBuildings.get(regionId);
  buildings[buildingId]-=1;
  if(buildingId==='port'&&!buildings.port&&releasePortShips(cityId||statePortId(regionId),me)){
    renderShipMarkers();
    showBattleMessage(regionId,'Port sold: ships were released and return orders cancelled.');
  }
  if(buildingId==='airport'&&!buildings.airport&&releaseAirportAircraft(cityId,me)){
    renderAircraftMarkers();
    showBattleMessage(regionId,'Airport sold: aircraft were released and return orders cancelled.');
  }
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
  const damage=constructionDamage.get(constructionMarkerKey(regionId,buildingId,cityId))||0;
  $('construction-effect').textContent=option.effect+(damage
    ?` Air strike damage: ${Math.round(damage/AIR_STRIKE_BUILDING_HEALTH*100)}% toward losing a level.`:'');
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
  const canManageShips=buildingId==='port'&&controlled&&option.level>0;
  $('construction-manage-ships').hidden=!canManageShips;
  if(!canManageShips){
    shipManagementOpen=false;
    $('ship-management').hidden=true;
    $('construction-manage-ships').setAttribute('aria-expanded','false');
  }
  const canManageAircraft=buildingId==='airport'&&controlled&&option.level>0;
  $('construction-manage-aircraft').hidden=!canManageAircraft;
  if(!canManageAircraft){
    aircraftManagementOpen=false;
    $('aircraft-management').hidden=true;
    $('construction-manage-aircraft').setAttribute('aria-expanded','false');
  }
  $('construction-availability').textContent=!controlled?'You can only upgrade buildings in your territory.'
    :option.disabled?'':treasury.total(me)<option.cost?'Not enough money for the next upgrade.':'';
}

function openConstructionInterface(regionId,buildingId,cityId=null){
  if(!regions.has(regionId))return;
  const marker=constructionMarkers.get(constructionMarkerKey(regionId,buildingId,cityId));
  if(!marker)return;
  constructionReturnFocus=marker;
  activeConstruction={regionId,buildingId,cityId};
  shipManagementOpen=false;
  aircraftManagementOpen=false;
  $('ship-management').hidden=true;
  $('construction-manage-ships').setAttribute('aria-expanded','false');
  $('ship-management-notice').textContent='';
  $('aircraft-management').hidden=true;
  $('construction-manage-aircraft').setAttribute('aria-expanded','false');
  $('aircraft-management-notice').textContent='';
  select(regionId,cityId);
  $('construction-notice').textContent='';
  updateConstructionInterface();
  constructionOverlay.hidden=false;
  $('construction-close').focus();
}

function closeConstructionInterface(){
  constructionOverlay.hidden=true;
  activeConstruction=null;
  shipManagementOpen=false;
  aircraftManagementOpen=false;
  if(constructionReturnFocus&&constructionReturnFocus.isConnected)constructionReturnFocus.focus();
  constructionReturnFocus=null;
}

function updateShipManagement(){
  if(!activeConstruction||!shipManagementOpen)return;
  const {regionId,cityId,buildingId}=activeConstruction;
  const portId=cityId||statePortId(regionId);
  if(buildingId!=='port'||owner[regionId]!==me||getPortLevel(portId)<1){
    $('ship-management').hidden=true;
    shipManagementOpen=false;
    return;
  }
  const list=$('ship-management-list');
  list.replaceChildren();
  const destination=getPortLaunchPoint(getPort(portId));
  const portShips=ships.filter(ship=>ship.ownerId===me&&(ship.homeRegionId===regionId
    ||ship.dockedPortId===portId||(!ship.dockedPortId&&destination&&shipInRange(ship,destination))));
  if(!portShips.length){
    const empty=document.createElement('p');
    empty.textContent='No ships built in this state or available to rebase here.';
    list.appendChild(empty);
    return;
  }
  portShips.forEach(ship=>{
    const definition=NAVAL_ASSETS[ship.type];
    const row=document.createElement('div');
    row.className='ship-management-row';
    const details=document.createElement('div');
    const text=document.createElement('strong');
    const otherPort=ship.dockedPortId&&ship.dockedPortId!==portId;
    const status=ship.dockedPortId
      ?`Docked at ${getPort(ship.dockedPortId).city}`
      :ship.returningPortId?`Returning to ${getPort(ship.returningPortId).city}`
      :ship.attackRegionId?`Bombarding ${R[ship.attackRegionId].name}`:ship.route.length?'Moving':'At sea';
    text.textContent=`${definition.name} #${ship.id} · ${status}`;
    const operating=document.createElement('p');
    operating.textContent=`Speed ${definition.speed} map units/day · Crew ${definition.manpower.toLocaleString('en-US')} · Upkeep €${window.ECONOMY.formatMoney(definition.upkeep)}/month`;
    const base=document.createElement('p');
    base.textContent=`Base ${getPort(ship.baseCityId).city} · Range ${definition.range} map units`+(ship.homeRegionId===regionId?' · Built in this state':' · Built in another state');
    const health=document.createElement('p');
    health.textContent=`Health ${Math.ceil(ship.health).toLocaleString('en-US')} / ${definition.maxHealth.toLocaleString('en-US')}`;
    const combat=document.createElement('p');
    combat.textContent=`Bombardment ${definition.attack}/day · Naval defence ${definition.defence} (not active yet) · Max health ${definition.maxHealth.toLocaleString('en-US')}`;
    details.append(text,operating,combat,health,base);
    const button=document.createElement('button');
    button.type='button';
    button.dataset.shipId=String(ship.id);
    button.dataset.action=ship.dockedPortId?'deploy':'recall';
    button.disabled=Boolean(otherPort||ship.returningPortId===portId);
    button.textContent=ship.dockedPortId?'Deploy':ship.returningPortId===portId?'Returning':'Return to port';
    row.append(details,button);
    list.appendChild(row);
  });
}

function updateAircraftManagement(){
  if(!activeConstruction||!aircraftManagementOpen)return;
  const {regionId,cityId,buildingId}=activeConstruction;
  if(buildingId!=='airport'||owner[regionId]!==me||!cityId||cityBuildings.get(cityId).airport<1){
    $('aircraft-management').hidden=true;
    aircraftManagementOpen=false;
    return;
  }
  const list=$('aircraft-management-list');
  list.replaceChildren();
  const owned=aircraft.filter(plane=>plane.ownerId===me);
  if(!owned.length){
    const empty=document.createElement('p');
    empty.textContent='No aircraft recruited.';
    list.appendChild(empty);
    return;
  }
  owned.forEach(plane=>{
    const definition=AIR_UNITS[plane.type],base=cityById.get(plane.baseCityId);
    const row=document.createElement('div');
    row.className='aircraft-management-row';
    const title=document.createElement('strong');
    const status=plane.grounded?`At ${base.city}`:plane.returnCityId
      ?`Returning to ${cityById.get(plane.returnCityId).city}`:plane.attack?'Attacking':plane.target?'Flying':'Waiting';
    title.textContent=`${definition.name} #${plane.id} · ${status}`;
    const stats=document.createElement('p');
    stats.textContent=`Base ${base.city} · Range ${definition.range} · Speed ${definition.speed}/day · Crew ${definition.manpower} · Upkeep €${window.ECONOMY.formatMoney(definition.upkeep)}/month`;
    row.append(title,stats);
    const combat=document.createElement('p');
    combat.textContent=`Strike damage ${definition.attack||0}/day · Air combat stats (not active): Air attack ${definition.AirAttack||0} · Air defence ${definition.AirDefence} · Max health ${definition.AirMaxHealth.toLocaleString('en-US')}`;
    row.appendChild(combat);
    const button=document.createElement('button');
    button.type='button';
    button.dataset.aircraftId=String(plane.id);
    button.dataset.action=plane.grounded?'deploy':'recall';
    button.textContent=plane.grounded?'Deploy':'Return to this airport';
    button.disabled=plane.grounded?plane.baseCityId!==cityId:plane.returnCityId===cityId;
    row.appendChild(button);
    if(definition.capacity){
      const count=plane.cargo.reduce((sum,troop)=>sum+getTroopCount(troop),0);
      const cargo=document.createElement('p');
      cargo.textContent=`Troops aboard: ${count}/${definition.capacity}`+(count
        ?` · ${plane.cargo.map(troop=>`${GROUND_UNITS[troop.type].name} ×${getTroopCount(troop)}`).join(', ')}`:'');
      row.appendChild(cargo);
      const drop=document.createElement('button');
      drop.type='button';drop.dataset.aircraftId=String(plane.id);drop.dataset.action='drop';
      drop.textContent='Drop troops';drop.disabled=!count||Boolean(plane.target);
      row.appendChild(drop);
      const atBase=plane.baseCityId===cityId&&!plane.target&&Math.hypot(plane.x-base.x,plane.y-base.y)<0.01;
      if(atBase&&count<definition.capacity){
        const troops=troopsByRegion.get(regionId).filter(troop=>!troop.movement);
        if(troops.length){
          const label=document.createElement('label');
          label.textContent='Load troops: ';
          const select=document.createElement('select');
          select.className='aircraft-troop-select';
          troops.forEach(troop=>{
            const option=document.createElement('option');
            option.value=String(troop.id);
            option.textContent=`${GROUND_UNITS[troop.type].name} #${troop.id} ×${getTroopCount(troop)}`;
            select.appendChild(option);
          });
          label.appendChild(select);
          const amount=document.createElement('input');
          amount.type='number';amount.className='aircraft-troop-amount';
          amount.min='1';amount.max=String(definition.capacity-count);amount.value='1';
          amount.setAttribute('aria-label','Number of troops to load');
          const load=document.createElement('button');
          load.type='button';load.dataset.aircraftId=String(plane.id);load.dataset.action='load';
          load.textContent='Load';
          row.append(label,amount,load);
        }
      }
    }
    list.appendChild(row);
  });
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
  renderShipMarkers();
  renderAircraftMarkers();
  constructionMarkers.forEach(marker=>{
    const nationId=owner[marker.dataset.region];
    marker.setAttribute('display',nationId===me||isAtWarWith(nationId)?'inline':'none');
  });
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
  selectedShipId=null;
  selectedAircraftId=null;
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
  aircraft.length=0;
  nextAircraftId=1;
  selectedAircraftId=null;
  ships.length=0;
  nextShipId=1;
  selectedShipId=null;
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
  updateShipMarkerSizes();
  updateAircraftMarkerSizes();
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
function aircraftAttackFromMarker(element){
  const shipMarker=element.closest('.ship-marker');
  if(shipMarker){
    const ship=ships.find(item=>item.id===Number(shipMarker.dataset.shipId));
    if(ship&&ship.ownerId!==me)return {kind:'ship',shipId:ship.id,ownerId:ship.ownerId};
  }
  const troopMarker=element.closest('.troop-marker');
  if(troopMarker&&owner[troopMarker.dataset.region]!==me){
    return {kind:'troops',ownerId:owner[troopMarker.dataset.region],
      unitIds:troopMarker.dataset.unitIds.split(',').map(Number)};
  }
  const building=element.closest('.construction-marker');
  if(building&&owner[building.dataset.region]!==me){
    return {kind:'building',ownerId:owner[building.dataset.region],regionId:building.dataset.region,
      buildingId:building.dataset.building,cityId:building.dataset.cityId||null};
  }
  return null;
}
function attackWithSelectedAircraft(element){
  const attack=aircraftAttackFromMarker(element);
  if(!attack)return false;
  const plane=aircraft.find(item=>item.id===selectedAircraftId);
  const result=orderAircraftAttack(plane,attack);
  if(result.success){
    selectedAircraftId=null;
    renderAircraftMarkers();
  }
  showBattleMessage(null,result.message);
  return true;
}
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
    const aircraftMarker=e.target.closest('.aircraft-marker');
    if(aircraftMarker){
      selectAircraft(Number(aircraftMarker.dataset.aircraftId));
      P.delete(e.pointerId);
      return;
    }
    if(selectedAircraftId!==null){
      if(attackWithSelectedAircraft(e.target)){
        P.delete(e.pointerId);
        return;
      }
      const plane=aircraft.find(item=>item.id===selectedAircraftId&&item.ownerId===me&&!item.grounded);
      const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      if(!plane||!aircraftInRange(plane,point)){
        showBattleMessage(null,'Choose a destination inside the aircraft base range.');
      }else{
        plane.target={x:point.x,y:point.y};
        plane.attack=null;
        plane.returnCityId=null;
        selectedAircraftId=null;
        renderAircraftMarkers();
        showBattleMessage(null,`${AIR_UNITS[plane.type].name} is flying.`);
      }
      P.delete(e.pointerId);
      return;
    }
    const shipMarker=e.target.closest('.ship-marker');
    if(shipMarker){
      selectShip(Number(shipMarker.dataset.shipId));
      P.delete(e.pointerId);
      return;
    }
    if(selectedShipId!==null){
      const ship=ships.find(item=>item.id===selectedShipId&&item.ownerId===me);
      const troopTarget=e.target.closest('.troop-marker');
      const cityTarget=e.target.closest('.city-dot,.city-label');
      const buildingTarget=e.target.closest('.construction-marker');
      const regionTarget=e.target.closest('.r');
      const attackRegionId=troopTarget?(troopTarget.dataset.renderRegion||troopTarget.dataset.region)
        :cityTarget?cityById.get(cityTarget.dataset.cityId)?.regionId
        :buildingTarget?buildingTarget.dataset.region:regionTarget?.id;
      if(attackRegionId){
        const result=orderShipBombardment(ship,attackRegionId);
        showBattleMessage(null,result.message);
        if(result.success){selectedShipId=null;renderShipMarkers();}
        P.delete(e.pointerId);
        return;
      }
      const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      if(!ship||!isWaterPoint(point)){
        showBattleMessage(null,'Choose a destination on water. Press Esc to cancel.');
      }else if(!shipInRange(ship,point)){
        showBattleMessage(null,'Choose a destination inside the ship base range.');
      }else{
        const route=getShipWaterRoute(ship,point);
        if(!route)showBattleMessage(null,'No navigable water route found. Try a closer destination.');
        else{
          ship.route=route;
          ship.returningPortId=null;
          ship.attackRegionId=null;
          ship.attackOwnerId=null;
          selectedShipId=null;
          renderShipMarkers();
          showBattleMessage(null,`${NAVAL_ASSETS[ship.type].name} is moving.`);
        }
      }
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
window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&selectedAircraftId!==null){
    selectedAircraftId=null;
    renderAircraftMarkers();
    showBattleMessage(null,'Aircraft movement cancelled.');
    return;
  }
  if(event.key==='Escape'&&selectedShipId!==null){
    selectedShipId=null;
    renderShipMarkers();
    showBattleMessage(null,'Ship movement cancelled.');
    return;
  }
});
svg.addEventListener('keydown',event=>{
  if(pendingConstructionPlacement)return;
  if(selectedAircraftId!==null&&(event.key==='Enter'||event.key===' ')
    &&attackWithSelectedAircraft(event.target)){
    event.preventDefault();
    return;
  }
  const plane=event.target.closest('.aircraft-marker');
  if(plane&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    selectAircraft(Number(plane.dataset.aircraftId));
    return;
  }
  const ship=event.target.closest('.ship-marker');
  if(ship&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    selectShip(Number(ship.dataset.shipId));
    return;
  }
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
$('construction-manage-ships').addEventListener('click',()=>{
  if(!activeConstruction||activeConstruction.buildingId!=='port'
    ||owner[activeConstruction.regionId]!==me||getPortLevel(activeConstruction.cityId||statePortId(activeConstruction.regionId))<1)return;
  shipManagementOpen=!shipManagementOpen;
  $('ship-management').hidden=!shipManagementOpen;
  $('construction-manage-ships').setAttribute('aria-expanded',String(shipManagementOpen));
  $('ship-management-notice').textContent='';
  updateShipManagement();
});
$('construction-manage-aircraft').addEventListener('click',()=>{
  if(!activeConstruction||activeConstruction.buildingId!=='airport'
    ||owner[activeConstruction.regionId]!==me||cityBuildings.get(activeConstruction.cityId).airport<1)return;
  aircraftManagementOpen=!aircraftManagementOpen;
  $('aircraft-management').hidden=!aircraftManagementOpen;
  $('construction-manage-aircraft').setAttribute('aria-expanded',String(aircraftManagementOpen));
  $('aircraft-management-notice').textContent='';
  updateAircraftManagement();
});
$('aircraft-management-list').addEventListener('click',event=>{
  const button=event.target.closest('button[data-aircraft-id]');
  if(!button||!activeConstruction||!aircraftManagementOpen)return;
  const row=button.closest('.aircraft-management-row');
  const select=row.querySelector('.aircraft-troop-select');
  const amount=row.querySelector('.aircraft-troop-amount');
  const result=manageAircraft(Number(button.dataset.aircraftId),activeConstruction.cityId,button.dataset.action,
    select?Number(select.value):null,amount?Number(amount.value):null);
  $('aircraft-management-notice').textContent=result.message;
  if(result.success)render({regionIds:[],updateBorders:false,updateLabels:false});
  updateAircraftManagement();
  $('construction-manage-aircraft').focus();
});
$('ship-management-list').addEventListener('click',event=>{
  const button=event.target.closest('button[data-ship-id]');
  if(!button||!activeConstruction||!shipManagementOpen)return;
  const result=manageShipAtPort(Number(button.dataset.shipId),activeConstruction.cityId||statePortId(activeConstruction.regionId),button.dataset.action);
  $('ship-management-notice').textContent=result.message;
  if(result.success)renderShipMarkers();
  updateShipManagement();
  const replacement=$('ship-management-list').querySelector(`button[data-ship-id="${button.dataset.shipId}"]`);
  if(replacement&&!replacement.disabled)replacement.focus();
  else $('construction-manage-ships').focus();
});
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
    const buttons=[...$('construction-interface-card').querySelectorAll('button:not(:disabled)')]
      .filter(button=>button.getClientRects().length>0);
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
