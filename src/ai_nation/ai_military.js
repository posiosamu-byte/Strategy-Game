(function(){
  const aiFrontlines=new Map();
  const processedPeaceMonths=new Map();
  const AI_RECRUITMENT_TYPES=['infantry','tank'];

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
    const hopDays=path.slice(1).map((regionId,index)=>{
      const previousRegionId=path[index];
      const railwayLevel=Math.max(
        regionBuildings.get(previousRegionId)?.railway||0,
        regionBuildings.get(regionId)?.railway||0
      );
      return 5/getTroopSpeed(troop)/(1+railwayLevel*0.15);
    });
    const totalDays=Math.max(1,Math.ceil(hopDays.reduce((total,days)=>total+days,0)));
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
    let moved=0;
    troopsByRegion.forEach((troops,regionId)=>{
      if(owner[regionId]!==nationId)return;
      troops.forEach(troop=>{
        if(moveTroopToBorder(troop,regionId,nationId,attackerId))moved++;
      });
    });
    recruitWhenAttacked(nationId,attackerId);
    return moved>0;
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
    const cost=unitId==='infantry'?250000:definition.money;
    if(!Number.isSafeInteger(treasury.total(nationId))||treasury.total(nationId)<cost)return false;
    if(!treasury.spend(nationId,cost))return false;
    return Boolean(startTroopRecruitment(regionId,unitId,cost));
  }

  function recruitWhenAttacked(nationId,attackerId){
    const borderRegions=getBorderRegions(nationId,attackerId);
    if(!borderRegions.length)return false;
    const randomUnit=Math.random()<0.65?'infantry':'tank';
    const regionId=borderRegions[Math.floor(Math.random()*borderRegions.length)];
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
      const destinationId=[...neighborsByRegion.get(regionId)]
        .find(neighborId=>owner[neighborId]===attackerId);
      if(!destinationId)return;
      (troopsByRegion.get(regionId)||[]).forEach(troop=>{
        if(troop.movement)return;
        const totalDays=Math.max(1,Math.ceil(5/getTroopSpeed(troop)));
        const movement={
          fromRegionId:regionId,
          destinationId,
          path:[regionId,destinationId],
          hopDays:[1],
          totalDays,
          elapsedDays:0,
          remainingDays:totalDays,
          currentRegionId:regionId,
          currentRegionName:R[regionId].name,
          destinationRegionName:R[destinationId].name,
          enemyCapture:true,
          attackerOwner:nationId
        };
        troop.movement=movement;
        troopMovements.set(troop.id,movement);
        started++;
      });
    });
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
      if(nationId===me||N[nationId]?.virtual)return;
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
      const regionId=regions[Math.floor(Math.random()*regions.length)];
      const unitId=AI_RECRUITMENT_TYPES[Math.floor(Math.random()*AI_RECRUITMENT_TYPES.length)];
      recruitInRegion(nationId,regionId,unitId);
    });
  }

  function reset(){
    aiFrontlines.clear();
    processedPeaceMonths.clear();
  }

  window.AI_MILITARY={
    onAttack,
    reset,
    aiFrontlines,
    processAIAdvantage,
    startAutoAdvance
  };

  if(typeof GameTime!=='undefined'){
    GameTime.onDay(processPeaceRecruitment);
    GameTime.onDay(processAIAdvantage);
  }
})();