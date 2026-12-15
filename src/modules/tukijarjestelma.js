// Ilma- ja meriyksiköiden liikkeet, tukikohdat ja taistelukäskyt.
let supportOrdersActive=false;
let supportWaterGrid=null;
const supportBuildingDamage=new Map();
const supportCoastalAvailability=new Map();
const supportMissiles=[];
const SUPPORT_MISSILE_SPEED=40;
const SUPPORT_MISSILE_RELOAD_DAYS=5;
const SUPPORT_MISSILE_DAMAGE_MULTIPLIER=2;

function supportBase(unit){
  if(unit.baseCityId.startsWith('region:')){
    const regionId=unit.baseCityId.slice(7);
    const position=constructionPositions.get(constructionMarkerKey(regionId,'port',null));
    return position?{...position,regionId,name:R[regionId].name}:
      Number.isFinite(unit.baseX)&&Number.isFinite(unit.baseY)
        ?{x:unit.baseX,y:unit.baseY,regionId,name:R[regionId].name}:null;
  }
  const city=cityById.get(unit.baseCityId);
  return city?{x:city.x,y:city.y,regionId:city.regionId,name:city.city}:null;
}

function supportInRange(unit,point,definitions){
  const base=supportBase(unit);
  return Boolean(base&&point.x>=0&&point.y>=0&&point.x<=MAPW&&point.y<=MAPH
    &&Math.hypot(point.x-base.x,point.y-base.y)<=definitions[unit.type].range);
}

function isSupportWater(point){
  if(point.x<0||point.y<0||point.x>MAPW||point.y>MAPH)return false;
  const cellSize=50;
  if(!supportWaterGrid){
    supportWaterGrid=new Map();
    regions.forEach(path=>{
      const box=path.getBBox();
      for(let x=Math.floor(box.x/cellSize);x<=Math.floor((box.x+box.width)/cellSize);x++){
        for(let y=Math.floor(box.y/cellSize);y<=Math.floor((box.y+box.height)/cellSize);y++){
          const key=`${x},${y}`;
          if(!supportWaterGrid.has(key))supportWaterGrid.set(key,[]);
          supportWaterGrid.get(key).push(path);
        }
      }
    });
  }
  const paths=supportWaterGrid.get(`${Math.floor(point.x/cellSize)},${Math.floor(point.y/cellSize)}`)||[];
  const position=new DOMPoint(point.x,point.y);
  return !paths.some(path=>path.isPointInFill(position));
}

function supportPortLaunch(regionId,base){
  const candidates=[];
  getCoastalBoundaryPoints(regionId).forEach(coast=>{
    if(Math.hypot(coast.x-base.x,coast.y-base.y)>15)return;
    for(const radius of [2,4,6]){
      for(let index=0;index<16;index++){
        const angle=index*Math.PI/8;
        const point={x:coast.x+Math.cos(angle)*radius,y:coast.y+Math.sin(angle)*radius};
        if(isSupportWater(point))candidates.push(point);
      }
    }
  });
  candidates.sort((a,b)=>Math.hypot(a.x-base.x,a.y-base.y)-Math.hypot(b.x-base.x,b.y-base.y));
  return candidates[0]||null;
}

function supportPortAvailable(regionId,city=null){
  const key=city?city.id:`region:${regionId}`;
  if(!supportCoastalAvailability.has(key)){
    const available=city?city.coastal&&Boolean(supportPortLaunch(regionId,city)):
      getCoastalBoundaryPoints(regionId).some(point=>Boolean(supportPortLaunch(regionId,point)));
    supportCoastalAvailability.set(key,available);
  }
  return supportCoastalAvailability.get(key);
}

function supportShipRoute(ship,destination){
  if(!supportInRange(ship,destination,NAVAL_ASSETS))return null;
  const navigable=point=>supportInRange(ship,point,NAVAL_ASSETS)&&isSupportWater(point);
  for(const spacing of [2,12,8,4]){
    const route=window.NAVAL_NAVIGATION.findWaterRoute(
      ship,destination,navigable,MAPW,MAPH,spacing,spacing===2?3000:Infinity
    );
    if(route)return route;
  }
  return null;
}

function supportEnemies(first,second){
  return nationsAtWar(first,second);
}

function supportTarget(attack){
  if(!attack||!supportEnemies(attack.attacker,attack.ownerId))return null;
  if(attack.kind==='aircraft'){
    const unit=aircraft.find(item=>item.id===attack.id&&item.ownerId===attack.ownerId&&!item.grounded);
    return unit?{x:unit.x,y:unit.y,unit}:null;
  }
  if(attack.kind==='ship'){
    const unit=ships.find(item=>item.id===attack.id&&item.ownerId===attack.ownerId&&!item.dockedPortId);
    return unit?{x:unit.x,y:unit.y,unit}:null;
  }
  if(attack.kind==='troops'){
    const units=attack.ids.map(id=>findTroopRegion(id)).filter(item=>
      item&&owner[item.regionId]===attack.ownerId);
    if(!units.length)return null;
    const regionId=units[0].troop.movement?.currentRegionId||units[0].regionId;
    const [x,y]=R[regionId].lp;
    return {x,y,units:units.filter(item=>(item.troop.movement?.currentRegionId||item.regionId)===regionId)};
  }
  if(attack.kind==='building'&&owner[attack.regionId]===attack.ownerId){
    const buildings=attack.cityId?cityBuildings.get(attack.cityId):regionBuildings.get(attack.regionId);
    const key=constructionMarkerKey(attack.regionId,attack.buildingId,attack.cityId);
    const position=constructionPositions.get(key);
    return buildings?.[attack.buildingId]>0&&position?{...position,buildings,key}:null;
  }
  return null;
}

function orderSupportAttack(plane,attack){
  const definition=AIR_UNITS[plane.type];
  if(plane.grounded)return {success:false,message:'Deploy the aircraft before attacking.'};
  if(attack.kind==='aircraft'?!definition.AirAttack:!definition.attack)
    return {success:false,message:'This aircraft cannot attack that target.'};
  const order={...attack,attacker:plane.ownerId};
  const target=supportTarget(order);
  if(!target)return {success:false,message:'Choose an available enemy target during a war.'};
  if(Math.hypot(target.x-plane.x,target.y-plane.y)>definition.range)
    return {success:false,message:'The target is outside missile range.'};
  plane.attack=order;
  plane.target=null;
  plane.returnCityId=null;
  return {success:true,message:`${definition.name} is firing missiles at the target.`};
}

function orderSupportBombardment(ship,regionId){
  if(!NAVAL_ASSETS[ship.type].attack)
    return {success:false,message:'This ship cannot bombard.'};
  if(ship.dockedPortId||!supportEnemies(ship.ownerId,owner[regionId]))
    return {success:false,message:'Choose an enemy coastal state during a war.'};
  if(!troopsByRegion.get(regionId)?.length)
    return {success:false,message:'There are no enemy troops in this state.'};
  const coast=[...getCoastalBoundaryPoints(regionId)].sort((a,b)=>
    Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y));
  for(const point of coast.slice(0,8)){
    const destination=supportPortLaunch(regionId,point);
    if(!destination)continue;
    const route=supportShipRoute(ship,destination);
    if(!route)continue;
    ship.route=route;ship.returningPortId=null;ship.landingRegionId=null;
    ship.attackRegionId=regionId;ship.attackOwnerId=owner[regionId];
    return {success:true,message:`${NAVAL_ASSETS[ship.type].name} is moving to bombard ${R[regionId].name}.`};
  }
  return {success:false,message:'No coastal water route within the ship base range was found.'};
}

function orderSupportMove(unit,kind,point){
  if(kind==='aircraft'){
    if(unit.grounded)return {success:false,message:'Deploy the aircraft before moving.'};
    if(!supportInRange(unit,point,AIR_UNITS))return {success:false,message:'Destination is outside aircraft base range.'};
    unit.target={x:point.x,y:point.y};unit.attack=null;unit.returnCityId=null;
    return {success:true,message:`${AIR_UNITS[unit.type].name} is flying.`};
  }
  if(unit.dockedPortId)return {success:false,message:'Deploy the ship before moving.'};
  if(!isSupportWater(point))return {success:false,message:'Choose a destination on water.'};
  const route=supportShipRoute(unit,point);
  if(!route)return {success:false,message:'No navigable water route within ship range was found.'};
  unit.route=route;unit.returningPortId=null;unit.attackRegionId=null;unit.attackOwnerId=null;unit.landingRegionId=null;
  return {success:true,message:`${NAVAL_ASSETS[unit.type].name} is moving.`};
}

function orderSupportLanding(ship,regionId){
  if(ship.dockedPortId||!NAVAL_ASSETS[ship.type].capacity||!ship.cargo?.length)
    return {success:false,message:'Deploy a transport ship carrying troops first.'};
  if(owner[regionId]!==ship.ownerId&&!supportEnemies(ship.ownerId,owner[regionId]))
    return {success:false,message:'Choose a controlled or wartime enemy coast.'};
  const coast=[...getCoastalBoundaryPoints(regionId)].sort((a,b)=>
    Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y));
  for(const point of coast.slice(0,8)){
    const destination=supportPortLaunch(regionId,point);
    if(!destination)continue;
    const route=supportShipRoute(ship,destination);
    if(!route)continue;
    ship.route=route;ship.returningPortId=null;ship.attackRegionId=null;ship.attackOwnerId=null;
    ship.landingRegionId=regionId;
    return {success:true,message:`Transport ship is sailing to land troops in ${R[regionId].name}.`};
  }
  return {success:false,message:'No coastal water route within the ship base range was found.'};
}

function orderSelectedSupport(element,point){
  const marker=element.closest('.aircraft-marker,.ship-marker');
  const troopMarker=element.closest('.troop-marker');
  const regionMarker=element.closest('.r');
  const cityMarker=element.closest('.city-dot,.city-label');
  const construction=element.closest('.construction-marker');
  const regionId=troopMarker?troopMarker.dataset.region:
    construction?construction.dataset.region:cityMarker?cityById.get(cityMarker.dataset.cityId)?.regionId:
    regionMarker?regionMarker.id:null;
  let attack=null;
  if(marker&&marker.dataset.ownerId!==me){
    attack={kind:marker.dataset.kind,id:Number(marker.dataset.unitIds.split(',')[0]),ownerId:marker.dataset.ownerId};
  }else if(construction&&regionId&&supportEnemies(me,owner[regionId])){
    attack={kind:'building',regionId,buildingId:construction.dataset.building,
      cityId:construction.dataset.cityId||null,ownerId:owner[regionId]};
  }else if(regionId&&supportEnemies(me,owner[regionId])){
    const ids=troopMarker?troopMarker.dataset.unitIds.split(',').map(Number):
      troopsByRegion.get(regionId).map(unit=>unit.id);
    if(ids.length)attack={kind:'troops',ids,ownerId:owner[regionId]};
  }
  const selectedPlanes=aircraft.filter(unit=>unit.ownerId===me&&selectedAircraftIds.has(unit.id));
  const selectedShips=ships.filter(unit=>unit.ownerId===me&&selectedShipIds.has(unit.id));
  const results=[];
  selectedPlanes.forEach(unit=>results.push(attack?orderSupportAttack(unit,attack):orderSupportMove(unit,'aircraft',point)));
  selectedShips.forEach(unit=>{
    if(regionId&&NAVAL_ASSETS[unit.type].capacity)results.push(orderSupportLanding(unit,regionId));
    else if(regionId&&supportEnemies(me,owner[regionId]))results.push(orderSupportBombardment(unit,regionId));
    else if(attack)results.push({success:false,message:'Ships cannot attack that target.'});
    else results.push(orderSupportMove(unit,'ship',point));
  });
  const successful=results.filter(result=>result.success).length;
  if(successful){
    selectedAircraftIds.clear();selectedShipIds.clear();supportOrdersActive=false;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }
  const failures=results.filter(result=>!result.success);
  showBattleMessage(null,failures.length
    ?`${successful} order(s) issued. ${failures[0].message}`
    :results[0]?.message||'No aircraft or ships selected.');
}

function manageSupportBase(unit,kind,baseId,action){
  const city=cityById.get(baseId);
  const regionId=city?city.regionId:baseId.startsWith('region:')?baseId.slice(7):null;
  if(!regionId||owner[regionId]!==unit.ownerId||!recruitmentFacilityAvailable(regionId,kind,baseId))
    return {success:false,message:'This base is not available.'};
  if(action==='deploy'){
    if(kind==='aircraft'){
      if(!unit.grounded||unit.baseCityId!==baseId)return {success:false,message:'Aircraft is not grounded here.'};
      unit.grounded=false;
    }else{
      if(unit.dockedPortId!==baseId)return {success:false,message:'Ship is not docked here.'};
      unit.dockedPortId=null;
    }
    return {success:true,message:'Unit deployed.'};
  }
  if(action!=='recall')return {success:false,message:'Unknown base action.'};
  if(kind==='aircraft'){
    if(unit.grounded)return {success:false,message:'Deploy the aircraft before rebasing.'};
    if(!supportInRange(unit,city,AIR_UNITS))return {success:false,message:'Airport is outside aircraft base range.'};
    unit.target={x:city.x,y:city.y};unit.attack=null;unit.returnCityId=baseId;
  }else{
    if(unit.dockedPortId)return {success:false,message:'Deploy the ship before rebasing.'};
    const destination=supportPortLaunch(regionId,city||constructionPositions.get(constructionMarkerKey(regionId,'port',null)));
    if(!destination)return {success:false,message:'No water launch point found near this port.'};
    const route=supportShipRoute(unit,destination);
    if(!route)return {success:false,message:'No navigable water route within ship range was found.'};
    unit.route=route;unit.returningPortId=baseId;unit.attackRegionId=null;unit.attackOwnerId=null;unit.landingRegionId=null;
  }
  return {success:true,message:`${kind==='aircraft'?'Aircraft':'Ship'} returning to base.`};
}

function releaseSupportFacility(kind,baseId,formerOwner){
  const units=kind==='aircraft'?aircraft:ships;
  units.forEach(unit=>{
    if(unit.ownerId!==formerOwner)return;
    if(kind==='aircraft'){
      if(unit.baseCityId===baseId)unit.grounded=false;
      if(unit.returnCityId===baseId){unit.returnCityId=null;unit.target=null;}
    }else{
      if(unit.baseCityId===baseId)unit.dockedPortId=null;
      if(unit.returningPortId===baseId){unit.returningPortId=null;unit.route=[];}
    }
  });
}

function loadSupportCargo(unit,troopId,amount,kind='aircraft'){
  const definition=(kind==='aircraft'?AIR_UNITS:NAVAL_ASSETS)[unit.type];
  if(!definition?.capacity)return {success:false,message:'This unit cannot carry troops.'};
  const located=findTroopRegion(troopId);
  if(!located||owner[located.regionId]!==unit.ownerId)
    return {success:false,message:'Choose your own troops.'};
  if(kind==='aircraft'){
    const base=supportBase(unit);
    if(!base||located.regionId!==base.regionId||unit.target
      ||Math.hypot(unit.x-base.x,unit.y-base.y)>0.01
      ||!recruitmentFacilityAvailable(base.regionId,'aircraft',unit.baseCityId))
      return {success:false,message:'The transport must be stationary at its controlled airport.'};
    if(located.troop.type!=='paratrooper')
      return {success:false,message:'Transport aircraft can only carry paratroopers.'};
  }else if(unit.route.length||!getCoastalBoundaryPoints(located.regionId).some(point=>
    Math.hypot(point.x-unit.x,point.y-unit.y)<=12)){
    return {success:false,message:'The transport ship must be stationary beside the troops’ coast.'};
  }
  const used=(unit.cargo||[]).reduce((sum,troop)=>sum+getTroopCount(troop),0);
  if(located.troop.movement||!Number.isInteger(amount)
    ||amount<1||amount>getTroopCount(located.troop)||used+amount>definition.capacity)
    return {success:false,message:'Choose stationary troops within transport capacity.'};
  const troop=located.troop,count=getTroopCount(troop);
  let loaded=troop;
  if(amount<count){
    loaded=createTroop(troop.type,amount);
    loaded.health=getTroopHealth(troop)*amount/count;
    loaded.maxHealth=getTroopMaxHealth(troop)*amount/count;
    if(troop.missileCooldown>0)loaded.missileCooldown=troop.missileCooldown;
    troop.count-=amount;troop.health-=loaded.health;troop.maxHealth-=loaded.maxHealth;
  }else{
    located.troops.splice(located.troops.indexOf(troop),1);
    selectedTroopIds.delete(troop.id);frontlineAssignments.delete(troop.id);
  }
  if(!unit.cargo)unit.cargo=[];
  unit.cargo.push(loaded);
  return {success:true,message:`Loaded ${amount} unit(s).`};
}

function deploySupportCargo(unit,regionId,airborne){
  if(!regionId||!(owner[regionId]===unit.ownerId||supportEnemies(unit.ownerId,owner[regionId])))
    return {success:false,message:'Land troops on controlled or wartime enemy land.'};
  const base=supportBase(unit);
  if(owner[regionId]===unit.ownerId){
    troopsByRegion.get(regionId).push(...unit.cargo);
  }else{
    const sourceId=base&&owner[base.regionId]===unit.ownerId?base.regionId:
      [...regionIdsByOwner.get(unit.ownerId)||[]][0];
    if(!sourceId)return {success:false,message:'No controlled state is available for the landing force.'};
    const defenders=ensureEnemyDefenders(regionId);
    if(!defenders.length)defenders.push(createTroop('infantry'));
    unit.cargo.forEach(troop=>{
      troopsByRegion.get(sourceId).push(troop);
      const movement={fromRegionId:sourceId,destinationId:regionId,path:[sourceId,regionId],hopDays:[1],
        totalDays:1,elapsedDays:1,remainingDays:0,currentRegionId:sourceId,
        currentRegionName:R[sourceId].name,destinationRegionName:R[regionId].name,
        enemyCapture:true,battling:true,battleDays:0,airborne,attackerOwner:unit.ownerId};
      troop.movement=movement;troopMovements.set(troop.id,movement);
    });
  }
  unit.cargo=[];
  return {success:true,message:'Troops deployed.'};
}

function dropSupportCargo(plane){
  if(!plane.cargo.length||plane.target||plane.grounded)
    return {success:false,message:'Deploy a stationary transport carrying troops.'};
  const position=new DOMPoint(plane.x,plane.y);
  const base=supportBase(plane);
  const entry=[...regions].find(([,path])=>path.isPointInFill(position));
  const regionId=base&&Math.hypot(plane.x-base.x,plane.y-base.y)<0.01?base.regionId:entry&&entry[0];
  return deploySupportCargo(plane,regionId,true);
}

function processSupportAI(){
  for(const enemyId of getWarringAINations()){
    const owned=aircraft.filter(plane=>plane.ownerId===enemyId);
    const queued=troopRecruitmentQueue.some(project=>project.nationId===enemyId&&project.category==='aircraft');
    const cities=CITIES.filter(city=>owner[city.regionId]===enemyId);
    let airport=cities.find(city=>cityBuildings.get(city.id).airport>0);
    if(!airport&&!constructionQueue.some(project=>project.buildingId==='airport'&&owner[project.regionId]===enemyId)){
      const city=cities.find(item=>item.capital)||cities[0];
      const definition=CONSTRUCTION_TYPES.airport;
      if(city&&treasury.total(enemyId)>=definition.cost&&treasury.spend(enemyId,definition.cost)){
        const key=constructionMarkerKey(city.regionId,'airport',city.id);
        if(!constructionPositions.has(key))constructionPositions.set(key,{x:city.x,y:city.y});
        constructionQueue.push({id:nextConstructionId++,regionId:city.regionId,nationId:enemyId,buildingId:'airport',
          cityId:city.id,cost:definition.cost,remainingDays:definition.days,totalDays:definition.days});
        syncConstructionMarker(city.regionId,'airport',city.id);
      }
    }
    if(!owned.length&&!queued&&airport&&treasury.total(enemyId)>=AIR_UNITS.Fighter.money){
      const cost=AIR_UNITS.Fighter.money;
      if(treasury.spend(enemyId,cost)
        &&!startTroopRecruitment(airport.regionId,'Fighter',cost,'aircraft',airport.id))
        throw new Error(`Failed to queue an AI fighter for ${enemyId}.`);
    }
    const ownedShips=ships.filter(ship=>ship.ownerId===enemyId);
    const queuedShip=troopRecruitmentQueue.some(project=>
      project.nationId===enemyId&&project.category==='ship');
    let port=cities.find(city=>cityBuildings.get(city.id).port>0);
    if(!port&&!constructionQueue.some(project=>
      project.buildingId==='port'&&owner[project.regionId]===enemyId)){
      const coastalCity=cities.find(city=>city.coastal);
      const definition=CONSTRUCTION_TYPES.port;
      if(coastalCity&&treasury.total(enemyId)>=definition.cost
        &&treasury.spend(enemyId,definition.cost)){
        const key=constructionMarkerKey(coastalCity.regionId,'port',coastalCity.id);
        if(!constructionPositions.has(key)){
          constructionPositions.set(key,{x:coastalCity.x,y:coastalCity.y});
        }
        constructionQueue.push({id:nextConstructionId++,regionId:coastalCity.regionId,nationId:enemyId,
          buildingId:'port',cityId:coastalCity.id,cost:definition.cost,
          remainingDays:definition.days,totalDays:definition.days});
        syncConstructionMarker(coastalCity.regionId,'port',coastalCity.id);
      }
    }
    if(!port)port=cities.find(city=>cityBuildings.get(city.id).port>0);
    if(!ownedShips.length&&!queuedShip&&port&&treasury.total(enemyId)>=NAVAL_ASSETS.Frigate.money){
      const cost=NAVAL_ASSETS.Frigate.money;
      if(treasury.spend(enemyId,cost)
        &&!startTroopRecruitment(port.regionId,'Frigate',cost,'ship',port.id))
        throw new Error(`Failed to queue an AI frigate for ${enemyId}.`);
    }
    ownedShips.forEach(ship=>{
      if(ship.dockedPortId||ship.route.length||ship.attackRegionId
        ||!NAVAL_ASSETS[ship.type].attack)return;
      const targets=[...troopsByRegion].filter(([regionId,units])=>
        supportEnemies(enemyId,owner[regionId])&&units.length&&getCoastalBoundaryPoints(regionId).length)
        .sort(([a],[b])=>{
          const distance=regionId=>Math.min(...getCoastalBoundaryPoints(regionId)
            .map(point=>Math.hypot(point.x-ship.x,point.y-ship.y)));
          return distance(a)-distance(b);
        });
      for(const [regionId] of targets){
        if(orderSupportBombardment(ship,regionId).success)break;
      }
    });
    for(const plane of owned){
      if(plane.grounded||plane.attack||plane.target)continue;
      const enemies=aircraft.filter(unit=>supportEnemies(enemyId,unit.ownerId)&&!unit.grounded)
        .sort((a,b)=>Math.hypot(a.x-plane.x,a.y-plane.y)-Math.hypot(b.x-plane.x,b.y-plane.y));
      const airTarget=enemies.find(unit=>Math.hypot(unit.x-plane.x,unit.y-plane.y)<=AIR_UNITS[plane.type].range);
      if(airTarget&&AIR_UNITS[plane.type].AirAttack){
        orderSupportAttack(plane,{kind:'aircraft',id:airTarget.id,ownerId:airTarget.ownerId});
        continue;
      }
      const targets=[...troopsByRegion].filter(([regionId,units])=>supportEnemies(enemyId,owner[regionId])&&units.length)
        .sort(([a],[b])=>Math.hypot(R[a].lp[0]-plane.x,R[a].lp[1]-plane.y)
          -Math.hypot(R[b].lp[0]-plane.x,R[b].lp[1]-plane.y));
      const target=targets.find(([regionId])=>
        Math.hypot(R[regionId].lp[0]-plane.x,R[regionId].lp[1]-plane.y)<=AIR_UNITS[plane.type].range);
      if(target&&AIR_UNITS[plane.type].attack){
        orderSupportAttack(plane,{kind:'troops',ids:target[1].map(unit=>unit.id),ownerId:owner[target[0]]});
        continue;
      }
      const base=supportBase(plane);
      const closest=enemies[0]||(targets[0]?{x:R[targets[0][0]].lp[0],y:R[targets[0][0]].lp[1]}:null);
      if(base&&closest){
        const dx=closest.x-base.x,dy=closest.y-base.y,distance=Math.hypot(dx,dy);
        const range=AIR_UNITS[plane.type].range;
        if(distance>range&&distance<=range*1.8){
          const travel=Math.min(range*0.95,distance-range*0.9);
          orderSupportMove(plane,'aircraft',{x:base.x+dx/distance*travel,y:base.y+dy/distance*travel});
        }
      }
    }
  }
}

function fireSupportMissile(from,target,attack,power){
  supportMissiles.push({
    x:from.x,y:from.y,
    angle:Math.atan2(target.y-from.y,target.x-from.x)*180/Math.PI,
    attack:{...attack},power
  });
}

function damageSupportTroops(units,damage,nationId){
  const troops=units.map(item=>item.troop);
  const before=getStackManpower(troops);
  applyStackDamage(troops,damage);
  if(warCasualties.has(nationId)){
    warCasualties.set(nationId,warCasualties.get(nationId)+Math.max(0,before-getStackManpower(troops)));
  }
  troops.filter(troop=>getTroopHealth(troop)<=0).forEach(troop=>{
    selectedTroopIds.delete(troop.id);frontlineAssignments.delete(troop.id);
  });
  new Set(units.map(item=>item.troops)).forEach(removeDestroyedTroops);
}

function damageSupportBuilding(target,attack,damage){
  let accumulated=(supportBuildingDamage.get(target.key)||0)+damage;
  while(accumulated>=2000&&target.buildings[attack.buildingId]>0){
    accumulated-=2000;
    target.buildings[attack.buildingId]--;
    const purchases=constructionPurchases.get(target.key);
    if(purchases?.length){
      purchases.pop();
      if(!purchases.length)constructionPurchases.delete(target.key);
    }
  }
  if(target.buildings[attack.buildingId]){
    supportBuildingDamage.set(target.key,accumulated);
  }else{
    supportBuildingDamage.delete(target.key);
    if(attack.buildingId==='airport'||attack.buildingId==='port'){
      releaseSupportFacility(attack.buildingId==='airport'?'aircraft':'ship',
        attack.cityId||`region:${attack.regionId}`,attack.ownerId);
    }
    if(!getConstructionProjects(attack.regionId,attack.buildingId,attack.cityId).length){
      constructionPositions.delete(target.key);constructionIncome.delete(target.key);
    }
  }
  syncConstructionMarker(attack.regionId,attack.buildingId,attack.cityId);
}

function processSupportMissiles(){
  let changed=false;
  for(let index=supportMissiles.length-1;index>=0;index--){
    const missile=supportMissiles[index],attack=missile.attack;
    const target=supportTarget(attack);
    if(!target){
      supportMissiles.splice(index,1);
      changed=true;
      continue;
    }
    const dx=target.x-missile.x,dy=target.y-missile.y,distance=Math.hypot(dx,dy);
    if(distance>SUPPORT_MISSILE_SPEED){
      missile.x+=dx/distance*SUPPORT_MISSILE_SPEED;
      missile.y+=dy/distance*SUPPORT_MISSILE_SPEED;
      missile.angle=Math.atan2(dy,dx)*180/Math.PI;
    }else{
      supportMissiles.splice(index,1);
      if(attack.kind==='troops'){
        damageSupportTroops(target.units,missile.power*SUPPORT_MISSILE_DAMAGE_MULTIPLIER,attack.ownerId);
      }else if(attack.kind==='building'){
        damageSupportBuilding(target,attack,missile.power*SUPPORT_MISSILE_DAMAGE_MULTIPLIER);
      }else{
        const defence=attack.kind==='aircraft'?AIR_UNITS[target.unit.type].AirDefence:NAVAL_ASSETS[target.unit.type].defence;
        const damage=Math.max(1,missile.power*missile.power/(missile.power+defence))*SUPPORT_MISSILE_DAMAGE_MULTIPLIER;
        target.unit.health=Math.max(0,target.unit.health-damage);
        if(!target.unit.health){
          const crew=attack.kind==='aircraft'?AIR_UNITS[target.unit.type].manpower:NAVAL_ASSETS[target.unit.type].manpower;
          const cargo=(target.unit.cargo||[]).reduce((sum,troop)=>sum+getStackManpower([troop]),0);
          warCasualties.set(target.unit.ownerId,(warCasualties.get(target.unit.ownerId)||0)+crew+cargo);
          const list=attack.kind==='aircraft'?aircraft:ships;
          list.splice(list.indexOf(target.unit),1);
          (attack.kind==='aircraft'?selectedAircraftIds:selectedShipIds).delete(target.unit.id);
          if(!selectedAircraftIds.size&&!selectedShipIds.size)supportOrdersActive=false;
        }
      }
    }
    changed=true;
  }
  return changed;
}

function nearestHostileAircraft(nationId,position,range){
  return aircraft.filter(plane=>!plane.grounded&&supportEnemies(nationId,plane.ownerId)
    &&Math.hypot(plane.x-position.x,plane.y-position.y)<=range)
    .sort((a,b)=>Math.hypot(a.x-position.x,a.y-position.y)-Math.hypot(b.x-position.x,b.y-position.y))[0];
}

function processAntiAirFire(){
  let changed=false;
  troopsByRegion.forEach((troops,regionId)=>{
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition?.airAttack||!definition.airRange)return;
      if(troop.missileCooldown>0)troop.missileCooldown--;
      if(troop.missileCooldown>0)return;
      const nationId=owner[regionId];
      const [x,y]=R[troop.movement?.currentRegionId||regionId].lp;
      const position={x,y};
      const target=nearestHostileAircraft(nationId,position,definition.airRange);
      if(!target)return;
      const power=getStackCombatPower([troop],'airAttack');
      if(power<=0)return;
      fireSupportMissile(position,target,
        {kind:'aircraft',id:target.id,ownerId:target.ownerId,attacker:nationId},power);
      troop.missileCooldown=SUPPORT_MISSILE_RELOAD_DAYS;
      changed=true;
    });
  });
  ships.forEach(ship=>{
    const definition=NAVAL_ASSETS[ship.type];
    if(!definition?.airRange)return;
    if(ship.missileCooldown>0)ship.missileCooldown--;
    if(ship.dockedPortId||ship.missileCooldown>0)return;
    const target=nearestHostileAircraft(ship.ownerId,ship,definition.airRange);
    if(!target)return;
    fireSupportMissile(ship,target,
      {kind:'aircraft',id:target.id,ownerId:target.ownerId,attacker:ship.ownerId},definition.attack);
    ship.missileCooldown=SUPPORT_MISSILE_RELOAD_DAYS;
    changed=true;
  });
  return changed;
}

function processSupportUnits(){
  let changed=processSupportMissiles();
  for(const ship of ships){
    if(ship.dockedPortId)continue;
    if(ship.attackRegionId&&(owner[ship.attackRegionId]!==ship.attackOwnerId
      ||!supportEnemies(ship.ownerId,ship.attackOwnerId))){
      ship.attackRegionId=null;ship.attackOwnerId=null;ship.route=[];
      changed=true;
    }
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
      ship.baseCityId=ship.returningPortId;
      const base=supportBase(ship);
      ship.homeRegionId=base.regionId;ship.baseX=base.x;ship.baseY=base.y;
      ship.dockedPortId=ship.returningPortId;
      ship.returningPortId=null;
      changed=true;
    }
    if(ship.landingRegionId&&!ship.route.length){
      const regionId=ship.landingRegionId;
      ship.landingRegionId=null;
      const result=deploySupportCargo(ship,regionId,false);
      if(ship.ownerId===me)showBattleMessage(null,result.message);
      changed=true;
    }
    if(ship.attackRegionId){
      const regionId=ship.attackRegionId,enemy=ship.attackOwnerId;
      const defenders=troopsByRegion.get(regionId);
      if(owner[regionId]!==enemy||!supportEnemies(ship.ownerId,enemy)||!defenders?.length){
        ship.attackRegionId=null;ship.attackOwnerId=null;ship.route=[];
        changed=true;
      }else if(!ship.route.length){
        damageSupportTroops(defenders.map(troop=>({troop,troops:defenders})),NAVAL_ASSETS[ship.type].attack,enemy);
        changed=true;
      }
    }
  }
  for(const plane of [...aircraft]){
    if(!aircraft.includes(plane))continue;
    if(plane.missileCooldown>0)plane.missileCooldown--;
    if(plane.grounded)continue;
    if(plane.target){
      const distance=Math.hypot(plane.target.x-plane.x,plane.target.y-plane.y);
      const speed=AIR_UNITS[plane.type].speed;
      if(distance<=speed){
        plane.x=plane.target.x;plane.y=plane.target.y;plane.target=null;
        if(plane.returnCityId){
          plane.baseCityId=plane.returnCityId;
          plane.homeRegionId=cityById.get(plane.baseCityId).regionId;
          plane.returnCityId=null;plane.grounded=true;
        }
      }else{
        plane.x+=(plane.target.x-plane.x)*speed/distance;
        plane.y+=(plane.target.y-plane.y)*speed/distance;
      }
      changed=true;
    }
    if(!plane.attack)continue;
    const target=supportTarget(plane.attack);
    if(!target){
      if(plane.ownerId===me)showBattleMessage(null,'Air attack stopped: the target is no longer available.');
      plane.attack=null;changed=true;continue;
    }
    if(Math.hypot(target.x-plane.x,target.y-plane.y)>AIR_UNITS[plane.type].range){
      if(plane.ownerId===me)showBattleMessage(null,'Air attack stopped: the target left missile range.');
      plane.attack=null;changed=true;continue;
    }
    if(plane.missileCooldown>0)continue;
    const definition=AIR_UNITS[plane.type];
    const power=plane.attack.kind==='aircraft'?definition.AirAttack:definition.attack;
    fireSupportMissile(plane,target,plane.attack,power);
    plane.missileCooldown=SUPPORT_MISSILE_RELOAD_DAYS;
    changed=true;
  }
  if(processAntiAirFire())changed=true;
  if(changed)render({regionIds:[],updateBorders:false,updateLabels:false});
}
