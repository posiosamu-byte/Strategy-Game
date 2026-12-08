const D=window.COUNTRIES;
const ids=Object.keys(D),$=i=>document.getElementById(i);
const svg=$('map'),land=$('land'),tip=$('tip'),cityLayer=$('cities'),labels=$('labels');
const svgNamespace='http://www.w3.org/2000/svg';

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
const owner={},initialOwner={};
const regions=new Map(ids.map(id=>[id,$(id)]));
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
const edges=[...document.querySelectorAll('#borders .b')].map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
ids.forEach(id=>{owner[id]=initialOwner[id]=D[id].owner||id});
const col=id=>D[owner[id]].color;
let me='de',sel=null;

function labelGeometry(path){
  const b=path.getBBox(),cols=32,rows=32,p=svg.createSVGPoint(),samples=[];
  let xTotal=0,yTotal=0;
  for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
    p.x=b.x+b.width*(col+.5)/cols;p.y=b.y+b.height*(row+.5)/rows;
    if(path.isPointInFill(p)){samples.push({x:p.x,y:p.y});xTotal+=p.x;yTotal+=p.y}
  }
  if(!samples.length)return{path,point:{x:b.x+b.width/2,y:b.y+b.height/2},area:b.width*b.height};
  const center={x:xTotal/samples.length,y:yTotal/samples.length};
  p.x=center.x;p.y=center.y;
  const point=path.isPointInFill(p)?center:samples.reduce((best,sample)=>
    Math.hypot(sample.x-center.x,sample.y-center.y)<Math.hypot(best.x-center.x,best.y-center.y)?sample:best
  );
  return{path,point,area:b.width*b.height*samples.length/(cols*rows)};
}

function widestSouthernPoint(path){
  const b=path.getBBox(),cols=160,rows=64,p=svg.createSVGPoint();
  let widest=null;
  const consider=(start,end,y)=>{
    if(start!==null&&(!widest||end-start>widest.width))widest={x:(start+end)/2,y,width:end-start};
  };
  for(let row=0;row<=rows;row++){
    const y=b.y+b.height*(.62+.28*row/rows);
    let start=null,end=null;
    for(let col=0;col<=cols;col++){
      const x=b.x+b.width*col/cols;
      p.x=x;p.y=y;
      if(path.isPointInFill(p)){if(start===null)start=x;end=x}
      else if(start!==null){consider(start,end,y);start=null}
    }
    if(start!==null)consider(start,end,y);
  }
  return widest?{x:widest.x,y:widest.y}:regionGeometry.get('no').point;
}

const regionGeometry=new Map(ids.map(id=>[id,{id,...labelGeometry(regions.get(id))}]));
const norwayLabelPoint=widestSouthernPoint(regions.get('no'));
function offsetRegionPoint(id,fraction){
  const {path,point}=regionGeometry.get(id),bounds=path.getBBox(),candidate=svg.createSVGPoint();
  candidate.x=point.x;candidate.y=point.y+bounds.height*fraction;
  return path.isPointInFill(candidate)?{x:candidate.x,y:candidate.y}:point;
}
const croatiaLabelPoint=offsetRegionPoint('hr',-.08);
const finlandLabelPoint=offsetRegionPoint('fi',.08);
const labelRecords=[];
ids.filter(id=>!D[id].owner).forEach(id=>{
  const label=document.createElement('span');
  label.classList.add('map-label');
  label.dataset.id=id;
  label.textContent=id==='ba'?'Bosnia':D[id].name;
  labels.appendChild(label);
  labelRecords.push({id,label,area:0,point:null,baseFontSize:9});
});

function updateLabelTerritories(){
  labelRecords.forEach(record=>{
    const {id,label}=record;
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
    const hasOnlyInitialRegions=parts.every(part=>initialOwner[part.id]===id);
    let point=containing?center:nearest.point;
    if(hasOnlyInitialRegions){
      if(id==='no')point=norwayLabelPoint;
      else if(id==='hr')point=croatiaLabelPoint;
      else if(id==='fi')point=finlandLabelPoint;
    }
    record.area=area;
    record.point=point;
    record.baseFontSize=Math.max(9,Math.min(36,12*Math.sqrt(area/42000)));
  });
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
  let mine=0;
  ids.forEach(id=>{
    const e=regions.get(id);
    e.style.fill=col(owner[id]);
    e.style.stroke=id===sel?'':col(owner[id]); // peittää maiden välisen hiusraon
    e.classList.toggle('sel',id===sel);
    const m=owner[id]===me;if(m)mine++;e.classList.toggle('mine',m);
  });
  edges.forEach(({el,a,b})=>{
    const oa=owner[a],ob=owner[b];
    el.classList.toggle('off',oa===ob);
    el.classList.toggle('hot',oa!==ob&&(oa===me||ob===me));
  });
  $('stat').textContent=`You hold ${mine} of ${ids.length} regions.`;
  info();
  updateLabelTerritories();
  layoutLabels();
}

// Päivitää valitun maan tiedot ja liitosmaiden napit.
function info(){
  const el=$('info');
  if(!sel){el.innerHTML='<p class="mute">Click a country to inspect it. You can annex any region that borders your territory.</p>';return}
  const o=owner[sel],nb=D[sel].n,can=o!==me&&nb.some(n=>owner[n]===me);
  el.innerHTML=`<h2>${D[sel].name}</h2><p>Owner: <b>${D[o].name}</b></p>
  <p class="mute">Land borders (${nb.length})</p>
  <div class="chips">${nb.map(n=>`<button class="chip" data-id="${n}"><i style="background:${col(owner[n])}"></i>${D[n].name}</button>`).join('')||'<span class="mute">None by land</span>'}</div>
  <button class="act" id="annex" ${can?'':'disabled'}>Annex</button>
  <p class="mute">${o===me?'Already yours.':can?'':'Needs a land border with your territory.'}</p>`;
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id){sel=id;land.appendChild(regions.get(id));render()}

// Käyttää tapahtumadelegointia: napit löytyvät info-osion sisällä.
$('info').addEventListener('click',e=>{
  const c=e.target.closest('.chip');
  if(c)return select(c.dataset.id);
  if(e.target.id==='annex'&&sel){owner[sel]=me;render()}
});

// Palauttaa kaikki omistukset alkuasentoon.
$('reset').onclick=()=>{ids.forEach(i=>owner[i]=D[i].owner||i);sel=null;render()};

// Järjestää pelaajavalikon maan nimien mukaan.
// player-country on valikon oma ID; kartan Montenegron ID on myös me.
const meSel=$('player-country');
[...ids].filter(id=>!D[id].owner).sort((a,b)=>D[a].name.localeCompare(D[b].name)).forEach(id=>{
  const o=document.createElement('option');o.value=id;o.textContent=D[id].name;meSel.appendChild(o)});
meSel.value=me;meSel.onchange=()=>{me=meSel.value;render()};

// ---- Zoomaus, panorointi ja kartalla klikkaaminen ----
const vb={x:0,y:0,w:2050,h:2030};
// Muuttaa SVG:n näkyvää aluetta (viewBox).
const apply=()=>{
  vb.x=Math.max(0,Math.min(2050-vb.w,vb.x));
  vb.y=Math.max(0,Math.min(2030-vb.h,vb.y));
  svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  cityLayer.classList.toggle('labels-visible',vb.w<=650);
  updateCityLabelSizes();
  layoutLabels();
};
function zoom(f,cx,cy){
  const p=new DOMPoint(cx,cy).matrixTransform(svg.getScreenCTM().inverse());
  const nw=Math.min(2050,Math.max(40,vb.w*f));f=nw/vb.w;
  vb.x=p.x-(p.x-vb.x)*f;vb.y=p.y-(p.y-vb.y)*f;vb.w=nw;vb.h*=f;apply();
}
svg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.15:1/1.15,e.clientX,e.clientY)},{passive:false});
document.querySelectorAll('#zoom button').forEach(b=>b.onclick=()=>{
  const z=+b.dataset.z,r=svg.getBoundingClientRect();
  if(!z){Object.assign(vb,{x:0,y:0,w:2050,h:2030});apply()}else zoom(z,r.left+r.width/2,r.top+r.height/2)});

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
    const id=t.id;tip.textContent=D[id].name+(owner[id]!==id?` (held by ${D[owner[id]].name})`:'');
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
