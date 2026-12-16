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
      if(nationId===me||window.LAN_HUMAN_NATIONS?.has(nationId))return;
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
    const balance=treasury.total(nationId);
    const candidates=[];
    regions.forEach(regionId=>{
      stateBuildingIds.forEach(buildingId=>{
        const option=getConstructionOption(regionId,buildingId);
        if(option&&!option.disabled&&option.cost<=balance){
          candidates.push({regionId,buildingId,cityId:null,option});
        }
      });
    });
    return queueBuilding(nationId,randomItem(candidates));
  }

  function buildCityBuilding(nationId,regions){
    const balance=treasury.total(nationId);
    const candidates=[];
    regions.forEach(regionId=>{
      (citiesByRegion.get(regionId)||[]).forEach(city=>{
        cityBuildingIds.forEach(buildingId=>{
          if(buildingId==='port'&&!city.coastal)return;
          const option=getConstructionOption(regionId,buildingId,city.id);
          if(option&&!option.disabled&&option.cost<=balance){
            candidates.push({regionId,cityId:city.id,buildingId,option});
          }
        });
      });
    });
    return queueBuilding(nationId,randomItem(candidates));
  }

  function queueBuilding(nationId,choice){
    if(!choice)return false;
    if(!treasury.spend(nationId,choice.option.cost)){
      throw new Error(`Failed to pay for AI construction in "${choice.regionId}".`);
    }
    const key=constructionMarkerKey(choice.regionId,choice.buildingId,choice.cityId);
    if(!constructionPositions.has(key)){
      const position=choice.cityId?cityById.get(choice.cityId):null;
      constructionPositions.set(key,position
        ?{x:position.x,y:position.y}
        :{x:R[choice.regionId].lp[0],y:R[choice.regionId].lp[1]});
    }
    constructionQueue.push({
      id:nextConstructionId++,
      regionId:choice.regionId,
      nationId,
      buildingId:choice.buildingId,
      cityId:choice.cityId,
      cost:choice.option.cost,
      remainingDays:choice.option.days,
      totalDays:choice.option.days
    });
    if(typeof syncConstructionMarker==='function'){
      syncConstructionMarker(choice.regionId,choice.buildingId,choice.cityId);
    }
    return true;
  }

  function processQuarter(date){
    if(date.getUTCDate()!==1||![0,3,6,9].includes(date.getUTCMonth()))return;
    const quarterKey=`${date.getUTCFullYear()}-${Math.floor(date.getUTCMonth()/3)+1}`;
    nationIds.forEach(nationId=>{
      if(nationId===me||window.LAN_HUMAN_NATIONS?.has(nationId))return;
      if(processedQuarters.get(nationId)===quarterKey)return;
      processedQuarters.set(nationId,quarterKey);
      if(Math.random()<0.5)return;
      const regions=[...(regionIdsByOwner.get(nationId)||[])]
        .filter(regionId=>owner[regionId]===nationId);
      if(!regions.length)return;
      if(Math.random()<0.5){
        if(!buildStateBuilding(nationId,regions))buildCityBuilding(nationId,regions);
      }else if(!buildCityBuilding(nationId,regions)){
        buildStateBuilding(nationId,regions);
      }
    });
    if(typeof postEconomyState==='function')postEconomyState();
    if(typeof postControlState==='function')postControlState();
  }

  window.AI_ECONOMY={
    initialize,
    processQuarter,
    getSaveState:()=>[...processedQuarters.entries()],
    restoreSaveState(entries){
      processedQuarters.clear();
      entries.forEach(([id,key])=>processedQuarters.set(id,key));
    }
  };
  if(typeof GameTime!=='undefined')GameTime.onDay(processQuarter);
  initialize();
})();