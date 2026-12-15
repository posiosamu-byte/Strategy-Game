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
  updateSupportMarkerSizes();
  updateConstructionMarkerSizes();
  scheduleViewportMarkerRender();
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

// P säilyttää jokaisen aktiivisen hiiren tai kosketuspisteen koordinaatit.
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
  let p=P.get(e.pointerId);
  if(p&&e.pointerType==='mouse'&&e.buttons===0){
    P.delete(e.pointerId);
    p=null;
  }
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
    const support=e.target.closest('.aircraft-marker,.ship-marker');
    const construction=e.target.closest('.construction-marker');
    const t=e.target.closest('.r');
    if(troopMoveSelection){
      const destinationId=cityTarget
        ?cityById.get(cityTarget.dataset.cityId).regionId
        :marker?marker.dataset.region:support?support.dataset.region:construction?construction.dataset.region:t&&t.id;
      if(destinationId)moveSelectedTroop(destinationId);
    }else if(support&&support.dataset.ownerId===me){
      toggleSupportSelection(support.dataset.kind,support.dataset.baseId,support.dataset.type,
        support.dataset.unitIds.split(',').map(Number));
    }else if(supportOrdersActive){
      const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
      orderSelectedSupport(e.target,point);
    }else if(support){
      showBattleMessage(null,'Select your aircraft or ships to attack an enemy unit.');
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
svg.addEventListener('pointerleave',e=>{P.delete(e.pointerId);tip.hidden=true;setHoveredRegion(null)});
svg.addEventListener('lostpointercapture',e=>{P.delete(e.pointerId)});
svg.addEventListener('dragstart',e=>e.preventDefault());
window.addEventListener('blur',()=>{P.clear();tip.hidden=true;setHoveredRegion(null)});
window.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&supportOrdersActive){
    selectedAircraftIds.clear();selectedShipIds.clear();supportOrdersActive=false;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    showBattleMessage(null,'Aircraft and ship orders cancelled.');
  }
});
svg.addEventListener('keydown',event=>{
  if(pendingConstructionPlacement)return;
  const support=event.target.closest('.aircraft-marker,.ship-marker');
  if(support&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    if(troopMoveSelection)moveSelectedTroop(support.dataset.region);
    else if(support.dataset.ownerId===me){
      const {kind,baseId,type,unitIds}=support.dataset;
      toggleSupportSelection(kind,baseId,type,unitIds.split(',').map(Number));
      const replacement=[...document.querySelectorAll('.aircraft-marker,.ship-marker')].find(marker=>
        marker.dataset.kind===kind&&marker.dataset.baseId===baseId&&marker.dataset.type===type
      );
      if(replacement)replacement.focus();
    }else if(supportOrdersActive)orderSelectedSupport(support,{x:Number(support.dataset.x),y:Number(support.dataset.y)});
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
    if(supportOrdersActive){
      const [x,y]=R[marker.dataset.renderRegion||marker.dataset.region].lp;
      orderSelectedSupport(event.target,{x,y});
    }else openTroopInterface(marker.dataset.region);
    return;
  }
  const construction=event.target.closest('.construction-marker');
  if(construction&&(event.key==='Enter'||event.key===' ')){
    event.preventDefault();
    if(troopMoveSelection)moveSelectedTroop(construction.dataset.region);
    else if(supportOrdersActive){
      const position=constructionPositions.get(constructionMarkerKey(
        construction.dataset.region,construction.dataset.building,construction.dataset.cityId||null
      ));
      if(position)orderSelectedSupport(event.target,position);
    }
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
  const cost=getPurchaseCost(CONSTRUCTION_MOVE_COST);
  if(owner[regionId]!==me||treasury.total(me)<cost){
    $('construction-notice').textContent=`You must control this building and have €${window.ECONOMY.formatMoney(cost)} to move it.`;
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
new ResizeObserver(()=>updateTroopMarkerSizes()).observe(svg);