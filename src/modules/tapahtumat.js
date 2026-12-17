// Tapahtuma- ja käyttöliittymämoduuli: aika, lait, tapahtumat, sodat ja ohjauspaneeli.
const nationGui=$('nation-gui');
const controlPanel=$('control-panel');
const managementPanel=$('management-panel');
const managementPanelTitle=$('management-panel-title');
const managementPanelStatus=$('management-panel-status');
const managementPanelContent=$('management-panel-content');
const economyOverlay=$('economy-overlay');
const economyClose=$('economy-close');
const economyStatus=$('economy-status');
const economyBorrowInput=$('economy-borrow-amount');
const economyRepayInput=$('economy-repay-amount');
const economyBorrowButton=$('economy-overlay').querySelector('[data-finance-action="borrow"]');
const economyRepayButton=$('economy-overlay').querySelector('[data-finance-action="repay"]');
const financeNumberFormatter=new Intl.NumberFormat('en-US');
let activeManagementTab=null;
let managementFrontlineOptionsOpen=false;
let managementMilitaryRenderKey=null;
let managementRecruitmentRenderKey=null;
let managementConstructionRenderKey=null;
let managementDisbandArmed=null;
let managementRecruitNotice='';
let managementMilitaryNotice='';

function getMergeGroups(entries){
  const groups=new Map();
  entries.filter(entry=>!entry.troop.movement).forEach(entry=>{
    const key=`${entry.regionId}:${entry.troop.type}`;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(entry);
  });
  return [...groups.values()].filter(group=>group.length>1);
}

function disbandTroop(regionId,troop){
  const troops=troopsByRegion.get(regionId);
  const index=troops?troops.indexOf(troop):-1;
  if(index<0)return false;
  cancelTroopMovement(troop);
  troops.splice(index,1);
  if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troop);
  selectedTroopIds.delete(troop.id);
  frontlineAssignments.delete(troop.id);
  return true;
}

// Splits `amount` soldiers off a stack into a new stack in the same state.
function splitTroop(regionId,troop,amount){
  const troops=troopsByRegion.get(regionId);
  const definition=GROUND_UNITS[troop.type];
  const count=getTroopCount(troop);
  if(!troops||!definition||troop.movement||count<2)return false;
  const moved=Math.min(count-1,Math.max(1,Math.floor(amount)));
  const healthPerUnit=Math.max(0,getTroopHealth(troop)/count);
  troop.count=count-moved;
  troop.health=healthPerUnit*troop.count;
  troop.maxHealth=definition.maxHealth*troop.count;
  const divided=createTroop(troop.type,moved);
  divided.health=healthPerUnit*moved;
  divided.maxHealth=definition.maxHealth*moved;
  if(troop.missileCooldown>0)divided.missileCooldown=troop.missileCooldown;
  troops.push(divided);
  if(typeof registerTroopRegion==='function')registerTroopRegion(divided,regionId);
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  return true;
}

function mergeTroopGroups(groups){
  groups.forEach(entries=>{
    const primary=entries[0];
    const definition=GROUND_UNITS[primary.troop.type];
    if(!definition)return;
    preserveMergedMissileCooldown(primary.troop,entries.map(entry=>entry.troop));
    primary.troop.count=entries.reduce((sum,entry)=>sum+getTroopCount(entry.troop),0);
    primary.troop.health=entries.reduce((sum,entry)=>sum+getTroopHealth(entry.troop),0);
    primary.troop.maxHealth=definition.maxHealth*primary.troop.count;
    entries.slice(1).forEach(entry=>{
      const index=entry.troops.indexOf(entry.troop);
      if(index>=0)entry.troops.splice(index,1);
      if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(entry.troop);
      selectedTroopIds.delete(entry.troop.id);
      frontlineAssignments.delete(entry.troop.id);
    });
  });
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
}

let currentFinanceLoan=null;
let currentFinanceCityId=null;
const iframeStateCache=new WeakMap();

function isIframeVisible(frame){
  for(let element=frame;element;element=element.parentElement){
    if(element.hidden)return false;
  }
  if(typeof frame.getClientRects!=='function')return true;
  return frame.getClientRects().length>0;
}

function postFrameState(frame,payload,targetOrigin='*'){
  if(!frame.contentWindow)return;
  const documentRef=frame.contentDocument;
  const serialized=JSON.stringify(payload);
  const previous=iframeStateCache.get(frame);
  const changed=!previous||previous.documentRef!==documentRef||previous.serialized!==serialized;
  if(!changed&&!isIframeVisible(frame))return;
  frame.contentWindow.postMessage(payload,targetOrigin);
  iframeStateCache.set(frame,{documentRef,serialized});
}

function getSelectedPlayerTroops(){
  const selected=[];
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]!==me)return;
    troops.forEach(troop=>{
      if(selectedTroopIds.has(troop.id))selected.push({regionId,troops,troop});
    });
  });
  return selected;
}

function getSelectedTroopSummary(selected){
  if(!selected.length)return 'Selected: no units.';
  const total=selected.reduce((sum,entry)=>sum+getTroopCount(entry.troop),0);
  const details=selected.map(({regionId,troop})=>
    `${GROUND_UNITS[troop.type]?.name||troop.type} ×${getTroopCount(troop)} (${R[regionId].name})`
  );
  return `Selected: ${total} units in ${selected.length} groups · ${details.join('; ')}`;
}

function preserveMergedMissileCooldown(troop,units){
  if(!GROUND_UNITS[troop.type]?.airRange)return;
  troop.missileCooldown=units.reduce((longest,unit)=>Math.max(longest,unit.missileCooldown||0),0);
}

function selectAllPlayerTroops(){
  selectedTroopIds.clear();
  troopsByRegion.forEach((troops,regionId)=>{
    if(owner[regionId]===me)troops.forEach(troop=>selectedTroopIds.add(troop.id));
  });
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
}

function getSelectedSupportUnits(){
  return [
    ...aircraft.filter(unit=>unit.ownerId===me&&selectedAircraftIds.has(unit.id)),
    ...ships.filter(unit=>unit.ownerId===me&&selectedShipIds.has(unit.id))
  ];
}

function clearSelectedUnits(){
  selectedTroopIds.clear();
  selectedAircraftIds.clear();
  selectedShipIds.clear();
  supportOrdersActive=false;
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
}

function toggleSupportSelection(kind,baseId,type,ids=null){
  const units=kind==='aircraft'?aircraft:kind==='ship'?ships:null;
  const selectedIds=kind==='aircraft'?selectedAircraftIds:kind==='ship'?selectedShipIds:null;
  if(!units||!selectedIds){
    console.error('Cannot select an unknown unit category.');
    return;
  }
  const group=units.filter(unit=>unit.ownerId===me&&unit.baseCityId===baseId&&unit.type===type
    &&(!ids||ids.includes(unit.id))&&!unit.grounded&&!unit.dockedPortId);
  if(!group.length){
    console.error('Cannot select an unavailable aircraft or ship.');
    return;
  }
  const deselect=group.every(unit=>selectedIds.has(unit.id));
  group.forEach(unit=>deselect?selectedIds.delete(unit.id):selectedIds.add(unit.id));
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  supportOrdersActive=getSelectedSupportUnits().length>0;
  if(supportOrdersActive)showBattleMessage(null,'Click a destination or enemy target. Press Esc to cancel orders.');
  render({regionIds:[],updateBorders:false,updateLabels:false});
}

function getPlayerBorderingNationIds(){
  const nations=new Set();
  for(const regionId of regionIdsByOwner.get(me)||[]){
    for(const neighborId of neighborsByRegion.get(regionId)){
      if(owner[neighborId]!==me)nations.add(owner[neighborId]);
    }
  }
  return [...nations];
}

function assignPlayerFrontline(enemyId,entries){
  if(!getPlayerBorderingNationIds().includes(enemyId)){
    console.error('Frontline requires a nation bordering player territory.');
    return false;
  }
  if(!entries.length){
    console.error('Frontline requires at least one selected unit.');
    return false;
  }
  const borderRegions=[...regionIdsByOwner.get(me)].filter(regionId=>
    [...neighborsByRegion.get(regionId)].some(neighborId=>owner[neighborId]===enemyId)
  );
  entries.forEach(({regionId,troop})=>{
    cancelTroopMovement(troop);
    const troops=troopsByRegion.get(regionId);
    const index=troops.indexOf(troop);
    if(index>=0)troops.splice(index,1);
  });
  entries.forEach(({troop},index)=>{
    const regionId=borderRegions[index%borderRegions.length];
    troopsByRegion.get(regionId).push(troop);
    if(typeof registerTroopRegion==='function')registerTroopRegion(troop,regionId);
    frontlineAssignments.set(troop.id,enemyId);
  });
  frontlineEnabledEnemyId=enemyId;
  autoAdvanceEnabled=false;
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  return true;
}

function refreshManagementPanel(){
  if(!managementPanel||managementPanel.hidden)return;
  if(activeManagementTab!=='alliances'&&(!sel||owner[sel]!==me)){
    closeManagementPanel();
    return;
  }
  if(activeManagementTab==='military')renderManagementMilitary();
  else if(activeManagementTab==='recruit')renderManagementRecruitment();
  else if(activeManagementTab==='construction')renderManagementConstruction();
  else if(activeManagementTab==='alliances')renderManagementAlliances();
}

function closeManagementPanel(){
  if(!managementPanel)return;
  managementPanel.hidden=true;
  activeManagementTab=null;
  managementDisbandArmed=null;
  managementFrontlineOptionsOpen=false;
  managementMilitaryRenderKey=null;
  managementRecruitmentRenderKey=null;
  managementConstructionRenderKey=null;
}

function renderManagementAlliances(){
  const nationId=sel?owner[sel]:me;
  const partners=[...alliances.get(nationId)].sort((a,b)=>nationName(a).localeCompare(nationName(b)));
  managementPanelTitle.textContent=`${nationName(nationId)} alliances`;
  managementPanelStatus.textContent=partners.length?'':'No defensive alliances.';
  managementPanelContent.replaceChildren();
  for(const partner of partners){
    const row=document.createElement('div');
    row.className='alliance-list-row';
    for(const id of [nationId,partner]){
      const nation=document.createElement('div');
      nation.className='alliance-list-nation';
      const flag=document.createElement('img');
      flag.src=getNationFlagPath(id);
      flag.alt=`${nationName(id)} flag`;
      const name=document.createElement('span');
      name.textContent=nationName(id);
      nation.append(flag,name);
      row.appendChild(nation);
    }
    managementPanelContent.appendChild(row);
  }
}

function createManagementCard(iconPath,title,details,buttonLabel,buttonDisabled=false,buttonData={},fallbackIconPath=null){
  const card=document.createElement('article');
  card.className='management-panel-card';
  const image=document.createElement('img');
  image.src=iconPath;
  image.alt='';
  image.onerror=()=>{
    if((fallbackIconPath||iconPath.includes('unit_sprite'))&&!image.dataset.fallback){
      image.dataset.fallback='true';
      image.src=fallbackIconPath||'../troops/unit_sprite/infantry.png?v=unit-sprites';
    }
  };
  const text=document.createElement('div');
  const heading=document.createElement('strong');
  heading.textContent=title;
  const description=document.createElement('p');
  description.textContent=details;
  text.append(heading,description);
  const button=document.createElement('button');
  button.type='button';
  button.disabled=buttonDisabled;
  button.textContent=buttonLabel;
  Object.entries(buttonData).forEach(([key,value])=>button.dataset[key]=String(value));
  card.append(image,text,button);
  return card;
}

function supportUnitIconPath(definition,icon){
  return definition.sprite
    ?`../troops/unit_sprite/${encodeURIComponent(definition.sprite)}?v=unit-sprites`
    :`../construction icons/${encodeURIComponent(icon)}?v=unit-sprites`;
}

function openManagementPanel(tab){
  if(!managementPanel||(tab!=='alliances'&&(!sel||owner[sel]!==me)))return;
  activeManagementTab=tab;
  managementDisbandArmed=null;
  managementRecruitNotice='';
  managementMilitaryNotice='';
  managementMilitaryRenderKey=null;
  managementRecruitmentRenderKey=null;
  managementConstructionRenderKey=null;
  managementPanel.hidden=false;
  managementPanelContent.replaceChildren();
  managementPanelStatus.textContent='';
  if(tab==='recruit')renderManagementRecruitment();
  else if(tab==='construction')renderManagementConstruction();
  else if(tab==='military')renderManagementMilitary();
  else if(tab==='alliances')renderManagementAlliances();
  else closeManagementPanel();
}

function renderManagementRecruitment(){
  managementPanelTitle.textContent='Recruit units';
  const queue=getRegionRecruitmentQueue(sel);
  const renderKey=JSON.stringify([
    sel,treasury.total(me),getAvailableManpower(),getInfantryRecruitmentCost(sel),laws.corporateTax,queue,
    hasCityBuilding(sel,'airport'),hasCityBuilding(sel,'port'),regionBuildings.get(sel).port
  ]);
  if(renderKey===managementRecruitmentRenderKey)return;
  managementRecruitmentRenderKey=renderKey;
  managementPanelContent.replaceChildren();
  managementPanelStatus.textContent=`${managementRecruitNotice?`${managementRecruitNotice} · `:''}Available money: €${window.ECONOMY.formatMoney(treasury.total(me))} · Available manpower: ${new Intl.NumberFormat().format(getAvailableManpower())}`;
  const queueSection=document.createElement('section');
  queueSection.className='management-construction-section';
  const queueHeading=document.createElement('h3');
  queueHeading.textContent=`State recruitment queue${queue.length?` (${queue.length})`:''}`;
  queueSection.appendChild(queueHeading);
  if(!queue.length){
    const empty=document.createElement('p');
    empty.textContent='No units in training.';
    queueSection.appendChild(empty);
  }else queue.forEach(project=>{
    const item=document.createElement('div');
    item.className='management-queue-row';
    const status=project.waitingForFacility?'Waiting for the original airport or port':
      project.waitingForLaunch?'Waiting for a navigable water launch point':
      project.queuePosition===1?`${project.remainingDays}/${project.totalDays} days remaining`:
        `Queued #${project.queuePosition} · ${project.totalDays} days`;
    const label=document.createElement('span');
    label.textContent=`${project.name} · ${status}`;
    const remove=document.createElement('button');
    remove.type='button';
    remove.className='danger';
    remove.dataset.action='management-cancel-recruitment';
    remove.dataset.projectId=String(project.id);
    remove.textContent='Remove';
    remove.title=`Refunds €${window.ECONOMY.formatMoney(project.cost||0)} and ${new Intl.NumberFormat().format(project.manpower||0)} manpower`;
    item.append(label,remove);
    queueSection.appendChild(item);
  });
  managementPanelContent.appendChild(queueSection);
  const grid=document.createElement('div');
  grid.className='management-panel-grid';
  Object.entries(GROUND_UNITS).forEach(([unitId,definition])=>{
    const cost=unitId==='infantry'?getInfantryRecruitmentCost(sel,definition.money):getPurchaseCost(definition.money);
    const manpowerCost=Math.max(0,Math.floor(definition.manpower||0));
    const card=createManagementCard(
      `../troops/unit_sprite/${definition.sprite||'infantry.png'}?v=unit-sprites`,
      `${definition.name} · €${window.ECONOMY.formatMoney(cost)}`,
      `Attack ${definition.attack} · Defence ${definition.defence} · Health ${definition.maxHealth} · Manpower ${new Intl.NumberFormat().format(manpowerCost)}`,
      'Recruit',
      treasury.total(me)<cost||getAvailableManpower()<manpowerCost,
      {action:'management-recruit-unit',unitId}
    );
    const recruitButton=card.querySelector('button');
    recruitButton.title=treasury.total(me)<cost?'Not enough money'
      :getAvailableManpower()<manpowerCost?'Not enough manpower':'';
    if(unitId==='infantry'&&cost<getPurchaseCost(definition.money)){
      const heading=card.querySelector('strong');
      heading.textContent=`${definition.name} · `;
      const original=document.createElement('s');
      original.textContent=`€${window.ECONOMY.formatMoney(getPurchaseCost(definition.money))}`;
      original.title='Original price';
      heading.append(original,document.createTextNode(` €${window.ECONOMY.formatMoney(cost)}`));
    }
    grid.appendChild(card);
  });
  managementPanelContent.appendChild(grid);
  [
    {category:'aircraft',name:'Aircraft',building:'airport',definitions:AIR_UNITS,icon:CONSTRUCTION_ICONS.airport},
    {category:'ship',name:'Ships',building:'port',definitions:NAVAL_ASSETS,icon:CONSTRUCTION_ICONS.port}
  ].forEach(({category,name,building,definitions,icon})=>{
    const section=document.createElement('section');
    section.className='management-construction-section';
    const heading=document.createElement('h3');
    heading.textContent=name;
    section.appendChild(heading);
    const available=hasCityBuilding(sel,building)||(building==='port'&&regionBuildings.get(sel).port>0);
    if(!available){
      const hint=document.createElement('p');
      hint.textContent=`Build ${building==='airport'?'an':'a'} ${building} in this state to recruit ${name.toLowerCase()}.`;
      section.appendChild(hint);
    }else{
      const cards=document.createElement('div');
      cards.className='management-panel-grid';
      Object.entries(definitions).forEach(([unitId,definition])=>{
        const cost=getPurchaseCost(definition.money);
        cards.appendChild(createManagementCard(
          supportUnitIconPath(definition,icon),
          `${definition.name} · €${window.ECONOMY.formatMoney(cost)}`,
          `Upkeep €${window.ECONOMY.formatMoney(definition.upkeep)}/mo · 30 days`,
          'Recruit',treasury.total(me)<cost,
          {action:'management-recruit-support',unitId,category},
          definition.sprite?`../construction icons/${encodeURIComponent(icon)}?v=unit-sprites`:null
        ));
      });
      section.appendChild(cards);
    }
    managementPanelContent.appendChild(section);
  });
}

function constructionOptionDetails(option,coastalDisabled=false){
  const availability=coastalDisabled
    ?'Coastal city required'
    :`Level ${option.level}/${option.maxLevel}${option.queued?` · ${option.queued} scheduled`:''}`;
  const benefit=option.monthlyIncome>0
    ?`Base +€${window.ECONOMY.formatMoney(option.monthlyIncome)}/month per level`
    :`No direct income · ${option.effect}`;
  return `${availability} · ${option.days} days · ${benefit}`;
}

function renderManagementConstruction(){
  managementPanelTitle.textContent='Construction';
  const construction=getConstructionData(sel);
  const renderKey=JSON.stringify(construction);
  if(renderKey===managementConstructionRenderKey)return;
  const focusedButton=document.activeElement?.closest?.('button[data-action]');
  const focusedLoanInput=document.activeElement?.matches?.('input[data-loan-input]');
  const focusTarget=focusedButton?{
    type:'button',
    action:focusedButton.dataset.action,
    buildingId:focusedButton.dataset.buildingId,
    cityId:focusedButton.dataset.cityId
  }:focusedLoanInput?{
    type:'input',
    loanInput:document.activeElement.dataset.loanInput,
    value:document.activeElement.value
  }:null;
  managementPanelContent.replaceChildren();
  managementPanelStatus.textContent=`Available money: €${window.ECONOMY.formatMoney(construction.treasury)}`;

  const stateSection=document.createElement('section');
  stateSection.className='management-construction-section';
  const stateHeading=document.createElement('h3');
  stateHeading.textContent='State buildings';
  stateSection.appendChild(stateHeading);
  const incomeHint=document.createElement('p');
  incomeHint.className='management-construction-hint';
  incomeHint.textContent='Base income per level; development and conscription affect the actual payout.';
  stateSection.appendChild(incomeHint);
  const stateGrid=document.createElement('div');
  stateGrid.className='management-panel-grid';
  construction.stateOptions.forEach(option=>{
    const icon=CONSTRUCTION_ICONS[option.id];
    const card=createManagementCard(
      icon?`../construction icons/${encodeURIComponent(icon)}?v=unit-sprites`:'',
      `${option.name} · €${window.ECONOMY.formatMoney(option.cost)}`,
      constructionOptionDetails(option),
      option.disabled?'Max level':'Build',
      !construction.canBuild||option.disabled||construction.treasury<option.cost,
      {action:'management-start-construction',buildingId:option.id,cityId:''}
    );
    stateGrid.appendChild(card);
  });
  stateSection.appendChild(stateGrid);
  managementPanelContent.appendChild(stateSection);

  const citySection=document.createElement('section');
  citySection.className='management-construction-section';
  const cityHeading=document.createElement('h3');
  cityHeading.textContent='City buildings';
  citySection.appendChild(cityHeading);
  const cityActions=document.createElement('div');
  cityActions.className='management-panel-actions';
  construction.cities.forEach(city=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.action='management-select-city';
    button.dataset.cityId=city.id;
    button.textContent=`${city.name} · ${new Intl.NumberFormat().format(city.population)}${city.capital?' · Capital':''}${city.coastal?' · Coastal':''}`;
    button.setAttribute('aria-pressed',String(city.selected));
    cityActions.appendChild(button);
  });
  citySection.appendChild(cityActions);

  const selectedCity=construction.cities.find(city=>city.selected);
  if(selectedCity){
    managementPanelStatus.textContent=`Available money: €${window.ECONOMY.formatMoney(construction.treasury)} · ${selectedCity.name} funds: €${window.ECONOMY.formatMoney(selectedCity.treasury)}`;
    const cityGrid=document.createElement('div');
    cityGrid.className='management-panel-grid';
    selectedCity.options.forEach(option=>{
      const icon=CONSTRUCTION_ICONS[option.id];
      const coastalDisabled=option.coastalRequired&&!selectedCity.coastal;
      const card=createManagementCard(
        icon?`../construction icons/${encodeURIComponent(icon)}?v=unit-sprites`:'',
        `${option.name} · €${window.ECONOMY.formatMoney(option.cost)} · ${selectedCity.name}`,
        constructionOptionDetails(option,coastalDisabled),
        coastalDisabled?'Coastal only':option.disabled?'Max level':'Build',
        !construction.canBuild||option.disabled||coastalDisabled||construction.treasury<option.cost,
        {action:'management-start-construction',buildingId:option.id,cityId:selectedCity.id}
      );
      cityGrid.appendChild(card);
    });
    citySection.appendChild(cityGrid);
  }else{
    const hint=document.createElement('p');
    hint.className='management-construction-hint';
    hint.textContent='Select a city to view its buildings.';
    citySection.appendChild(hint);
  }
  managementPanelContent.appendChild(citySection);
  managementConstructionRenderKey=renderKey;
  if(focusTarget?.type==='input'){
    const nextInput=[...managementPanelContent.querySelectorAll('input[data-loan-input]')].find(input=>
      input.dataset.loanInput===focusTarget.loanInput
    );
    if(nextInput){
      nextInput.value=focusTarget.value;
      nextInput.focus();
    }
  }else if(focusTarget?.type==='button'){
    const nextFocus=[...managementPanelContent.querySelectorAll('button[data-action]')].find(button=>
      button.dataset.action===focusTarget.action
      &&button.dataset.buildingId===focusTarget.buildingId
      &&button.dataset.cityId===focusTarget.cityId
    );
    nextFocus?.focus();
  }
}

function renderManagementMilitary(){
  managementPanelTitle.textContent='Military';
  const entries=[...troopsByRegion.entries()].flatMap(([regionId,regionalTroops])=>{
    if(owner[regionId]!==me)return[];
    return regionalTroops.filter(troop=>GROUND_UNITS[troop.type]).map(troop=>({regionId,troops:regionalTroops,troop}));
  }).sort((a,b)=>R[a.regionId].name.localeCompare(R[b.regionId].name)
    ||GROUND_UNITS[a.troop.type].name.localeCompare(GROUND_UNITS[b.troop.type].name)
    ||a.troop.id-b.troop.id);
  const totalUnits=entries.reduce((total,entry)=>total+getTroopCount(entry.troop),0);
  const upkeep=Math.round(entries.reduce((total,{troop})=>total+(GROUND_UNITS[troop.type].upkeep||0)*getTroopCount(troop),0));
  const selected=getSelectedPlayerTroops();
  const selectedUnits=selected.reduce((total,entry)=>total+getTroopCount(entry.troop),0);
  const selectedSupport=getSelectedSupportUnits();
  const ownedAircraft=aircraft.filter(unit=>unit.ownerId===me);
  const ownedShips=ships.filter(unit=>unit.ownerId===me);
  const borderingNationIds=getPlayerBorderingNationIds();
  const canMerge=getMergeGroups(selected).length>0;
  managementPanelStatus.textContent=[
    managementMilitaryNotice,
    `${totalUnits} ground units in ${entries.length} groups`,
    `Upkeep €${window.ECONOMY.formatMoney(upkeep)}/mo`,
    selected.length||selectedSupport.length
      ?`Selected: ${selectedUnits} ground units in ${selected.length} groups${selectedSupport.length?` + ${selectedSupport.length} aircraft/ships`:''}`
      :'Nothing selected'
  ].filter(Boolean).join(' · ');
  const renderKey=JSON.stringify([
    entries.map(({regionId,troop})=>[
      regionId,troop.id,troop.type,getTroopCount(troop),
      Math.ceil(getTroopHealth(troop)),Math.ceil(getTroopMaxHealth(troop)),
      selectedTroopIds.has(troop.id),troop.movement?[troop.movement.battling,troop.movement.remainingDays]:null,
      frontlineAssignments.get(troop.id)||null
    ]),
    sel,borderingNationIds,autoAdvanceEnabled,managementFrontlineOptionsOpen,managementDisbandArmed,
    ownedAircraft,ownedShips,[...selectedAircraftIds],[...selectedShipIds],managementMilitaryNotice
  ]);
  if(renderKey===managementMilitaryRenderKey)return;
  managementMilitaryRenderKey=renderKey;
  managementPanelContent.replaceChildren();
  const nothingSelected=selected.length+selectedSupport.length===0;
  const actions=document.createElement('div');
  actions.className='management-panel-actions';
  [
    ['management-select-all-units','Select all',totalUnits+ownedAircraft.length+ownedShips.length===0,''],
    ['management-clear-selected-units','Clear selection',nothingSelected,''],
    ['management-merge-selected-units','Merge selected',!canMerge||autoAdvanceEnabled,
      autoAdvanceEnabled?'Not possible during Auto Advance':!canMerge?'Select two or more idle units of the same type in the same state':''],
    ['management-move-selected-units','Move selected',selected.length===0,selected.length?'':'Select ground units first'],
    ['management-assign-frontline-units','Assign frontline',selected.length===0||borderingNationIds.length===0,
      selected.length===0?'Select ground units first':borderingNationIds.length===0?'No bordering nations':''],
    ['management-disband-selected-units',managementDisbandArmed==='selected'?'Click again to confirm':'Disband selected',selected.length===0,
      selected.length?'Disband the selected ground units':'Select ground units first']
  ].forEach(([action,label,disabled,hint])=>{
    const button=document.createElement('button');
    button.type='button';
    button.dataset.action=action;
    button.textContent=label;
    button.disabled=disabled;
    if(hint)button.title=hint;
    if(action==='management-assign-frontline-units')button.setAttribute('aria-expanded',String(managementFrontlineOptionsOpen));
    if(action==='management-disband-selected-units')button.classList.add('danger');
    actions.appendChild(button);
  });
  managementPanelContent.append(actions);
  if(managementFrontlineOptionsOpen&&selected.length&&borderingNationIds.length){
    const options=document.createElement('div');
    options.className='management-panel-actions';
    borderingNationIds.forEach(nationId=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.action='management-frontline-nation';
      button.dataset.enemyId=nationId;
      button.textContent=nationName(nationId);
      options.appendChild(button);
    });
    managementPanelContent.appendChild(options);
  }
  if(!entries.length){
    const none=document.createElement('p');
    none.textContent='You have no ground units. Recruit some in the Recruit tab.';
    managementPanelContent.appendChild(none);
  }
  const byRegion=new Map();
  entries.forEach(entry=>{
    if(!byRegion.has(entry.regionId))byRegion.set(entry.regionId,[]);
    byRegion.get(entry.regionId).push(entry);
  });
  byRegion.forEach((regionEntries,regionId)=>{
    const section=document.createElement('section');
    section.className='management-construction-section';
    const head=document.createElement('div');
    head.className='management-group-head';
    const heading=document.createElement('h3');
    heading.textContent=`${R[regionId].name} · ${regionEntries.reduce((sum,entry)=>sum+getTroopCount(entry.troop),0)} units`;
    const allSelected=regionEntries.every(entry=>selectedTroopIds.has(entry.troop.id));
    const headActions=document.createElement('div');
    headActions.className='management-group-actions';
    [['management-select-state',allSelected?'Deselect state':'Select state'],['management-goto-state','Show on map']].forEach(([action,label])=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.action=action;
      button.dataset.regionId=regionId;
      button.textContent=label;
      headActions.appendChild(button);
    });
    head.append(heading,headActions);
    section.appendChild(head);
    const grid=document.createElement('div');
    grid.className='management-panel-grid';
    regionEntries.forEach(({troop})=>{
      const definition=GROUND_UNITS[troop.type];
      const count=getTroopCount(troop);
      const health=Math.ceil(getTroopHealth(troop));
      const maxHealth=Math.ceil(getTroopMaxHealth(troop));
      const percent=maxHealth>0?Math.round(health/maxHealth*100):0;
      const frontline=frontlineAssignments.get(troop.id);
      const state=troop.movement
        ?troop.movement.battling?` · Fighting at ${troop.movement.destinationRegionName||'the border'}`
          :` · Marching to ${troop.movement.destinationRegionName||'destination'} (${troop.movement.remainingDays}/${troop.movement.totalDays} days)`
        :frontline?` · Frontline: ${nationName(frontline)}`:'';
      const card=createManagementCard(
        `../troops/unit_sprite/${definition.sprite||'infantry.png'}?v=unit-sprites`,
        `${definition.name} ×${count}`,
        `Health ${health}/${maxHealth} (${percent}%) · Attack ${definition.attack} · Defence ${definition.defence} · Upkeep €${window.ECONOMY.formatMoney(Math.round((definition.upkeep||0)*count))}/mo${definition.airRange?` · Air attack ${definition.airAttack} · Anti-air range ${definition.airRange}`:''}${state}`,
        selectedTroopIds.has(troop.id)?'Selected':'Select',
        false,
        {action:'management-select-unit',unitId:troop.id}
      );
      card.classList.toggle('selected',selectedTroopIds.has(troop.id));
      card.querySelector('button').setAttribute('aria-pressed',String(selectedTroopIds.has(troop.id)));
      const controls=document.createElement('div');
      controls.className='management-card-controls';
      [
        ['management-divide-unit','Split half',count<2||Boolean(troop.movement),count<2?'Needs a stack of 2 or more':troop.movement?'Cannot split a moving unit':''],
        ['management-disband-unit',managementDisbandArmed===`unit:${troop.id}`?'Confirm disband':count>1?`Disband ×${count}`:'Disband',false,'']
      ].forEach(([action,label,disabled,hint])=>{
        const button=document.createElement('button');
        button.type='button';
        button.dataset.action=action;
        button.dataset.unitId=String(troop.id);
        button.textContent=label;
        button.disabled=disabled;
        if(hint)button.title=hint;
        if(action==='management-disband-unit')button.classList.add('danger');
        controls.appendChild(button);
      });
      card.children[1].appendChild(controls);
      grid.appendChild(card);
    });
    section.appendChild(grid);
    managementPanelContent.appendChild(section);
  });
  [
    {name:'Aircraft',units:ownedAircraft,definitions:AIR_UNITS,selectedIds:selectedAircraftIds,category:'aircraft',icon:CONSTRUCTION_ICONS.airport},
    {name:'Ships',units:ownedShips,definitions:NAVAL_ASSETS,selectedIds:selectedShipIds,category:'ship',icon:CONSTRUCTION_ICONS.port}
  ].forEach(({name,units,definitions,selectedIds,category,icon})=>{
    const section=document.createElement('section');
    section.className='management-construction-section';
    const heading=document.createElement('h3');
    heading.textContent=name;
    section.appendChild(heading);
    if(!units.length){
      const empty=document.createElement('p');
      empty.textContent=`No ${name.toLowerCase()} recruited.`;
      section.appendChild(empty);
    }else{
      const supportGrid=document.createElement('div');
      supportGrid.className='management-panel-grid';
      units.forEach(unit=>{
        const isSelected=selectedIds.has(unit.id);
        const card=createManagementCard(
          supportUnitIconPath(definitions[unit.type],icon),
          `${definitions[unit.type].name} #${unit.id}`,
          `${R[unit.homeRegionId].name} · Health ${Math.ceil(unit.health)}/${category==='aircraft'?definitions[unit.type].AirMaxHealth:definitions[unit.type].maxHealth} · ${unit.grounded||unit.dockedPortId?'At base':unit.attack||unit.attackRegionId?'Attacking':unit.target||unit.route?.length?'Moving':'Ready'}${category==='aircraft'&&definitions[unit.type].endurance?` · Fuel ${Math.ceil(Number.isFinite(unit.fuel)?unit.fuel:definitions[unit.type].endurance)}/${definitions[unit.type].endurance}`:''}${category==='ship'&&definitions[unit.type].airRange?` · Anti-air range ${definitions[unit.type].airRange}`:''}`,
          isSelected?'Selected':'Select',false,
          {action:'management-select-support',category,unitId:unit.id},
          definitions[unit.type].sprite?`../construction icons/${encodeURIComponent(icon)}?v=unit-sprites`:null
        );
        card.classList.toggle('selected',isSelected);
        card.querySelector('button').setAttribute('aria-pressed',String(isSelected));
        const controls=document.createElement('div');
        const bases=document.createElement('select');
        bases.dataset.role='support-base';
        bases.setAttribute('aria-label',`Base for ${definitions[unit.type].name} #${unit.id}`);
        const availableCities=CITIES.filter(city=>owner[city.regionId]===me
          &&cityBuildings.get(city.id)[category==='aircraft'?'airport':'port']>0);
        const availableBases=availableCities.map(city=>({id:city.id,name:city.city}));
        if(category==='ship'){
          regionIdsByOwner.get(me).forEach(regionId=>{
            if(regionBuildings.get(regionId).port>0)availableBases.push({id:`region:${regionId}`,name:R[regionId].name});
          });
        }
        availableBases.forEach(base=>{
          const option=document.createElement('option');
          option.value=base.id;option.textContent=base.name;option.selected=base.id===unit.baseCityId;
          bases.appendChild(option);
        });
        controls.appendChild(bases);
        const baseButton=document.createElement('button');
        baseButton.type='button';baseButton.dataset.action='management-support-base';
        baseButton.dataset.category=category;baseButton.dataset.unitId=String(unit.id);
        baseButton.dataset.operation=unit.grounded||unit.dockedPortId?'deploy':'recall';
        baseButton.textContent=unit.grounded||unit.dockedPortId?'Deploy':'Return / rebase';
        baseButton.disabled=!availableBases.length;
        controls.appendChild(baseButton);
        if(definitions[unit.type].capacity){
          const cargo=document.createElement('p');
          const count=(unit.cargo||[]).reduce((sum,troop)=>sum+getTroopCount(troop),0);
          cargo.textContent=`Cargo: ${count}/${definitions[unit.type].capacity} units${category==='ship'?` · Load from ${R[sel].name}`:' · Paratroopers only'}`;
          controls.appendChild(cargo);
          const troopSelect=document.createElement('select');
          troopSelect.dataset.role='support-cargo';
          troopSelect.setAttribute('aria-label',`Troops to load into ${definitions[unit.type].name} #${unit.id}`);
          const cargoRegion=category==='aircraft'?supportBase(unit)?.regionId:sel;
          (troopsByRegion.get(cargoRegion)||[]).filter(troop=>
            !troop.movement&&(category==='ship'||troop.type==='paratrooper')
          ).forEach(troop=>{
            const option=document.createElement('option');
            option.value=String(troop.id);option.textContent=`${GROUND_UNITS[troop.type].name} ×${getTroopCount(troop)}`;
            troopSelect.appendChild(option);
          });
          controls.appendChild(troopSelect);
          const amount=document.createElement('input');
          amount.type='number';amount.min='1';amount.max=String(definitions[unit.type].capacity-count);
          amount.value='1';amount.dataset.role='support-cargo-amount';amount.setAttribute('aria-label','Number of units to load');
          controls.appendChild(amount);
          (category==='aircraft'?['load','drop']:['load']).forEach(operation=>{
            const button=document.createElement('button');
            button.type='button';button.dataset.action='management-support-cargo';
            button.dataset.category=category;button.dataset.unitId=String(unit.id);button.dataset.operation=operation;
            button.textContent=operation==='load'?'Load troops':'Drop troops';
            button.disabled=operation==='load'?!troopSelect.children.length||count>=definitions[unit.type].capacity:!count;
            controls.appendChild(button);
          });
        }
        card.children[1].appendChild(controls);
        supportGrid.appendChild(card);
      });
      section.appendChild(supportGrid);
    }
    managementPanelContent.appendChild(section);
  });
  const supportNotice=document.createElement('p');
  supportNotice.textContent='Select aircraft or ships, close this panel, then click a destination or enemy target. Loaded transport ships land troops when ordered to a coast. Merge and frontline orders apply to ground units only.';
  managementPanelContent.appendChild(supportNotice);
}

$('management-panel-close').addEventListener('click',closeManagementPanel);
managementPanel.addEventListener('click',event=>{
  if(event.target===managementPanel)closeManagementPanel();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!economyOverlay.hidden){
    closeEconomyDetails();
    event.stopPropagation();
    return;
  }
  if(event.key==='Escape'&&!managementPanel.hidden){
    closeManagementPanel();
    event.stopPropagation();
  }
});
managementPanelContent.addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');
  if(!button||!sel||owner[sel]!==me)return;
  const action=button.dataset.action;
  if(activeManagementTab==='military'&&managementMilitaryNotice
    &&!['management-merge-selected-units','management-divide-unit','management-disband-unit','management-disband-selected-units'].includes(action)){
    managementMilitaryNotice='';
  }
  if(!action.startsWith('management-disband')&&managementDisbandArmed){
    managementDisbandArmed=null;
    managementMilitaryRenderKey=null;
  }
  if(action==='management-recruit-unit'){
    const unit=GROUND_UNITS[button.dataset.unitId];
    if(!unit)return;
    const cost=button.dataset.unitId==='infantry'?getInfantryRecruitmentCost(sel,unit.money):getPurchaseCost(unit.money);
    const manpowerCost=Math.max(0,Math.floor(unit.manpower||0));
    if(treasury.total(me)<cost||getAvailableManpower()<manpowerCost){
      managementRecruitNotice=treasury.total(me)<cost?'Not enough money.':'Not enough manpower.';
      managementRecruitmentRenderKey=null;
      renderManagementRecruitment();
      return;
    }
    if(!treasury.spend(me,cost)){
      managementRecruitNotice='Not enough money.';
      managementRecruitmentRenderKey=null;
      renderManagementRecruitment();
      return;
    }
    const project=startTroopRecruitment(sel,button.dataset.unitId,cost);
    if(!project)throw new Error(`Failed to queue ${unit.name} after payment.`);
    managementRecruitNotice=`${unit.name} queued (position ${project.queuePosition}).`;
    managementRecruitmentRenderKey=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    renderManagementRecruitment();
  }else if(action==='management-recruit-support'){
    const result=recruitSupportUnit(sel,button.dataset.unitId,button.dataset.category);
    managementRecruitNotice=result.message;
    managementRecruitmentRenderKey=null;
    if(result.success)render({regionIds:[],updateBorders:false,updateLabels:false});
    renderManagementRecruitment();
  }else if(action==='management-cancel-recruitment'){
    const result=cancelTroopRecruitment(sel,Number(button.dataset.projectId));
    managementRecruitNotice=result.message;
    managementRecruitmentRenderKey=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
    renderManagementRecruitment();
    postControlState();
  }else if(action==='management-start-construction'){
    closeManagementPanel();
    startConstruction(sel,button.dataset.buildingId,button.dataset.cityId||null);
  }else if(action==='management-select-city'){
    select(sel,button.dataset.cityId);
    renderManagementConstruction();
  }else if(action==='management-borrow-loan'||action==='management-repay-loan'){
    const loanInputType=action==='management-borrow-loan'?'borrow':'repay';
    const input=managementPanelContent.querySelector(`input[data-loan-input="${loanInputType}"]`);
    if(!input){
      console.error(`Missing loan input for "${loanInputType}".`);
      return;
    }
    const amount=Number(input.value);
    const result=action==='management-borrow-loan'
      ?takeBankLoan(me,button.dataset.cityId,amount)
      :repayBankLoan(me,button.dataset.cityId,amount);
    if(!result.success){
      managementPanelStatus.textContent=result.message;
      return;
    }
    postEconomyState();
    postControlState();
    managementPanelStatus.textContent=result.message;
  }else if(action==='management-select-unit'){
    const troopId=Number(button.dataset.unitId);
    const located=findTroopRegion(troopId);
    if(!located||owner[located.regionId]!==me){
      console.error('Cannot select a unit that is not controlled by the player.');
      return;
    }
    selectedTroopIds.has(troopId)?selectedTroopIds.delete(troopId):selectedTroopIds.add(troopId);
    if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-select-support'){
    const category=button.dataset.category;
    const units=category==='aircraft'?aircraft:category==='ship'?ships:null;
    const selectedIds=category==='aircraft'?selectedAircraftIds:category==='ship'?selectedShipIds:null;
    const unit=units&&units.find(candidate=>candidate.id===Number(button.dataset.unitId)&&candidate.ownerId===me);
    if(!unit||!selectedIds){
      console.error('Cannot select an aircraft or ship not controlled by the player.');
      return;
    }
    selectedIds.has(unit.id)?selectedIds.delete(unit.id):selectedIds.add(unit.id);
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    supportOrdersActive=getSelectedSupportUnits().length>0;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-support-base'||action==='management-support-cargo'){
    const category=button.dataset.category;
    const units=category==='aircraft'?aircraft:ships;
    const unit=units.find(candidate=>candidate.id===Number(button.dataset.unitId)&&candidate.ownerId===me);
    if(!unit){
      managementPanelStatus.textContent='This unit is no longer available.';
      return;
    }
    const card=button.closest('.management-panel-card');
    let result;
    if(action==='management-support-base'){
      result=manageSupportBase(unit,category,card.querySelector('[data-role="support-base"]').value,button.dataset.operation);
    }else if(button.dataset.operation==='load'){
      result=loadSupportCargo(unit,Number(card.querySelector('[data-role="support-cargo"]').value),
        Number(card.querySelector('[data-role="support-cargo-amount"]').value),category);
    }else result=dropSupportCargo(unit);
    if(result.success)render({regionIds:[],updateBorders:false,updateLabels:false});
    managementPanelStatus.textContent=result.message;
  }else if(action==='management-select-all-units'){
    selectAllPlayerTroops();
    aircraft.filter(unit=>unit.ownerId===me).forEach(unit=>selectedAircraftIds.add(unit.id));
    ships.filter(unit=>unit.ownerId===me).forEach(unit=>selectedShipIds.add(unit.id));
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    supportOrdersActive=getSelectedSupportUnits().length>0;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-clear-selected-units'){
    clearSelectedUnits();
    managementFrontlineOptionsOpen=false;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-assign-frontline-units'){
    managementFrontlineOptionsOpen=!managementFrontlineOptionsOpen;
    renderManagementMilitary();
  }else if(action==='management-frontline-nation'){
    if(assignPlayerFrontline(button.dataset.enemyId,getSelectedPlayerTroops())){
      managementFrontlineOptionsOpen=false;
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }
  }else if(action==='management-move-selected-units'){
    if(selectedTroopIds.size===0)return;
    const first=[...selectedTroopIds].map(troopId=>findTroopRegion(troopId)).find(Boolean);
    if(!first)return;
    troopMoveSelection={unitId:first.troop.id,fromRegionId:first.regionId,selectedIds:[...selectedTroopIds]};
    if(typeof markMoveTargetsDirty==='function')markMoveTargetsDirty();
    closeManagementPanel();
    select(first.regionId);
  }else if(action==='management-merge-selected-units'){
    if(autoAdvanceEnabled)return;
    const groups=getMergeGroups([...selectedTroopIds].map(troopId=>{
      const located=findTroopRegion(troopId);
      return located&&owner[located.regionId]===me?{regionId:located.regionId,troops:located.troops,troop:located.troop}:null;
    }).filter(Boolean));
    if(!groups.length){
      managementMilitaryNotice='Nothing to merge: select 2+ idle units of the same type in the same state.';
      renderManagementMilitary();
      return;
    }
    mergeTroopGroups(groups);
    managementMilitaryNotice=`Merged ${groups.length} group${groups.length>1?'s':''}.`;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-divide-unit'){
    const located=findTroopRegion(Number(button.dataset.unitId));
    if(!located||owner[located.regionId]!==me)return;
    const half=Math.floor(getTroopCount(located.troop)/2);
    managementMilitaryNotice=splitTroop(located.regionId,located.troop,half)
      ?`Split ${half} off ${GROUND_UNITS[located.troop.type].name}.`:'This unit cannot be split.';
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-disband-unit'||action==='management-disband-selected-units'){
    const key=action==='management-disband-unit'?`unit:${button.dataset.unitId}`:'selected';
    if(managementDisbandArmed!==key){
      managementDisbandArmed=key;
      managementMilitaryNotice='Click again to confirm. Disbanded units are gone for good.';
      renderManagementMilitary();
      return;
    }
    managementDisbandArmed=null;
    const targets=action==='management-disband-unit'
      ?[findTroopRegion(Number(button.dataset.unitId))].filter(Boolean)
      :getSelectedPlayerTroops().map(entry=>({regionId:entry.regionId,troop:entry.troop}));
    let removed=0;
    targets.forEach(({regionId,troop})=>{
      if(owner[regionId]===me){
        const units=getTroopCount(troop);
        if(disbandTroop(regionId,troop))removed+=units;
      }
    });
    managementMilitaryNotice=removed?`Disbanded ${removed} unit${removed>1?'s':''}.`:'';
    if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
    if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-select-state'){
    const regionId=button.dataset.regionId;
    if(owner[regionId]!==me)return;
    const regionalTroops=troopsByRegion.get(regionId)||[];
    const allSelected=regionalTroops.length>0&&regionalTroops.every(troop=>selectedTroopIds.has(troop.id));
    regionalTroops.forEach(troop=>allSelected?selectedTroopIds.delete(troop.id):selectedTroopIds.add(troop.id));
    if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='management-goto-state'){
    const regionId=button.dataset.regionId;
    if(owner[regionId]!==me)return;
    closeManagementPanel();
    select(regionId);
  }
});

function postEconomyState(){
  postTimeState();
  postLawsState();
  updateConstructionInterface();
  if(!managementPanel.hidden&&activeManagementTab==='construction'){
    renderManagementConstruction();
  }
}

function exactMoney(amount){
  if(!Number.isSafeInteger(amount))throw new Error(`Invalid financial amount: ${amount}`);
  return `€${financeNumberFormatter.format(amount)}`;
}

function renderFinanceBreakdown(container,sources,isExpense=false){
  container.replaceChildren();
  if(!sources.length){
    const empty=document.createElement('p');
    empty.className='economy-breakdown-empty';
    empty.textContent=isExpense?'No upkeep costs recorded.':'No income recorded.';
    container.appendChild(empty);
    return;
  }
  sources.forEach(source=>{
    const row=document.createElement('div');
    row.className='economy-breakdown-row';
    const label=document.createElement('span');
    label.textContent=source.label;
    const value=document.createElement('strong');
    value.textContent=`${isExpense?'−':'+'}${exactMoney(source.amount)}`;
    row.append(label,value);
    container.appendChild(row);
  });
}

function updateFinanceLoanPreview(){
  if(!currentFinanceLoan)return;
  const loan=currentFinanceLoan;
  const borrowAmount=Number(economyBorrowInput.value);
  const validBorrow=Number.isSafeInteger(borrowAmount)&&borrowAmount>=0;
  economyBorrowButton.disabled=!loan.enabled||!validBorrow||borrowAmount<=0||borrowAmount>loan.available;
  if(validBorrow){
    const debtAfterBorrow=loan.balance+borrowAmount;
    const interestAfterBorrow=Math.round(debtAfterBorrow*loan.interestRate);
    $('economy-borrow-preview').textContent=
      `After borrowing: ${exactMoney(debtAfterBorrow)} total due, including ${exactMoney(loan.interestBalance)} unpaid interest. Next monthly interest: ${exactMoney(interestAfterBorrow)}.`;
  }else{
    $('economy-borrow-preview').textContent='Enter a whole amount in euros.';
  }

  const repayAmount=Number(economyRepayInput.value);
  const validRepayment=Number.isSafeInteger(repayAmount)&&repayAmount>=0;
  economyRepayButton.disabled=!loan.enabled||!validRepayment||repayAmount<=0||repayAmount>loan.maxRepayment;
  if(validRepayment&&repayAmount<=loan.balance){
    const debtAfterRepayment=loan.balance-repayAmount;
    const interestAfterRepayment=loan.interestBalance-Math.min(repayAmount,loan.interestBalance);
    $('economy-repay-preview').textContent=
      `After repayment: ${exactMoney(debtAfterRepayment)} total due, including ${exactMoney(interestAfterRepayment)} unpaid interest. Next monthly interest: ${exactMoney(Math.round(debtAfterRepayment*loan.interestRate))}.`;
  }else{
    $('economy-repay-preview').textContent='Enter an amount within your available money and debt.';
  }
}

function setFinanceInput(input,maximum){
  const previous=Number(input.value);
  const previousMaximum=Number(input.dataset.financeMaximum);
  let amount=Number.isSafeInteger(previous)&&previous>=0?previous:100000;
  if(maximum>0&&amount===0&&input.dataset.financeMaximum!==undefined&&previousMaximum===0){
    amount=100000;
  }
  input.max=String(maximum);
  input.disabled=maximum<=0;
  input.value=String(Math.min(amount,maximum));
  input.dataset.financeMaximum=String(maximum);
}

function renderEconomyDetails(economy=calculateMonthlyEconomy(me,false,true)){
  if(economyOverlay.hidden)return;
  $('economy-cash').textContent=exactMoney(treasury.total(me));
  $('economy-income').textContent=exactMoney(economy.income);
  $('economy-upkeep').textContent=exactMoney(economy.upkeep);
  $('economy-net').textContent=`${economy.netIncome>=0?'+':'−'}${exactMoney(Math.abs(economy.netIncome))}`;
  renderFinanceBreakdown($('economy-income-details'),economy.incomeSources);
  renderFinanceBreakdown($('economy-upkeep-details'),economy.upkeepSources,true);

  const bank=getNationalBankData(me);
  const loan=bank.loan;
  currentFinanceLoan=loan;
  currentFinanceCityId=bank.city?bank.city.id:null;
  $('economy-loan-bank').textContent=bank.city
    ?loan.enabled
      ?`${bank.city.city} bank · Level ${loan.bankLevel} · Credit limit ${exactMoney(loan.limit)} · ${loan.interestRate*100}% interest per month.`
      :`The ${bank.city.city} capital bank must be under your control to borrow or repay.`
    :'No capital bank is registered for this country.';
  $('economy-loan-total').textContent=exactMoney(loan.balance);
  $('economy-loan-interest').textContent=exactMoney(loan.interestBalance);
  $('economy-loan-next-interest').textContent=exactMoney(loan.nextInterest);
  $('economy-loan-credit').textContent=loan.enabled?exactMoney(loan.available):'Unavailable';
  setFinanceInput(economyBorrowInput,loan.enabled?loan.available:0);
  setFinanceInput(economyRepayInput,loan.enabled?loan.maxRepayment:0);
  updateFinanceLoanPreview();
}

function openEconomyDetails(){
  economyOverlay.hidden=false;
  renderEconomyDetails();
  economyClose.focus();
}

function closeEconomyDetails(){
  economyOverlay.hidden=true;
  timeGui.contentWindow.postMessage({type:'economy-details-closed'},'*');
}

economyClose.addEventListener('click',closeEconomyDetails);
economyOverlay.addEventListener('click',event=>{
  if(event.target===economyOverlay)closeEconomyDetails();
});
economyOverlay.addEventListener('input',updateFinanceLoanPreview);
economyOverlay.addEventListener('click',event=>{
  const button=event.target.closest('button[data-finance-action]');
  if(!button)return;
  event.preventDefault();
  const action=button.dataset.financeAction;
  if(action==='adjust'){
    const input=button.dataset.target==='borrow'?economyBorrowInput:economyRepayInput;
    const current=Number(input.value);
    const maximum=Number(input.max);
    const delta=Number(button.dataset.delta);
    if(!Number.isSafeInteger(current)||!Number.isSafeInteger(maximum)||!Number.isSafeInteger(delta)){
      console.error('Cannot adjust invalid loan amount.');
      return;
    }
    input.value=String(Math.max(0,Math.min(maximum,current+delta)));
    updateFinanceLoanPreview();
    return;
  }
  if(action!=='borrow'&&action!=='repay'){
    console.error(`Unknown finance action "${action}".`);
    return;
  }
  if(!currentFinanceLoan||!currentFinanceCityId){
    economyStatus.textContent='A capital bank is unavailable.';
    return;
  }
  const amount=Number(action==='borrow'?economyBorrowInput.value:economyRepayInput.value);
  const result=action==='borrow'
    ?takeBankLoan(me,currentFinanceCityId,amount)
    :repayBankLoan(me,currentFinanceCityId,amount);
  economyStatus.textContent=result.message;
  if(result.success)postEconomyState();
});
window.addEventListener('message',event=>{
  if(event.source===timeGui.contentWindow&&event.data&&event.data.type==='economy-details-open'){
    openEconomyDetails();
  }
});

function updateNationFlag(){
  const payload={
    type:'controlled-nation',
    flagTag:getNationFlagTag(me),
    name:nationName(me)
  };
  if(typeof postFrameState==='function')postFrameState(nationGui,payload);
  else nationGui.contentWindow.postMessage(payload,'*');
  postTimeState();
}
nationGui.addEventListener('load',updateNationFlag);
lawsFrame.addEventListener('load',postLawsState);

function postTimeState(){
  if(!timeGui.contentWindow)return;
  const nation=N[me];
  const economy=calculateMonthlyEconomy(me,false,!economyOverlay.hidden);
  const {income,upkeep,netIncome}=economy;
  const moneyBalance=treasury.total(me);
  const availableManpower=Math.floor(getAvailableManpower());
  if(!Number.isFinite(nation.population)||!Number.isFinite(nation.populationChangePercent)
    ||!Number.isSafeInteger(moneyBalance)
    ||!Number.isSafeInteger(availableManpower)||availableManpower<0){
    throw new Error(`Population, treasury or manpower data is unavailable for controlled nation "${me}".`);
  }
  const payload={
    type:'time-state',
    ...GameTime.state,
    lanTurnBased:Boolean(window.LAN_MODE),
    money:moneyBalance,
    income,upkeep,netIncome,
    population:nation.population,
    populationChangePercent:nation.populationChangePercent,
    availableManpower
  };
  if(typeof postFrameState==='function')postFrameState(timeGui,payload);
  else timeGui.contentWindow.postMessage(payload,'*');
  if(!economyOverlay.hidden)renderEconomyDetails(economy);
}
timeGui.addEventListener('load',postTimeState);
window.addEventListener('message',event=>{
  if(event.source!==timeGui.contentWindow||!event.data||event.data.type!=='time-control')return;
  const {action,speed}=event.data;
  if(action==='toggle')GameTime.toggle();
  else if(action==='speed')GameTime.setSpeed(speed);
  postTimeState();
});
window.addEventListener('message',event=>{
  if(event.source===nationGui.contentWindow&&event.data&&event.data.type==='open-laws'){
    openLaws();
    return;
  }
  if(event.source!==lawsFrame.contentWindow||!event.data||event.data.type!=='laws-action')return;
  if(event.data.action!=='set-law'){
    console.error(`Laws screen requested unknown action "${event.data.action}".`);
    return;
  }
  const value=Number(event.data.value);
  if(event.data.category==='conscription'){
    if(!CONSCRIPTION_LEVELS.has(value)){
      console.error(`Laws screen requested invalid conscription level "${event.data.value}".`);
      return;
    }
    if(laws.conscription!==value)manpowerSpent=0;
    laws.conscription=value;
  }else if(event.data.category==='taxation'){
    if(!TAXATION_REVENUE_PER_100K.has(value)){
      console.error(`Laws screen requested invalid taxation level "${event.data.value}".`);
      return;
    }
    laws.taxation=value;
  }else if(event.data.category==='corporateTax'){
    if(!CORPORATE_TAX_LEVELS.includes(value)){
      console.error(`Laws screen requested invalid corporate tax level "${event.data.value}".`);
      return;
    }
    laws.corporateTax=value;
  }else{
    console.error(`Laws screen requested unknown category "${event.data.category}".`);
    return;
  }
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  postLawsState();
  postTimeState();
  updateConstructionInterface();
  postControlState();
  refreshManagementPanel();
});
GameTime.onDay(date=>{
  const hasConstruction=constructionQueue.length>0;
const hasRecruitment=typeof troopRecruitmentQueue!=='undefined'&&troopRecruitmentQueue.length>0;
  const isMonthlyIncomeDay=date.getUTCDate()===1;
  advanceConstruction();
if(typeof advanceTroopRecruitment==='function'&&advanceTroopRecruitment())render({regionIds:[],updateBorders:false,updateLabels:false});
  if(window.POPULATION_DATA&&typeof window.POPULATION_DATA.updateDaily==='function'){
    window.POPULATION_DATA.updateDaily(date,owner,getFarmGrowthBonuses(),getHospitalDeathReductions());
  }
  if(isMonthlyIncomeDay){
    if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
    accrueBankLoanInterest();
    nationIds.forEach(nationId=>{
      // A nation with no regions has no treasury accounts, so it cannot be paid or charged upkeep
      // (its leftover ships/aircraft would otherwise make treasury.spend throw and cancel every
      // later nation's income, including the player's).
      if(!regionIdsByOwner.get(nationId)?.size){
        removeNationRemnants(nationId);
        return;
      }
      try{
        const {credits,upkeep,constructionCredits}=calculateMonthlyEconomy(nationId,true);
        treasury.credit(credits);
        constructionCredits.forEach((amount,key)=>{
          const total=(constructionIncome.get(key)||0)+amount;
          if(!Number.isSafeInteger(total))throw new Error(`Construction income exceeds the safe integer limit: ${key}`);
          constructionIncome.set(key,total);
        });
        treasury.spend(nationId,upkeep,true);
      }catch(error){
        // One nation's failure must never stop the other nations' monthly income.
        console.error(`Monthly income failed for "${nationId}":`,error);
      }
    });
  }
  postEconomyState();
  if(hasConstruction||hasRecruitment||isMonthlyIncomeDay)postControlState();
});
GameTime.onDay(processTroopMovements);
GameTime.onDay(processSupportAI);
GameTime.onDay(processSupportUnits);
GameTime.onDay(processEntrenchment);
GameTime.onDay(processWarGoalJustifications);
GameTime.onDay(processWorldDiplomacy);
GameTime.onDay(processRandomEvents);
setInterval(()=>{
  const menuOpen=!$('game-menu').hidden||!$('alliance-overlay').hidden;
  const lanAdvancing=Boolean(window.LAN_MODE&&window.LAN_ROUND_TARGET!==null);
  const blocked=window.LAN_MODE?!lanAdvancing:menuOpen||document.hidden;
  const remaining=lanAdvancing?(window.LAN_ROUND_TARGET-GameTime.state.timestamp)/86400000:undefined;
  if(GameTime.tick(blocked,remaining))postTimeState();
  if(lanAdvancing)window.LAN_AFTER_CLOCK_TICK();
  if(window.LAN_MODE?lanAdvancing:!menuOpen)updateSupportMissilePositions();
},100);

document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&!troopInterfaceOverlay.hidden)closeTroopInterface();
  else if(event.key==='Escape'&&!lawsOverlay.hidden)closeLaws();
});

let activeWarWidgetNation=null;
const warFlagEntries=new Map();
function getWarSurrenderProgress(nationId,war){
  const captors=war.attackers.has(nationId)?war.defenders:war.attackers;
  return calculateSurrenderProgress(nationId,captors);
}

function updateWarWidget(){
  for(const [nationId,entry] of warFlagEntries){
    if(activeWars.has(nationId))continue;
    entry.container.remove();
    warFlagEntries.delete(nationId);
  }
  if(activeWarWidgetNation&&!activeWars.has(activeWarWidgetNation)){
    peaceOptions.hidden=true;
    activeWarWidgetNation=null;
  }
  if(!activeWars.size){
    warWidget.hidden=true;
    peaceOptions.hidden=true;
    return;
  }
  if(!activeWarWidgetNation)activeWarWidgetNation=activeWars.keys().next().value;
  warWidget.hidden=false;
  for(const [nationId,{war}] of activeWars){
    let entry=warFlagEntries.get(nationId);
    if(!entry){
      const container=document.createElement('div');
      container.className='war-enemy';
      const button=document.createElement('button');
      button.type='button';
      button.dataset.nationId=nationId;
      button.setAttribute('aria-haspopup','menu');
      const flag=document.createElement('img');
      flag.onerror=()=>{flag.hidden=true;};
      button.appendChild(flag);
      container.appendChild(button);
      warEnemyFlags.appendChild(container);
      entry={container,button,flag};
      warFlagEntries.set(nationId,entry);
    }
    const progress=getWarSurrenderProgress(nationId,war);
    const name=nationName(nationId);
    const title=`${nationName(me)}–${name} War · Enemy surrender ${progress}%`;
    entry.button.title=title;
    entry.button.setAttribute('aria-label',title);
    entry.flag.alt=`${name} flag`;
    const flagPath=getNationFlagPath(nationId);
    if(entry.flag.getAttribute('src')!==flagPath){
      entry.flag.hidden=false;
      entry.flag.src=flagPath;
    }
  }
  const activeWar=activeWarWidgetNation;
  const war=activeWars.get(activeWar).war;
  const enemyProgress=getWarSurrenderProgress(activeWar,war);
  const ownProgress=getWarSurrenderProgress(me,war);
  $('peace-own-name').textContent=nationName(me);
  $('peace-enemy-name').textContent=nationName(activeWar);
  $('peace-war-name').textContent=`${nationName(me)}–${nationName(activeWar)} War`;
  $('peace-own-progress').value=ownProgress;
  $('peace-own-progress-text').textContent=`${ownProgress}% surrendered`;
  $('peace-enemy-progress').value=enemyProgress;
  $('peace-enemy-progress-text').textContent=`${enemyProgress}% surrendered`;
  $('peace-own-casualties').textContent=new Intl.NumberFormat().format(getNationCasualties(me));
  $('peace-enemy-casualties').textContent=new Intl.NumberFormat().format(getNationCasualties(activeWar));
  $('peace-own-flag').src=getNationFlagPath(me);
  $('peace-enemy-flag').src=getNationFlagPath(activeWar);
  whitePeace.disabled=false;
  forceDemands.disabled=enemyProgress<80;
  surrenderButton.disabled=ownProgress<50;
  $('peace-requirements').textContent=
    `Force demands: enemy surrender 80% (current ${enemyProgress}%). Surrender: your surrender progress 50% (current ${ownProgress}%). White peace: no requirements.`;
}
warEnemyFlags.addEventListener('click',event=>{
  const button=event.target.closest('button[data-nation-id]');
  if(!button||!warEnemyFlags.contains(button)||!activeWars.has(button.dataset.nationId))return;
  activeWarWidgetNation=button.dataset.nationId;
  peaceOptions.hidden=false;
  updateWarWidget();
});
peaceClose.addEventListener('click',()=>{peaceOptions.hidden=true;});
peaceOptions.addEventListener('click',event=>{
  if(event.target===peaceOptions)peaceOptions.hidden=true;
});
whitePeace.addEventListener('click',()=>{
  if(!activeWarWidgetNation)return;
  const enemyId=activeWarWidgetNation;
  if(!endWorldWar(activeWars.get(enemyId)?.war)){
    console.error('Cannot make peace: the war is no longer active.');
    return;
  }
  peaceOptions.hidden=true;
  render({regionIds:[],updateBorders:false,updateLabels:false});
});
surrenderButton.addEventListener('click',()=>{
  if(!activeWarWidgetNation)return;
  const enemyId=activeWarWidgetNation;
  const ownProgress=getWarSurrenderProgress(me,activeWars.get(enemyId).war);
  if(ownProgress<50){
    console.error('Surrender requires at least 50% surrender progress.');
    return;
  }
  if(!endWorldWar(activeWars.get(enemyId)?.war)){
    console.error('Cannot surrender: the war is no longer active.');
    return;
  }
  peaceOptions.hidden=true;
  showBattleMessage(sel,`${nationName(me)} surrendered to ${nationName(enemyId)}.`);
  render({regionIds:[],updateBorders:false,updateLabels:false});
});
forceDemands.addEventListener('click',()=>{
  if(!activeWarWidgetNation)return;
  const progress=getWarSurrenderProgress(activeWarWidgetNation,activeWars.get(activeWarWidgetNation).war);
  if(progress<80){
    console.error('Force demands requires at least 80% enemy surrender progress.');
    return;
  }
  const enemyId=activeWarWidgetNation;
  const war=activeWars.get(enemyId);
  const goal=war?.goal||getWarGoal(enemyId);
  if(!endWorldWar(war?.war)){
    console.error('Cannot enforce demands: the war is no longer active.');
    return;
  }
  const claimedRegions=transferWarGoalRegions(me,enemyId,goal);
  peaceOptions.hidden=true;
  render({regionIds:claimedRegions,updateBorders:true,updateLabels:true});
});

function postControlState(){
  const selectedNeighbors=sel?[...neighborsByRegion.get(sel)]:[];
  const selectedOwner=sel?owner[sel]:null;
  const warGoal=selectedOwner&&selectedOwner!==me?getWarGoal(selectedOwner):null;
  const justification=selectedOwner&&selectedOwner!==me?warGoalJustifications.get(selectedOwner)||null:null;
  const enemyTreasury=selectedOwner&&selectedOwner!==me?treasury.total(selectedOwner):0;
  const selected=sel?{
    id:sel,
    name:R[sel].name,
    cityId:selectedCityId,
    coreName:nationName(R[sel].core),
    ownerId:owner[sel],
    ownerName:nationName(owner[sel]),
    recruitmentCost:owner[sel]===me?getInfantryRecruitmentCost(sel):null,
    recruitmentPrices:owner[sel]===me?{
      ground:Object.fromEntries(Object.entries(GROUND_UNITS).map(([id,unit])=>
        [id,id==='infantry'?getInfantryRecruitmentCost(sel,unit.money):getPurchaseCost(unit.money)])),
      aircraft:Object.fromEntries(Object.entries(AIR_UNITS).map(([id,unit])=>[id,getPurchaseCost(unit.money)])),
      ship:Object.fromEntries(Object.entries(NAVAL_ASSETS).map(([id,unit])=>[id,getPurchaseCost(unit.money)])),
      infantryOriginal:getPurchaseCost(GROUND_UNITS.infantry.money)
    }:null,
    availableManpower:owner[sel]===me?getAvailableManpower():0,
    enemyRegions:owner[sel]!==me?getEnemyRegions(owner[sel]):[],
    enemyTreasury,
    atWar:isAtWarWith(owner[sel]),
    allied:areAllied(me,owner[sel]),
    warGoal:warGoal?{regionIds:[...warGoal.regionIds],annexFully:warGoal.annexFully}:null,
    justification:justification?{
      elapsedDays:justification.elapsedDays,
      remainingDays:justification.remainingDays,
      totalDays:justification.totalDays,
      complete:justification.complete
    }:null,
    troops:troopsByRegion.get(sel),
    movingTroopId:troopMoveSelection&&troopMoveSelection.fromRegionId===sel?troopMoveSelection.unitId:null,
    moveTargets:owner[sel]===me
      ?[...getOwnedMoveTargets(sel),...getWarMoveTargets(sel)].map(id=>({id,name:R[id].name,enemy:owner[id]!==me}))
      :[],
    neighbors:selectedNeighbors.map(id=>({
      id,
      name:R[id].name+(home(id)!==home(sel)?` (${nationName(home(id))})`:'' ),
      ownerName:nationName(owner[id]),
      color:col(id)
    })),
    construction:getConstructionData(sel),
    recruitment:getRegionRecruitmentQueue(sel)
  }:null;
  const payload={
    type:'control-state',
    playerId:me,
    playerName:nationName(me),
    autoAdvanceEnabled,
    moneyBalance:treasury.total(me),
    heldCount:regionIdsByOwner.get(me).size,
    totalRegions:ids.length,
    military:{
      totalUnits:[...troopsByRegion.entries()].reduce((total,[regionId,troops])=>{
        if(owner[regionId]!==me)return total;
        return total+troops.reduce((sum,troop)=>sum+getTroopCount(troop),0);
      },0)+aircraft.filter(unit=>unit.ownerId===me).length+ships.filter(unit=>unit.ownerId===me).length,
      selectedUnits:[...selectedTroopIds].reduce((total,troopId)=>{
        const located=findTroopRegion(troopId);
        if(!located||owner[located.regionId]!==me)return total;
        return total+getTroopCount(located.troop);
      },0)+getSelectedSupportUnits().length
    },
    decisions:getNationDecisions(me),
    warJustifications:[...warGoalJustifications.entries()].map(([nationId,justification])=>({
      nationId,
      nationName:nationName(nationId),
      elapsedDays:justification.elapsedDays,
      remainingDays:justification.remainingDays,
      totalDays:justification.totalDays,
      complete:justification.complete
    })),
    selected
  };
  if(typeof postFrameState==='function')postFrameState(controlPanel,payload);
  else controlPanel.contentWindow.postMessage(payload,'*');
}
controlPanel.addEventListener('load',postControlState);
window.addEventListener('message',event=>{
  if(event.source===controlPanel.contentWindow&&event.data&&event.data.type==='management-panel-open'){
    openManagementPanel(event.data.tab);
    return;
  }
  if(event.source===troopInterfaceFrame.contentWindow&&event.data&&event.data.type==='troop-interface-action'){
    const {action,regionId,unitId}=event.data;
    if(regionId!==activeTroopRegion||!regions.has(regionId)||owner[regionId]!==me){
      console.error('Troop interface requested an action for a state the player does not control.');
      return;
    }
    const troops=troopsByRegion.get(regionId);
    if(action==='divide-unit'){
      const troop=troops.find(unit=>unit.id===unitId);
      if(!troop||troop.movement||(troop.count||1)<2){
        console.error('Troop interface requested a division that cannot be performed.');
        return;
      }
      const count=troop.count||1;
      const definition=GROUND_UNITS[troop.type];
      if(!definition)return;
      const healthPerUnit=Math.max(0,getTroopHealth(troop)/count);
      const remainingCount=count-1;
      troop.count=count-1;
      troop.health=remainingCount*healthPerUnit;
      troop.maxHealth=definition.maxHealth*remainingCount;
      const divided=createTroop(troop.type,1);
      divided.health=healthPerUnit;
      divided.maxHealth=definition.maxHealth;
      if(troop.missileCooldown>0)divided.missileCooldown=troop.missileCooldown;
      troops.push(divided);
      if(typeof registerTroopRegion==='function')registerTroopRegion(divided,regionId);
      if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
      if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='divide-half'){
      const troop=troops.find(unit=>unit.id===unitId);
      if(!troop||!splitTroop(regionId,troop,Math.floor(getTroopCount(troop)/2))){
        console.error('Troop interface requested a split that cannot be performed.');
        return;
      }
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='merge-all-units'){
      if(autoAdvanceEnabled){
        console.error('Troops cannot merge while Auto Advance is active.');
        return;
      }
      const groups=getMergeGroups(troops.map(troop=>({regionId,troops,troop})));
      if(groups.length){
        mergeTroopGroups(groups);
        render({regionIds:[],updateBorders:false,updateLabels:false});
      }
      return;
    }
    if(action==='select-type'){
      const type=typeof event.data.unitType==='string'?event.data.unitType:null;
      const ofType=troops.filter(unit=>unit.type===type);
      if(!ofType.length)return;
      const allSelected=ofType.every(unit=>selectedTroopIds.has(unit.id));
      ofType.forEach(unit=>allSelected?selectedTroopIds.delete(unit.id):selectedTroopIds.add(unit.id));
      if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='disband-selected'){
      const targets=troops.filter(unit=>selectedTroopIds.has(unit.id));
      targets.forEach(unit=>disbandTroop(regionId,unit));
      if(!troops.length)closeTroopInterface();
      if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
      if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='select-all-units'){
      selectAllPlayerTroops();
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='clear-selected-units'){
      clearSelectedUnits();
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='select-unit'){
      const troop=troops.find(unit=>unit.id===unitId);
      if(!troop){
        console.error('Troop interface requested an unavailable unit.');
        return;
      }
      selectedTroopIds.has(unitId)?selectedTroopIds.delete(unitId):selectedTroopIds.add(unitId);
      if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      render({regionIds:[],updateBorders:false,updateLabels:false});
      return;
    }
    if(action==='set-frontline'){
      const enemyId=typeof event.data.enemyId==='string'?event.data.enemyId:null;
      const selected=getSelectedPlayerTroops();
      const sourceEntries=selected.length
        ?selected
        :troopsByRegion.get(regionId).map(troop=>({
          regionId,
          troops:troopsByRegion.get(regionId),
          troop
        }));
      if(assignPlayerFrontline(enemyId,sourceEntries)){
        render({regionIds:[],updateBorders:false,updateLabels:false});
      }
      return;
    }
    if(action==='auto-advance'){
      if(!frontlineEnabledEnemyId){
        console.error('Auto Advance requires a frontline.');
        return;
      }
      autoAdvanceEnabled=true;
      let started=0;
      frontlineAssignments.forEach((enemyId,troopId)=>{
        if(enemyId!==frontlineEnabledEnemyId)return;
        const located=findTroopRegion(troopId);
        if(!located||located.regionId===undefined)return;
        if(startTroopAdvanceAgainst(located.troop,located.regionId,enemyId))started++;
      });
      render({regionIds:[],updateBorders:false,updateLabels:false});
      if(started===0)console.error('No frontline troops can advance against adjacent enemy states.');
      return;
    }
    const troop=troops.find(unit=>unit.id===unitId);
    if(!troop){
      console.error('Troop interface requested an action for a unit not stationed in this state.');
      return;
    }
    if(action==='disband-unit'){
      disbandTroop(regionId,troop);
      if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
      if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      if(!troops.length)closeTroopInterface();
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='cancel-troop-movement'){
      if(!cancelTroopMovement(troop)){
        console.error('Troop interface requested cancellation for a troop that is not moving.');
        return;
      }
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='merge-units'){
      if(autoAdvanceEnabled){
        console.error('Troops cannot merge while Auto Advance is active.');
        return;
      }
      const sameType=troops.filter(unit=>unit.type===troop.type&&!unit.movement);
      if(troop.movement||sameType.length<2){
        console.error('Troop interface requested a merge without another matching unit.');
        return;
      }
      troop.count=sameType.reduce((total,unit)=>total+(unit.count||1),0);
      troop.health=sameType.reduce((total,unit)=>total+getTroopHealth(unit),0);
      troop.maxHealth=sameType.reduce((total,unit)=>total+getTroopMaxHealth(unit),0);
      preserveMergedMissileCooldown(troop,sameType);
      const mergedUnits=new Set(sameType.filter(unit=>unit!==troop));
      for(let index=troops.length-1;index>=0;index--){
        if(mergedUnits.has(troops[index])){
          if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troops[index]);
          troops.splice(index,1);
        }
      }
      if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
      if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else if(action==='begin-troop-move'){
      if(troop.movement){
        console.error('Troop interface requested a move while the troop is already marching.');
        return;
      }
      if(getOwnedMoveTargets(regionId).length===0&&getWarMoveTargets(regionId).length===0){
        console.error('Troop interface requested a move with no reachable owned state.');
        return;
      }
      troopMoveSelection=null;
      select(regionId);
      troopMoveSelection={unitId:troop.id,fromRegionId:regionId};
      closeTroopInterface();
      render({regionIds:[],updateBorders:false,updateLabels:false});
    }else{
      console.error(`Troop interface requested unknown action "${action}".`);
    }
    return;
  }
  if(event.source!==controlPanel.contentWindow||!event.data)return;
  if(event.data.type==='control-ready'){
    postControlState();
    return;
  }
  if(event.data.type!=='control-action')return;
  const {action,id}=event.data;
  if(action==='select'){
    if(typeof id!=='string'||!regions.has(id)){
      console.error('Control panel requested an unknown region.');
      return;
    }
    select(id);
  }else if(action==='select-all-units'){
    selectAllPlayerTroops();
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='merge-selected-units'){
    if(autoAdvanceEnabled){
      console.error('Troops cannot merge while Auto Advance is active.');
      return;
    }
    const selected=[...selectedTroopIds].map(troopId=>findTroopRegion(troopId)).filter(Boolean);
    let merged=0;
    const groups=new Map();
    selected.forEach(entry=>{
      if(!groups.has(entry.troop.type))groups.set(entry.troop.type,[]);
      groups.get(entry.troop.type).push(entry);
    });
    groups.forEach(entries=>{
      if(entries.length<2)return;
      const primary=entries[0];
      const totalCount=entries.reduce((sum,entry)=>sum+getTroopCount(entry.troop),0);
      const totalHealth=entries.reduce((sum,entry)=>sum+getTroopHealth(entry.troop),0);
      const definition=GROUND_UNITS[primary.troop.type];
      if(!definition)return;
      preserveMergedMissileCooldown(primary.troop,entries.map(entry=>entry.troop));
      entries.forEach(entry=>cancelTroopMovement(entry.troop));
      if(!troopsByRegion.get(primary.regionId).includes(primary.troop)){
        troopsByRegion.get(primary.regionId).push(primary.troop);
      }
      primary.troop.count=totalCount;
      primary.troop.health=totalHealth;
      primary.troop.maxHealth=definition.maxHealth*totalCount;
      entries.slice(1).forEach(entry=>{
        const index=entry.troops.indexOf(entry.troop);
        if(index>=0)entry.troops.splice(index,1);
        if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(entry.troop);
        selectedTroopIds.delete(entry.troop.id);
      });
      merged++;
    });
    if(!merged)console.error('No selected matching troops could be merged.');
    if(merged&&typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='move-selected-units'){
    if(selectedTroopIds.size===0){
      console.error('Move selected units requires at least one selected unit.');
      return;
    }
    const firstId=[...selectedTroopIds].map(troopId=>findTroopRegion(troopId)).find(Boolean);
    if(!firstId){
      console.error('Selected units are no longer available.');
      return;
    }
    troopMoveSelection=null;
    select(firstId.regionId);
    troopMoveSelection={unitId:firstId.troop.id,fromRegionId:firstId.regionId,selectedIds:[...selectedTroopIds]};
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='select-city'){
    const city=cityById.get(event.data.cityId);
    if(!sel||owner[sel]!==me||!city||city.regionId!==sel){
      console.error('Control panel requested an invalid city selection.');
      return;
    }
    select(sel,city.id);
  }else if(action==='start-construction'){
    startConstruction(sel,event.data.buildingId,event.data.cityId||null);
  }else if(action==='offer-alliance'||action==='end-alliance'){
    if(!sel||owner[sel]===me||typeof id!=='string'||owner[sel]!==id){
      console.error('Control panel requested an invalid alliance action.');
      return;
    }
    const result=action==='offer-alliance'?offerAlliance(me,id):endAlliance(me,id);
    showBattleMessage(sel,result.message);
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='cancel-war-goal'){
    if(!sel||owner[sel]===me||typeof id!=='string'||owner[sel]!==id||isAtWarWith(id)){
      console.error('Control panel requested an invalid war-goal cancellation.');
      return;
    }
    justifiedWarGoals.delete(id);
    warGoalJustifications.delete(id);
    showBattleMessage(sel,`War goal against ${nationName(id)} cancelled.`);
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='justify-war-goal'){
    if(!sel||owner[sel]===me||typeof id!=='string'||owner[sel]!==id
      ||areAllied(me,id)||isAtWarWith(id)||!Array.isArray(event.data.regionIds)){
      console.error('Control panel requested an invalid war-goal justification.');
      return;
    }
    const regionIds=new Set(event.data.regionIds.filter(regionId=>owner[regionId]===id));
    if(!regionIds.size){
      console.error('Control panel requested an empty war goal.');
      return;
    }
    justifiedWarGoals.set(id,{
      regionIds,
      annexFully:Boolean(event.data.annexFully)
    });
    warGoalJustifications.set(id,{
      regionIds,
      annexFully:Boolean(event.data.annexFully),
      totalDays:90,
      elapsedDays:0,
      remainingDays:90,
      complete:false
    });
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='declare-war'){
    if(!sel||owner[sel]===me||typeof id!=='string'||owner[sel]!==id
      ||!justifiedWarGoals.has(id)
      ||!warGoalJustifications.get(id)?.complete){
      console.error('Control panel requested an invalid war declaration.');
      return;
    }
    const result=startWorldWar(me,id,justifiedWarGoals.get(id));
    if(!result.success){
      showBattleMessage(sel,result.message);
      return;
    }
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='recruit-aircraft'||action==='recruit-ship'){
    const category=action==='recruit-aircraft'?'aircraft':'ship';
    const result=id===sel
      ?recruitSupportUnit(id,event.data.unitId,category,event.data.cityId)
      :{success:false,message:'Select the state where the unit will be recruited.'};
    if(result.success)render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({
      type:category==='aircraft'?'aircraft-recruitment-result':'naval-recruitment-result',
      ...result
    },'*');
  }else if(action==='recruit-unit'){
    const unit=GROUND_UNITS[event.data.unitId];
    if(!sel||id!==sel||owner[sel]!==me||!unit){
      console.error('Control panel requested an invalid troop recruitment.');
      return;
    }
    if(!Number.isFinite(unit.money)||unit.money<0){
      console.error(`Troop "${event.data.unitId}" has an invalid recruitment cost.`);
      return;
    }
    const recruitmentCost=event.data.unitId==='infantry'
      ?getInfantryRecruitmentCost(sel,unit.money):getPurchaseCost(unit.money);
    if(treasury.total(me)<recruitmentCost){
      controlPanel.contentWindow.postMessage({
        type:'recruitment-result',
        success:false,
        reason:'insufficient-funds',
        cost:recruitmentCost,
        balance:treasury.total(me),
        unitId:event.data.unitId
      },'*');
      return;
    }
    const manpowerCost=Math.max(0,Math.floor(unit.manpower||0));
    if(getAvailableManpower()<manpowerCost){
      controlPanel.contentWindow.postMessage({
        type:'recruitment-result',
        success:false,
        reason:'insufficient-manpower',
        cost:recruitmentCost,
        balance:treasury.total(me),
        manpower: getAvailableManpower(),
        manpowerCost,
        unitId:event.data.unitId
      },'*');
      return;
    }
    if(!treasury.spend(me,recruitmentCost)){
      controlPanel.contentWindow.postMessage({
        type:'recruitment-result',
        success:false,
        reason:'insufficient-funds',
        cost:recruitmentCost,
        balance:treasury.total(me),
        unitId:event.data.unitId
      },'*');
      return;
    }
    const project=startTroopRecruitment(sel,event.data.unitId,recruitmentCost);
    if(!project)throw new Error(`Failed to queue ${unit.name} after payment.`);
    render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({
      type:'recruitment-result',
      success:true,
      cost:recruitmentCost,
      balance:treasury.total(me),
      unitId:event.data.unitId,
      remainingDays:project.remainingDays,
      queuePosition:project.queuePosition
    },'*');
  }else if(action==='cancel-recruitment'){
    if(!sel||id!==sel||owner[sel]!==me){
      console.error('Control panel requested an invalid recruitment cancellation.');
      return;
    }
    const result=cancelTroopRecruitment(sel,Number(event.data.projectId));
    render({regionIds:[],updateBorders:false,updateLabels:false});
    controlPanel.contentWindow.postMessage({type:'recruitment-cancel-result',...result},'*');
  }else if(action==='begin-troop-move'){
    const troop=sel&&troopsByRegion.get(sel).find(unit=>unit.id===event.data.unitId);
    if(!sel||id!==sel||owner[sel]!==me||!troop){
      console.error('Control panel requested an invalid troop move.');
      return;
    }
    if(troop.movement){
      console.error('Control panel requested a move while the troop is already marching.');
      return;
    }
    troopMoveSelection={unitId:troop.id,fromRegionId:sel};
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='cancel-troop-move'){
    if(!troopMoveSelection||id!==troopMoveSelection.fromRegionId||event.data.unitId!==troopMoveSelection.unitId){
      console.error('Control panel requested an invalid troop-move cancellation.');
      return;
    }
    troopMoveSelection=null;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='cancel-troop-movement'){
    const troop=sel&&troopsByRegion.get(sel).find(unit=>unit.id===event.data.unitId);
    if(!troop||!cancelTroopMovement(troop)){
      console.error('Control panel requested an invalid troop-movement cancellation.');
      return;
    }
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }else if(action==='form-nation'){
    const key=event.data.key;
    if(typeof key!=='string'||!Object.hasOwn(FORMABLE_NATIONS,key)||!canFormNation(key,me)){
      console.error('Control panel requested an invalid nation formation.');
      return;
    }
    const formingRegions=[...regionIdsByOwner.get(me)];
    setNationFormed(key,me);
    refreshNationLabels();
    updateNationFlag();
    render({regionIds:formingRegions});
  }else{
    console.error(`Unknown control panel action "${action}".`);
  }
});
