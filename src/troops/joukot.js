// Joukkomoduuli: reitit, liikekäskyt, taistelut ja rajojen naapuruus.
// Rajat: jokainen naapuriparin yhteinen reuna on oma polku. Reuna näkyy vain, kun omistajat eroavat.
// ---- Combat balance constants ----
// Share of the target stack's maximum health lost per day at 100% attack effectiveness.
const COMBAT_DAMAGE_RATE=0.075;
// Flat defence multiplier for the defending side.
const DEFENDER_DEFENCE_BONUS=1.3;
// Extra defence multiplier at full entrenchment (entrenchment 1.0 = 20 days dug in). Applies to defence only.
const ENTRENCHMENT_DEFENCE_BONUS=0.4;
// A stack withdraws (attackers) or retreats (defenders) when its average health falls to this ratio.
const COMBAT_RETREAT_THRESHOLD=0.3;
// Emergency garrisons that appear in an empty city region start at this share of full health.
const MILITIA_HEALTH_RATIO=0.4;

const edges=borderElements.map(el=>({el,a:el.dataset.a,b:el.dataset.b}));
const edgesByRegion=new Map(ids.map(id=>[id,[]]));
const neighborsByRegion=new Map(ids.map(id=>[id,new Set()]));
edges.forEach(edge=>{
  edgesByRegion.get(edge.a).push(edge);
  edgesByRegion.get(edge.b).push(edge);
  neighborsByRegion.get(edge.a).add(edge.b);
  neighborsByRegion.get(edge.b).add(edge.a);
});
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
  return CITIES.filter(city=>city.countryId===nationId);
}
function calculateSurrenderProgress(nationId,captors=new Set([me])){
  const cities=getNationCities(nationId);
  const coreRegions=regionsByCoreNation.get(nationId)||[];
  let cityProgress=0;
  const capital=cities.find(city=>city.capital);
  const nonCapitalCities=cities.filter(city=>!city.capital);
  if(capital&&captors.has(owner[capital.regionId])){
    cityProgress=nonCapitalCities.length?0.5:1;
  }
  if(nonCapitalCities.length){
    const share=(capital?0.5:1)/nonCapitalCities.length;
    for(const city of nonCapitalCities){
      if(captors.has(owner[city.regionId]))cityProgress+=share;
    }
  }
  const coreProgress=coreRegions.length
    ?coreRegions.filter(regionId=>captors.has(owner[regionId])).length/coreRegions.length:0;
  if(!cities.length)return Math.round(coreProgress*100);
  if(!coreRegions.length)return Math.round(cityProgress*100);
  return Math.round(cityProgress*50+coreProgress*50+Number.EPSILON*100);
}
function getNationCasualties(nationId){
  return warCasualties.get(nationId)||0;
}
function getShortestOwnedPath(sourceId,destinationId){
  if(!regions.has(sourceId)||!regions.has(destinationId)||owner[sourceId]!==me||owner[destinationId]!==me)return null;
  const previous=getOwnedMovementPaths(sourceId);
  if(!previous.has(destinationId))return null;
  const path=[];
  let cursor=destinationId;
  while(cursor!==null){
    path.unshift(cursor);
    cursor=previous.get(cursor);
  }
  return path;
}
function hasTroopTransferFacility(regionId,type){
  return (type==='port'&&(regionBuildings.get(regionId)?.port||0)>0)
    ||hasCityBuilding(regionId,type);
}
function canTransferTroops(fromRegionId,toRegionId){
  return owner[fromRegionId]===me&&owner[toRegionId]===me
    &&['port','airport'].some(type=>
      hasTroopTransferFacility(fromRegionId,type)&&hasTroopTransferFacility(toRegionId,type));
}
function getOwnedMovementPaths(sourceId){
  const previous=new Map();
  if(!regions.has(sourceId)||owner[sourceId]!==me)return previous;
  const facilities={port:[],airport:[]};
  for(const regionId of regions.keys()){
    if(owner[regionId]!==me)continue;
    for(const type of ['port','airport']){
      if(hasTroopTransferFacility(regionId,type))facilities[type].push(regionId);
    }
  }
  const queue=[sourceId];
  previous.set(sourceId,null);
  const expanded=new Set();
  for(let index=0;index<queue.length;index++){
    const regionId=queue[index];
    const add=neighbor=>{
      if(owner[neighbor]===me&&!previous.has(neighbor)){
        previous.set(neighbor,regionId);
        queue.push(neighbor);
      }
    };
    for(const neighbor of neighborsByRegion.get(regionId))add(neighbor);
    for(const type of ['port','airport']){
      if(!expanded.has(type)&&facilities[type].includes(regionId)){
        expanded.add(type);
        facilities[type].forEach(add);
      }
    }
  }
  return previous;
}
function getOwnedMoveTargets(sourceId){
  return [...getOwnedMovementPaths(sourceId).keys()].filter(id=>id!==sourceId);
}
function getWarMoveTargets(sourceId){
  const targets=new Set();
  for(const neighbor of neighborsByRegion.get(sourceId)){
    if(owner[neighbor]!==me&&isAtWarWith(owner[neighbor])){
      targets.add(neighbor);
    }
  }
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
  if(typeof troopRegionById!=='undefined')troopRegionById.clear();
  entrenchmentByRegion.forEach((value,id)=>entrenchmentByRegion.set(id,0));
  nextTroopId=1;
  nationIds.forEach(nationId=>{
    if(!regionIdsByOwner.get(nationId).size)return;
    regionIdsByOwner.get(nationId).forEach(regionId=>{
      const garrisonSize=getGarrisonSize(regionId,nationId);
      if(garrisonSize>0){
        const troop=createTroop('infantry',garrisonSize);
        troopsByRegion.get(regionId).push(troop);
        if(typeof registerTroopRegion==='function')registerTroopRegion(troop,regionId);
      }
    });
  });
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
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
function getStackExposure(troop){
  const definition=GROUND_UNITS[troop.type];
  return definition&&Number.isFinite(definition.exposure)&&definition.exposure>0?definition.exposure:1;
}
function getStackMaxHealth(troops){
  return troops.reduce((total,troop)=>total+getTroopMaxHealth(troop),0);
}
function getStackHealthRatio(troops){
  const maxHealth=getStackMaxHealth(troops);
  if(maxHealth<=0)return 0;
  return troops.reduce((total,troop)=>total+getTroopHealth(troop),0)/maxHealth;
}
// Damage is shared out by health x exposure, so units behind the line (low exposure) are hit less
// until the front units are dead. Damage a unit cannot absorb is passed on to the others.
function applyStackDamage(troops,damage){
  let remaining=Math.max(0,damage);
  const touched=new Set();
  for(let pass=0;pass<5&&remaining>0.5;pass++){
    const living=troops.filter(troop=>getTroopHealth(troop)>0);
    const totalWeight=living.reduce((total,troop)=>total+getTroopHealth(troop)*getStackExposure(troop),0);
    if(totalWeight<=0)break;
    const budget=remaining;
    living.forEach(troop=>{
      const health=getTroopHealth(troop);
      const share=Math.min(health,budget*(health*getStackExposure(troop)/totalWeight));
      troop.health=Math.max(0,health-share);
      remaining-=share;
      touched.add(troop);
    });
  }
  touched.forEach(troop=>{
    const definition=GROUND_UNITS[troop.type];
    const previousCount=troop.count;
    troop.count=Math.max(0,Math.ceil(getTroopHealth(troop)/definition.maxHealth));
    if(troop.count!==previousCount&&typeof invalidateEconomyCache==='function')invalidateEconomyCache();
    if(!troop.count){
      troop.health=0;
      troopMovements.delete(troop.id);
    }
  });
}
function removeDestroyedTroops(troops){
  let removed=false;
  for(let index=troops.length-1;index>=0;index--){
    if(getTroopHealth(troops[index])<=0||getTroopCount(troops[index])<=0){
      if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troops[index]);
      troops.splice(index,1);
      removed=true;
    }
  }
  if(removed&&typeof invalidateEconomyCache==='function')invalidateEconomyCache();
}
function isTroopBelowCombatThreshold(troop){
  const maxHealth=getTroopMaxHealth(troop);
  return maxHealth>0&&getTroopHealth(troop)<=maxHealth*COMBAT_RETREAT_THRESHOLD;
}
function getStackManpower(troops){
  return troops.reduce((total,troop)=>{
    const definition=GROUND_UNITS[troop.type];
    if(!definition)return total;
    const healthRatio=getTroopHealth(troop)/getTroopMaxHealth(troop);
    return total+Math.max(0,Math.round((definition.manpower||0)*getTroopCount(troop)*healthRatio));
  },0);
}
function resolveTroopBattleRound(attackers,defenders,battleDays=0,regionEntrenchment=0,attackerNationId=null,defenderNationId=null){
  // battleDays is kept for call compatibility: the defender no longer gains a bonus for a long battle.
  const attackerManpowerBefore=getStackManpower(attackers);
  const defenderManpowerBefore=getStackManpower(defenders);
  const entrenchmentBonus=1+ENTRENCHMENT_DEFENCE_BONUS*Math.min(1,Math.max(0,regionEntrenchment));
  const attackPower=getStackCombatPower(attackers,'attack')*getEventModifier(attackerNationId,'attack');
  const defencePower=getStackCombatPower(defenders,'defence')*getEventModifier(defenderNationId,'defence')*DEFENDER_DEFENCE_BONUS*entrenchmentBonus;
  const defenderAttackPower=getStackCombatPower(defenders,'attack')*getEventModifier(defenderNationId,'attack');
  const attackerDefencePower=getStackCombatPower(attackers,'defence')*getEventModifier(attackerNationId,'defence');
  // Effectiveness is each side's attack against the other side's defence, from 0 to 1.
  // Damage depends on that ratio and not on raw army size, so large and small battles last equally long.
  const attackerEffect=attackPower+defencePower>0?attackPower/(attackPower+defencePower):0;
  const defenderEffect=defenderAttackPower+attackerDefencePower>0?defenderAttackPower/(defenderAttackPower+attackerDefencePower):0;
  const attackDamage=getStackMaxHealth(defenders)*COMBAT_DAMAGE_RATE*attackerEffect;
  const defenceDamage=getStackMaxHealth(attackers)*COMBAT_DAMAGE_RATE*defenderEffect;
  applyStackDamage(defenders,attackDamage);
  applyStackDamage(attackers,defenceDamage);
  if(attackerNationId&&warCasualties.has(attackerNationId)){
    const lost=Math.max(0,attackerManpowerBefore-getStackManpower(attackers));
    warCasualties.set(attackerNationId,warCasualties.get(attackerNationId)+lost);
  }
  if(defenderNationId&&warCasualties.has(defenderNationId)){
    const lost=Math.max(0,defenderManpowerBefore-getStackManpower(defenders));
    warCasualties.set(defenderNationId,warCasualties.get(defenderNationId)+lost);
  }
  // Both sides break on the average health of the whole stack, not on a single weak unit.
  const defendersBroken=getStackHealthRatio(defenders)<=COMBAT_RETREAT_THRESHOLD;
  return {
    attackerWithdraw:getStackHealthRatio(attackers)<=COMBAT_RETREAT_THRESHOLD,
    defendersRetreating:defendersBroken?defenders.filter(troop=>getTroopHealth(troop)>0):[],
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
    if(garrisonSize>0){
      const militia=createTroop('infantry',garrisonSize);
      militia.health=militia.maxHealth*MILITIA_HEALTH_RATIO;
      defenders.push(militia);
      if(typeof registerTroopRegion==='function')registerTroopRegion(militia,regionId);
    }
  }
  return defenders;
}
function findTroopRegion(troopId){
  if(typeof troopRegionById!=='undefined'){
    const indexedRegionId=troopRegionById.get(troopId);
    if(indexedRegionId!==undefined){
      const troops=troopsByRegion.get(indexedRegionId);
      const troop=troops?.find(unit=>unit.id===troopId);
      if(troop)return {regionId:indexedRegionId,troops,troop};
      troopRegionById.delete(troopId);
    }
  }
  for(const [regionId,troops] of troopsByRegion){
    const troop=troops.find(unit=>unit.id===troopId);
    if(troop){
      if(typeof registerTroopRegion==='function')registerTroopRegion(troop,regionId);
      return {regionId,troops,troop};
    }
  }
  return null;
}
function getDefenderRetreatRegion(regionId,defenderOwner,attackerRegions){
  return [...neighborsByRegion.get(regionId)].find(neighborId=>
    owner[neighborId]===defenderOwner&&!attackerRegions.has(neighborId)
  )||null;
}
function getTroopTravelSchedule(troop,path,useTransfers=false){
  const hopDays=path.slice(1).map((regionId,index)=>{
    const previousRegionId=path[index];
    if(useTransfers&&canTransferTroops(previousRegionId,regionId))return 0;
    const railwayLevel=Math.max(
      regionBuildings.get(previousRegionId)?.railway||0,
      regionBuildings.get(regionId)?.railway||0
    );
    return 5/getTroopSpeed(troop)/(1+railwayLevel*0.15);
  });
  const originalDays=hopDays.reduce((total,days)=>total+days,0);
  if(originalDays===0)return {hopDays,totalDays:0};
  const totalDays=Math.ceil(Math.max(1,Math.ceil(originalDays))*3
    /getEventModifier(owner[path[0]],'movement'));
  return {
    hopDays:hopDays.map(days=>days*totalDays/originalDays),
    totalDays
  };
}
function transferTroopInstantly(troop,fromRegionId,destinationId){
  const sourceTroops=troopsByRegion.get(fromRegionId);
  const index=sourceTroops.indexOf(troop);
  if(index<0){
    console.error('Cannot transfer a troop that is no longer in its source state.');
    return false;
  }
  cancelTroopMovement(troop);
  sourceTroops.splice(index,1);
  troopsByRegion.get(destinationId).push(troop);
  if(typeof registerTroopRegion==='function')registerTroopRegion(troop,destinationId);
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  return true;
}
function getTroopAttackTravelDays(troop,nationId){
  return Math.ceil(Math.max(1,Math.ceil(5/getTroopSpeed(troop)))*3
    /getEventModifier(nationId,'movement'));
}
function startTroopMovementToOwnedRegion(troop,fromRegionId,destinationId){
  if(!troop||owner[fromRegionId]!==me||owner[destinationId]!==me||fromRegionId===destinationId)return false;
  const path=getShortestOwnedPath(fromRegionId,destinationId);
  if(!path)return false;
  cancelTroopMovement(troop);
  const travelSchedule=getTroopTravelSchedule(troop,path,true);
  if(travelSchedule.totalDays===0){
    return transferTroopInstantly(troop,fromRegionId,destinationId);
  }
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
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  return true;
}
function startTroopAdvanceAgainst(troop,fromRegionId,enemyId){
  if(!troop||owner[fromRegionId]!==me||!isAtWarWith(enemyId))return false;
  const queue=[fromRegionId],previous=new Map([[fromRegionId,null]]);
  let borderOwnedRegionId=null,destinationId=null;
  for(let index=0;index<queue.length&&borderOwnedRegionId===null;index++){
    const ownedRegionId=queue[index];
    for(const neighborId of neighborsByRegion.get(ownedRegionId)){
      if(owner[neighborId]===enemyId){
        borderOwnedRegionId=ownedRegionId;
        destinationId=neighborId;
        break;
      }
      if(owner[neighborId]===me&&!previous.has(neighborId)){
        previous.set(neighborId,ownedRegionId);
        queue.push(neighborId);
      }
    }
  }
  if(!borderOwnedRegionId||!destinationId)return false;
  if(borderOwnedRegionId!==fromRegionId){
    return startTroopMovementToOwnedRegion(troop,fromRegionId,borderOwnedRegionId);
  }
  cancelTroopMovement(troop);
  const path=[fromRegionId,destinationId];
  const totalDays=getTroopAttackTravelDays(troop,owner[fromRegionId]);
  const movement={
    fromRegionId,
    destinationId,
    path,
    hopDays:[totalDays],
    totalDays,
    elapsedDays:0,
    remainingDays:totalDays,
    currentRegionId:fromRegionId,
    currentRegionName:R[fromRegionId].name,
    destinationRegionName:R[destinationId].name,
    enemyCapture:true
  };
  troop.movement=movement;
  troopMovements.set(troop.id,movement);
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  return true;
}
function cancelTroopMovement(troop){
  if(!troop||!troop.movement)return false;
  troopMovements.delete(troop.id);
  delete troop.movement;
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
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
    const movementOwner=owner[movement.fromRegionId];
    let elapsedToHop=0;
    const invalidTransfer=!movement.enemyCapture&&movement.hopDays.some((days,index)=>{
      const pending=movement.elapsedDays<elapsedToHop
        ||(elapsedToHop===0&&movement.elapsedDays===0);
      elapsedToHop+=days;
      return days===0&&pending&&!canTransferTroops(movement.path[index],movement.path[index+1]);
    });
    if(!movementOwner
      ||(!movement.enemyCapture&&owner[movement.destinationId]!==movementOwner)
      ||invalidTransfer
      ||(movement.enemyCapture&&!nationsAtWar(movement.attackerOwner||movementOwner,owner[movement.destinationId]))){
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
      if(typeof registerTroopRegion==='function')registerTroopRegion(troop,movement.destinationId);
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
  battles.forEach((entries,destinationId)=>{
    const availableEntries=entries.filter(({troop,troops,movement})=>
      troopMovements.get(troop.id)===movement&&troops.includes(troop)
    );
    const attackingNation=availableEntries[0]?.movement.attackerOwner
      ||owner[availableEntries[0]?.regionId];
    const attackEntries=availableEntries.filter(({movement,regionId})=>
      (movement.attackerOwner||owner[regionId])===attackingNation);
    if(!attackEntries.length)return;
    const defenders=troopsByRegion.get(destinationId);
    const attackers=attackEntries.map(entry=>entry.troop);
    const formerOwner=owner[destinationId];
    const attackerOwner=attackEntries[0]?.movement?.attackerOwner
      ||owner[attackEntries[0]?.regionId]
      ||me;
    if(window.AI_MILITARY&&typeof window.AI_MILITARY.onAttack==='function'){
      window.AI_MILITARY.onAttack(formerOwner,attackerOwner);
    }
    if(!attackers.length||owner[destinationId]===attackerOwner)return;
    if(!defenders.length){
      if(captureBattledRegion(destinationId,attackEntries,formerOwner))capturedRegions.add(destinationId);
      changed=true;
      return;
    }
    const round=resolveTroopBattleRound(
      attackers,
      defenders,
      Math.max(...attackEntries.map(({movement})=>movement.battleDays||0)),
      entrenchmentByRegion.get(destinationId)||0,
      attackerOwner,
      formerOwner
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
        showBattleMessage(destinationId,`Attackers withdrew from ${R[destinationId].name} at ${Math.round(COMBAT_RETREAT_THRESHOLD*100)}% strength.`);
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
        cancelTroopMovement(defender);
        troopsByRegion.get(retreatRegionId).push(defender);
        if(typeof registerTroopRegion==='function')registerTroopRegion(defender,retreatRegionId);
        retreated=true;
      }
    }
    if(retreated)showBattleMessage(destinationId,`Defenders withdrew from ${R[destinationId].name} to hold the next state.`);
    if(!defenders.length){
      if(captureBattledRegion(destinationId,attackEntries,formerOwner))capturedRegions.add(destinationId);
    }
    changed=true;
  });
  if(changed&&typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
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
  if(troopsByRegion.get(destinationId).some(troop=>getTroopHealth(troop)>0&&getTroopCount(troop)>0)){
    console.error('Cannot capture a state while defending troops remain.');
    return false;
  }
  const attackerOwner=attackEntries[0]?.movement?.attackerOwner
    ||owner[attackEntries[0]?.regionId]
    ||me;
  if(window.AI_MILITARY&&typeof window.AI_MILITARY.onAttack==='function'){
    window.AI_MILITARY.onAttack(formerOwner,attackerOwner);
  }
  setRegionOwner(destinationId,attackerOwner);
  if(window.POPULATION_DATA&&typeof window.POPULATION_DATA.updateControlledPopulations==='function'){
    window.POPULATION_DATA.updateControlledPopulations(owner);
  }
  postEconomyState();
  surviving.forEach(({troops,troop})=>{
    const index=troops.indexOf(troop);
    if(index>=0)troops.splice(index,1);
    troopsByRegion.get(destinationId).push(troop);
    if(typeof registerTroopRegion==='function')registerTroopRegion(troop,destinationId);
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
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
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
// Muodostettavan valtion päätös on määritelty sen omassa datassa (muodostuvat_valtiot.js).
function canNationTakeDecision(key,nationId){
  const formable=FORMABLE_NATIONS[key];
  const allowed=formable&&formable.decision&&formable.decision.nations;
  if(!allowed)return false;
  return allowed==='core'?formable.coreNations.includes(nationId):allowed.includes(nationId);
}
function canFormNation(key,nationId=me){
  return canNationTakeDecision(key,nationId)&&!formedNationByKey.has(key)
    &&getCoreProgress(FORMABLE_NATIONS[key],nationId).every(core=>core.complete);
}
function getNationDecisions(nationId=me){
  return Object.entries(FORMABLE_NATIONS)
    .filter(([key])=>canNationTakeDecision(key,nationId))
    .map(([key,formable])=>({
      key,
      ...formable.decision,
      formed:formedNationByKey.get(key)===nationId,
      canForm:canFormNation(key,nationId),
      cores:getCoreProgress(formable,nationId)
    }));
}
// Virtuaalista valtiota ei vallata itse; se säilyttää omistuksensa jäljelle jääneisiin alueisiin.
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
// Removes everything a nation still owns once it has no regions left: ships, aircraft (with their
// cargo), queued recruitment, AI construction projects and bank loans. Cities, buildings and money
// are not touched here; they are tied to regions/cities and have already moved to the conqueror.
function removeNationRemnants(nationId){
  if(nationId===me||regionIdsByOwner.get(nationId)?.size)return false;
  let changed=false;
  for(let index=aircraft.length-1;index>=0;index--){
    if(aircraft[index].ownerId!==nationId)continue;
    selectedAircraftIds.delete(aircraft[index].id);
    aircraft.splice(index,1);
    changed=true;
  }
  for(let index=ships.length-1;index>=0;index--){
    if(ships[index].ownerId!==nationId)continue;
    selectedShipIds.delete(ships[index].id);
    ships.splice(index,1);
    changed=true;
  }
  for(let index=troopRecruitmentQueue.length-1;index>=0;index--){
    if(troopRecruitmentQueue[index].nationId!==nationId)continue;
    troopRecruitmentQueue.splice(index,1);
    changed=true;
  }
  for(let index=constructionQueue.length-1;index>=0;index--){
    if(constructionQueue[index].nationId!==nationId)continue;
    const project=constructionQueue[index];
    constructionQueue.splice(index,1);
    if(typeof syncConstructionMarker==='function')syncConstructionMarker(project.regionId,project.buildingId,project.cityId);
    changed=true;
  }
  if(loanBalances.get(nationId))loanBalances.set(nationId,0);
  if(loanInterestBalances.get(nationId))loanInterestBalances.set(nationId,0);
  if(!selectedAircraftIds.size&&!selectedShipIds.size)supportOrdersActive=false;
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  return changed;
}
function setRegionOwner(id,nextOwner,transferredRegions=new Set()){
  const previousOwner=owner[id];
  if(previousOwner===nextOwner)return;
  if(previousOwner===me&&troopMoveSelection?.fromRegionId===id)troopMoveSelection=null;
  const stationedTroops=troopsByRegion.get(id);
  if(stationedTroops.length){
    const remainingRegions=[...regionIdsByOwner.get(previousOwner)]
      .filter(regionId=>regionId!==id&&!transferredRegions.has(regionId));
    const retreatRegionId=remainingRegions.find(regionId=>neighborsByRegion.get(id).has(regionId))
      ||remainingRegions[0];
    stationedTroops.splice(0).forEach(troop=>{
      cancelTroopMovement(troop);
      if(retreatRegionId&&getTroopHealth(troop)>0&&getTroopCount(troop)>0){
        troopsByRegion.get(retreatRegionId).push(troop);
        if(typeof registerTroopRegion==='function')registerTroopRegion(troop,retreatRegionId);
      }else{
        if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troop);
        selectedTroopIds.delete(troop.id);
        frontlineAssignments.delete(troop.id);
      }
    });
  }
  (citiesByRegion.get(id)||[]).forEach(city=>{
    releaseSupportFacility('aircraft',city.id,previousOwner);
    releaseSupportFacility('ship',city.id,previousOwner);
  });
  releaseSupportFacility('ship',`region:${id}`,previousOwner);
  regionIdsByOwner.get(previousOwner).delete(id);
  regionIdsByOwner.get(nextOwner).add(id);
  owner[id]=nextOwner;
  // Cities, buildings and treasury accounts belong to the region/city, so they already pass to
  // nextOwner with it. When that was the last region, wipe the rest of the nation.
  if(!regionIdsByOwner.get(previousOwner).size)removeNationRemnants(previousOwner);
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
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