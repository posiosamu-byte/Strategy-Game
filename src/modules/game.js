// Pelitoimintamoduuli: kartan piirto, valinta, joukkojen siirrot ja pelin alustus.
function render({regionIds=ids,updateBorders=true,updateLabels=true}={}){
  regionIds.forEach(id=>{
    const e=regions.get(id);
    e.style.fill=col(id);
    e.classList.toggle('sel',id===sel);
    e.classList.toggle('mine',owner[id]===me);
  });
  if(updateBorders){
    const changedEdges=new Set();
    regionIds.forEach(id=>edgesByRegion.get(id).forEach(edge=>changedEdges.add(edge)));
    changedEdges.forEach(({el,a,b})=>{
      const oa=owner[a],ob=owner[b];
      el.classList.toggle('off',oa===ob);
      el.classList.toggle('hot',oa!==ob&&(oa===me||ob===me));
    });
  }
  if(typeof refreshConstructionMarkers==='function')refreshConstructionMarkers();
  ids.forEach(id=>{
    const reachable=troopMoveSelection
      ?(owner[id]===me
          ?getShortestOwnedPath(troopMoveSelection.fromRegionId,id)!==null
          :getWarMoveTargets(troopMoveSelection.fromRegionId).includes(id))
      :false;
    regions.get(id).classList.toggle(
      'move-target',
      Boolean(troopMoveSelection
        && reachable
        && id!==troopMoveSelection.fromRegionId)
    );
  });
  renderTroopMarkers();
  renderSupportMarkers();
  postLawsState();
  postEconomyState();
  updateWarWidget();
  postControlState();
  postTroopInterfaceState();
  if(activeManagementTab==='military'&&!managementPanel.hidden)renderManagementMilitary();
  if(activeManagementTab==='recruit'&&!managementPanel.hidden)renderManagementRecruitment();
  if(updateLabels){
    updateLabelTerritories();
    layoutLabels();
  }
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id,cityId=null){
  if(troopMoveSelection&&id!==troopMoveSelection.fromRegionId)troopMoveSelection=null;
  const previous=sel;
  sel=id;
  selectedCityId=cityId;
  land.appendChild(regions.get(id));
  const regionIds=previous&&previous!==id?[previous,id]:[id];
  render({regionIds,updateBorders:false,updateLabels:false});
}

function moveSelectedTroop(destinationId){
  if(!troopMoveSelection||destinationId===troopMoveSelection.fromRegionId){
    return false;
  }
  if(troopMoveSelection.selectedIds){
    const selectedIds=[...troopMoveSelection.selectedIds];
    let moved=0;
    selectedIds.forEach(troopId=>{
      const located=findTroopRegion(troopId);
      if(!located||located.regionId===destinationId||owner[located.regionId]!==me)return;
      troopMoveSelection={unitId:troopId,fromRegionId:located.regionId};
      if(moveSelectedTroop(destinationId))moved++;
    });
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    return moved>0;
  }
  let path;
  let enemyCapture=false;
  let enemyOwner=null;
  if(owner[destinationId]===me){
    path=getShortestOwnedPath(troopMoveSelection.fromRegionId,destinationId);
  }else{
    enemyOwner=owner[destinationId];
    const hasLandRoute=neighborsByRegion.get(troopMoveSelection.fromRegionId).has(destinationId);
    if(!isAtWarWith(enemyOwner)
      ||(!hasLandRoute&&!hasTransportLink(troopMoveSelection.fromRegionId,destinationId))){
      return false;
    }
    path=[troopMoveSelection.fromRegionId,destinationId];
    enemyCapture=true;
  }
  if(!path)return false;
  const sourceTroops=troopsByRegion.get(troopMoveSelection.fromRegionId);
  const troopIndex=sourceTroops.findIndex(unit=>unit.id===troopMoveSelection.unitId);
  if(troopIndex<0){
    console.error('Selected troop is no longer stationed in its source state.');
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    return false;
  }
  const troop=sourceTroops[troopIndex];
  const transport=enemyCapture&&!neighborsByRegion.get(path[0]).has(destinationId)
    ?getTransportLinkType(path[0],destinationId):null;
  const attackDays=enemyCapture?getTroopAttackTravelDays(troop,transport):0;
  const travelSchedule=enemyCapture?{hopDays:[attackDays],totalDays:attackDays}:getTroopTravelSchedule(troop,path);
  const totalDays=travelSchedule.totalDays;
  if(!totalDays){
    troopMoveSelection=null;
    return false;
  }
  const movement={
    fromRegionId:troopMoveSelection.fromRegionId,
    destinationId,
    path,
    hopDays:travelSchedule.hopDays,
    totalDays,
    elapsedDays:0,
    remainingDays:totalDays,
    currentRegionId:troopMoveSelection.fromRegionId,
    currentRegionName:R[troopMoveSelection.fromRegionId].name,
    destinationRegionName:R[destinationId].name,
    enemyCapture,
    attackerOwner:me
  };
  troop.movement=movement;
  troopMovements.set(troop.id,movement);
  troopMoveSelection=null;
  render({regionIds:[],updateBorders:false,updateLabels:false});
  return true;
}

// Palauttaa kaikki omistukset alkuasentoon.
function resetGame(){
  troopMoveSelection=null;
  troopMovements.clear();
  selectedTroopIds.clear();
  selectedAircraftIds.clear();
  selectedShipIds.clear();
  supportOrdersActive=false;
  supportBuildingDamage.clear();
  supportMissiles.length=0;
  frontlineAssignments.clear();
  frontlineEnabledEnemyId=null;
  autoAdvanceEnabled=false;
  if(window.AI_MILITARY&&typeof window.AI_MILITARY.reset==='function'){
    window.AI_MILITARY.reset();
  }
  activeWars.clear();
  justifiedWarGoals.clear();
  warGoalJustifications.clear();
  warCasualties.forEach((value,nationId)=>warCasualties.set(nationId,0));
  troopsByRegion.forEach(troops=>troops.length=0);
  aircraft.length=0;
  ships.length=0;
  nextAircraftId=1;
  nextShipId=1;
  nextTroopId=1;
  regionIdsByOwner.forEach(regions=>regions.clear());
  ids.forEach(id=>{
    owner[id]=initialOwner[id];
    regionIdsByOwner.get(owner[id]).add(id);
  });
  laws.conscription=3;
  laws.taxation=20;
  manpowerSpent=0;
  initializeTroopGarrisons();
  updateControlledPopulations(true);
  resetConstruction();
  if(window.AI_ECONOMY&&typeof window.AI_ECONOMY.initialize==='function'){
    window.AI_ECONOMY.initialize();
  }
  treasury.reset();
  sovietUnionFormed=false;
  germanReichFormed=false;
  czechoslovakiaFormed=false;
  yugoslaviaFormed=false;
  yugoslaviaPlayerId=null;
  nordicUnionFormed=false;
  nordicUnionPlayerId=null;
  labelRecords.forEach(record=>{
    record.label.textContent=record.id==='ba'?'Bosnia':nationName(record.id);
    dirtyLabels.add(record.id);
  });
  sel=null;
  selectedCityId=null;
  updateNationFlag();
  render();
}

updateNationFlag();
