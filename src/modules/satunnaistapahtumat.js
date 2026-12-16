// Previous choices are retained for effects already active in older saves.
const LEGACY_RANDOM_EVENTS=[
  {id:'factory',title:'Factory accident',description:'An industrial accident has exposed safety problems.',
    options:[
      {name:'Quick repairs',description:'+10% construction speed, -10% income for 90 days.',days:90,effects:{construction:1.10,income:0.90}},
      {name:'Upgrade safety',description:'+8% income for 180 days.',days:180,effects:{income:1.08}}
    ]},
  {id:'exercise',title:'Military exercise',description:'The armed forces propose a national training exercise.',
    options:[
      {name:'Basic training',description:'+10% ground defence, +10% troop upkeep for 90 days.',days:90,effects:{defence:1.10,upkeep:1.10}},
      {name:'Full-scale exercise',description:'+10% ground attack and defence for 90 days.',days:90,effects:{attack:1.10,defence:1.10}}
    ]},
  {id:'workers',title:'Skilled workers',description:'Experienced workers are available for national projects.',
    options:[
      {name:'Hire workers',description:'+20% construction speed, -5% income for 120 days.',days:120,effects:{construction:1.20,income:0.95}},
      {name:'Fund training',description:'+15% construction speed for 240 days.',days:240,effects:{construction:1.15}}
    ]},
  {id:'economy',title:'Economic opportunity',description:'Businesses are seeking support to expand.',
    options:[
      {name:'Support businesses',description:'+10% income, -10% manpower capacity for 90 days.',days:90,effects:{income:1.10,manpower:0.90}},
      {name:'Invest in industry',description:'+12% income for 180 days.',days:180,effects:{income:1.12}}
    ]},
  {id:'border',title:'Border tensions',description:'A border dispute has raised concerns about security.',
    options:[
      {name:'Reinforce the border',description:'+15% ground defence for 90 days; ground movement orders issued during this period are 15% slower.',days:90,effects:{defence:1.15,movement:0.85}},
      {name:'Modernize defences',description:'+12% ground defence for 180 days.',days:180,effects:{defence:1.12}}
    ]},
  {id:'medical',title:'Medical breakthrough',description:'A new treatment could improve public health.',
    options:[
      {name:'Buy supplies',description:'Reduce expected city deaths by 10 percentage points for 120 days.',days:120,effects:{health:1.10}},
      {name:'Fund hospitals',description:'Reduce expected city deaths by 20 percentage points and increase manpower capacity by 5% for 180 days.',days:180,effects:{health:1.20,manpower:1.05}}
    ]}
];
const RANDOM_EVENTS=[
  {id:'factory',title:'Factory accident',description:'An industrial accident has exposed safety problems.',
    options:[
      {name:'Repair the factory',description:'+15% construction speed for 120 days.',days:120,effects:{construction:1.15}},
      {name:'Modernize production',description:'+40% construction speed, -5% income for 180 days.',days:180,effects:{construction:1.40,income:0.95}}
    ]},
  {id:'exercise',title:'Military exercise',description:'The armed forces propose a national training exercise.',
    options:[
      {name:'Basic training',description:'+10% ground defence for 120 days.',days:120,effects:{defence:1.10}},
      {name:'Full-scale exercise',description:'+25% ground attack and +15% ground defence, +8% troop upkeep for 180 days.',days:180,effects:{attack:1.25,defence:1.15,upkeep:1.08}}
    ]},
  {id:'workers',title:'Skilled workers',description:'Experienced workers are available for national projects.',
    options:[
      {name:'Fund training',description:'+12% construction speed for 180 days.',days:180,effects:{construction:1.12}},
      {name:'National workforce program',description:'+35% construction speed, -5% income for 240 days.',days:240,effects:{construction:1.35,income:0.95}}
    ]},
  {id:'economy',title:'Economic opportunity',description:'Businesses are seeking support to expand.',
    options:[
      {name:'Support businesses',description:'+10% income for 120 days.',days:120,effects:{income:1.10}},
      {name:'Invest in industry',description:'+25% income, -5% manpower capacity for 180 days.',days:180,effects:{income:1.25,manpower:0.95}}
    ]},
  {id:'border',title:'Border tensions',description:'A border dispute has raised concerns about security.',
    options:[
      {name:'Reinforce the border',description:'+10% ground defence for 120 days.',days:120,effects:{defence:1.10}},
      {name:'Modernize defences',description:'+30% ground defence for 180 days; ground movement orders issued during this period are 5% slower.',days:180,effects:{defence:1.30,movement:0.95}}
    ]},
  {id:'medical',title:'Medical breakthrough',description:'A new treatment could improve public health.',
    options:[
      {name:'Buy supplies',description:'Reduce expected city deaths by 10 percentage points for 120 days.',days:120,effects:{health:1.10}},
      {name:'Fund hospitals',description:'Reduce expected city deaths by 25 percentage points and gain 8% manpower capacity, with -5% income for 180 days.',days:180,effects:{health:1.25,manpower:1.08,income:0.95}}
    ]},
  {id:'logistics',title:'Logistics reform',description:'Military planners have proposed faster supply routes.',
    options:[
      {name:'Improve transport',description:'Ground movement orders issued over the next 120 days are 10% faster.',days:120,effects:{movement:1.10}},
      {name:'Overhaul logistics',description:'Ground movement orders issued over the next 180 days are 30% faster; troop upkeep increases by 8%.',days:180,effects:{movement:1.30,upkeep:1.08}}
    ]},
  {id:'reserves',title:'Reserve recruitment',description:'A recruitment drive could expand the available reserves.',
    options:[
      {name:'Local recruitment',description:'+10% manpower capacity for 120 days.',days:120,effects:{manpower:1.10}},
      {name:'National recruitment',description:'+30% manpower capacity, -5% income for 180 days.',days:180,effects:{manpower:1.30,income:0.95}}
    ]},
  {id:'energy',title:'Energy investment',description:'New power projects could strengthen the economy.',
    options:[
      {name:'Upgrade the grid',description:'+8% income for 150 days.',days:150,effects:{income:1.08}},
      {name:'Build a national grid',description:'+25% income, -5% construction speed for 180 days.',days:180,effects:{income:1.25,construction:0.95}}
    ]},
  {id:'equipment',title:'Equipment innovation',description:'A local manufacturer has developed improved military equipment.',
    options:[
      {name:'Limited production',description:'+10% ground attack for 120 days.',days:120,effects:{attack:1.10}},
      {name:'Equip the army',description:'+30% ground attack, +8% troop upkeep for 180 days.',days:180,effects:{attack:1.30,upkeep:1.08}}
    ]}
];
const randomEventById=new Map(RANDOM_EVENTS.map(event=>[event.id,event]));
const legacyRandomEventById=new Map(LEGACY_RANDOM_EVENTS.map(event=>[event.id,event]));
const eventButton=$('event-open'),eventOverlay=$('event-overlay');
let randomEventState,eventNoticeTimer=null;

function randomEventDelay(){
  const timestamp=GameTime.state.timestamp,day=86400000;
  const afterMonths=months=>{
    const date=new Date(timestamp),originalDay=date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth()+months);
    const lastDay=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
    date.setUTCDate(Math.min(originalDay,lastDay));
    return Math.round((date.getTime()-timestamp)/day);
  };
  const candidates=[],first=afterMonths(6),last=afterMonths(12);
  for(let days=first;days<=last;days++){
    if(new Date(timestamp+days*day).getUTCDate()!==1)candidates.push(days);
  }
  return candidates[Math.floor(Math.random()*candidates.length)];
}
function hideEventNotification(){
  if(eventNoticeTimer!==null)clearTimeout(eventNoticeTimer);
  eventNoticeTimer=null;
  $('event-notification').hidden=true;
}
function notifyRandomEvent(){
  hideEventNotification();
  if(!window.WarfrontSettings.notificationsEnabled())return;
  void $('event-notification').offsetWidth;
  $('event-notification').hidden=false;
  eventNoticeTimer=setTimeout(hideEventNotification,5000);
}
function resetRandomEvents(){
  randomEventState={version:2,daysUntil:randomEventDelay(),pending:null,active:[],lastEvent:null};
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  hideEventNotification();
  eventOverlay.hidden=true;
  renderRandomEvents();
}
function randomEventOption(active){
  const definitions=active.legacy?legacyRandomEventById:randomEventById;
  return definitions.get(active.id).options[active.option];
}
function getEventModifier(nationId,key){
  const state=nationId===me?randomEventState:window.LAN_PROFILES?.[nationId]?.randomEvents;
  if(!state)return 1;
  return state.active.reduce((value,active)=>{
    const option=randomEventOption(active);
    return value*(option.effects[key]??1);
  },1);
}
function validateRandomEvents(state){
  const legacy=state&&state.version===undefined;
  if(!state||(!legacy&&state.version!==2)
    ||!Number.isSafeInteger(state.daysUntil)||state.daysUntil<0||state.daysUntil>366
    ||!(state.lastEvent===null||randomEventById.has(state.lastEvent))
    ||!Array.isArray(state.active)||state.active.length>10
    ||state.active.some(active=>{
      const event=active&&(legacy||active.legacy?legacyRandomEventById:randomEventById).get(active.id);
      return !event||!Number.isInteger(active.option)||!event.options[active.option]
        ||(active.legacy!==undefined&&typeof active.legacy!=='boolean')
        ||!Number.isSafeInteger(active.daysLeft)||active.daysLeft<1
        ||active.daysLeft>event.options[active.option].days;
    }))throw new Error('Invalid saved event state.');
  if(state.pending!==null){
    const event=state.pending&&randomEventById.get(state.pending.id);
    if(!event||state.daysUntil!==0||!Array.isArray(state.pending.costs)
      ||state.pending.costs.length!==(legacy?2:3)
      ||state.pending.costs.some((cost,index)=>!Number.isSafeInteger(cost)||cost<(index===2?0:1))
      ||state.pending.costs[1]<=state.pending.costs[0]){
      throw new Error('Invalid saved event decision.');
    }
    if(!legacy)roundedEventPrices(state.pending.costs[0],state.pending.costs[1]);
  }
}
function getRandomEventSave(){
  return JSON.parse(JSON.stringify(randomEventState));
}
function restoreRandomEvents(state){
  if(state===undefined){resetRandomEvents();return;}
  validateRandomEvents(state);
  randomEventState=JSON.parse(JSON.stringify(state));
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  if(state.version===undefined){
    randomEventState.version=2;
    randomEventState.active.forEach(active=>{active.legacy=true;});
    if(randomEventState.pending)randomEventState.pending.costs=eventCosts();
  }else if(randomEventState.pending){
    const costs=randomEventState.pending.costs;
    [costs[0],costs[1]]=roundedEventPrices(costs[0],costs[1]);
  }
  hideEventNotification();
  eventOverlay.hidden=true;
  renderRandomEvents();
}
function roundedEventPrices(basic,premium){
  const step=50000;
  const round=value=>Math.round(value/step)*step;
  const roundedBasic=Math.max(step,round(basic));
  const roundedPremium=Math.max(round(premium),roundedBasic+step);
  if(![roundedBasic,roundedPremium].every(Number.isSafeInteger))throw new Error('Event cost exceeds the safe integer limit.');
  return [roundedBasic,roundedPremium];
}
function eventCosts(nationId=me){
  const income=calculateMonthlyEconomy(nationId).income;
  const [basic,premium]=roundedEventPrices(Math.max(250000,income*2),Math.max(750000,income*5));
  // Keep the third cost for version-2 save compatibility; skipping is free.
  return [basic,premium,0];
}
function processRandomEvents(){
  if(isMapPreview)return;
  if(window.LAN_MODE){
    for(const [nationId,profile] of Object.entries(window.LAN_PROFILES)){
      if(nationId===me||!profile.randomEvents)continue;
      const state=profile.randomEvents;
      const previousEffects=state.active.length;
      state.active.forEach(effect=>effect.daysLeft--);
      state.active=state.active.filter(effect=>effect.daysLeft>0);
      if(state.active.length!==previousEffects)invalidateEconomyCache(nationId);
      if(!state.pending){
        if(state.daysUntil>0)state.daysUntil--;
        if(state.daysUntil===0){
          const choices=RANDOM_EVENTS.filter(event=>event.id!==state.lastEvent);
          const event=choices[Math.floor(Math.random()*choices.length)];
          state.pending={id:event.id,costs:eventCosts(nationId)};
        }
      }
    }
  }
  const previousEffects=randomEventState.active.length;
  randomEventState.active.forEach(effect=>effect.daysLeft--);
  randomEventState.active=randomEventState.active.filter(effect=>effect.daysLeft>0);
  if(randomEventState.active.length!==previousEffects){
    if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
    postControlState();
    postLawsState();
    refreshManagementPanel();
  }
  if(!randomEventState.pending){
    if(randomEventState.daysUntil>0)randomEventState.daysUntil--;
    if(randomEventState.daysUntil===0){
      const costs=eventCosts();
      const choices=RANDOM_EVENTS.filter(event=>event.id!==randomEventState.lastEvent);
      const event=choices[Math.floor(Math.random()*choices.length)];
      randomEventState.pending={id:event.id,costs};
      notifyRandomEvent();
    }
  }
  renderRandomEvents();
}
function chooseRandomEvent(index){
  const pending=randomEventState.pending;
  if(!pending||!Number.isInteger(index)||!randomEventById.get(pending.id).options[index]){
    throw new Error('Invalid event choice.');
  }
  const cost=pending.costs[index];
  if(!treasury.spend(me,cost)){
    renderRandomEvents();
    $('event-status').textContent='Not enough money for this option.';
    return;
  }
  const event=randomEventById.get(pending.id),option=event.options[index];
  randomEventState.active.push({id:event.id,option:index,daysLeft:option.days});
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  finishRandomEvent(event.id);
}
function skipRandomEvent(){
  const pending=randomEventState.pending;
  if(!pending)throw new Error('No event is available to skip.');
  finishRandomEvent(pending.id);
}
function finishRandomEvent(eventId){
  randomEventState.lastEvent=eventId;
  randomEventState.pending=null;
  randomEventState.daysUntil=randomEventDelay();
  eventOverlay.hidden=true;
  hideEventNotification();
  renderRandomEvents();
  postTimeState();
  postControlState();
  postLawsState();
  refreshManagementPanel();
  $('event-current').focus();
}
function renderRandomEvents(){
  const pending=randomEventState.pending;
  const title=pending?randomEventById.get(pending.id).title:null;
  $('event-countdown').textContent=pending?'Awaiting a decision':`${randomEventState.daysUntil} days`;
  $('event-current-summary').textContent=title||(randomEventState.active.length?'':'No active event.');
  const currentEffects=$('event-current-effects');
  currentEffects.replaceChildren();
  randomEventState.active.forEach(active=>{
    const item=document.createElement('li');
    item.textContent=`${randomEventById.get(active.id).title} · ${active.daysLeft} days left`;
    currentEffects.appendChild(item);
  });
  eventButton.hidden=!pending;
  eventButton.textContent='Review decision';
  if(eventOverlay.hidden)return;
  $('event-title').textContent=title||'National events';
  $('event-description').textContent=pending?randomEventById.get(pending.id).description:'No decision is waiting.';
  $('event-status').textContent=pending&&treasury.total(me)<Math.min(...pending.costs.slice(0,2))
    ?'Not enough money for either option. Skip for free or return when funds are available.':'';
  const options=$('event-options');
  const focused=document.activeElement?.dataset.eventOption;
  options.replaceChildren();
  if(pending){
    randomEventById.get(pending.id).options.forEach((option,index)=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.eventOption=String(index);
      button.disabled=treasury.total(me)<pending.costs[index];
      const heading=document.createElement('strong'),description=document.createElement('span');
      const effectLabel=document.createElement('span'),costLabel=document.createElement('span'),cost=document.createElement('span');
      heading.textContent=option.name;
      effectLabel.className=costLabel.className='event-option-label';
      effectLabel.textContent='Effects';
      description.textContent=option.description;
      costLabel.textContent='Cost';
      cost.className='event-option-cost';
      cost.textContent=`€${new Intl.NumberFormat('en-US').format(pending.costs[index])}`;
      button.append(heading,effectLabel,description,costLabel,cost);
      options.appendChild(button);
      if(focused===String(index)&&!button.disabled)button.focus();
    });
  }
  const skip=$('event-skip');
  skip.hidden=!pending;
  if(pending){
    skip.textContent='Skip event · Free';
    skip.disabled=false;
  }
}
eventButton.addEventListener('click',()=>{
  eventOverlay.hidden=false;
  $('event-status').textContent='';
  renderRandomEvents();
  $('event-close').focus();
});
function closeRandomEventDialog(){
  eventOverlay.hidden=true;
  (eventButton.hidden?$('event-current'):eventButton).focus();
}
$('event-close').addEventListener('click',closeRandomEventDialog);
$('event-skip').addEventListener('click',skipRandomEvent);
eventOverlay.addEventListener('click',event=>{
  const button=event.target.closest('button[data-event-option]');
  if(button)chooseRandomEvent(Number(button.dataset.eventOption));
  else if(event.target===eventOverlay)closeRandomEventDialog();
});
document.addEventListener('keydown',event=>{
  if(event.key==='Tab'&&!eventOverlay.hidden){
    const buttons=[...eventOverlay.querySelectorAll('button:not(:disabled):not([hidden])')];
    const first=buttons[0],last=buttons[buttons.length-1];
    if(event.shiftKey&&document.activeElement===first){
      event.preventDefault();
      last.focus();
    }else if(!event.shiftKey&&document.activeElement===last){
      event.preventDefault();
      first.focus();
    }
  }
  if(event.key==='Escape'&&!eventOverlay.hidden){
    event.preventDefault();
    event.stopImmediatePropagation();
    closeRandomEventDialog();
  }
},true);
resetRandomEvents();
