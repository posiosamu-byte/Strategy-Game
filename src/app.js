const D={"va":{"name":"Vatican City","n":["it"]},"je":{"name":"Jersey","n":[]},"gg":{"name":"Guernsey","n":[]},"im":{"name":"Isle of Man","n":[]},"gb":{"name":"United Kingdom","n":["ie"]},"ua":{"name":"Ukraine","n":["by","hu","md","pl","ro","ru","sk"]},"tr":{"name":"Türkiye","n":["am","az","bg","ge","gr"]},"ch":{"name":"Switzerland","n":["at","de","fr","it","li"]},"se":{"name":"Sweden","n":["fi","no"]},"es":{"name":"Spain","n":["ad","fr","pt"]},"sk":{"name":"Slovakia","n":["at","cz","hu","pl","ua"]},"si":{"name":"Slovenia","n":["at","hr","hu","it"]},"rs":{"name":"Serbia","n":["ba","bg","hr","hu","me","mk","ro","xk"]},"sm":{"name":"San Marino","n":["it"]},"ru":{"name":"Russia","n":["az","by","ee","fi","ge","lt","lv","no","pl","ua"]},"ro":{"name":"Romania","n":["bg","hu","md","rs","ua"]},"pt":{"name":"Portugal","n":["es"]},"pl":{"name":"Poland","n":["by","cz","de","lt","ru","sk","ua"]},"no":{"name":"Norway","n":["fi","ru","se"]},"nl":{"name":"Netherlands","n":["be","de"]},"me":{"name":"Montenegro","n":["al","ba","hr","rs","xk"]},"md":{"name":"Moldova","n":["ro","ua"]},"mc":{"name":"Monaco","n":["fr","it"]},"mt":{"name":"Malta","n":[]},"mk":{"name":"North Macedonia","n":["al","bg","gr","rs","xk"]},"lu":{"name":"Luxembourg","n":["be","de","fr"]},"lt":{"name":"Lithuania","n":["by","lv","pl","ru"]},"li":{"name":"Liechtenstein","n":["at","ch"]},"lv":{"name":"Latvia","n":["by","ee","lt","ru"]},"xk":{"name":"Kosovo","n":["al","me","mk","rs"]},"it":{"name":"Italy","n":["at","ch","fr","mc","si","sm","va"]},"ie":{"name":"Ireland","n":["gb"]},"is":{"name":"Iceland","n":[]},"hu":{"name":"Hungary","n":["at","hr","ro","rs","si","sk","ua"]},"gr":{"name":"Greece","n":["al","bg","mk","tr"]},"de":{"name":"Germany","n":["at","be","ch","cz","dk","fr","lu","nl","pl"]},"ge":{"name":"Georgia","n":["am","az","ru","tr"]},"fr":{"name":"France","n":["ad","be","ch","de","es","it","lu","mc"]},"ax":{"name":"Åland","n":[]},"fi":{"name":"Finland","n":["no","ru","se"]},"ee":{"name":"Estonia","n":["lv","ru"]},"fo":{"name":"Faroe Islands","n":[]},"dk":{"name":"Denmark","n":["de"]},"cz":{"name":"Czechia","n":["at","de","pl","sk"]},"nc":{"name":"Northern Cyprus","n":["cy"]},"cy":{"name":"Cyprus","n":["nc"]},"hr":{"name":"Croatia","n":["ba","hu","me","rs","si"]},"bg":{"name":"Bulgaria","n":["gr","mk","ro","rs","tr"]},"ba":{"name":"Bosnia and Herzegovina","n":["hr","me","rs"]},"be":{"name":"Belgium","n":["de","fr","lu","nl"]},"by":{"name":"Belarus","n":["lt","lv","pl","ru","ua"]},"az":{"name":"Azerbaijan","n":["am","ge","ru","tr"]},"at":{"name":"Austria","n":["ch","cz","de","hu","it","li","si","sk"]},"am":{"name":"Armenia","n":["az","ge","tr"]},"ad":{"name":"Andorra","n":["es","fr"]},"al":{"name":"Albania","n":["gr","me","mk","xk"]}};
const ids=Object.keys(D),$=i=>document.getElementById(i);
const svg=$('map'),land=$('land'),tip=$('tip'),cityLayer=$('cities');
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
  label.textContent=city;

  const title=document.createElementNS(svgNamespace,'title');
  title.textContent=`${city}, ${country}`;

  cityLayer.append(title,marker,label);
});

// Pelitila: jokaisella alueella on omistava valtio ja oma värisävy.
const owner={};
const regions=new Map(ids.map(id=>[id,$(id)]));
const countryColors={
  va:'#ef9a9a',je:'#e57373',gg:'#f48fb1',im:'#f06292',gb:'#ba68c8',
  ua:'#7e57c2',tr:'#9575cd',ch:'#7986cb',se:'#64b5f6',es:'#4fc3f7',
  sk:'#4dd0e1',si:'#4db6ac',rs:'#81c784',sm:'#aed581',ru:'#dce775',
  ro:'#fff176',pt:'#ffd54f',pl:'#ffb74d',no:'#ff8a65',nl:'#a1887f',
  me:'#bcaaa4',md:'#90a4ae',mc:'#f5a6a6',mt:'#ffab91',mk:'#ffcc80',
  lu:'#d4e157',lt:'#9ccc65',li:'#80cbc4',lv:'#80deea',xk:'#80d8ff',
  it:'#82b1ff',ie:'#b388ff',is:'#ea80fc',hu:'#f8bbd0',gr:'#ff9e80',
  de:'#c5e1a5',ge:'#ffe082',fr:'#b0bec5',ax:'#ec407a',fi:'#a5d6a7',
  ee:'#26a69a',fo:'#90caf9',dk:'#673ab7',cz:'#ad1457',nc:'#ff7043',
  cy:'#00acc1',hr:'#c0ca33',bg:'#fff59d',ba:'#ffa726',be:'#8d6e63',
  by:'#9fa8da',az:'#29b6f6',at:'#66bb6a',am:'#ce93d8',ad:'#d84315',
  al:'#00897b'
};
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
const edges=[...document.querySelectorAll('#borders .b')].map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
ids.forEach(id=>{owner[id]=id});
const col=id=>countryColors[owner[id]];
let me='de',sel=null;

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
$('reset').onclick=()=>{ids.forEach(i=>owner[i]=i);sel=null;render()};

// Järjestää pelaajavalikon maan nimien mukaan.
// player-country on valikon oma ID; kartan Montenegron ID on myös me.
const meSel=$('player-country');
[...ids].sort((a,b)=>D[a].name.localeCompare(D[b].name)).forEach(id=>{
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

