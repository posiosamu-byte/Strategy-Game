// Talousmoduuli: miesvoima, ylläpito, verot, tuotot ja rakennusprojekti.
const monthlyEconomyCache=new Map();
function invalidateEconomyCache(nationId=null){
  if(nationId===null)monthlyEconomyCache.clear();
  else monthlyEconomyCache.delete(nationId);
}

function getNationLaws(nationId){
  return nationId===me?laws:window.LAN_PROFILES?.[nationId]?.laws
    ||{conscription:3,taxation:20,corporateTax:0};
}
function getTaxManpowerPenalty(nationId=me){
  const levels=[...TAXATION_REVENUE_PER_100K.keys()];
  return Math.max(0,levels.indexOf(getNationLaws(nationId).taxation)-levels.indexOf(15));
}
function getPurchaseCost(baseCost,nationId=me){
  const PURCHASE_COST_MULTIPLIER=1.5;
  const corporateTax=getNationLaws(nationId).corporateTax;
  const level=CORPORATE_TAX_LEVELS.indexOf(corporateTax);
  if(level<0)throw new Error(`Invalid corporate tax level "${corporateTax}".`);
  return Math.round(baseCost*2*PURCHASE_COST_MULTIPLIER*(100+level*5)/100);
}
function getControlledPopulation(nationId=me){
  return Math.max(0,Math.floor(N[nationId].population||0));
}
function getManpowerCapacity(nationId=me){
  return Math.floor(getControlledPopulation(nationId)*Math.max(0,getNationLaws(nationId).conscription-getTaxManpowerPenalty(nationId))/100
    *getEventModifier(nationId,'manpower'));
}
function calculateManpowerUsed(nationId=me){
  let used=0;
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]!==nationId)return;
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition||!Number.isFinite(definition.manpower))return;
      used+=definition.manpower*getTroopCount(troop);
    });
  });
  aircraft.forEach(unit=>{
    if(unit.ownerId!==nationId)return;
    used+=AIR_UNITS[unit.type].manpower;
    (unit.cargo||[]).forEach(troop=>{used+=GROUND_UNITS[troop.type].manpower*getTroopCount(troop);});
  });
  ships.forEach(unit=>{
    if(unit.ownerId!==nationId)return;
    used+=NAVAL_ASSETS[unit.type].manpower;
    (unit.cargo||[]).forEach(troop=>{used+=GROUND_UNITS[troop.type].manpower*getTroopCount(troop);});
  });
  return used;
}
function getAvailableManpower(nationId=me){
  const queuedManpower=troopRecruitmentQueue
    .filter(project=>owner[project.regionId]===nationId)
    .reduce((total,project)=>{
      const definition=getRecruitmentDefinition(project.category||'ground',project.unitId);
      return total+Math.max(0,Math.floor(definition?.manpower||0));
    },0);
  const spent=nationId===me?manpowerSpent:window.LAN_PROFILES?.[nationId]?.manpowerSpent||0;
  return Math.max(0,getManpowerCapacity(nationId)-calculateManpowerUsed(nationId)-spent-queuedManpower);
}
// AI armies do not track manpower, so they heal for free at a reduced rate.
const AI_REGEN_RATE_MULTIPLIER=0.5;
function processTroopRegeneration(){
  let changed=false;
  troopsByRegion.forEach((troops,regionId)=>{
    const regionOwner=owner[regionId];
    if(!regionOwner)return;
    const isPlayer=regionOwner===me||window.LAN_HUMAN_NATIONS?.has(regionOwner);
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      const movement=troopMovements.get(troop.id);
      if(!definition||(movement&&movement.battling))return;
      const maxHealth=getTroopMaxHealth(troop);
      const health=getTroopHealth(troop);
      if(health<=0||health>=maxHealth)return;
      if(!isPlayer){
        troop.health=Math.min(maxHealth,health+maxHealth*REGEN_HEALTH_PER_DAY*AI_REGEN_RATE_MULTIPLIER);
        changed=true;
        return;
      }
      const manpowerPerHealth=definition.manpower/definition.maxHealth;
      const available=getAvailableManpower(regionOwner);
      const heal=Math.min(
        maxHealth-health,
        maxHealth*REGEN_HEALTH_PER_DAY,
        manpowerPerHealth>0?available/manpowerPerHealth:Infinity
      );
      if(heal<=0)return;
      troop.health=health+heal;
      if(regionOwner===me)manpowerSpent+=heal*manpowerPerHealth;
      else window.LAN_PROFILES[regionOwner].manpowerSpent+=heal*manpowerPerHealth;
      changed=true;
    });
  });
  return changed;
}
function processEntrenchment(){
  let changed=false;
  troopsByRegion.forEach((troops,regionId)=>{
    if(!owner[regionId]||troops.length===0)return;
    const dugIn=troops.some(troop=>!troop.movement);
    if(!dugIn)return;
    const next=Math.min(1.5,(entrenchmentByRegion.get(regionId)||0)+0.05);
    if(next!==entrenchmentByRegion.get(regionId)){
      entrenchmentByRegion.set(regionId,next);
      changed=true;
    }
  });
  return changed;
}
function calculateTroopUpkeep(nationId,upkeepSources=null){
  let upkeep=0;
  const addUpkeep=(key,label,amount)=>{
    upkeep+=amount;
    if(!upkeepSources||!amount)return;
    const source=upkeepSources.get(key)||{label,amount:0};
    source.amount+=amount;
    upkeepSources.set(key,source);
  };
  const addCargoUpkeep=troop=>{
    const definition=GROUND_UNITS[troop.type];
    if(definition&&Number.isFinite(definition.upkeep)){
      addUpkeep(`ground:${troop.type}`,definition.name,definition.upkeep*getTroopCount(troop));
    }
  };
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]!==nationId)return;
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition||!Number.isFinite(definition.upkeep))return;
      addCargoUpkeep(troop);
    });
  });
  aircraft.forEach(unit=>{
    if(unit.ownerId!==nationId)return;
    const definition=AIR_UNITS[unit.type];
    addUpkeep(`aircraft:${unit.type}`,definition.name,definition.upkeep);
    (unit.cargo||[]).forEach(addCargoUpkeep);
  });
  ships.forEach(unit=>{
    if(unit.ownerId!==nationId)return;
    const definition=NAVAL_ASSETS[unit.type];
    addUpkeep(`ship:${unit.type}`,definition.name,definition.upkeep);
    (unit.cargo||[]).forEach(addCargoUpkeep);
  });
  const adjusted=Math.max(0,Math.round(upkeep*getEventModifier(nationId,'upkeep')));
  if(upkeepSources&&upkeep){
    const sources=[...upkeepSources.values()];
    const amounts=window.ECONOMY.allocate(adjusted,sources.map(source=>source.amount));
    sources.forEach((source,index)=>{source.amount=amounts[index];});
  }
  return adjusted;
}

function getRecruitmentDefinition(category,unitId){
  const definitions=category==='ground'?GROUND_UNITS:
    category==='aircraft'?AIR_UNITS:category==='ship'?NAVAL_ASSETS:null;
  return definitions&&Object.prototype.hasOwnProperty.call(definitions,unitId)
    ?definitions[unitId]:null;
}

function recruitmentFacilityAvailable(regionId,category,baseId){
  if(category==='ground')return true;
  if(category==='ship'&&baseId===`region:${regionId}`)return regionBuildings.get(regionId).port>0;
  const city=cityById.get(baseId);
  const buildingId=category==='aircraft'?'airport':'port';
  return Boolean(city&&city.regionId===regionId&&cityBuildings.get(baseId)[buildingId]>0);
}

function recruitSupportUnit(regionId,unitId,category,baseId=null){
  const definition=category==='ground'?null:getRecruitmentDefinition(category,unitId);
  if(!definition||!regions.has(regionId)||owner[regionId]!==me){
    return {success:false,message:'Choose a valid unit in a state you control.'};
  }
  const buildingId=category==='aircraft'?'airport':'port';
  const city=citiesByRegion.get(regionId).find(item=>
    (!baseId||item.id===baseId)&&cityBuildings.get(item.id)[buildingId]>0
  );
  const statePort=category==='ship'&&(!baseId||baseId===`region:${regionId}`)
    &&regionBuildings.get(regionId).port>0;
  if(!city&&!statePort){
    return {success:false,message:`A completed ${buildingId} is required in this state.`};
  }
  const cost=getPurchaseCost(definition.money);
  if(treasury.total(me)<cost){
    return {success:false,message:`Not enough money for ${definition.name}.`};
  }
  if(getAvailableManpower()<definition.manpower){
    return {success:false,message:`Not enough manpower for ${definition.name}.`};
  }
  if(!treasury.spend(me,cost)){
    return {success:false,message:`Unable to pay for ${definition.name}.`};
  }
  const project=startTroopRecruitment(regionId,unitId,cost,category,city?city.id:`region:${regionId}`);
  if(!project)throw new Error(`Failed to queue ${definition.name} after payment.`);
  return {success:true,message:`${definition.name} queued in ${R[regionId].name} (position ${project.queuePosition}).`};
}
function ensureRecruitmentProjectId(project){
  if(!Number.isSafeInteger(project.id)){
    project.id=troopRecruitmentQueue.reduce((highest,item)=>Math.max(highest,Number.isSafeInteger(item.id)?item.id:0),0)+1;
  }
  return project.id;
}
function getRegionRecruitmentQueue(regionId){
  return troopRecruitmentQueue
    .filter(project=>project.regionId===regionId)
    .map((project,index)=>({
      id:ensureRecruitmentProjectId(project),
      cost:project.cost,
      manpower:Math.max(0,Math.floor(getRecruitmentDefinition(project.category||'ground',project.unitId)?.manpower||0)),
      unitId:project.unitId,
      category:project.category||'ground',
      name:getRecruitmentDefinition(project.category||'ground',project.unitId).name,
      remainingDays:project.remainingDays,
      totalDays:project.totalDays,
      waitingForFacility:project.remainingDays===0&&!recruitmentFacilityAvailable(
        project.regionId,project.category||'ground',project.baseId),
      waitingForLaunch:Boolean(project.launchWarning),
      queuePosition:index+1
    }));
}
// Removes a queued recruitment project, refunding its full price. Manpower is
// reserved by the queue itself, so removing the project frees it automatically.
function cancelTroopRecruitment(regionId,projectId,nationId=me){
  const index=troopRecruitmentQueue.findIndex(project=>project.regionId===regionId&&project.id===projectId);
  if(index<0)return {success:false,message:'That unit is no longer in the recruitment queue.'};
  const project=troopRecruitmentQueue[index];
  if(project.nationId!==nationId||owner[regionId]!==nationId){
    return {success:false,message:'You can only cancel your own recruitment.'};
  }
  const definition=getRecruitmentDefinition(project.category||'ground',project.unitId);
  const refund=Number.isSafeInteger(project.cost)&&project.cost>0?project.cost:0;
  const manpower=Math.max(0,Math.floor(definition?.manpower||0));
  if(refund)treasury.credit(new Map([[`region:${regionId}`,refund]]));
  troopRecruitmentQueue.splice(index,1);
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(nationId);
  return {
    success:true,refund,manpower,
    name:definition?.name||project.unitId,
    message:`${definition?.name||'Unit'} removed. Refunded €${window.ECONOMY.formatMoney(refund)} and ${new Intl.NumberFormat().format(manpower)} manpower.`
  };
}
function startTroopRecruitment(regionId,unitId,cost,category='ground',baseId=null){
  const unit=getRecruitmentDefinition(category,unitId);
  const nationId=owner[regionId];
  if(!unit||!nationId||!Number.isSafeInteger(cost)||cost<0)return null;
  const queuePosition=getRegionRecruitmentQueue(regionId).length+1;
  const project={
    id:troopRecruitmentQueue.reduce((highest,item)=>Math.max(highest,Number.isSafeInteger(item.id)?item.id:0),0)+1,
    regionId,
    nationId,
    unitId,
    category,
    baseId,
    cost,
    remainingDays:RECRUITMENT_TRAINING_DAYS,
    totalDays:RECRUITMENT_TRAINING_DAYS
  };
  troopRecruitmentQueue.push(project);
  return {...project,queuePosition};
}
function advanceTroopRecruitment(){
  let changed=false;
  for(let index=troopRecruitmentQueue.length-1;index>=0;index--){
    const project=troopRecruitmentQueue[index];
    if(owner[project.regionId]!==project.nationId){
      troopRecruitmentQueue.splice(index,1);
      changed=true;
    }
  }
  const activeByRegion=new Map();
  troopRecruitmentQueue.forEach(project=>{
    if(!activeByRegion.has(project.regionId))activeByRegion.set(project.regionId,project);
  });
  activeByRegion.forEach(project=>{
    if(project.remainingDays>0){
      project.remainingDays-=1;
      changed=true;
    }
    if(project.remainingDays>0)return;
    const category=project.category||'ground';
    if(!recruitmentFacilityAvailable(project.regionId,category,project.baseId))return;
    const base=category==='ground'?null:project.baseId===`region:${project.regionId}`
      ?constructionPositions.get(constructionMarkerKey(project.regionId,'port',null))
      :cityById.get(project.baseId);
    if(category!=='ground'&&(!base||!Number.isFinite(base.x)||!Number.isFinite(base.y))){
      throw new Error(`Missing deployment location for ${project.unitId} in ${project.regionId}.`);
    }
    const launch=category==='ship'?supportPortLaunch(project.regionId,base):null;
    if(category==='ship'&&!launch){
      if(!project.launchWarning){
        console.error(`No water launch point for ${project.unitId} in ${project.regionId}; deployment is waiting.`);
        project.launchWarning=true;
      }
      return;
    }
    const index=troopRecruitmentQueue.indexOf(project);
    if(index>=0)troopRecruitmentQueue.splice(index,1);
    if(owner[project.regionId]===project.nationId){
      if(category==='ground'){
        const troop=createTroop(project.unitId);
        troopsByRegion.get(project.regionId).push(troop);
        if(typeof registerTroopRegion==='function')registerTroopRegion(troop,project.regionId);
        if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      }else{
        const unit={type:project.unitId,ownerId:project.nationId,baseCityId:project.baseId,
          homeRegionId:project.regionId,baseX:base.x,baseY:base.y,
          x:launch?launch.x:base.x,y:launch?launch.y:base.y};
        if(category==='aircraft')aircraft.push({id:nextAircraftId++,...unit,
          health:AIR_UNITS[project.unitId].AirMaxHealth,fuel:AIR_UNITS[project.unitId].endurance,target:null,attack:null,returnCityId:null,grounded:false,cargo:[]});
        else ships.push({id:nextShipId++,...unit,health:NAVAL_ASSETS[project.unitId].maxHealth,
          route:[],dockedPortId:null,returningPortId:null,attackRegionId:null,attackOwnerId:null,cargo:[],landingRegionId:null});
        if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
      }
      if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(project.nationId);
      if(category==='ground'&&project.nationId!==me&&!window.LAN_HUMAN_NATIONS?.has(project.nationId)
        &&window.AI_MILITARY&&typeof window.AI_MILITARY.redistributeNation==='function'){
        window.AI_MILITARY.redistributeNation(project.nationId);
      }
    }
    changed=true;
  });
  return changed;
}
function calculateMonthlyEconomy(nationId=me,trackConstructionIncome=false,includeBreakdown=false){
  const cache=typeof monthlyEconomyCache==='undefined'?null:monthlyEconomyCache;
  const variant=`${trackConstructionIncome?1:0}:${includeBreakdown?1:0}`;
  const cached=cache?.get(nationId)?.get(variant);
  if(cached)return cached;
  const result=calculateMonthlyEconomyUncached(nationId,trackConstructionIncome,includeBreakdown);
  if(cache){
    if(!cache.has(nationId))cache.set(nationId,new Map());
    cache.get(nationId).set(variant,result);
  }
  return result;
}

function calculateMonthlyEconomyUncached(nationId,trackConstructionIncome,includeBreakdown){
  const TAXATION_REVENUE_MULTIPLIER=3;
  const credits=new Map();
  const ownedCities=[];
  const incomeParts=[];
  const sourceParts=[];
  const corporateTax=getNationLaws(nationId).corporateTax;
  for(const regionId of regionIdsByOwner.get(nationId)){
    const cities=citiesByRegion.get(regionId);
    const baseIncome=cities.reduce((sum,city)=>sum+(city.capital?2000:1000),0);
    const regionIncome=getRegionMonthlyIncome(regionId,baseIncome);
    if(includeBreakdown){
      const sources=[{key:'base',label:'Base income',amount:baseIncome}];
      let directBuildingIncome=0;
      const addIncomeSources=buildings=>{
        Object.entries(buildings).forEach(([buildingId,level])=>{
          const amount=level*(CONSTRUCTION_TYPES[buildingId].monthlyIncome||0);
          if(!amount)return;
          directBuildingIncome+=amount;
          sources.push({key:buildingId,label:CONSTRUCTION_TYPES[buildingId].name,amount});
        });
      };
      addIncomeSources(regionBuildings.get(regionId));
      cities.forEach(city=>addIncomeSources(cityBuildings.get(city.id)));
      const developmentBonus=regionIncome-baseIncome-directBuildingIncome;
      if(developmentBonus>0){
        sources.push({key:'development',label:'Development bonus',amount:developmentBonus});
      }
      const sourceShares=window.ECONOMY.allocate(regionIncome,sources.map(source=>source.amount));
      sources.forEach((source,index)=>{
        if(sourceShares[index])sourceParts.push({...source,amount:sourceShares[index]});
      });
    }
    const corporateRevenue=Math.round(getRegionMonthlyIncome(regionId,0)*corporateTax/100);
    if(includeBreakdown&&corporateRevenue)sourceParts.push({key:'corporateTax',label:'Corporate tax',amount:corporateRevenue});
    if(trackConstructionIncome){
      const parts=[{key:null,amount:baseIncome}];
      const addBuildings=(buildings,cityId)=>{
        Object.entries(buildings).forEach(([buildingId,level])=>{
          const amount=level*(CONSTRUCTION_TYPES[buildingId].monthlyIncome||0);
          if(amount)parts.push({key:constructionMarkerKey(regionId,buildingId,cityId),amount});
        });
      };
      addBuildings(regionBuildings.get(regionId),null);
      cities.forEach(city=>addBuildings(cityBuildings.get(city.id),city.id));
      const shares=window.ECONOMY.allocate(regionIncome,parts.map(part=>part.amount));
      parts.forEach((part,index)=>incomeParts.push({key:part.key,amount:shares[index]}));
      incomeParts.push({key:null,amount:corporateRevenue});
    }
    if(cities.length){
      const weights=cities.map(city=>(city.capital?2000:1000)
        +getBuildingIncome(cityBuildings.get(city.id)));
      const shares=window.ECONOMY.allocate(regionIncome+corporateRevenue,weights);
      cities.forEach((city,index)=>{
        credits.set(city.id,shares[index]);
        ownedCities.push(city);
      });
    }else{
      credits.set(`region:${regionId}`,regionIncome+corporateRevenue);
    }
  }
  const population=ownedCities.reduce((sum,city)=>sum+city.population,0);
  const {taxation,conscription}=getNationLaws(nationId);
  const tax=Math.floor(population/100000)*11*TAXATION_REVENUE_PER_100K.get(taxation)
    *TAXATION_REVENUE_MULTIPLIER;
  if(includeBreakdown&&tax)sourceParts.push({key:'tax',label:'Taxes',amount:tax});
  if(trackConstructionIncome)incomeParts.push({key:null,amount:tax});
  if(tax){
    const shares=window.ECONOMY.allocate(tax,ownedCities.map(city=>city.population));
    ownedCities.forEach((city,index)=>credits.set(city.id,credits.get(city.id)+shares[index]));
  }
  const rawIncome=[...credits.values()].reduce((sum,value)=>sum+value,0);
  const income=Math.round(rawIncome*(1-CONSCRIPTION_LEVELS.get(conscription)/100)
    *getEventModifier(nationId,'income'));
  const incomeSourceTotals=new Map();
  if(includeBreakdown){
    const sourceShares=window.ECONOMY.allocate(income,sourceParts.map(source=>source.amount));
    sourceParts.forEach((source,index)=>{
      const amount=sourceShares[index];
      if(!amount)return;
      const item=incomeSourceTotals.get(source.key)||{label:source.label,amount:0};
      item.amount+=amount;
      incomeSourceTotals.set(source.key,item);
    });
  }
  const adjusted=window.ECONOMY.allocate(income,[...credits.values()]);
  [...credits.keys()].forEach((id,index)=>credits.set(id,adjusted[index]));
  const upkeepSources=includeBreakdown?new Map():null;
  const upkeep=calculateTroopUpkeep(nationId,upkeepSources);
  const constructionCredits=new Map();
  if(trackConstructionIncome){
    const shares=window.ECONOMY.allocate(income,incomeParts.map(part=>part.amount));
    incomeParts.forEach((part,index)=>{
      if(part.key)constructionCredits.set(part.key,shares[index]);
    });
  }
  return {
    income,upkeep,netIncome:income-upkeep,credits,constructionCredits,
    incomeSources:includeBreakdown
      ?[...incomeSourceTotals.values()].sort((a,b)=>b.amount-a.amount):[],
    upkeepSources:includeBreakdown
      ?[...upkeepSources.values()].sort((a,b)=>b.amount-a.amount):[]
  };
}
function postLawsState(){
  if(!lawsFrame.contentWindow)return;
  const {netIncome}=calculateMonthlyEconomy();
  const manpowerCapacity=getManpowerCapacity();
  const payload={
    type:'laws-state',
    nationName:nationName(me),
    population:getControlledPopulation(),
    manpower:Math.floor(getAvailableManpower()),
    manpowerCapacity,
    conscription:laws.conscription,
    conscriptionPenalty:CONSCRIPTION_LEVELS.get(laws.conscription),
    taxation:laws.taxation,
    taxManpowerPenalty:getTaxManpowerPenalty(),
    taxManpowerLoss:Math.floor(getControlledPopulation()*laws.conscription/100)-manpowerCapacity,
    corporateTax:laws.corporateTax,
    corporateCostIncrease:CORPORATE_TAX_LEVELS.indexOf(laws.corporateTax)*5,
    netIncome
  };
  if(typeof postFrameState==='function')postFrameState(lawsFrame,payload);
  else lawsFrame.contentWindow.postMessage(payload,'*');
}
function openLaws(){
  lawsOverlay.hidden=false;
  postLawsState();
}
function closeLaws(){
  lawsOverlay.hidden=true;
}
function getBuildingIncome(buildings){
  return Object.entries(buildings).reduce((total,[id,level])=>
    total+level*(CONSTRUCTION_TYPES[id].monthlyIncome||0),0);
}
function getRegionMonthlyIncome(regionId,baseIncome){
  const buildings=regionBuildings.get(regionId);
  const cityBuildingIncome=citiesByRegion.get(regionId).reduce(
    (total,city)=>total+getBuildingIncome(cityBuildings.get(city.id)),0
  );
  const buildingIncome=getBuildingIncome(buildings)+cityBuildingIncome;
  return Math.round((baseIncome+buildingIncome)*(1+(buildings.development||0)*0.1));
}
function getInfantryRecruitmentCost(regionId,baseCost=GROUND_UNITS.infantry.money){
  const discount=Math.min(0.5,regionBuildings.get(regionId).barracks*0.05);
  return Math.round(getPurchaseCost(baseCost,owner[regionId])*(1-discount));
}
function getFarmGrowthBonuses(){
  return Object.fromEntries(ids.map(id=>[id,regionBuildings.get(id).farm*0.05]));
}
function getHospitalDeathReductions(){
  return Object.fromEntries(CITIES.map(city=>[city.id,Math.min(100,cityBuildings.get(city.id).hospital*5
    +(getEventModifier(owner[city.regionId],'health')-1)*100)]));
}
function hasCityBuilding(regionId,buildingId){
  return citiesByRegion.get(regionId).some(city=>cityBuildings.get(city.id)[buildingId]>0);
}
function getBankLoanData(nationId,cityId){
  const city=cityById.get(cityId);
  const bankLevel=city?cityBuildings.get(cityId).bank:0;
  const balance=loanBalances.get(nationId)||0;
  const interestBalance=loanInterestBalances.get(nationId)||0;
  const enabled=Boolean(city&&city.capital&&resolveCityNationId(city.country)===nationId
    &&owner[city.regionId]===nationId&&bankLevel>0);
  const limit=enabled?bankLevel*LOAN_LIMIT_PER_BANK_LEVEL:0;
  const cash=treasury.total(nationId);
  return {
    enabled,
    bankLevel,
    balance,
    interestBalance,
    nextInterest:Math.round(balance*LOAN_MONTHLY_INTEREST_RATE),
    limit,
    available:Math.max(0,limit-balance),
    maxRepayment:Math.min(balance,Math.max(0,cash)),
    interestRate:LOAN_MONTHLY_INTEREST_RATE
  };
}
function takeBankLoan(nationId,cityId,amount){
  const loan=getBankLoanData(nationId,cityId);
  if(!loan.enabled)return {success:false,message:'Loans are only available at an owned capital bank.'};
  if(!Number.isSafeInteger(amount)||amount<=0)return {success:false,message:'Enter a valid loan amount.'};
  if(amount>loan.available)return {success:false,message:'The loan exceeds the bank credit limit.'};
  const updatedBalance=loan.balance+amount;
  if(!Number.isSafeInteger(updatedBalance))throw new Error('Bank loan exceeds the safe integer limit.');
  treasury.credit(new Map([[cityId,amount]]));
  loanBalances.set(nationId,updatedBalance);
  return {success:true,message:`Borrowed €${window.ECONOMY.formatMoney(amount)}.`};
}
function repayBankLoan(nationId,cityId,amount){
  const loan=getBankLoanData(nationId,cityId);
  if(!loan.enabled)return {success:false,message:'Repayment is only available at an owned capital bank.'};
  if(!Number.isSafeInteger(amount)||amount<=0)return {success:false,message:'Enter a valid repayment amount.'};
  if(amount>loan.balance)return {success:false,message:'Repayment exceeds the outstanding loan.'};
  if(amount>loan.maxRepayment)return {success:false,message:'Not enough available money to make this repayment.'};
  if(!treasury.spend(nationId,amount))return {success:false,message:'Not enough available money to make this repayment.'};
  loanBalances.set(nationId,loan.balance-amount);
  loanInterestBalances.set(nationId,loan.interestBalance-Math.min(amount,loan.interestBalance));
  return {success:true,message:`Repaid €${window.ECONOMY.formatMoney(amount)}.`};
}
function accrueBankLoanInterest(){
  loanBalances.forEach((balance,nationId)=>{
    if(balance<=0)return;
    const interest=Math.round(balance*LOAN_MONTHLY_INTEREST_RATE);
    const updatedBalance=balance+interest;
    const updatedInterest=(loanInterestBalances.get(nationId)||0)+interest;
    if(!Number.isSafeInteger(updatedBalance)||!Number.isSafeInteger(updatedInterest)){
      throw new Error(`Bank loan exceeds the safe integer limit for "${nationId}".`);
    }
    loanBalances.set(nationId,updatedBalance);
    loanInterestBalances.set(nationId,updatedInterest);
  });
}
function getNationalBankData(nationId=me){
  const city=CITIES.find(item=>item.capital&&resolveCityNationId(item.country)===nationId);
  return {city:city||null,loan:getBankLoanData(nationId,city?city.id:null)};
}
function getConstructionOption(regionId,buildingId,cityId=null){
  const definition=CONSTRUCTION_TYPES[buildingId];
  if(!definition)return null;
  const buildings=definition.scope==='state'||(buildingId==='port'&&!cityId)
    ?regionBuildings.get(regionId)
    :cityBuildings.get(cityId);
  if(!buildings)return null;
  const level=buildings[buildingId]||0;
  const queued=constructionQueue.filter(project=>project.regionId===regionId
    &&project.buildingId===buildingId&&project.cityId===cityId).length;
  return {
    id:buildingId,
    name:definition.name,
    scope:buildingId==='port'&&!cityId?'state':definition.scope,
    cost:getPurchaseCost(definition.flatCost?definition.cost:definition.cost*(level+queued+1),owner[regionId]),
    days:definition.days,
    effect:definition.effect,
    monthlyIncome:definition.monthlyIncome||0,
    level,
    queued,
    maxLevel:definition.maxLevel,
    disabled:level+queued>=definition.maxLevel
  };
}
function getRegionConstructionProjects(regionId){
  return constructionQueue.filter(project=>project.regionId===regionId);
}
function getConstructionData(regionId){
  return {
    canBuild:owner[regionId]===me,
    treasury:treasury.total(me),
    stateOptions:Object.keys(CONSTRUCTION_TYPES)
      .filter(id=>CONSTRUCTION_TYPES[id].scope==='state'
        ||(id==='port'&&supportPortAvailable(regionId)))
      .map(id=>getConstructionOption(regionId,id)),
    statePort:regionBuildings.get(regionId).port>0
      ?{id:`region:${regionId}`,name:R[regionId].name}:null,
    cities:citiesByRegion.get(regionId).map(city=>({
      id:city.id,
      name:city.city,
      population:city.population,
      treasury:treasury.accounts.get(city.id).balance,
      coastal:supportPortAvailable(regionId,city),
      capital:city.capital,
      selected:city.id===selectedCityId,
      buildings:{...cityBuildings.get(city.id)},
      options:['commercial','bank','hospital','airport','port']
        .map(id=>{
          const option=getConstructionOption(regionId,id,city.id);
          if(id==='port'&&!supportPortAvailable(regionId,city)){
            return {...option,disabled:true,coastalRequired:true};
          }
          return option;
        })
    })),
    projects:getRegionConstructionProjects(regionId)
      .map((project,index)=>({
        buildingId:project.buildingId,
        cityId:project.cityId,
        name:CONSTRUCTION_TYPES[project.buildingId].name,
        location:project.cityId?cityById.get(project.cityId).city:R[regionId].name,
        remainingDays:Math.ceil(project.remainingDays),
        totalDays:project.totalDays,
        queuePosition:index+1
      }))
  };
}
function reportConstructionResult(success,message){
  console[success?'info':'error'](message);
  controlPanel.contentWindow.postMessage({type:'construction-result',success,message},'*');
  if(!success&&pendingConstructionPlacement)$('construction-placement-message').textContent=message;
}
function startConstruction(regionId,buildingId,cityId,position=null){
  const definition=CONSTRUCTION_TYPES[buildingId];
  if(!definition||!regions.has(regionId)||regionId!==sel||owner[regionId]!==me){
    reportConstructionResult(false,'Construction is only available in your selected territory.');
    return;
  }
  const city=cityId?cityById.get(cityId):null;
  if(definition.scope==='city'&&!(buildingId==='port'&&!cityId)&&(!city||city.regionId!==regionId)){
    reportConstructionResult(false,'Select a valid city for this construction.');
    return;
  }
  if(definition.scope==='state'&&cityId){
    reportConstructionResult(false,'This construction must be placed in a state.');
    return;
  }
  if(buildingId==='port'&&!supportPortAvailable(regionId,city)){
    reportConstructionResult(false,'Ports can only be built in coastal states or coastal cities.');
    return;
  }
  if(buildingId==='port'&&!cityId&&position
    &&!getCoastalBoundaryPoints(regionId).some(point=>Math.hypot(point.x-position.x,point.y-position.y)<=12)){
    reportConstructionResult(false,'Choose a coastal location for this port.');
    return;
  }
  if(buildingId==='port'&&position&&!supportPortLaunch(regionId,city||position)){
    reportConstructionResult(false,'Choose a port location with access to navigable water.');
    return;
  }

  const buildings=definition.scope==='state'||(buildingId==='port'&&!cityId)
    ?regionBuildings.get(regionId)
    :cityBuildings.get(cityId);
  const queued=constructionQueue.filter(project=>project.regionId===regionId
    &&project.buildingId===buildingId&&project.cityId===(city?city.id:null)).length;
  const level=buildings[buildingId]||0;
  if(level+queued>=definition.maxLevel){
    reportConstructionResult(false,`${definition.name} has reached its maximum level.`);
    return;
  }
  const cost=getConstructionOption(regionId,buildingId,city?city.id:null).cost;
  if(treasury.total(me)<cost){
    reportConstructionResult(false,`Not enough money. ${definition.name} costs €${window.ECONOMY.formatMoney(cost)}.`);
    return false;
  }
  const key=constructionMarkerKey(regionId,buildingId,cityId);
  if(!constructionPositions.has(key)&&!position){
    if(pendingConstructionPlacement){
      reportConstructionResult(false,'Finish or cancel the current placement first.');
      return false;
    }
    beginConstructionPlacement({mode:'build',regionId,buildingId,cityId});
    reportConstructionResult(true,`Choose a location for ${definition.name} in ${R[regionId].name}.`);
    return false;
  }
  if(!treasury.spend(me,cost)){
    reportConstructionResult(false,`Not enough money. ${definition.name} costs €${window.ECONOMY.formatMoney(cost)}.`);
    return;
  }

  if(position)constructionPositions.set(key,position);
  const waiting=getRegionConstructionProjects(regionId).length>0;
  constructionQueue.push({
    id:nextConstructionId++,
    regionId,
    buildingId,
    cityId:city?city.id:null,
    cost,
    remainingDays:definition.days,
    totalDays:definition.days
  });
  syncConstructionMarker(regionId,buildingId,cityId);
  reportConstructionResult(true,waiting
    ?`${definition.name} added to the construction queue (${definition.days} days).`
    :`${definition.name} construction started (${definition.days} days).`);
  postEconomyState();
  postControlState();
  return true;
}
function advanceConstruction(){
  const activeByRegion=new Map();
  constructionQueue.forEach(project=>{
    if(!activeByRegion.has(project.regionId))activeByRegion.set(project.regionId,project);
  });
  for(const project of activeByRegion.values()){
    if(project.nationId&&owner[project.regionId]!==project.nationId){
      constructionQueue.splice(constructionQueue.indexOf(project),1);
      syncConstructionMarker(project.regionId,project.buildingId,project.cityId);
      continue;
    }
    project.remainingDays-=getEventModifier(owner[project.regionId],'construction');
    if(project.remainingDays>0){
      syncConstructionMarker(project.regionId,project.buildingId,project.cityId);
      continue;
    }
    const buildings=project.cityId
      ?cityBuildings.get(project.cityId)
      :regionBuildings.get(project.regionId);
    buildings[project.buildingId]+=1;
    if((project.buildingId==='port'||project.buildingId==='airport')
      &&typeof invalidateTroopTransferRoutes==='function')invalidateTroopTransferRoutes();
    if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
    const key=constructionMarkerKey(project.regionId,project.buildingId,project.cityId);
    if(!constructionPurchases.has(key))constructionPurchases.set(key,[]);
    constructionPurchases.get(key).push({id:project.id,cost:project.cost});
    constructionPurchases.get(key).sort((a,b)=>a.id-b.id);
    constructionQueue.splice(constructionQueue.indexOf(project),1);
    syncConstructionMarker(project.regionId,project.buildingId,project.cityId);
    const next=getRegionConstructionProjects(project.regionId)[0];
    if(next)syncConstructionMarker(next.regionId,next.buildingId,next.cityId);
    if(activeConstruction&&activeConstruction.regionId===project.regionId
      &&activeConstruction.buildingId===project.buildingId&&activeConstruction.cityId===project.cityId){
      $('construction-notice').textContent=`${CONSTRUCTION_TYPES[project.buildingId].name} upgrade completed.`;
    }
    if(!project.nationId||project.nationId===me){
      const message=`${CONSTRUCTION_TYPES[project.buildingId].name} completed.`;
      reportConstructionResult(true,message);
      if(typeof showBattleMessage==='function')showBattleMessage(project.regionId,message);
    }
  }
}
function resetConstruction(){
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  regionBuildings.forEach(buildings=>{
    Object.keys(buildings).forEach(id=>{ buildings[id]=0; });
  });
  cityBuildings.forEach((buildings,cityId)=>{
    Object.keys(buildings).forEach(id=>{ buildings[id]=0; });
    if(cityById.get(cityId).capital)buildings.bank=1;
  });
  constructionQueue.length=0;
  if(typeof troopRecruitmentQueue!=='undefined')troopRecruitmentQueue.length=0;
  nextConstructionId=1;
  cancelConstructionPlacement();
  constructionPositions.clear();
  constructionPurchases.clear();
  constructionIncome.clear();
  constructionMarkers.forEach(marker=>marker.remove());
  constructionMarkers.clear();
  closeConstructionInterface();
}
initializeTroopGarrisons();