// Tekoälyn talous valitsee rakennukset ja niiden sijainnit.
(function(){
  const processedQuarters=new Map();
  const stateBuildingIds=['factory','farm','development','market','mine','solar','barracks','railway','nuclear'];
  const cityBuildingIds=['commercial','bank','hospital','airport','port'];

  function randomItem(items){
    if(!items.length)return null;
    return items[Math.floor(Math.random()*items.length)];
  }

  function resolveNationId(countryName){
    const normalized=String(countryName||'')
      .toLowerCase()
      .replace(/[^a-z]/g,'');
    const aliases={
      unitedkindom:'gb',
      unitedkingdom:'gb',
      czechrepublic:'cz',
      belarus:'by'
    };
    if(aliases[normalized])return aliases[normalized];
    const direct=nationIds.find(id=>String(N[id].name||'')
      .toLowerCase()
      .replace(/[^a-z]/g,'')===normalized);
    return direct||nationIds.find(id=>id===normalized)||null;
  }

  function getCapitalRegion(nationId){
    const capital=CITIES.find(city=>city.capital&&resolveNationId(city.country)===nationId);
    return capital?capital.regionId:null;
  }

  function getOwnedCapitalOrFallback(nationId){
    const capitalRegion=getCapitalRegion(nationId);
    if(capitalRegion&&owner[capitalRegion]===nationId)return capitalRegion;
    return [...(regionIdsByOwner.get(nationId)||[])]
      .find(regionId=>owner[regionId]===nationId)||null;
  }

  function initialize(){
    processedQuarters.clear();
    nationIds.forEach(nationId=>{
      if(nationId===me)return;
      const capitalRegion=getOwnedCapitalOrFallback(nationId);
      if(!capitalRegion)return;
      regionBuildings.get(capitalRegion).factory=Math.max(1,regionBuildings.get(capitalRegion).factory||0);
      const key=constructionMarkerKey(capitalRegion,'factory',null);
      if(!constructionPositions.has(key)){
        constructionPositions.set(key,{x:R[capitalRegion].lp[0],y:R[capitalRegion].lp[1]});
      }
      if(typeof syncConstructionMarker==='function')syncConstructionMarker(capitalRegion,'factory');
    });
  }

  function buildStateBuilding(nationId,regions){
    const candidates=regions.filter(regionId=>{
      const buildings=regionBuildings.get(regionId);
      return buildings&&Object.keys(buildings).some(buildingId=>{
        const option=getConstructionOption(regionId,buildingId);
        return option&&!option.disabled;
      });
    });
    const regionId=randomItem(candidates);
    if(!regionId)return false;
    const available=stateBuildingIds.filter(buildingId=>{
      const option=getConstructionOption(regionId,buildingId);
      return option&&!option.disabled;
    });
    const buildingId=randomItem(available);
    if(!buildingId)return false;
    regionBuildings.get(regionId)[buildingId]=(regionBuildings.get(regionId)[buildingId]||0)+1;
    const key=constructionMarkerKey(regionId,buildingId,null);
    if(!constructionPositions.has(key)){
      constructionPositions.set(key,{x:R[regionId].lp[0],y:R[regionId].lp[1]});
    }
    if(typeof syncConstructionMarker==='function')syncConstructionMarker(regionId,buildingId);
    return true;
  }

  function buildCityBuilding(nationId,regions){
    const candidates=[];
    regions.forEach(regionId=>{
      (citiesByRegion.get(regionId)||[]).forEach(city=>{
        cityBuildingIds.forEach(buildingId=>{
          if(buildingId==='port'&&!city.coastal)return;
          const option=getConstructionOption(regionId,buildingId,city.id);
          if(option&&!option.disabled)candidates.push({regionId,cityId:city.id,buildingId});
        });
      });
    });
    const choice=randomItem(candidates);
    if(!choice)return false;
    const buildings=cityBuildings.get(choice.cityId);
    buildings[choice.buildingId]=(buildings[choice.buildingId]||0)+1;
    const key=constructionMarkerKey(choice.regionId,choice.buildingId,choice.cityId);
    if(!constructionPositions.has(key)){
      constructionPositions.set(key,{x:cityById.get(choice.cityId).x,y:cityById.get(choice.cityId).y});
    }
    if(typeof syncConstructionMarker==='function'){
      syncConstructionMarker(choice.regionId,choice.buildingId,choice.cityId);
    }
    return true;
  }

  function processQuarter(date){
    if(date.getUTCDate()!==1||![0,3,6,9].includes(date.getUTCMonth()))return;
    const quarterKey=`${date.getUTCFullYear()}-${Math.floor(date.getUTCMonth()/3)+1}`;
    nationIds.forEach(nationId=>{
      if(nationId===me)return;
      if(processedQuarters.get(nationId)===quarterKey)return;
      processedQuarters.set(nationId,quarterKey);
      if(Math.random()<0.5)return;
      const regions=[...(regionIdsByOwner.get(nationId)||[])]
        .filter(regionId=>owner[regionId]===nationId);
      if(!regions.length)return;
      if(Math.random()<0.5)buildStateBuilding(nationId,regions);
      else buildCityBuilding(nationId,regions);
    });
    if(typeof postEconomyState==='function')postEconomyState();
    if(typeof postControlState==='function')postControlState();
  }

  window.AI_ECONOMY={initialize,processQuarter};
  if(typeof GameTime!=='undefined')GameTime.onDay(processQuarter);
  initialize();
})();