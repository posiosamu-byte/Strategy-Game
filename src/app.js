const D=window.COUNTRIES;
const ids=Object.keys(D),$=i=>document.getElementById(i);
const svg=$('map'),land=$('land'),tip=$('tip');

// Pelitila: jokaisella alueella on omistava valtio ja oma värisävy.
const owner={};
const regions=new Map(ids.map(id=>[id,$(id)]));
const attachedRegions=[...document.querySelectorAll('#land .r[data-country]')];
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
const edges=[...document.querySelectorAll('#borders .b')].map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
ids.forEach(id=>{owner[id]=id});
const col=id=>D[owner[id]].color;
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
  attachedRegions.forEach(e=>{
    const id=e.dataset.country;
    e.style.fill=col(owner[id]);
    e.style.stroke=id===sel?'':col(owner[id]);
    e.classList.toggle('sel',id===sel);
    e.classList.toggle('mine',owner[id]===me);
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
    const id=t.dataset.country||t.id;tip.textContent=D[id].name+(owner[id]!==id?` (held by ${D[owner[id]].name})`:'');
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
    if(t)select(t.dataset.country||t.id);else{sel=null;render()}
  }
  P.delete(e.pointerId);
};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('pointerleave',()=>{tip.hidden=true});
render();