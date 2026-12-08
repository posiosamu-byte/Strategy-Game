const D=window.COUNTRIES;
const MAPW=2600,MAPH=2540; // map canvas size in px (Europe + North Africa, Middle East, Persia, Central Asia)
const home=id=>D[id].owner||id; // nation that holds a region at the start of the game
// A nation with "virtual":true has no map shape of its own (e.g. Germany): it only owns the states
// that carry "owner":"de". Only ids with a shape on the map take part in the territory logic.
const nationIds=Object.keys(D);
const ids=nationIds.filter(id=>!D[id].virtual),$=i=>document.getElementById(i);
const svg=$('map'),land=$('land'),tip=$('tip'),cityLayer=$('cities'),labels=$('labels');
const svgNamespace='http://www.w3.org/2000/svg';

CITIES.forEach(({country,city,capital,x,y})=>{
  const marker=document.createElementNS(svgNamespace,'circle');
  marker.setAttribute('cx',x);
  marker.setAttribute('cy',y);
  marker.setAttribute('r',capital?5:3.5);
  marker.classList.add('city-dot');
  if(capital)marker.classList.add('capital');

  const label=document.createElementNS(svgNamespace,'text');
  label.setAttribute('x',x+8);
  label.setAttribute('y',y+5);
  label.classList.add('city-label');
  if(capital)label.classList.add('capital');
  label.textContent=city;

  const title=document.createElementNS(svgNamespace,'title');
  title.textContent=`${city}, ${country}`;

  cityLayer.append(title,marker,label);
});

// Pelitila: jokaisella alueella on omistava valtio ja oma värisävy.
const owner={},initialOwner={};
const regions=new Map(ids.map(id=>[id,$(id)]));
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
const edges=[...document.querySelectorAll('#borders .b')].map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
ids.forEach(id=>{owner[id]=initialOwner[id]=D[id].owner||id});
// A virtual nation is never captured itself; it just keeps owning whatever states are left to it.
nationIds.filter(id=>D[id].virtual).forEach(id=>{owner[id]=initialOwner[id]=id});
const col=id=>D[owner[id]].color;
const requestedCountry=new URLSearchParams(window.location.search).get('country');
let me='de',sel=null;
if(requestedCountry){
  if(D[requestedCountry]&&!D[requestedCountry].owner)me=requestedCountry;
  else console.error(`Unknown playable country "${requestedCountry}".`);
}
const nationGui=$('nation-gui');
const controlPanel=$('control-panel');

function updateNationFlag(){
  nationGui.contentWindow.postMessage({
    type:'controlled-nation',
    flagTag:D[me].flagTag||me,
    name:D[me].name
  },'*');
}
nationGui.addEventListener('load',updateNationFlag);

function postControlState(){
  const selected=sel?{
    id:sel,
    name:D[sel].name,
    homeName:D[home(sel)].name,
    ownerId:owner[sel],
    ownerName:D[owner[sel]].name,
    canAnnex:owner[sel]!==me&&D[sel].n.some(id=>owner[id]===me),
    neighbors:D[sel].n.map(id=>({
      id,
      name:D[id].name+(home(id)!==home(sel)?` (${D[home(id)].name})`:''),
      ownerName:D[owner[id]].name,
      color:col(id)
    }))
  }:null;
  controlPanel.contentWindow.postMessage({
    type:'control-state',
    playerId:me,
    playerName:D[me].name,
    heldCount:ids.filter(id=>owner[id]===me).length,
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
    if(!sel||owner[sel]===me||!D[sel].n.some(neighbor=>owner[neighbor]===me)){
      console.error('Control panel requested an invalid annexation.');
      return;
    }
    dirtyLabels.add(owner[sel]);dirtyLabels.add(me);
    owner[sel]=me;
    render();
  }else if(action==='reset'){
    resetGame();
  }else{
    console.error(`Unknown control panel action "${action}".`);
  }
});

// Label anchor point and area of every region are precomputed in country.js ("lp" and "area").
const regionGeometry=new Map(ids.map(id=>[id,{id,path:regions.get(id),point:{x:D[id].lp[0],y:D[id].lp[1]},area:D[id].area}]));
const initialCount={};
ids.forEach(id=>{initialCount[initialOwner[id]]=(initialCount[initialOwner[id]]||0)+1});
const labelRecords=[];
nationIds.filter(id=>!D[id].owner).forEach(id=>{
  const label=document.createElement('span');
  label.classList.add('map-label');
  label.dataset.id=id;
  label.textContent=id==='ba'?'Bosnia':D[id].name;
  labels.appendChild(label);
  labelRecords.push({id,label,area:0,point:null,baseFontSize:9});
});

const dirtyLabels=new Set(labelRecords.map(record=>record.id));
function updateLabelTerritories(){
  labelRecords.forEach(record=>{
    const {id,label}=record;
    if(!dirtyLabels.has(id))return;
    const parts=ids.filter(regionId=>owner[regionId]===id).map(regionId=>regionGeometry.get(regionId));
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
    if(holdsOnlyOwn&&D[id].lp)point={x:D[id].lp[0],y:D[id].lp[1]};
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
function render(){
  ids.forEach(id=>{
    const e=regions.get(id);
    e.style.fill=col(owner[id]);
    e.style.stroke=id===sel?'':col(owner[id]); // peittää maiden välisen hiusraon
    e.classList.toggle('sel',id===sel);
    e.classList.toggle('mine',owner[id]===me);
  });
  edges.forEach(({el,a,b})=>{
    const oa=owner[a],ob=owner[b];
    el.classList.toggle('off',oa===ob);
    el.classList.toggle('hot',oa!==ob&&(oa===me||ob===me));
  });
  postControlState();
  updateLabelTerritories();
  layoutLabels();
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id){sel=id;land.appendChild(regions.get(id));render()}

// Palauttaa kaikki omistukset alkuasentoon.
function resetGame(){ids.forEach(i=>owner[i]=D[i].owner||i);labelRecords.forEach(record=>dirtyLabels.add(record.id));sel=null;render()}

updateNationFlag();

// ---- Zoomaus, panorointi ja kartalla klikkaaminen ----
const vb={x:0,y:0,w:MAPW,h:MAPH};
// Muuttaa SVG:n näkyvää aluetta (viewBox).
const apply=()=>{
  vb.x=Math.max(0,Math.min(MAPW-vb.w,vb.x));
  vb.y=Math.max(0,Math.min(MAPH-vb.h,vb.y));
  svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  cityLayer.classList.toggle('labels-visible',vb.w<=650);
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
    const id=t.id;tip.textContent=D[id].name+(home(id)!==id?`, ${D[home(id)].name}`:'')+(owner[id]!==home(id)?` (held by ${D[owner[id]].name})`:'');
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
    if(t)select(t.id);else{sel=null;render()}
  }
  P.delete(e.pointerId);
};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('pointerleave',()=>{tip.hidden=true});
window.addEventListener('resize',layoutLabels);
render();
