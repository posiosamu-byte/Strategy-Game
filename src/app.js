const N=window.NATIONS,R=window.REGIONS;
if(!N||!R)throw new Error('Nation and region data failed to load. Make sure country.js loads before app.js.');
const MAPW=2600,MAPH=2540;
const home=id=>R[id].owner||id;
const nationIds=Object.keys(N);
const ids=Object.keys(R),$=i=>document.getElementById(i);
const svg=$('map'),land=$('land'),tip=$('tip'),cityLayer=$('cities'),labels=$('labels');
const svgNamespace='http://www.w3.org/2000/svg';

function validateMapData(borderElements){
  const errors=[];
  const regionIdSet=new Set(ids);
  const nationIdSet=new Set(nationIds);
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
  for(const region of Object.values(R))regionCounts[region.owner]=(regionCounts[region.owner]||0)+1;
  for(const [id,nation] of Object.entries(N)){
    if(nation.count!==undefined&&nation.count!==regionCounts[id])errors.push(`Nation "${id}" has an incorrect region count.`);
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
  marker.setAttribute('r',capital?2.5:1.75);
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
ids.forEach(id=>{
  const initial=R[id].owner||id;
  owner[id]=initialOwner[id]=initial;
  initialCount[initial]=(initialCount[initial]||0)+1;
  regionIdsByOwner.get(initial).add(id);
});
const regions=new Map(ids.map(id=>[id,$(id)]));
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
// A virtual nation is never captured itself; it just keeps owning whatever states are left to it.
nationIds.filter(id=>N[id].virtual).forEach(id=>{owner[id]=initialOwner[id]=id});
const col=id=>N[owner[id]].color;
function setRegionOwner(id,nextOwner){
  const previousOwner=owner[id];
  if(previousOwner===nextOwner)return;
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
const nationGui=$('nation-gui');
const controlPanel=$('control-panel');

function updateNationFlag(){
  nationGui.contentWindow.postMessage({
    type:'controlled-nation',
    flagTag:N[me].flagTag||me,
    name:N[me].name
  },'*');
}
nationGui.addEventListener('load',updateNationFlag);

function postControlState(){
  const selectedNeighbors=sel?[...neighborsByRegion.get(sel)]:[];
  const selected=sel?{
    id:sel,
    name:R[sel].name,
    homeName:N[home(sel)].name,
    coreName:N[R[sel].core].name,
    ownerId:owner[sel],
    ownerName:N[owner[sel]].name,
    canAnnex:owner[sel]!==me&&hasAdjacentTerritory(sel,me),
    neighbors:selectedNeighbors.map(id=>({
      id,
      name:R[id].name+(home(id)!==home(sel)?` (${N[home(id)].name})`:''),
      ownerName:N[owner[id]].name,
      color:col(id)
    }))
  }:null;
  controlPanel.contentWindow.postMessage({
    type:'control-state',
    playerId:me,
    playerName:N[me].name,
    heldCount:regionIdsByOwner.get(me).size,
    totalRegions:ids.length,
    selected
  },'*');
}
controlPanel.addEventListener('load',postControlState);
window.addEventListener('message',event=>{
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
    dirtyLabels.add(owner[sel]);dirtyLabels.add(me);
    setRegionOwner(sel,me);
    render({regionIds:[sel]});
  }else if(action==='reset'){
    resetGame();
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
  label.textContent=id==='ba'?'Bosnia':N[id].name;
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
  const zoomScale=2050/vb.w;
  labelRecords.slice().sort((a,b)=>b.area-a.area).forEach(({id,label,point,baseFontSize})=>{
    label.style.fontSize=`${Math.min(96,baseFontSize*zoomScale)}px`;
    if(owner[id]!==id||!point){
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
  postControlState();
  if(updateLabels){
    updateLabelTerritories();
    layoutLabels();
  }
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id){
  const previous=sel;
  sel=id;
  land.appendChild(regions.get(id));
  const regionIds=previous&&previous!==id?[previous,id]:[id];
  render({regionIds,updateBorders:false,updateLabels:false});
}

// Palauttaa kaikki omistukset alkuasentoon.
function resetGame(){
  regionIdsByOwner.forEach(regions=>regions.clear());
  ids.forEach(id=>{
    owner[id]=initialOwner[id];
    regionIdsByOwner.get(owner[id]).add(id);
  });
  labelRecords.forEach(record=>dirtyLabels.add(record.id));
  sel=null;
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
  updateCityLabelSizes();
  layoutLabels();
};
function zoom(f,cx,cy){
  const p=new DOMPoint(cx,cy).matrixTransform(svg.getScreenCTM().inverse());
  const nw=Math.min(MAPW,Math.max(40,vb.w*f));f=nw/vb.w;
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
    const id=t.id;tip.textContent=R[id].name+(home(id)!==id?`, ${N[home(id)].name}`:'')+(owner[id]!==home(id)?` (held by ${N[owner[id]].name})`:'');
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
    const t=e.target.closest('.r');
    if(t)select(t.id);else{
      const previous=sel;
      sel=null;
      render({regionIds:previous?[previous]:[],updateBorders:false,updateLabels:false});
    }
  }
  P.delete(e.pointerId);
};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('pointerleave',()=>{tip.hidden=true});
render();


// VÄLIAIKANEN KOODI !!!!!!!!!!!!!!!!!!!!!!!!!!!

svg.addEventListener('click', (event) => {
  const svgEl = /** @type {SVGSVGElement} */ (svg);
  const pt = svgEl.createSVGPoint();
  pt.x = event.clientX;
  pt.y = event.clientY;

  const svgCoords = pt.matrixTransform(svgEl.getScreenCTM().inverse());
  const x = Math.round(svgCoords.x);
  const y = Math.round(svgCoords.y);

  const text = `${x}, ${y}`; // jos haluat ilman pilkkua, käytä `${x} ${y}`
  navigator.clipboard?.writeText(text).catch(() => {});
  console.log('Kopioitu:', text);
});

window.addEventListener('resize',()=>{
  updateCityLabelSizes();
  layoutLabels();
});
render();
