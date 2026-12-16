function serializeSavedWarGoal(goal){
  return goal===null?null:{...goal,regionIds:[...goal.regionIds]};
}

function restoreSavedWarGoal(goal){
  return goal===null?null:{...goal,regionIds:new Set(goal.regionIds)};
}

function gameSaveState(){
  const clone=value=>JSON.parse(JSON.stringify(value));
  return {
    version:1,
    playerId:me,
    savedAt:Date.now(),
    data:{
      version:1,
      time:{
        timestamp:GameTime.state.timestamp,
        speed:GameTime.state.speed,
        paused:GameTime.state.paused,
        dayProgress:GameTime.getDayProgress()
      },
      owners:{...owner},
      cityPopulations:CITIES.map(city=>[city.id,city.population]),
      nationPopulation:Object.entries(N).map(([id,nation])=>[
        id,nation.population,nation.populationChangePercent
      ]),
      populationBaseline:window.POPULATION_DATA.getSaveState(),
      accounts:[...treasury.accounts.values()].map(account=>[account.id,account.balance]),
      loans:[...loanBalances.entries()],
      loanInterest:[...loanInterestBalances.entries()],
      laws:{...laws},
      manpowerSpent,
      randomEvents:getRandomEventSave(),
      troops:[...troopsByRegion.entries()].map(([id,troops])=>[id,clone(troops)]),
      aircraft:clone(aircraft),
      ships:clone(ships),
      troopRecruitmentQueue:clone(troopRecruitmentQueue),
      constructionQueue:clone(constructionQueue),
      regionBuildings:[...regionBuildings.entries()].map(([id,buildings])=>[id,{...buildings}]),
      cityBuildings:[...cityBuildings.entries()].map(([id,buildings])=>[id,{...buildings}]),
      constructionPositions:[...constructionPositions.entries()].map(([key,position])=>[key,{...position}]),
      constructionPurchases:[...constructionPurchases.entries()].map(([key,purchases])=>[key,clone(purchases)]),
      constructionIncome:[...constructionIncome.entries()],
      nextIds:{troop:nextTroopId,aircraft:nextAircraftId,ship:nextShipId,construction:nextConstructionId},
      entrenchment:[...entrenchmentByRegion.entries()],
      frontlineAssignments:[...frontlineAssignments.entries()],
      frontlineEnabledEnemyId,
      autoAdvanceEnabled,
      alliances:[...alliances.entries()].map(([id,partners])=>[id,[...partners]]),
      pendingAllianceProposal,
      wars:[...worldWars].map(war=>({
        attacker:war.attacker,
        defender:war.defender,
        attackers:[...war.attackers],
        defenders:[...war.defenders],
        goal:war.goal==null?null:serializeSavedWarGoal(war.goal),
        days:war.days,
        attackerRegions:[...war.attackerRegions],
        defenderRegions:[...war.defenderRegions]
      })),
      justifiedWarGoals:[...justifiedWarGoals.entries()].map(([id,goal])=>[id,serializeSavedWarGoal(goal)]),
      warGoalJustifications:[...warGoalJustifications.entries()].map(([id,goal])=>[id,serializeSavedWarGoal(goal)]),
      aiWarJustifications:[...aiWarJustifications.entries()].map(([id,goal])=>[id,{...goal}]),
      warCasualties:[...warCasualties.entries()],
      formables:{formedBy:Object.fromEntries(formedNationByKey)},
      aiEconomy:window.AI_ECONOMY.getSaveState(),
      aiMilitary:window.AI_MILITARY.getSaveState(),
      supportBuildingDamage:[...supportBuildingDamage.entries()],
      supportMissiles:clone(supportMissiles),
      mapView:{x:vb.x,y:vb.y,w:vb.w,h:vb.h},
      selection:{regionId:sel,cityId:selectedCityId}
    }
  };
}

// Lukee muodostetut valtiot tallennuksesta; hyväksyy myös vanhan (kiinteät avaimet) tallennusmuodon.
function readSavedFormedNations(formables){
  if(!formables||typeof formables!=='object')return null;
  const result=new Map();
  if(formables.formedBy&&typeof formables.formedBy==='object'){
    for(const [key,nationId] of Object.entries(formables.formedBy)){
      if(!Object.hasOwn(FORMABLE_NATIONS,key)||!N[nationId]||!canNationTakeDecision(key,nationId))return null;
      result.set(key,nationId);
    }
    return result;
  }
  const legacy={
    sovietUnion:['sovietUnionFormed','ru'],
    germanReich:['germanReichFormed','de'],
    czechoslovakia:['czechoslovakiaFormed','cz'],
    yugoslavia:['yugoslaviaFormed',formables.yugoslaviaPlayerId],
    nordic:['nordicUnionFormed',formables.nordicUnionPlayerId]
  };
  for(const [key,[flag,nationId]] of Object.entries(legacy)){
    if(typeof formables[flag]!=='boolean')return null;
    if(!formables[flag])continue;
    if(!N[nationId])return null;
    result.set(key,nationId);
  }
  return result;
}

function validateGameSave(saved){
  if(!saved||saved.version!==1||!N[saved.playerId]||!Number.isSafeInteger(saved.savedAt)
    ||!saved.data||saved.data.version!==1){
    throw new Error('This saved game has an unsupported format.');
  }
  const data=saved.data;
  if(data.randomEvents!==undefined)validateRandomEvents(data.randomEvents);
  const savedLoans=new Map(data.loans||[]);
  const isEntries=(entries,knownIds)=>Array.isArray(entries)
    &&entries.length===knownIds.size
    &&new Set(entries.map(entry=>Array.isArray(entry)?entry[0]:null)).size===knownIds.size
    &&entries.every(entry=>Array.isArray(entry)&&knownIds.has(entry[0]));
  const isPairs=entries=>Array.isArray(entries)
    &&entries.every(entry=>Array.isArray(entry)&&entry.length===2);
  const regionSet=new Set(ids),nationSet=new Set(nationIds),ownerIds=new Set(Object.keys(owner));
  const isRegionList=value=>Array.isArray(value)&&value.every(id=>regionSet.has(id));
  const isWarGoal=goal=>goal!==null&&typeof goal==='object'
    &&isRegionList(goal.regionIds)&&typeof goal.annexFully==='boolean';
  if(!data.time||!Number.isSafeInteger(data.time.timestamp)
    ||![1,2,5].includes(data.time.speed)||typeof data.time.paused!=='boolean'
    ||!Number.isFinite(data.time.dayProgress)||data.time.dayProgress<0||data.time.dayProgress>=1
    ||!data.owners||typeof data.owners!=='object'||Array.isArray(data.owners)
    ||Object.keys(data.owners).length!==ownerIds.size
    ||[...ownerIds].some(id=>!Object.prototype.hasOwnProperty.call(data.owners,id)
      ||!nationSet.has(data.owners[id]))
    ||!isEntries(data.troops,regionSet)
    ||!isEntries(data.regionBuildings,regionSet)
    ||!isEntries(data.cityBuildings,new Set(CITIES.map(city=>city.id)))
    ||!isEntries(data.accounts,new Set([...treasury.accounts.keys()]))
    ||!isEntries(data.cityPopulations,new Set(CITIES.map(city=>city.id)))
    ||!isEntries(data.nationPopulation,nationSet)
    ||(data.loans!==undefined&&!isEntries(data.loans,nationSet))
    ||(data.loanInterest!==undefined&&!isEntries(data.loanInterest,nationSet))
    ||!isPairs(data.populationBaseline)
    ||!data.mapView||![data.mapView.x,data.mapView.y,data.mapView.w,data.mapView.h].every(Number.isFinite)
    ||data.mapView.w<=0||data.mapView.h<=0
    ||!isEntries(data.entrenchment,regionSet)
    ||!isPairs(data.frontlineAssignments)
    ||!isEntries(data.warCasualties,nationSet)
    ||!Array.isArray(data.wars)||!Array.isArray(data.alliances)
    ||!Array.isArray(data.constructionQueue)||!Array.isArray(data.troopRecruitmentQueue)
    ||!Array.isArray(data.aircraft)||!Array.isArray(data.ships)
    ||!Array.isArray(data.constructionPositions)||!Array.isArray(data.constructionPurchases)
    ||!Array.isArray(data.constructionIncome)||!Array.isArray(data.justifiedWarGoals)
    ||!Array.isArray(data.warGoalJustifications)||!Array.isArray(data.supportBuildingDamage)
    ||(data.aiWarJustifications!==undefined&&!isPairs(data.aiWarJustifications))
    ||!Array.isArray(data.supportMissiles)||!Array.isArray(data.aiEconomy)
    ||!data.aiMilitary||!Array.isArray(data.aiMilitary.frontlines)
    ||!Array.isArray(data.aiMilitary.processedPeaceMonths)
    ||!data.nextIds||!data.formables||!data.selection){
    throw new Error('This saved game is incomplete or invalid.');
  }
  if(![data.constructionPositions,data.constructionPurchases,data.constructionIncome,
    data.justifiedWarGoals,data.warGoalJustifications,data.supportBuildingDamage,
    data.aiEconomy,data.aiMilitary.frontlines,data.aiMilitary.processedPeaceMonths]
    .every(isPairs)){
    throw new Error('This saved game contains malformed collections.');
  }

  if(data.cityPopulations.some(([,value])=>!Number.isSafeInteger(value)||value<0)
    ||data.nationPopulation.some(([id,population,change])=>
      !nationSet.has(id)||!Number.isSafeInteger(population)||population<0||!Number.isFinite(change))
    ||data.loans?.some(([,balance])=>!Number.isSafeInteger(balance)||balance<0)
    ||data.loanInterest?.some(([id,balance])=>
      !Number.isSafeInteger(balance)||balance<0||balance>(savedLoans.get(id)||0))
    ||data.populationBaseline.some(([,value])=>!Number.isSafeInteger(value)||value<0)
    ||data.entrenchment.some(([,value])=>!Number.isFinite(value)||value<0||value>1.5)
    ||data.warCasualties.some(([,value])=>!Number.isFinite(value)||value<0)
    ||!Number.isFinite(data.manpowerSpent)||data.manpowerSpent<0
    ||!CONSCRIPTION_LEVELS.has(data.laws?.conscription)
    ||!TAXATION_REVENUE_PER_100K.has(data.laws?.taxation)
    ||!CORPORATE_TAX_LEVELS.includes(data.laws?.corporateTax===undefined?0:data.laws.corporateTax)
    ||![data.nextIds.troop,data.nextIds.aircraft,data.nextIds.ship,data.nextIds.construction]
      .every(value=>Number.isSafeInteger(value)&&value>0)
    ||data.wars.some(war=>!nationSet.has(war.attacker)||!nationSet.has(war.defender)
      ||!Array.isArray(war.attackers)||!Array.isArray(war.defenders)
      ||war.attackers.some(id=>!nationSet.has(id))||war.defenders.some(id=>!nationSet.has(id))
      ||(war.goal!==null&&!isWarGoal(war.goal))
      ||(war.attackerRegions!==undefined&&!isRegionList(war.attackerRegions))
      ||(war.defenderRegions!==undefined&&!isRegionList(war.defenderRegions))
      ||!Number.isSafeInteger(war.days)||war.days<0)
    ||[data.justifiedWarGoals,data.warGoalJustifications].some(entries=>
      entries.some(([id,goal])=>!nationSet.has(id)||!isWarGoal(goal)))
    ||(data.aiWarJustifications||[]).some(([id,goal])=>!nationSet.has(id)
      ||id===saved.playerId||!goal||!nationSet.has(goal.defender)||goal.defender===id
      ||typeof goal.annexFully!=='boolean'||!Number.isSafeInteger(goal.remainingDays)
      ||goal.remainingDays<1||goal.remainingDays>90)
    ||new Set((data.aiWarJustifications||[]).map(([id])=>id)).size!==(data.aiWarJustifications||[]).length
    ||(data.pendingAllianceProposal!=null
      &&(!nationSet.has(data.pendingAllianceProposal)||data.pendingAllianceProposal===saved.playerId))
    ||data.alliances.length!==nationIds.length
    ||data.alliances.some(([id,partners])=>!nationSet.has(id)||!Array.isArray(partners)
      ||partners.some(partner=>!nationSet.has(partner)))
    ||!readSavedFormedNations(data.formables)){
    throw new Error('This saved game contains invalid values.');
  }
  for(const [id,balance] of data.accounts){
    if(!treasury.accounts.has(id)||!Number.isSafeInteger(balance)){
      throw new Error('This saved game contains invalid account balances.');
    }
  }
}

function restoreGameSave(saved){
  validateGameSave(saved);
  const data=saved.data;
  Object.keys(owner).forEach(id=>delete owner[id]);
  Object.assign(owner,data.owners);
  regionIdsByOwner.forEach(regions=>regions.clear());
  ids.forEach(id=>regionIdsByOwner.get(owner[id]).add(id));
  me=saved.playerId;

  const cityPopulations=new Map(data.cityPopulations);
  CITIES.forEach(city=>{city.population=cityPopulations.get(city.id);});
  data.nationPopulation.forEach(([id,population,change])=>{
    if(!N[id]||!Number.isSafeInteger(population)||population<0||!Number.isFinite(change)){
      throw new Error(`Saved population is invalid for nation ${id}.`);
    }
    N[id].population=population;
    N[id].populationChangePercent=change;
  });
  window.POPULATION_DATA.restoreSaveState(data.populationBaseline);

  const savedBalances=new Map(data.accounts);
  treasury.accounts.forEach((account,id)=>{account.balance=savedBalances.get(id);});
  loanBalances.forEach((balance,id)=>loanBalances.set(id,0));
  (data.loans||[]).forEach(([id,balance])=>loanBalances.set(id,balance));
  loanInterestBalances.forEach((balance,id)=>loanInterestBalances.set(id,0));
  (data.loanInterest||[]).forEach(([id,balance])=>loanInterestBalances.set(id,balance));
  laws.conscription=data.laws.conscription;
  laws.taxation=data.laws.taxation;
  laws.corporateTax=data.laws.corporateTax===undefined?0:data.laws.corporateTax;
  manpowerSpent=data.manpowerSpent;

  troopsByRegion.forEach(troops=>troops.length=0);
  if(typeof troopRegionById!=='undefined')troopRegionById.clear();
  troopMovements.clear();
  data.troops.forEach(([id,troops])=>{
    troopsByRegion.get(id).push(...troops);
    troops.forEach(troop=>{
      if(typeof registerTroopRegion==='function')registerTroopRegion(troop,id);
      if(troop.movement)troopMovements.set(troop.id,troop.movement);
    });
  });
  aircraft.splice(0,aircraft.length,...data.aircraft);
  ships.splice(0,ships.length,...data.ships);
  troopRecruitmentQueue.splice(0,troopRecruitmentQueue.length,...data.troopRecruitmentQueue);
  constructionQueue.splice(0,constructionQueue.length,...data.constructionQueue);
  data.regionBuildings.forEach(([id,buildings])=>Object.assign(regionBuildings.get(id),buildings));
  data.cityBuildings.forEach(([id,buildings])=>Object.assign(cityBuildings.get(id),buildings));
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  if(data.loans===undefined){
    CITIES.filter(city=>city.capital).forEach(city=>{
      const buildings=cityBuildings.get(city.id);
      if(buildings.bank<1)buildings.bank=1;
    });
  }
  constructionPositions.clear();
  data.constructionPositions.forEach(([key,position])=>constructionPositions.set(key,position));
  constructionPurchases.clear();
  data.constructionPurchases.forEach(([key,purchases])=>constructionPurchases.set(key,purchases));
  constructionIncome.clear();
  data.constructionIncome.forEach(([key,income])=>constructionIncome.set(key,income));
  nextTroopId=data.nextIds.troop;
  nextAircraftId=data.nextIds.aircraft;
  nextShipId=data.nextIds.ship;
  nextConstructionId=data.nextIds.construction;
  entrenchmentByRegion.clear();
  data.entrenchment.forEach(([id,value])=>entrenchmentByRegion.set(id,value));
  frontlineAssignments.clear();
  data.frontlineAssignments.forEach(([id,enemy])=>frontlineAssignments.set(id,enemy));
  frontlineEnabledEnemyId=data.frontlineEnabledEnemyId;
  autoAdvanceEnabled=data.autoAdvanceEnabled;

  alliances.forEach(partners=>partners.clear());
  data.alliances.forEach(([id,partners])=>partners.forEach(partner=>alliances.get(id).add(partner)));
  pendingAllianceProposal=data.pendingAllianceProposal??null;
  worldWars.clear();
  activeWars.clear();
  data.wars.forEach(savedWar=>{
    if(savedWar.attackerRegions===undefined||savedWar.defenderRegions===undefined){
      console.warn('Saved war predates territory tracking; current territory will be used as its baseline.');
    }
    const war={
      attacker:savedWar.attacker,
      defender:savedWar.defender,
      attackers:new Set(savedWar.attackers),
      defenders:new Set(savedWar.defenders),
      goal:restoreSavedWarGoal(savedWar.goal),
      days:savedWar.days,
      attackerRegions:new Set(savedWar.attackerRegions
        ||savedWar.attackers.flatMap(id=>[...regionIdsByOwner.get(id)])),
      defenderRegions:new Set(savedWar.defenderRegions
        ||savedWar.defenders.flatMap(id=>[...regionIdsByOwner.get(id)]))
    };
    worldWars.add(war);
    if(war.attackers.has(me)){
      war.defenders.forEach(id=>activeWars.set(id,{opponentId:id,goal:id===war.defender?war.goal:null,war}));
    }else if(war.defenders.has(me)){
      activeWars.set(war.attacker,{opponentId:war.attacker,goal:null,war});
    }
  });
  justifiedWarGoals.clear();
  data.justifiedWarGoals.forEach(([id,goal])=>justifiedWarGoals.set(id,restoreSavedWarGoal(goal)));
  warGoalJustifications.clear();
  data.warGoalJustifications.forEach(([id,goal])=>warGoalJustifications.set(id,restoreSavedWarGoal(goal)));
  aiWarJustifications.clear();
  (data.aiWarJustifications||[]).forEach(([id,goal])=>aiWarJustifications.set(id,goal));
  warCasualties.clear();
  data.warCasualties.forEach(([id,value])=>warCasualties.set(id,value));

  formedNationByKey.clear();
  readSavedFormedNations(data.formables).forEach((nationId,key)=>formedNationByKey.set(key,nationId));
  rebuildFormedIndex();
  window.AI_ECONOMY.restoreSaveState(data.aiEconomy);
  window.AI_MILITARY.restoreSaveState(data.aiMilitary);
  supportBuildingDamage.clear();
  data.supportBuildingDamage.forEach(([key,damage])=>supportBuildingDamage.set(key,damage));
  supportMissiles.splice(0,supportMissiles.length,...data.supportMissiles);
  supportOrdersActive=false;
  selectedAircraftIds.clear();
  selectedShipIds.clear();
  selectedTroopIds.clear();
  GameTime.restore(data.time);
  restoreRandomEvents(data.randomEvents);
  showAllianceProposal();

  const selection=data.selection||{};
  if(selection.regionId&&regions.has(selection.regionId)){
    select(selection.regionId,selection.cityId&&cityById.has(selection.cityId)?selection.cityId:null);
  }else{
    sel=null;
    selectedCityId=null;
    render();
  }
  Object.assign(vb,data.mapView);
  apply();
  updateNationFlag();
  updateWarWidget();
  // Repaint every region, border and label. select() above only repaints the selected
  // region, so territory changed by other players stayed stale until it was clicked.
  render();
}

function postSaveManagerMessage(message){
  const frame=$('save-manager-frame');
  if(frame&&frame.contentWindow){
    frame.contentWindow.postMessage(message,window.location.origin);
  }
}

window.addEventListener('message',event=>{
  if(event.origin!==window.location.origin)return;
  if(event.source===window.parent&&event.data?.type==='restore-game'){
    try{
      restoreGameSave(event.data.gameState);
      window.parent.postMessage({type:'game-state-restored'},window.location.origin);
    }catch(error){
      console.error('Could not restore the saved game:',error);
      window.parent.postMessage({type:'game-state-restore-failed',message:error.message},window.location.origin);
    }
    return;
  }
  if(event.source!==$('save-manager-frame').contentWindow)return;
  if(event.data?.type==='restore-game'){
    try{
      restoreGameSave(event.data.gameState);
      $('save-manager-overlay').hidden=true;
      $('game-menu-save').focus();
    }catch(error){
      console.error('Could not restore the saved game:',error);
      postSaveManagerMessage({type:'game-save-error',message:error.message});
    }
  }else if(event.data?.type==='close-save-panel'){
    $('save-manager-overlay').hidden=true;
    $('game-menu-save').focus();
  }else if(event.data?.type==='save-manager-ready'&&!$('save-manager-overlay').hidden){
    openSaveManager();
  }
});

function openSaveManager(){
  try{
    $('save-manager-overlay').hidden=false;
    postSaveManagerMessage({type:'game-save-context',gameState:gameSaveState()});
  }catch(error){
    console.error('Could not prepare the current campaign for saving:',error);
    postSaveManagerMessage({type:'game-save-error',message:error.message});
  }
}

$('game-menu-save').addEventListener('click',openSaveManager);
