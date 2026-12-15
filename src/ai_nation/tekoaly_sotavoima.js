// Tekoälyn sotilaallinen toiminta: rekrytointi, rintamien hallinta ja joukkojen siirrot.
(function(){
  const aiFrontlines=new Map();
  const processedPeaceMonths=new Map();
  const AI_RECRUITMENT_TYPES=['infantry','tank'];

  function getNationTroopCount(nationId){
    let total=0;
    troopsByRegion.forEach((troops,regionId)=>{
      if(owner[regionId]!==nationId)return;
      troops.forEach(troop=>{
        total+=typeof getTroopCount==='function'?getTroopCount(troop):(troop.count||1);
      });
    });
    return total;
  }

  function distributeTroopsAcrossRegions(nationId,regions){
    const destinations=regions.filter(regionId=>owner[regionId]===nationId);
    if(destinations.length<2)return;
    let destinationIndex=0;
    troopsByRegion.forEach((troops,sourceId)=>{
      if(owner[sourceId]!==nationId||troops.length===0)return;
      const troopsToMove=[];
      for(let index=troops.length-1;index>=0;index--){
        const troop=troops[index];
        if(troop.movement)continue;
        const count=getTroopCount(troop);
        const healthPerUnit=count>0?getTroopHealth(troop)/count:0;
        const parts=Math.min(destinations.length,Math.max(1,count));
        const base=Math.floor(count/parts);
        let remainder=count-base*parts;
        troops.splice(index,1);
        if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troop);
        for(let part=0;part<parts;part++){
          const destinationId=destinations[destinationIndex%destinations.length];
          destinationIndex++;
          const splitCount=base+(remainder>0?1:0);
          remainder=Math.max(0,remainder-1);
          if(splitCount<=0)continue;
          const split=createTroop(troop.type,splitCount);
          split.health=Math.max(0,healthPerUnit*splitCount);
          split.maxHealth=GROUND_UNITS[troop.type].maxHealth*splitCount;
          if(typeof registerTroopRegion==='function')registerTroopRegion(split,destinationId);
          troopsToMove.push({destinationId,troop:split});
        }
      }
      troopsToMove.forEach(({destinationId,troop})=>{
        troopsByRegion.get(destinationId).push(troop);
      });
    });
    if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
    if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(nationId);
  }

  function findNearestBorder(nationId,attackerId,sourceId){
    const borderRegions=[...regionIdsByOwner.get(nationId)||[]]
      .filter(regionId=>owner[regionId]===nationId
        &&[...neighborsByRegion.get(regionId)].some(enemyId=>owner[enemyId]===attackerId));
    if(!borderRegions.length)return null;
    if(borderRegions.includes(sourceId))return sourceId;
    const queue=[sourceId],previous=new Map([[sourceId,null]]);
    for(let index=0;index<queue.length;index++){
      const regionId=queue[index];
      if(borderRegions.includes(regionId)){
        const path=[];
        let cursor=regionId;
        while(cursor!==null){
          path.unshift(cursor);
          cursor=previous.get(cursor);
        }
        return {regionId,path};
      }
      for(const neighborId of neighborsByRegion.get(regionId)){
        if(owner[neighborId]===nationId&&!previous.has(neighborId)){
          previous.set(neighborId,regionId);
          queue.push(neighborId);
        }
      }
    }
    return null;
  }

  function moveTroopToBorder(troop,sourceId,nationId,attackerId){
    if(!troop||troop.movement)return false;
    const target=findNearestBorder(nationId,attackerId,sourceId);
    if(!target)return false;
    const destinationId=typeof target==='string'?target:target.regionId;
    if(destinationId===sourceId)return true;
    const path=typeof target==='string'?[sourceId,target]:target.path;
    if(path.length<2)return false;
    cancelTroopMovement(troop);
    const {hopDays,totalDays}=getTroopTravelSchedule(troop,path);
    const movement={
      fromRegionId:sourceId,
      destinationId,
      path,
      hopDays,
      totalDays,
      elapsedDays:0,
      remainingDays:totalDays,
      currentRegionId:sourceId,
      currentRegionName:R[sourceId].name,
      destinationRegionName:R[destinationId].name,
      enemyCapture:false
    };
    troop.movement=movement;
    troopMovements.set(troop.id,movement);
    return true;
  }

  function onAttack(nationId,attackerId){
    if(!nationId||nationId===me||!attackerId||attackerId===nationId)return false;
    if(!regionIdsByOwner.has(nationId))return false;
    aiFrontlines.set(nationId,attackerId);
    const borderRegions=getBorderRegions(nationId,attackerId);
    if(borderRegions.length>1){
      distributeTroopsAcrossRegions(nationId,borderRegions);
    }else if(borderRegions.length===1){
      troopsByRegion.forEach((troops,regionId)=>{
        if(owner[regionId]!==nationId)return;
        troops.forEach(troop=>{
          if(regionId!==borderRegions[0])moveTroopToBorder(troop,regionId,nationId,attackerId);
        });
      });
    }
    recruitWhenAttacked(nationId,attackerId);
    return borderRegions.length>0;
  }

  function getBorderRegions(nationId,attackerId){
    return [...regionIdsByOwner.get(nationId)||[]]
      .filter(regionId=>owner[regionId]===nationId
        &&[...neighborsByRegion.get(regionId)].some(enemyId=>owner[enemyId]===attackerId));
  }

  function recruitInRegion(nationId,regionId,unitId){
    if(typeof treasury==='undefined'||typeof GROUND_UNITS==='undefined'
      ||typeof getRegionRecruitmentQueue!=='function'
      ||typeof startTroopRecruitment!=='function')return false;
    if(owner[regionId]!==nationId||getRegionRecruitmentQueue(regionId).length>0)return false;
    const definition=GROUND_UNITS[unitId];
    if(!definition)return false;
    const cost=getPurchaseCost(definition.money,nationId);
    if(!Number.isSafeInteger(treasury.total(nationId))||treasury.total(nationId)<cost)return false;
    if(!treasury.spend(nationId,cost))return false;
    return Boolean(startTroopRecruitment(regionId,unitId,cost));
  }

  function recruitWhenAttacked(nationId,attackerId){
    const borderRegions=getBorderRegions(nationId,attackerId);
    if(!borderRegions.length)return false;
    const randomUnit=Math.random()<0.65?'infantry':'tank';
    borderRegions.sort((a,b)=>{
      const aCount=(troopsByRegion.get(a)||[]).reduce((sum,troop)=>sum+(troop.count||1),0);
      const bCount=(troopsByRegion.get(b)||[]).reduce((sum,troop)=>sum+(troop.count||1),0);
      return aCount-bCount;
    });
    const regionId=borderRegions[0];
    return recruitInRegion(nationId,regionId,randomUnit);
  }

  function countTroops(nationId,regionIds){
    let total=0;
    regionIds.forEach(regionId=>{
      (troopsByRegion.get(regionId)||[]).forEach(troop=>{
        total+=typeof getTroopCount==='function'?getTroopCount(troop):(troop.count||1);
      });
    });
    return total;
  }

  function startAutoAdvance(nationId,attackerId){
    const borderRegions=getBorderRegions(nationId,attackerId);
    if(!borderRegions.length)return false;
    const enemyBorderRegions=new Set();
    borderRegions.forEach(regionId=>{
      [...neighborsByRegion.get(regionId)].forEach(neighborId=>{
        if(owner[neighborId]===attackerId)enemyBorderRegions.add(neighborId);
      });
    });
    if(!enemyBorderRegions.size)return false;
    const aiCount=countTroops(nationId,borderRegions);
    const enemyCount=countTroops(attackerId,[...enemyBorderRegions]);
    if(aiCount<=0||aiCount<enemyCount*1.2)return false;
    let started=0;
    borderRegions.forEach(regionId=>{
      const destinationIds=[...neighborsByRegion.get(regionId)]
        .filter(neighborId=>owner[neighborId]===attackerId);
      if(!destinationIds.length)return;
      (troopsByRegion.get(regionId)||[]).forEach(troop=>{
        if(troop.movement)return;
        const count=getTroopCount(troop);
        const parts=Math.min(destinationIds.length,count);
        const base=Math.floor(count/parts);
        let remainder=count-base*parts;
        const healthPerUnit=getTroopHealth(troop)/count;
        troopsByRegion.get(regionId).splice(troopsByRegion.get(regionId).indexOf(troop),1);
        if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troop);
        for(let part=0;part<parts;part++){
          const splitCount=base+(remainder>0?1:0);
          remainder=Math.max(0,remainder-1);
          if(splitCount<=0)continue;
          const destinationId=destinationIds[part%destinationIds.length];
          const totalDays=getTroopAttackTravelDays(troop,nationId);
          const split=createTroop(troop.type,splitCount);
          split.health=Math.max(0,healthPerUnit*splitCount);
          split.maxHealth=GROUND_UNITS[troop.type].maxHealth*splitCount;
          const movement={
            fromRegionId:regionId,
            destinationId,
            path:[regionId,destinationId],
            hopDays:[totalDays],
            totalDays,
            elapsedDays:0,
            remainingDays:totalDays,
            currentRegionId:regionId,
            currentRegionName:R[regionId].name,
            destinationRegionName:R[destinationId].name,
            enemyCapture:true,
            attackerOwner:nationId
          };
          split.movement=movement;
          troopMovements.set(split.id,movement);
          troopsByRegion.get(regionId).push(split);
          if(typeof registerTroopRegion==='function')registerTroopRegion(split,regionId);
          started++;
        }
      });
    });
    if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
    if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(nationId);
    return started>0;
  }

  function processAIAdvantage(date){
    aiFrontlines.forEach((attackerId,nationId)=>{
      if(owner[nationId]===attackerId)return;
      startAutoAdvance(nationId,attackerId);
    });
  }

  function processPeaceRecruitment(date){
    if(date.getUTCDate()!==1)return;
    const monthKey=`${date.getUTCFullYear()}-${date.getUTCMonth()+1}`;
    nationIds.forEach(nationId=>{
      if(nationId===me)return;
      if(processedPeaceMonths.get(nationId)===monthKey)return;
      processedPeaceMonths.set(nationId,monthKey);
      if(typeof calculateMonthlyEconomy!=='function')return;
      const economy=calculateMonthlyEconomy(nationId,false);
      if(economy.netIncome<=0)return;
      if(Math.random()>0.45)return;
      const regions=[...regionIdsByOwner.get(nationId)||[]]
        .filter(regionId=>owner[regionId]===nationId
          &&getRegionRecruitmentQueue(regionId).length===0);
      if(!regions.length)return;
      regions.sort((a,b)=>{
        const aCount=(troopsByRegion.get(a)||[]).reduce((sum,troop)=>sum+(troop.count||1),0);
        const bCount=(troopsByRegion.get(b)||[]).reduce((sum,troop)=>sum+(troop.count||1),0);
        return aCount-bCount;
      });
      const regionId=regions[0];
      const unitId=AI_RECRUITMENT_TYPES[Math.floor(Math.random()*AI_RECRUITMENT_TYPES.length)];
      recruitInRegion(nationId,regionId,unitId);
    });
  }

  function reset(){
    aiFrontlines.clear();
    processedPeaceMonths.clear();
  }

  function getSaveState(){
    return {
      frontlines:[...aiFrontlines.entries()],
      processedPeaceMonths:[...processedPeaceMonths.entries()]
    };
  }

  function restoreSaveState(state){
    aiFrontlines.clear();
    processedPeaceMonths.clear();
    state.frontlines.forEach(([nationId,attackerId])=>aiFrontlines.set(nationId,attackerId));
    state.processedPeaceMonths.forEach(([nationId,month])=>processedPeaceMonths.set(nationId,month));
  }

  function endWar(nationId,enemyId,preserveOtherWars=false){
    aiFrontlines.forEach((attackerId,aiNationId)=>{
      if((aiNationId===nationId&&attackerId===enemyId)
        ||(aiNationId===enemyId&&attackerId===nationId)){
        aiFrontlines.delete(aiNationId);
      }
    });
    troopsByRegion.forEach((troops,regionId)=>{
      if(owner[regionId]!==nationId&&owner[regionId]!==enemyId)return;
      troops.forEach(troop=>{
        if(troop.movement){
          const movementNation=owner[regionId];
          if(movementNation===nationId||movementNation===enemyId){
            if(preserveOtherWars&&nationHasWar(movementNation)
              &&(!troop.movement.enemyCapture
                ||nationsAtWar(movementNation,owner[troop.movement.destinationId])))return;
            troopMovements.delete(troop.id);
            delete troop.movement;
          }
        }
      });
    });
  }

  function redistributeNation(nationId){
    const regionIds=[...regionIdsByOwner.get(nationId)||[]]
      .filter(regionId=>owner[regionId]===nationId);
    distributeTroopsAcrossRegions(nationId,regionIds);
  }

  window.AI_MILITARY={
    onAttack,
    reset,
    getSaveState,
    restoreSaveState,
    endWar,
    redistributeNation,
    aiFrontlines,
    processAIAdvantage,
    startAutoAdvance
  };

  if(typeof GameTime!=='undefined'){
    GameTime.onDay(processPeaceRecruitment);
    GameTime.onDay(processAIAdvantage);
  }
})();