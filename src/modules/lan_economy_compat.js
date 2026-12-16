'use strict';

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

const lanSetRegionOwner=setRegionOwner;
setRegionOwner=function(id,nextOwner,transferredRegions){
  const previousOwner=owner[id];
  const result=lanSetRegionOwner(id,nextOwner,transferredRegions);
  if(previousOwner!==nextOwner&&!regionIdsByOwner.get(previousOwner).size)removeNationRemnants(previousOwner);
  return result;
};
