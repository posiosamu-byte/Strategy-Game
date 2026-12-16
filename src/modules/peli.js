// Pelitoimintamoduuli: kartan piirto, valinta, joukkojen siirrot ja pelin alustus.
let troopMarkersDirty=true,supportMarkersDirty=true,moveTargetsDirty=true;
let renderScheduled=false,renderAllRegions=false,renderBorders=false,renderLabels=false;
let renderedRegionIds=new Set(),lastMoveSelectionSignature=null;

function markTroopMarkersDirty(){troopMarkersDirty=true;}
function markSupportMarkersDirty(){supportMarkersDirty=true;}
function markMoveTargetsDirty(){moveTargetsDirty=true;}
function invalidateTroopTransferRoutes(){
  markMoveTargetsDirty();
  if(troopMoveSelection)render({regionIds:[],updateBorders:false,updateLabels:false});
}

function renderFrame({regionIds,updateBorders,updateLabels}){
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
  if(regionIds.length&&typeof refreshConstructionMarkers==='function')refreshConstructionMarkers();
  const moveSelectionSignature=troopMoveSelection
    ?`${troopMoveSelection.unitId}|${troopMoveSelection.fromRegionId}|${[...(troopMoveSelection.selectedIds||[])].join(',')}`
    :'';
  if(moveTargetsDirty||moveSelectionSignature!==lastMoveSelectionSignature||updateBorders){
    const moveTargets=troopMoveSelection
      ?new Set([
        ...getOwnedMoveTargets(troopMoveSelection.fromRegionId),
        ...getWarMoveTargets(troopMoveSelection.fromRegionId)
      ])
      :null;
    ids.forEach(id=>{
      regions.get(id).classList.toggle(
        'move-target',
        Boolean(moveTargets&&moveTargets.has(id))
      );
    });
    lastMoveSelectionSignature=moveSelectionSignature;
    moveTargetsDirty=false;
  }
  if(troopMarkersDirty){
    renderTroopMarkers();
    troopMarkersDirty=false;
  }
  if(supportMarkersDirty){
    renderSupportMarkers();
    supportMarkersDirty=false;
  }
  postLawsState();
  postEconomyState();
  updateWarWidget();
  postControlState();
  postTroopInterfaceState();
  refreshManagementPanel();
  if(typeof scheduleRankingsRefresh==='function')scheduleRankingsRefresh();
  if(updateLabels){
    updateLabelTerritories();
    layoutLabels();
  }
}

function render(options={}){
  const regionIds=options.regionIds===undefined?ids:options.regionIds;
  if(regionIds===ids)renderAllRegions=true;
  else regionIds.forEach(id=>renderedRegionIds.add(id));
  if(options.updateBorders===undefined?regionIds===ids:options.updateBorders)renderBorders=true;
  if(options.updateLabels===undefined?regionIds===ids:options.updateLabels)renderLabels=true;
  if(renderBorders)markMoveTargetsDirty();
  if(renderScheduled)return;
  renderScheduled=true;
  const flush=()=>{
    renderScheduled=false;
    const regionsToRender=renderAllRegions?ids:[...renderedRegionIds];
    const borders=renderBorders,labels=renderLabels;
    renderAllRegions=false;
    renderedRegionIds.clear();
    renderBorders=false;
    renderLabels=false;
    renderFrame({regionIds:regionsToRender,updateBorders:borders,updateLabels:labels});
  };
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(flush);
  else flush();
}

// Nosta valittu maa kartalla päälimmäiseksi ja päivitä kaikki värit.
function select(id,cityId=null){
  if(troopMoveSelection&&id!==troopMoveSelection.fromRegionId)troopMoveSelection=null;
  const previous=sel;
  sel=id;
  selectedCityId=cityId;
  land.appendChild(regions.get(id));
  const regionIds=previous&&previous!==id?[previous,id]:[id];
  markTroopMarkersDirty();
  markMoveTargetsDirty();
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
    if(!isAtWarWith(enemyOwner)||!hasLandRoute){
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
  const attackDays=enemyCapture?getTroopAttackTravelDays(troop,owner[troopMoveSelection.fromRegionId]):0;
  const travelSchedule=enemyCapture?{hopDays:[attackDays],totalDays:attackDays}:getTroopTravelSchedule(troop,path,true);
  const totalDays=travelSchedule.totalDays;
  if(totalDays===0){
    const transferred=transferTroopInstantly(troop,troopMoveSelection.fromRegionId,destinationId);
    troopMoveSelection=null;
    markMoveTargetsDirty();
    render({regionIds:[],updateBorders:false,updateLabels:false});
    return transferred;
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
  markTroopMarkersDirty();
  markMoveTargetsDirty();
  render({regionIds:[],updateBorders:false,updateLabels:false});
  return true;
}

// Palauttaa kaikki omistukset alkuasentoon.
function resetGame(){
  resetRandomEvents();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  troopMoveSelection=null;
  troopMovements.clear();
  selectedTroopIds.clear();
  selectedAircraftIds.clear();
  selectedShipIds.clear();
  supportOrdersActive=false;
  supportBuildingDamage.clear();
  supportMissiles.length=0;portCooldowns.clear();
  frontlineAssignments.clear();
  frontlineEnabledEnemyId=null;
  autoAdvanceEnabled=false;
  if(window.AI_MILITARY&&typeof window.AI_MILITARY.reset==='function'){
    window.AI_MILITARY.reset();
  }
  activeWars.clear();
  resetDiplomacy();
  justifiedWarGoals.clear();
  warGoalJustifications.clear();
  warCasualties.forEach((value,nationId)=>warCasualties.set(nationId,0));
  troopsByRegion.forEach(troops=>troops.length=0);
  if(typeof troopRegionById!=='undefined')troopRegionById.clear();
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
  laws.corporateTax=0;
  manpowerSpent=0;
  initializeTroopGarrisons();
  updateControlledPopulations(true);
  resetConstruction();
  if(window.AI_ECONOMY&&typeof window.AI_ECONOMY.initialize==='function'){
    window.AI_ECONOMY.initialize();
  }
  treasury.reset();
  loanBalances.forEach((balance,nationId)=>loanBalances.set(nationId,0));
  loanInterestBalances.forEach((balance,nationId)=>loanInterestBalances.set(nationId,0));
  resetFormedNations();
  labelRecords.forEach(record=>{
    record.label.textContent=nationLabelText(record.id);
    dirtyLabels.add(record.id);
  });
  sel=null;
  selectedCityId=null;
  markTroopMarkersDirty();
  markSupportMarkersDirty();
  markMoveTargetsDirty();
  updateNationFlag();
  render();
}

updateNationFlag();
