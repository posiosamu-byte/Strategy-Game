const N=window.NATIONS,R=window.REGIONS;
if(!N||!R)throw new Error('Nation and region data failed to load. Make sure country.js loads before app.js.');
const FORMABLE_NATIONS=window.FORMABLE_NATIONS;
const SOVIET_UNION=FORMABLE_NATIONS&&FORMABLE_NATIONS.sovietUnion;
const GERMAN_REICH=FORMABLE_NATIONS&&FORMABLE_NATIONS.germanReich;
const isValidFormableNation=nation=>nation&&typeof nation.name==='string'&&nation.name.trim()
  &&typeof nation.color==='string'&&nation.color
  &&typeof nation.flagTag==='string'&&nation.flagTag
  &&Array.isArray(nation.coreNations)&&nation.coreNations.length>0;
if(!isValidFormableNation(SOVIET_UNION)||!isValidFormableNation(GERMAN_REICH)){
  throw new Error('Formable-nation data failed to load. Make sure formable_nations.js loads before app.js.');
}
const MAPW=2600,MAPH=2540;
const MIN_MAP_ZOOM_WIDTH=40;
const CAPITAL_MARKER_RADIUS=2.5,MINOR_CITY_MARKER_RADIUS=2.25;
const CITY_SHRINK_START_WIDTH=400,CITY_SHRINK_END_WIDTH=50;
const COUNTRY_LABEL_CLOSE_ZOOM_SHRINK=0.15;
const home=id=>R[id].owner||id;
const nationIds=Object.keys(N);
const ids=Object.keys(R),$=i=>document.getElementById(i);
const formableCoreNationIds=[...new Set(Object.values(FORMABLE_NATIONS).flatMap(nation=>nation.coreNations))];
const regionsByCoreNation=new Map(formableCoreNationIds.map(id=>[id,[]]));
ids.forEach(id=>{
  const coreRegions=regionsByCoreNation.get(R[id].core);
  if(coreRegions)coreRegions.push(id);
});
let sovietUnionFormed=false;
let germanReichFormed=false;
const nationName=id=>id==='ru'&&sovietUnionFormed?SOVIET_UNION.name
  :id==='de'&&germanReichFormed?GERMAN_REICH.name:N[id].name;
const nationColor=id=>id==='ru'&&sovietUnionFormed?SOVIET_UNION.color
  :id==='de'&&germanReichFormed?GERMAN_REICH.color:N[id].color;
const svg=$('map'),land=$('land'),tip=$('tip'),cityLayer=$('cities'),labels=$('labels');
const troopLayer=$('troops-layer');
const timeGui=$('time-gui');
const troopInterfaceOverlay=$('troop-interface'),troopInterfaceFrame=$('troop-interface-frame');
const superEventOverlay=$('super-event'),superEventTitle=$('super-event-title'),superEventSubtitle=$('super-event-subtitle');
const superEventStory=$('super-event-story'),superEventVideo=$('super-event-video'),superEventVideoSource=$('super-event-video-source');
const superEventVideoPlaceholder=$('super-event-video-placeholder');
const superEventVideoPath=$('super-event-video-path'),superEventAudio=$('super-event-audio');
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
  const marker=document.createElementNS(svgNamespace,'circle');
  marker.setAttribute('cx',x);
  marker.setAttribute('cy',y);
  marker.setAttribute('r',capital?CAPITAL_MARKER_RADIUS:MINOR_CITY_MARKER_RADIUS);
  marker.classList.add('city-dot');
  if(capital)marker.classList.add('capital');

  const label=document.createElementNS(svgNamespace,'text');
  label.setAttribute('x',x);
  label.setAttribute('y',y);
  label.setAttribute('dominant-baseline','central');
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
ids.forEach(id=>{
  const initial=R[id].owner||id;
  owner[id]=initialOwner[id]=initial;
  initialCount[initial]=(initialCount[initial]||0)+1;
  regionIdsByOwner.get(initial).add(id);
});
const regions=new Map(ids.map(id=>[id,$(id)]));
const cityIncomeByRegion=new Map(ids.map(id=>[id,0]));
const cityRegionPaths=ids.map(id=>[id,regions.get(id)]);
CITIES.forEach(cityData=>{
  const {city,x,y}=cityData;
  const point=new DOMPoint(x,y);
  const cityRegion=cityRegionPaths.find(([,path])=>path.isPointInFill(point))
    ||cityRegionPaths.reduce((nearest,candidate)=>{
      const nearestAnchor=R[nearest[0]].lp,candidateAnchor=R[candidate[0]].lp;
      const nearestDistance=(nearestAnchor[0]-x)**2+(nearestAnchor[1]-y)**2;
      const candidateDistance=(candidateAnchor[0]-x)**2+(candidateAnchor[1]-y)**2;
      return candidateDistance<nearestDistance?candidate:nearest;
    });
  cityData.regionId=cityRegion[0];
  cityIncomeByRegion.set(cityRegion[0],cityIncomeByRegion.get(cityRegion[0])+money[city]);
});
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
const edges=borderElements.map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
let moneyBalance=0;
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
function canReformSovietUnion(){
  return me==='ru'&&!sovietUnionFormed&&getSovietCoreProgress().every(core=>core.complete);
}
function canReformGermanReich(){
  return me==='de'&&!germanReichFormed&&getGermanReichCoreProgress().every(core=>core.complete);
}
// A virtual nation is never captured itself; it just keeps owning whatever states are left to it.
nationIds.filter(id=>N[id].virtual).forEach(id=>{owner[id]=initialOwner[id]=id});
window.POPULATION_DATA.updateControlledPopulations(owner,true);
const col=id=>nationColor(owner[id]);
function setRegionOwner(id,nextOwner){
  const previousOwner=owner[id];
  if(previousOwner===nextOwner)return;
  const cityIncome=cityIncomeByRegion.get(id);
  if(previousOwner===me)moneyBalance-=cityIncome;
  if(nextOwner===me)moneyBalance+=cityIncome;
  regionIdsByOwner.get(previousOwner).delete(id);
  regionIdsByOwner.get(nextOwner).add(id);
  owner[id]=nextOwner;
}
const requestedCountry=new URLSearchParams(window.location.search).get('country');
let me='de',sel=null;
if(requestedCountry){
  if(N[requestedCountry])me=requestedCountry;
  else console.error(`Unknown playable country "${requestedCountry}".`);
}
function calculateMoneyBalance(){
  return [...cityIncomeByRegion].reduce(
    (total,[regionId,income])=>total+(owner[regionId]===me?income:0),
    0
  );
}
moneyBalance=calculateMoneyBalance();
const nationGui=$('nation-gui');
const controlPanel=$('control-panel');

function postEconomyState(){
  postTimeState();
}

function updateNationFlag(){
  nationGui.contentWindow.postMessage({
    type:'controlled-nation',
    flagTag:me==='ru'&&sovietUnionFormed?SOVIET_UNION.flagTag
      :me==='de'&&germanReichFormed?GERMAN_REICH.flagTag:N[me].flagTag||me,
    name:nationName(me)
  },'*');
  postTimeState();
}
nationGui.addEventListener('load',updateNationFlag);

function postTimeState(){
  if(!timeGui.contentWindow)return;
  const nation=N[me];
  if(!Number.isFinite(nation.population)||!Number.isFinite(nation.populationChangePercent)
    ||!Number.isSafeInteger(moneyBalance)||moneyBalance<0){
    throw new Error(`Population or treasury data is unavailable for controlled nation "${me}".`);
  }
  timeGui.contentWindow.postMessage({
    type:'time-state',
    ...GameTime.state,
    money:moneyBalance,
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
GameTime.onDay(date=>{
  window.POPULATION_DATA.updateDaily(date,owner);
  if(date.getUTCDate()===1){
    const monthlyIncome=calculateMoneyBalance();
    moneyBalance+=monthlyIncome;
  }
  postEconomyState();
});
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
});

function postControlState(){
  const selectedNeighbors=sel?[...neighborsByRegion.get(sel)]:[];
  const sovietCoreProgress=me==='ru'?getSovietCoreProgress():[];
  const germanCoreProgress=me==='de'?getGermanReichCoreProgress():[];
  const selected=sel?{
    id:sel,
    name:R[sel].name,
    homeName:nationName(home(sel)),
    coreName:nationName(R[sel].core),
    ownerId:owner[sel],
    ownerName:nationName(owner[sel]),
    canAnnex:owner[sel]!==me&&hasAdjacentTerritory(sel,me),
    canAnnexNation:owner[sel]!==me,
    annexNationRegionCount:regionIdsByOwner.get(owner[sel]).size,
    troops:troopsByRegion.get(sel),
    movingTroopId:troopMoveSelection&&troopMoveSelection.fromRegionId===sel?troopMoveSelection.unitId:null,
    moveTargets:owner[sel]===me
      ?[...neighborsByRegion.get(sel)].filter(id=>owner[id]===me).map(id=>({id,name:R[id].name}))
      :[],
    neighbors:selectedNeighbors.map(id=>({
      id,
      name:R[id].name+(home(id)!==home(sel)?` (${nationName(home(id))})`:'' ),
      ownerName:nationName(owner[id]),
      color:col(id)
    }))
  }:null;
  controlPanel.contentWindow.postMessage({
    type:'control-state',
    playerId:me,
    playerName:nationName(me),
    heldCount:regionIdsByOwner.get(me).size,
    totalRegions:ids.length,
    sovietUnionFormed,
    canReformSovietUnion:canReformSovietUnion(),
    sovietCoreProgress,
    germanReichFormed,
    canReformGermanReich:canReformGermanReich(),
    germanCoreProgress,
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
    const troop=troops.find(unit=>unit.id===unitId);
    if(!troop){
      console.error('Troop interface requested an action for a unit not stationed in this state.');
      return;
    }
    if(action==='disband-unit'){
      troops.splice(troops.indexOf(troop),1);
      if(!troops.length)closeTroopInterface();
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='merge-units'){
      const sameType=troops.filter(unit=>unit.type===troop.type);
      if(sameType.length<2){
        console.error('Troop interface requested a merge without another matching unit.');
        return;
      }
      troop.count=sameType.reduce((total,unit)=>total+(unit.count||1),0);
      const mergedUnits=new Set(sameType.filter(unit=>unit!==troop));
      for(let index=troops.length-1;index>=0;index--){
        if(mergedUnits.has(troops[index]))troops.splice(index,1);
      }
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='begin-troop-move'){
      const hasOwnedDestination=[...neighborsByRegion.get(regionId)].some(id=>owner[id]===me);
      if(!hasOwnedDestination){
        console.error('Troop interface requested a move with no adjacent owned state.');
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
  }else if(action==='annex'){
    if(!sel||owner[sel]===me||!hasAdjacentTerritory(sel,me)){
      console.error('Control panel requested an invalid annexation.');
      return;
    }
    const formerOwner=owner[sel];
    dirtyLabels.add(formerOwner);dirtyLabels.add(me);
    setRegionOwner(sel,me);
    window.POPULATION_DATA.updateControlledPopulations(owner);
    postEconomyState();
    render({regionIds:[sel]});
  }else if(action==='annex-nation'){
    if(!sel||owner[sel]===me){
      console.error('Control panel requested an invalid nation annexation.');
      return;
    }
    const formerOwner=owner[sel];
    const annexedRegions=[...regionIdsByOwner.get(formerOwner)];
    dirtyLabels.add(formerOwner);dirtyLabels.add(me);
    annexedRegions.forEach(id=>setRegionOwner(id,me));
    window.POPULATION_DATA.updateControlledPopulations(owner);
    postEconomyState();
    render({regionIds:annexedRegions});
  }else if(action==='recruit-unit'){
    const unit=GROUND_UNITS[event.data.unitId];
    if(!sel||id!==sel||owner[sel]!==me||event.data.unitId!=='infantry'||!unit){
      console.error('Control panel requested an invalid troop recruitment.');
      return;
    }
    if(!Number.isFinite(unit.money)||unit.money<0){
      console.error(`Troop "${event.data.unitId}" has an invalid recruitment cost.`);
      return;
    }
    if(moneyBalance<unit.money){
      controlPanel.contentWindow.postMessage({
        type:'recruitment-result',
        success:false,
        reason:'insufficient-funds',
        cost:unit.money,
        balance:moneyBalance
      },'*');
      return;
    }
    moneyBalance-=unit.money;
    troopsByRegion.get(sel).push({id:nextTroopId++,type:event.data.unitId});
    render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({
      type:'recruitment-result',
      success:true,
      cost:unit.money,
      balance:moneyBalance
    },'*');
  }else if(action==='begin-troop-move'){
    const troop=sel&&troopsByRegion.get(sel).find(unit=>unit.id===event.data.unitId);
    if(!sel||id!==sel||owner[sel]!==me||!troop){
      console.error('Control panel requested an invalid troop move.');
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
    showSuperEvent(window.RS_SUPER_EVENT);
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
      record.area=0;record.point=null;record.baseFontSize=9;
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
    record.baseFontSize=Math.max(9,Math.min(36,12*Math.sqrt(area/42000)));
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
    if(vb.w<=MIN_MAP_ZOOM_WIDTH||owner[id]!==id||!point){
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
  troopsByRegion.forEach((troops,id)=>{
    if(!troops.length)return;
    const typeCounts=new Map();
    troops.forEach(unit=>typeCounts.set(unit.type,(typeCounts.get(unit.type)||0)+(unit.count||1)));
    const [x,y]=R[id].lp;
    [...typeCounts].forEach(([type,count],index)=>{
      if(!GROUND_UNITS[type]){
        console.error(`Cannot render unknown troop type "${type}".`);
        return;
      }
      const offset=(index-(typeCounts.size-1)/2)*19;
      const marker=document.createElementNS(svgNamespace,'g');
      marker.classList.add('troop-marker');
      marker.setAttribute('transform',`translate(${x+offset} ${y})`);
      marker.setAttribute('data-region',id);
      marker.setAttribute('role','button');
      marker.setAttribute('tabindex','0');
      marker.setAttribute('aria-label',`Manage ${count} ${GROUND_UNITS[type].name}${count===1?'':' units'} in ${R[id].name}`);
      const title=document.createElementNS(svgNamespace,'title');
      title.textContent=`${count} ${GROUND_UNITS[type].name}${count===1?'':' units'} in ${R[id].name}`;
      const hitArea=document.createElementNS(svgNamespace,'rect');
      hitArea.classList.add('troop-hit-area');
      hitArea.setAttribute('x','-13');
      hitArea.setAttribute('y','-13');
      hitArea.setAttribute('width','26');
      hitArea.setAttribute('height','26');
      const tile=document.createElementNS(svgNamespace,'rect');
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
      image.setAttribute('href',`../troops/unit_sprite/${type}.png`);
      image.setAttribute('preserveAspectRatio','xMidYMid meet');
      marker.append(title,hitArea,tile,image);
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
  });
}

function postTroopInterfaceState(){
  if(!activeTroopRegion)return;
  const troops=troopsByRegion.get(activeTroopRegion);
  if(!troops)return;
  troopInterfaceFrame.contentWindow.postMessage({
    type:'troop-interface-state',
    regionId:activeTroopRegion,
    name:R[activeTroopRegion].name,
    units:troops,
    movingTroopId:troopMoveSelection&&troopMoveSelection.fromRegionId===activeTroopRegion
      ?troopMoveSelection.unitId
      :null,
    moveTargets:[...neighborsByRegion.get(activeTroopRegion)]
      .filter(id=>owner[id]===me)
      .map(id=>({id,name:R[id].name}))
  },'*');
}

function openTroopInterface(regionId){
  if(!regions.has(regionId)||owner[regionId]!==me||!troopsByRegion.get(regionId).length)return;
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
    e.style.fill=col(owner[id]);
    e.style.stroke=id===sel?'':col(owner[id]); // peittää maiden välisen hiusraon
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
    regions.get(id).classList.toggle(
      'move-target',
      Boolean(troopMoveSelection
        && owner[id]===me
        && neighborsByRegion.get(troopMoveSelection.fromRegionId).has(id))
    );
  });
  renderTroopMarkers();
  postEconomyState();
  postControlState();
  postTroopInterfaceState();
  if(updateLabels){
    updateLabelTerritories();
    layoutLabels();
  }
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id){
  if(troopMoveSelection&&id!==troopMoveSelection.fromRegionId)troopMoveSelection=null;
  const previous=sel;
  sel=id;
  land.appendChild(regions.get(id));
  const regionIds=previous&&previous!==id?[previous,id]:[id];
  render({regionIds,updateBorders:false,updateLabels:false});
}

function moveSelectedTroop(destinationId){
  if(!troopMoveSelection
    ||owner[destinationId]!==me
    ||!neighborsByRegion.get(troopMoveSelection.fromRegionId).has(destinationId)){
    return false;
  }
  const sourceTroops=troopsByRegion.get(troopMoveSelection.fromRegionId);
  const troopIndex=sourceTroops.findIndex(unit=>unit.id===troopMoveSelection.unitId);
  if(troopIndex<0){
    console.error('Selected troop is no longer stationed in its source state.');
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    return false;
  }
  const [troop]=sourceTroops.splice(troopIndex,1);
  troopsByRegion.get(destinationId).push(troop);
  troopMoveSelection=null;
  select(destinationId);
  return true;
}

// Palauttaa kaikki omistukset alkuasentoon.
function resetGame(){
  troopMoveSelection=null;
  troopsByRegion.forEach(troops=>troops.length=0);
  nextTroopId=1;
  regionIdsByOwner.forEach(regions=>regions.clear());
  ids.forEach(id=>{
    owner[id]=initialOwner[id];
    regionIdsByOwner.get(owner[id]).add(id);
  });
  moneyBalance=calculateMoneyBalance();
  window.POPULATION_DATA.updateControlledPopulations(owner,true);
  sovietUnionFormed=false;
  germanReichFormed=false;
  labelRecords.forEach(record=>{
    record.label.textContent=record.id==='ba'?'Bosnia':nationName(record.id);
    dirtyLabels.add(record.id);
  });
  sel=null;
  updateNationFlag();
  render();
}

updateNationFlag();

// ---- Zoomaus, panorointi ja kartalla klikkaaminen ----
const vb={x:0,y:0,w:MAPW,h:MAPH};
// Muuttaa SVG:n näkyvää aluetta (viewBox).
const apply=()=>{
  vb.x=Math.max(0,Math.min(MAPW-vb.w,vb.x));
  vb.y=Math.max(0,Math.min(MAPH-vb.h,vb.y));
  svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  cityLayer.classList.toggle('labels-visible',vb.w<=650);
  cityLayer.classList.toggle('minor-cities-visible',vb.w<=500);
  updateCityLabelSizes();
  layoutLabels();
};
function zoom(f,cx,cy){
  const p=new DOMPoint(cx,cy).matrixTransform(svg.getScreenCTM().inverse());
  const nw=Math.min(MAPW,Math.max(MIN_MAP_ZOOM_WIDTH,vb.w*f));f=nw/vb.w;
  vb.x=p.x-(p.x-vb.x)*f;vb.y=p.y-(p.y-vb.y)*f;vb.w=nw;vb.h*=f;apply();
}
svg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.15:1/1.15,e.clientX,e.clientY)},{passive:false});
document.querySelectorAll('#zoom button').forEach(b=>b.onclick=()=>{
  const z=+b.dataset.z,r=svg.getBoundingClientRect();
  if(!z){Object.assign(vb,{x:0,y:0,w:MAPW,h:MAPH});apply()}else zoom(z,r.left+r.width/2,r.top+r.height/2)});

// P tallentaa jokaisen aktiivisen hiiren tai sormen koordinaatit.
const P=new Map();let moved=0,last=0;
const dist=()=>{const v=[...P.values()];return v.length===2?Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y):0};
svg.addEventListener('pointerdown',e=>{P.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;last=dist()});
svg.addEventListener('pointermove',e=>{
  const p=P.get(e.pointerId);
  if(!p){
    // Hiirikohdistuksen päällä oleva maa näytetään pienenä vihjeenä.
    const t=e.target.closest('.r');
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
    const marker=e.target.closest('.troop-marker');
    const t=e.target.closest('.r');
    if(troopMoveSelection){
      const destinationId=marker?marker.dataset.region:t&&t.id;
      if(destinationId)moveSelectedTroop(destinationId);
    }else if(marker){
      openTroopInterface(marker.dataset.region);
    }else if(t)select(t.id);else{
      const previous=sel;
      sel=null;
      render({regionIds:previous?[previous]:[],updateBorders:false,updateLabels:false});
    }
  }
  P.delete(e.pointerId);
};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('pointerleave',()=>{tip.hidden=true});
svg.addEventListener('keydown',event=>{
  const marker=event.target.closest('.troop-marker');
  if(marker&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    openTroopInterface(marker.dataset.region);
  }
});
troopInterfaceFrame.addEventListener('load',postTroopInterfaceState);
$('troop-interface-close').addEventListener('click',closeTroopInterface);
troopInterfaceOverlay.addEventListener('click',event=>{
  if(event.target===troopInterfaceOverlay)closeTroopInterface();
});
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

window.addEventListener('resize',()=>{
  updateCityLabelSizes();
  layoutLabels();
});
render();
