// Jokaisen alueen nimikkeen ankkuripiste ja pinta-ala on laskettu etukäteen maatiedot.js-tiedostossa ("lp" ja "area").
// Piirtämismoduuli: nimikkeet, joukkomerkit, rakennusmerkit ja käyttöliittymien tilat.
const regionGeometry=new Map(ids.map(id=>[id,{id,path:regions.get(id),point:{x:R[id].lp[0],y:R[id].lp[1]},area:R[id].area}]));
function isMapPointInView(x,y,padding=25){
  return x>=vb.x-padding&&x<=vb.x+vb.w+padding
    &&y>=vb.y-padding&&y<=vb.y+vb.h+padding;
}

let viewportMarkerFrame=null;
function scheduleViewportMarkerRender(){
  if(viewportMarkerFrame!==null)return;
  viewportMarkerFrame=requestAnimationFrame(()=>{
    viewportMarkerFrame=null;
    updateTroopMarkerSizes();
    updateSupportMarkerSizes();
    refreshConstructionMarkers();
  });
}

const labelRecords=[];
nationIds.forEach(id=>{
  const label=document.createElement('span');
  label.classList.add('map-label');
  label.dataset.id=id;
  label.textContent=nationLabelText(id);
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
  const stage=svg.getBoundingClientRect(),placed=[],candidates=[];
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
    candidates.push(label);
  });
  const hidden=[];
  candidates.forEach(label=>{
    const r=label.getBoundingClientRect();
    if(!r.width||r.right<stage.left||r.left>stage.right||r.bottom<stage.top||r.top>stage.bottom){
      hidden.push(label);
      return;
    }
    const bounds={left:r.left-2,right:r.right+2,top:r.top-1,bottom:r.bottom+1};
    if(placed.some(p=>bounds.left<p.right&&bounds.right>p.left&&bounds.top<p.bottom&&bounds.bottom>p.top)){
      hidden.push(label);
      return;
    }
    placed.push(bounds);
  });
  hidden.forEach(label=>{label.style.display='none';});
}

let frontlineBorderPaths=null;
const frontlineBorderPoints=new Map();
const frontlineManpowerFormatter=new Intl.NumberFormat('en-US',{
  notation:'compact',
  maximumFractionDigits:1
});
function getFrontlineBorderPosition(regionId,enemyId){
  if(!frontlineBorderPaths){
    frontlineBorderPaths=new Map();
    document.querySelectorAll('#borders .b').forEach(path=>{
      const key=[path.dataset.a,path.dataset.b].sort().join('|');
      if(!frontlineBorderPaths.has(key))frontlineBorderPaths.set(key,[]);
      frontlineBorderPaths.get(key).push(path);
    });
  }
  const [regionX,regionY]=R[regionId].lp;
  let closestPoint=null,bestDistance=Infinity;
  for(const neighborId of neighborsByRegion.get(regionId)||[]){
    if(owner[neighborId]!==enemyId)continue;
    const key=[regionId,neighborId].sort().join('|');
    const pointKey=`${regionId}|${neighborId}`;
    if(!frontlineBorderPoints.has(pointKey)){
      let nearest=null,nearestDistance=Infinity;
      for(const path of frontlineBorderPaths.get(key)||[]){
        const length=path.getTotalLength();
        const samples=Math.max(1,Math.ceil(length/12));
        for(let index=0;index<=samples;index++){
          const point=path.getPointAtLength(length*index/samples);
          const distance=Math.hypot(point.x-regionX,point.y-regionY);
          if(distance<nearestDistance){
            nearestDistance=distance;
            nearest={x:point.x,y:point.y,distance};
          }
        }
      }
      frontlineBorderPoints.set(pointKey,nearest);
    }
    const point=frontlineBorderPoints.get(pointKey);
    if(point&&point.distance<bestDistance){
      bestDistance=point.distance;
      closestPoint=point;
    }
  }
  if(!closestPoint)return null;
  return {
    x:regionX+(closestPoint.x-regionX)*0.82,
    y:regionY+(closestPoint.y-regionY)*0.82
  };
}
function getEnemyFrontlineTarget(regionId){
  const enemyId=owner[regionId];
  for(const neighborId of neighborsByRegion.get(regionId)||[]){
    if(owner[neighborId]!==me)continue;
    if((troopsByRegion.get(neighborId)||[])
      .some(troop=>frontlineAssignments.get(troop.id)===enemyId))return enemyId;
  }
  return null;
}

function renderTroopMarkers(){
  troopLayer.replaceChildren();
  const markerGroups=new Map(),groupsByRegion=new Map(),selectedRegions=new Set();
  troopsByRegion.forEach((troops,id)=>{
    const troopOwner=owner[id];
    troops.forEach(unit=>{
      if(troopOwner!==me&&!isAtWarWith(troopOwner)&&!friendlyNations(me,troopOwner)){
        return;
      }
      if(troopOwner===me&&selectedTroopIds.has(unit.id))selectedRegions.add(id);
      const renderRegionId=unit.movement
        ?(unit.movement.currentRegionId||id)
        :id;
      const frontlineEnemyId=troopOwner===me
        ?frontlineAssignments.get(unit.id)||null
        :getEnemyFrontlineTarget(renderRegionId);
      const frontlineBorderOwnerId=frontlineEnemyId
        ?(troopOwner===me?frontlineEnemyId:me)
        :null;
      const attackDestinationId=unit.movement?.enemyCapture?unit.movement.destinationId:null;
      const groupKey=`${renderRegionId}|${id}|${unit.type}|${frontlineEnemyId||''}|${unit.movement?.destinationId||''}|${attackDestinationId||''}`;
      if(!markerGroups.has(groupKey)){
        const group={
          renderRegionId,
          sourceRegionId:id,
          destinationRegionId:unit.movement?.destinationId||null,
          attackDestinationId,
          type:unit.type,
          count:0,
          unitIds:[],
          health:0,
          maxHealth:0,
          manpower:0,
          frontlineEnemyId,
          frontlineBorderOwnerId,
          ownerId:owner[id],
          marching:Boolean(unit.movement)
        };
        markerGroups.set(groupKey,group);
        if(!groupsByRegion.has(renderRegionId))groupsByRegion.set(renderRegionId,[]);
        groupsByRegion.get(renderRegionId).push(group);
      }
      const group=markerGroups.get(groupKey);
      group.unitIds.push(unit.id);
      group.count+=(unit.count||1);
      group.health+=getTroopHealth(unit);
      group.maxHealth+=getTroopMaxHealth(unit);
      group.manpower+=getStackManpower([unit]);
      group.marching=group.marching||Boolean(unit.movement);
      group.battling=group.battling||Boolean(unit.movement?.battling);
    });
  });
  markerGroups.forEach((group)=>{
    const {
      renderRegionId,sourceRegionId,destinationRegionId,type,count,marching,
      attackDestinationId,frontlineEnemyId,frontlineBorderOwnerId
    }=group;
    if(!GROUND_UNITS[type]){
      console.error(`Cannot render unknown troop type "${type}".`);
      return;
    }
    const [x,y]=R[renderRegionId].lp;
    const frontlinePosition=frontlineEnemyId
      ?getFrontlineBorderPosition(renderRegionId,frontlineBorderOwnerId)
      :null;
    const markerX=frontlinePosition?.x??x;
    const markerY=frontlinePosition?.y??y;
    const sameRegionGroups=groupsByRegion.get(renderRegionId);
    const index=sameRegionGroups.indexOf(group);
    const offset=(index-(sameRegionGroups.length-1)/2)*19;
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('troop-marker');
    marker.classList.toggle('enemy',isAtWarWith(group.ownerId));
    marker.classList.toggle('selected',group.ownerId===me&&selectedRegions.has(sourceRegionId));
    marker.setAttribute('transform',`translate(${markerX+offset} ${markerY})`);
    marker.setAttribute('data-region',sourceRegionId);
    marker.dataset.unitIds=group.unitIds.join(',');
    marker.dataset.renderRegion=renderRegionId;
    marker.dataset.x=String(markerX);
    marker.dataset.y=String(markerY);
    marker.dataset.offset=String(offset);
    marker.setAttribute('role','button');
    marker.setAttribute('tabindex','0');
    if(marching)marker.classList.add('marching');
    if(group.battling)marker.classList.add('battling');
    marker.setAttribute('aria-label',`Manage ${count} ${GROUND_UNITS[type].name}${count===1?'':' units'}${marching
      ?` marching from ${R[sourceRegionId].name} to ${R[destinationRegionId].name}`
      :` in ${R[sourceRegionId].name}`}${frontlineEnemyId
        ?` · ${frontlineManpowerFormatter.format(group.manpower)} manpower on frontline`
        :''}${attackDestinationId?` · attacking ${R[attackDestinationId].name}`:''}${group.battling?' · in battle':''}`);
    const title=document.createElementNS(svgNamespace,'title');
    title.textContent=`${count} ${GROUND_UNITS[type].name}${count===1?'':' units'} ${marching?'marching from':'stationed in'} ${R[sourceRegionId].name}${attackDestinationId?` · Attacking ${R[attackDestinationId].name}`:''}${group.battling?' · In battle':''}`;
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
    const sprite=GROUND_UNITS[type].sprite||'infantry.png';
    image.setAttribute('href',`../troops/unit_sprite/${sprite}?v=unit-sprites`);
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
    if(attackDestinationId){
      const [targetX,targetY]=R[attackDestinationId].lp;
      const directionX=targetX-(markerX+offset),directionY=targetY-markerY;
      const directionLength=Math.hypot(directionX,directionY)||1;
      const unitX=directionX/directionLength,unitY=directionY/directionLength;
      const angle=Math.atan2(unitY,unitX)*180/Math.PI;
      const indicatorCenterX=unitX*30,indicatorCenterY=unitY*30;
      const attackIndicator=document.createElementNS(svgNamespace,'image');
      attackIndicator.classList.add('troop-attack-indicator');
      attackIndicator.setAttribute('x',String(indicatorCenterX-21));
      attackIndicator.setAttribute('y',String(indicatorCenterY-13.5));
      attackIndicator.setAttribute('width','42');
      attackIndicator.setAttribute('height','27');
      attackIndicator.setAttribute('transform',`rotate(${angle} ${indicatorCenterX} ${indicatorCenterY})`);
      attackIndicator.setAttribute('href','../kuvake/attack.png?v=attack-indicator');
      attackIndicator.setAttribute('preserveAspectRatio','xMidYMid meet');
      attackIndicator.setAttribute('aria-hidden','true');
      marker.appendChild(attackIndicator);
    }
    if(frontlineEnemyId){
      const manpowerBackground=document.createElementNS(svgNamespace,'rect');
      manpowerBackground.classList.add('troop-manpower-background');
      manpowerBackground.setAttribute('x','-14');
      manpowerBackground.setAttribute('y','9');
      manpowerBackground.setAttribute('width','28');
      manpowerBackground.setAttribute('height','9');
      manpowerBackground.setAttribute('rx','4.5');
      const manpowerLabel=document.createElementNS(svgNamespace,'text');
      manpowerLabel.classList.add('troop-manpower-label');
      manpowerLabel.setAttribute('x','0');
      manpowerLabel.setAttribute('y','15.5');
      manpowerLabel.textContent=frontlineManpowerFormatter.format(group.manpower);
      marker.append(manpowerBackground,manpowerLabel);
    }
    troopLayer.appendChild(marker);
  });
  updateTroopMarkerSizes();
}

let troopMarkerSizeFrame=null;
function updateTroopMarkerSizes(){
  const matrix=svg.getScreenCTM();
  const bounds=svg.getBoundingClientRect();
  const visible=bounds.width>0&&bounds.height>0;
  const screenScale=visible&&matrix&&Number.isFinite(matrix.a)&&matrix.a
    ?Math.abs(matrix.a)
    :visible?Math.min(bounds.width/vb.w,bounds.height/vb.h):0;
  const scale=Number.isFinite(screenScale)&&screenScale>0?Math.min(1,28/(17*screenScale)):0;
  if(!visible&&troopMarkerSizeFrame===null){
    troopMarkerSizeFrame=requestAnimationFrame(()=>{
      troopMarkerSizeFrame=null;
      const currentBounds=svg.getBoundingClientRect();
      if(currentBounds.width>0&&currentBounds.height>0)updateTroopMarkerSizes();
    });
  }
  troopLayer.querySelectorAll('.troop-marker').forEach(marker=>{
    const [regionX,regionY]=R[marker.dataset.renderRegion].lp;
    const x=marker.dataset.x===undefined?regionX:Number(marker.dataset.x);
    const y=marker.dataset.y===undefined?regionY:Number(marker.dataset.y);
    const offset=Number(marker.dataset.offset)*scale;
    marker.setAttribute('transform',`translate(${x+offset} ${y}) scale(${scale})`);
  });
}

const constructionMarkerKey=(regionId,buildingId,cityId)=>JSON.stringify([regionId,buildingId,cityId]);
function renderSupportMarkers(){
  const destinations=$('ship-destinations');
  destinations.replaceChildren();
  const destinationScale=1/Math.abs(svg.getScreenCTM()?.a||1);
  [...aircraft.filter(unit=>unit.ownerId===me&&unit.target).map(unit=>unit.target),
    ...ships.filter(unit=>unit.ownerId===me&&unit.route.length).map(unit=>unit.route[unit.route.length-1])]
    .forEach(point=>{
      const marker=document.createElementNS(svgNamespace,'g');
      marker.dataset.x=String(point.x);marker.dataset.y=String(point.y);
      marker.setAttribute('transform',`translate(${point.x} ${point.y}) scale(${destinationScale})`);
      const ring=document.createElementNS(svgNamespace,'circle');
      ring.classList.add('ship-destination-pulse');ring.setAttribute('r','4');
      const dot=document.createElementNS(svgNamespace,'circle');
      dot.classList.add('ship-destination-dot');dot.setAttribute('r','3');
      marker.append(ring,dot);destinations.appendChild(marker);
    });
  const categories=[
    {layer:$('aircraft-layer'),units:aircraft,definitions:AIR_UNITS,selectedIds:selectedAircraftIds,kind:'aircraft',
      path:'M0 -7 L2 -2 L7 1 L7 3 L2 2 L2 6 L4 7 L4 8 L0 7 L-4 8 L-4 7 L-2 6 L-2 2 L-7 3 L-7 1 L-2 -2 Z'},
    {layer:$('ships-layer'),units:ships,definitions:NAVAL_ASSETS,selectedIds:selectedShipIds,kind:'ship',
      path:'M-6 2 H6 L4 5 H-4 Z M-3 1 V-2 H0 V-5 H2 V1 Z'}
  ];
  categories.forEach(({layer,units,definitions,selectedIds,kind,path})=>{
    layer.replaceChildren();
    const rangeLayer=$(kind==='aircraft'?'aircraft-range':'ship-range');
    rangeLayer.replaceChildren();
    if(isMapPreview)return;
    const groups=new Map();
    units.filter(unit=>(unit.ownerId===me||isAtWarWith(unit.ownerId)||friendlyNations(me,unit.ownerId))
      &&!unit.grounded&&!unit.dockedPortId&&(kind!=='ship'||isShipVisibleTo(unit,me))).forEach(unit=>{
      const key=JSON.stringify([unit.ownerId,unit.baseCityId,unit.type,unit.x,unit.y]);
      if(!groups.has(key))groups.set(key,{unit,count:0,selected:0,health:0,unitIds:[]});
      const group=groups.get(key);
      group.count++;
      group.health+=unit.health;
      group.unitIds.push(unit.id);
      if(selectedIds.has(unit.id))group.selected++;
    });
    const baseCounts=new Map();
    groups.forEach(({unit})=>baseCounts.set(unit.baseCityId,(baseCounts.get(unit.baseCityId)||0)+1));
    const baseIndexes=new Map();
    groups.forEach(({unit,count,selected,health,unitIds})=>{
      const index=baseIndexes.get(unit.baseCityId)||0;
      baseIndexes.set(unit.baseCityId,index+1);
      const marker=document.createElementNS(svgNamespace,'g');
      marker.classList.add(`${kind}-marker`);
      marker.classList.toggle('selected',unit.ownerId===me&&selected>0);
      marker.classList.toggle('enemy',isAtWarWith(unit.ownerId));
      marker.dataset.kind=kind;
      marker.dataset.baseId=unit.baseCityId;
      marker.dataset.type=unit.type;
      marker.dataset.region=unit.homeRegionId;
      marker.dataset.ownerId=unit.ownerId;
      marker.dataset.unitIds=unitIds.join(',');
      marker.dataset.x=String(unit.x);
      marker.dataset.y=String(unit.y);
      marker.dataset.dy=kind==='aircraft'?'-14':'14';
      marker.dataset.offset=String((index-(baseCounts.get(unit.baseCityId)-1)/2)*20);
      marker.setAttribute('role','button');
      marker.setAttribute('tabindex','0');
      if(unit.ownerId===me)marker.setAttribute('aria-pressed',selected===0?'false':selected===count?'true':'mixed');
      const maxHealth=count*(kind==='aircraft'?definitions[unit.type].AirMaxHealth:definitions[unit.type].maxHealth);
      marker.setAttribute('aria-label',`${unit.ownerId===me?'':isAtWarWith(unit.ownerId)?'Enemy ':'Allied '}${count} ${definitions[unit.type].name} based in ${R[unit.homeRegionId].name} · Health ${Math.ceil(health)}/${maxHealth}`);
      const title=document.createElementNS(svgNamespace,'title');
      title.textContent=marker.getAttribute('aria-label');
      const circle=document.createElementNS(svgNamespace,'circle');
      circle.setAttribute('r','9');
      marker.append(title,circle);
      if(definitions[unit.type].sprite){
        const icon=document.createElementNS(svgNamespace,'image');
        icon.classList.add('support-sprite');
        icon.setAttribute('x','-7');icon.setAttribute('y','-7');
        icon.setAttribute('width','14');icon.setAttribute('height','14');
        icon.setAttribute('href',`../troops/unit_sprite/${encodeURIComponent(definitions[unit.type].sprite)}?v=unit-sprites`);
        marker.appendChild(icon);
      }else{
        const icon=document.createElementNS(svgNamespace,'path');
        icon.setAttribute('d',path);
        marker.appendChild(icon);
      }
      const healthTrack=document.createElementNS(svgNamespace,'rect');
      healthTrack.classList.add('support-health-track');
      healthTrack.setAttribute('x','-9');healthTrack.setAttribute('y','-13');
      healthTrack.setAttribute('width','18');healthTrack.setAttribute('height','2.5');healthTrack.setAttribute('rx','1.25');
      const healthBar=document.createElementNS(svgNamespace,'rect');
      healthBar.classList.add('support-health-bar');
      healthBar.setAttribute('x','-9');healthBar.setAttribute('y','-13');
      healthBar.setAttribute('width',String(18*Math.max(0,Math.min(1,health/maxHealth))));
      healthBar.setAttribute('height','2.5');healthBar.setAttribute('rx','1.25');
      marker.append(healthTrack,healthBar);
      if(count>1){
        const quantity=document.createElementNS(svgNamespace,'text');
        quantity.setAttribute('x','7');
        quantity.setAttribute('y','-7');
        quantity.setAttribute('fill','#fff');
        quantity.setAttribute('font-size','8');
        quantity.textContent=String(count);
        marker.appendChild(quantity);
      }
      layer.appendChild(marker);
    });
    units.filter(unit=>unit.ownerId===me&&selectedIds.has(unit.id)&&!unit.grounded&&!unit.dockedPortId).forEach(unit=>{
      const base=supportBase(unit);
      if(!base)return;
      const maxRange=Math.max(definitions[unit.type].range,definitions[unit.type].airRange||0);
      const circle=document.createElementNS(svgNamespace,'circle');
      circle.classList.add(kind==='aircraft'?'aircraft-range-circle':'ship-range-circle');
      circle.setAttribute('cx',String(base.x));circle.setAttribute('cy',String(base.y));
      circle.setAttribute('r',String(definitions[unit.type].range));
      rangeLayer.appendChild(circle);
      if(kind==='aircraft'&&(definitions[unit.type].attack||definitions[unit.type].AirAttack)){
        const missileRange=document.createElementNS(svgNamespace,'circle');
        missileRange.classList.add('support-missile-range');
        missileRange.setAttribute('cx',String(unit.x));missileRange.setAttribute('cy',String(unit.y));
        missileRange.setAttribute('r',String(definitions[unit.type].range));
        rangeLayer.appendChild(missileRange);
      }
      if(kind==='ship'&&definitions[unit.type].navalRange){
        const gunRange=document.createElementNS(svgNamespace,'circle');
        gunRange.classList.add('support-missile-range');
        gunRange.setAttribute('cx',String(unit.x));gunRange.setAttribute('cy',String(unit.y));
        gunRange.setAttribute('r',String(definitions[unit.type].navalRange));
        rangeLayer.appendChild(gunRange);
      }
      if(kind==='ship'&&definitions[unit.type].airRange){
        const airRange=document.createElementNS(svgNamespace,'circle');
        airRange.classList.add('anti-air-range');
        airRange.setAttribute('cx',String(unit.x));airRange.setAttribute('cy',String(unit.y));
        airRange.setAttribute('r',String(definitions[unit.type].airRange));
        rangeLayer.appendChild(airRange);
      }
    });
  });
  if(!isMapPreview){
    const shownRanges=new Set();
    troopsByRegion.forEach((troops,regionId)=>{
      if(owner[regionId]!==me)return;
      troops.forEach(troop=>{
        const range=GROUND_UNITS[troop.type]?.airRange;
        if(!range||!selectedTroopIds.has(troop.id))return;
        const currentRegionId=troop.movement?.currentRegionId||regionId;
        const key=`${currentRegionId}|${range}`;
        if(shownRanges.has(key))return;
        shownRanges.add(key);
        const [x,y]=R[currentRegionId].lp;
        const circle=document.createElementNS(svgNamespace,'circle');
        circle.classList.add('anti-air-range');
        circle.setAttribute('cx',String(x));circle.setAttribute('cy',String(y));
        circle.setAttribute('r',String(range));
        $('aircraft-range').appendChild(circle);
      });
    });
  }
  const missileLayer=$('missile-layer');
  missileLayer.replaceChildren();
  if(!isMapPreview)supportMissiles.forEach((missile,index)=>{
    const target=supportTarget(missile.attack);
    if(!target)return;
    const dx=target.x-missile.x,dy=target.y-missile.y,distance=Math.hypot(dx,dy);
    const travel=Math.min(distance,SUPPORT_MISSILE_SPEED);
    const endX=missile.x+(distance?dx/distance*travel:0);
    const endY=missile.y+(distance?dy/distance*travel:0);
    const padding=Math.max(25,16*destinationScale);
    if(Math.max(missile.x,endX)<vb.x-padding||Math.min(missile.x,endX)>vb.x+vb.w+padding
      ||Math.max(missile.y,endY)<vb.y-padding||Math.min(missile.y,endY)>vb.y+vb.h+padding)return;
    const marker=document.createElementNS(svgNamespace,'g');
    marker.classList.add('support-missile');
    marker.dataset.index=String(index);
    const image=document.createElementNS(svgNamespace,'image');
    image.setAttribute('href','../troops/unit_sprite/missile.png');
    image.setAttribute('x','-16');image.setAttribute('y','-16');
    image.setAttribute('width','32');image.setAttribute('height','32');
    marker.appendChild(image);
    missileLayer.appendChild(marker);
  });
  updateSupportMarkerSizes();
}

function updateSupportMarkerSizes(){
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const scale=Math.min(1,28/(18*Math.abs(matrix.a)));
  $('ship-destinations').querySelectorAll('g').forEach(marker=>{
    marker.setAttribute('transform',`translate(${marker.dataset.x} ${marker.dataset.y}) scale(${1/Math.abs(matrix.a)})`);
  });
  [$('aircraft-layer'),$('ships-layer')].forEach(layer=>{
    layer.querySelectorAll('g').forEach(marker=>{
      const x=Number(marker.dataset.x)+Number(marker.dataset.offset)*scale;
      const y=Number(marker.dataset.y)+Number(marker.dataset.dy)*scale;
      marker.setAttribute('transform',`translate(${x} ${y}) scale(${scale})`);
    });
  });
  updateSupportMissilePositions();
}

function updateSupportMissilePositions(){
  if(!supportMissiles.length)return;
  const matrix=svg.getScreenCTM();
  if(!matrix||!matrix.a)return;
  const mapScale=Math.abs(matrix.a);
  const missileScale=Math.max(18/(32*mapScale),Math.min(1,32/(32*mapScale)));
  const progress=GameTime.getDayProgress();
  $('missile-layer').querySelectorAll('.support-missile').forEach(marker=>{
    const missile=supportMissiles[Number(marker.dataset.index)];
    if(!missile)return;
    const target=supportTarget(missile.attack);
    if(!target){marker.style.display='none';return;}
    const dx=target.x-missile.x,dy=target.y-missile.y,distance=Math.hypot(dx,dy);
    const travel=Math.min(distance,SUPPORT_MISSILE_SPEED)*progress;
    const x=missile.x+(distance?dx/distance*travel:0);
    const y=missile.y+(distance?dy/distance*travel:0);
    const angle=distance?Math.atan2(dy,dx)*180/Math.PI:missile.angle;
    marker.style.display='';
    marker.setAttribute('transform',`translate(${x} ${y}) rotate(${angle}) scale(${missileScale})`);
  });
}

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

function refreshConstructionMarkers(){
  [...constructionPositions.keys()].forEach(key=>{
    try{
      const [regionId,buildingId,cityId]=JSON.parse(key);
      syncConstructionMarker(regionId,buildingId,cityId||null);
    }catch(error){
      console.error('Cannot refresh an invalid construction marker position.',error);
    }
  });
}

function syncConstructionMarker(regionId,buildingId,cityId=null){
  const option=getConstructionOption(regionId,buildingId,cityId);
  const key=constructionMarkerKey(regionId,buildingId,cityId);
  const projects=getConstructionProjects(regionId,buildingId,cityId);
  const position=constructionPositions.get(key);
  if(position&&!isMapPointInView(position.x,position.y)){
    const marker=constructionMarkers.get(key);
    if(marker)marker.remove();
    constructionMarkers.delete(key);
    updateConstructionMarkerSizes();
    return;
  }
  const visibleOwner=owner[regionId]===me
    ||(typeof isAtWarWith==='function'&&isAtWarWith(owner[regionId]));
  let marker=constructionMarkers.get(key);
  if((!option.level&&!projects.length)||isMapPreview||!visibleOwner){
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
  const portId=cityId||`region:${regionId}`;
  if(mode==='move'&&buildingId==='port'&&ships.some(ship=>
    ship.baseCityId===portId||ship.returningPortId===portId||ship.dockedPortId===portId)){
    reportConstructionResult(false,'Rebase ships before moving their port.');
    cancelConstructionPlacement();
    return;
  }
  if(owner[regionId]!==me){
    reportConstructionResult(false,'You no longer control this territory.');
    cancelConstructionPlacement();
    return;
  }
  if(!regions.get(regionId).isPointInFill(point)){
    $('construction-placement-message').textContent=`Choose a location inside ${R[regionId].name}, or cancel.`;
    return;
  }
  if(buildingId==='port'&&!cityId
    &&!getCoastalBoundaryPoints(regionId).some(coast=>Math.hypot(coast.x-point.x,coast.y-point.y)<=12)){
    $('construction-placement-message').textContent='Choose a coastal location for this port.';
    return;
  }
  if(buildingId==='port'&&!supportPortLaunch(regionId,cityId?cityById.get(cityId):point)){
    $('construction-placement-message').textContent='Choose a port location with access to navigable water.';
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
    const cost=getPurchaseCost(CONSTRUCTION_MOVE_COST);
    if(!treasury.spend(me,cost)){
      reportConstructionResult(false,`Not enough money to move this building (€${window.ECONOMY.formatMoney(cost)}).`);
      return;
    }
    constructionPositions.set(key,position);
    syncConstructionMarker(regionId,buildingId,cityId);
    reportConstructionResult(true,`${CONSTRUCTION_TYPES[buildingId].name} moved for €${window.ECONOMY.formatMoney(cost)}.`);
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
  if((buildingId==='port'||buildingId==='airport')
    &&typeof invalidateTroopTransferRoutes==='function')invalidateTroopTransferRoutes();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  if(!buildings[buildingId])supportBuildingDamage.delete(key);
  if(!buildings[buildingId]&&(buildingId==='airport'||buildingId==='port')){
    releaseSupportFacility(buildingId==='airport'?'aircraft':'ship',cityId||`region:${regionId}`,me);
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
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
      return position===1?`In progress: ${Math.ceil(project.remainingDays)} days left`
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
  const moveCost=getPurchaseCost(CONSTRUCTION_MOVE_COST);
  $('construction-move').disabled=!controlled||treasury.total(me)<moveCost;
  $('construction-move').textContent=`Move · ${money(moveCost)}`;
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
  if(!troopInterfaceFrame.contentWindow)return;
  const troops=troopsByRegion.get(activeTroopRegion);
  if(!troops)return;
  const selected=getSelectedPlayerTroops();
  const borderingNationIds=getPlayerBorderingNationIds();
  const frontlineTargetId=borderingNationIds.includes(frontlineEnabledEnemyId)
    ?frontlineEnabledEnemyId
    :borderingNationIds[0]||[...activeWars.keys()][0]||null;
  const frontlineReady=frontlineEnabledEnemyId===frontlineTargetId
    &&[...frontlineAssignments.values()].includes(frontlineTargetId);
  const payload={
    type:'troop-interface-state',
    regionId:activeTroopRegion,
    name:R[activeTroopRegion].name,
    units:troops,
    selectedUnitIds:selected.map(entry=>entry.troop.id),
    selectedSummary:getSelectedTroopSummary(selected),
    controllable:owner[activeTroopRegion]===me,
    ownerName:nationName(owner[activeTroopRegion]),
    movingTroopId:troopMoveSelection&&troopMoveSelection.fromRegionId===activeTroopRegion
      ?troopMoveSelection.unitId
      :null,
    moveTargets:[...getOwnedMoveTargets(activeTroopRegion),...getWarMoveTargets(activeTroopRegion)]
      .map(id=>({id,name:R[id].name,enemy:owner[id]!==me})),
    autoAdvanceEnabled,
    canAutoAdvance:isAtWarWith(frontlineTargetId),
    borderingNationIds:borderingNationIds.map(ownerId=>({
      id:ownerId,
      name:nationName(ownerId)
    })),
    frontlineTargetId,
    frontlineTargetName:frontlineTargetId?nationName(frontlineTargetId):null,
    frontlineReady
  };
  if(typeof postFrameState==='function')postFrameState(troopInterfaceFrame,payload);
  else troopInterfaceFrame.contentWindow.postMessage(payload,'*');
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