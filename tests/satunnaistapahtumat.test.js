const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'satunnaistapahtumat.js'), 'utf8');

function createEventsContext() {
  const timers=new Map();
  let nextTimer=0;
  const context = vm.createContext({console,timers,
    setTimeout:(callback,delay)=>{const id=++nextTimer;timers.set(id,{callback,delay});return id;},
    clearTimeout:id=>timers.delete(id)});
  vm.runInContext(`
    const elements=new Map();
    const document={
      activeElement:null,
      createElement:()=>({dataset:{},children:[],append(...children){this.children.push(...children);},
        focus(){document.activeElement=this;}}),
      querySelector:()=>null,
      addEventListener:()=>{}
    };
    function $(id){
      if(!elements.has(id))elements.set(id,{
        hidden:id==='event-overlay',dataset:{},children:[],
        addEventListener(){},replaceChildren(){this.children=[];},
        appendChild(child){this.children.push(child);},focus(){document.activeElement=this;}
      });
      return elements.get(id);
    }
    let cash=1000000,income=100;
    const me='player',isMapPreview=false;
    const GameTime={state:{timestamp:Date.UTC(2024,0,15)}};
    const treasury={total:()=>cash,spend:(_,cost)=>{if(cash<cost)return false;cash-=cost;return true;}};
    const calculateMonthlyEconomy=()=>({income});
    const window={WarfrontSettings:{notificationsEnabled:()=>true}};
    function postTimeState(){} function postControlState(){} function postLawsState(){}
    function refreshManagementPanel(){}
    Math.random=()=>0;
    ${source}
  `, context);
  return context;
}

test('events arrive without forcing a popup or requiring funds, and do not immediately repeat', () => {
  const ctx = createEventsContext();
  vm.runInContext("restoreRandomEvents({version:2,daysUntil:1,pending:null,active:[],lastEvent:null});cash=0;processRandomEvents()", ctx);
  assert.equal(vm.runInContext('randomEventState.daysUntil', ctx), 0);
  assert.equal(vm.runInContext('randomEventState.pending.id', ctx), 'factory');
  assert.equal(vm.runInContext('eventOverlay.hidden', ctx), true);
  assert.equal(vm.runInContext("$('event-notification').hidden", ctx), false);
  assert.equal(vm.runInContext('[...timers.values()][0].delay',ctx),5000);
  vm.runInContext('[...timers.values()][0].callback()',ctx);
  assert.equal(vm.runInContext("$('event-notification').hidden",ctx),true);
  assert.equal(vm.runInContext("$('event-open').hidden", ctx), false);
  assert.deepEqual(Array.from(vm.runInContext('randomEventState.pending.costs', ctx)), [250000, 750000, 0]);
  vm.runInContext('cash=1000000', ctx);
  vm.runInContext('chooseRandomEvent(0)', ctx);
  assert.equal(vm.runInContext('cash', ctx), 750000);
  assert.equal(vm.runInContext("getEventModifier('player','construction')", ctx), 1.15);
  assert.equal(vm.runInContext("getEventModifier('enemy','construction')", ctx), 1);
  assert.equal(vm.runInContext("$('event-open').hidden",ctx),true);
  assert.equal(vm.runInContext("$('event-current-effects').children.length",ctx),1);
  assert.equal(vm.runInContext("$('event-current-summary').textContent",ctx),'');
  vm.runInContext('randomEventState.daysUntil=1;processRandomEvents()', ctx);
  assert.equal(vm.runInContext('randomEventState.pending.id', ctx), 'exercise');
});

test('a repeated event notification restarts its five-second timer',()=>{
  const ctx=createEventsContext();
  vm.runInContext('notifyRandomEvent(); notifyRandomEvent()',ctx);
  assert.equal(vm.runInContext('timers.size',ctx),1);
  assert.equal(vm.runInContext('[...timers.values()][0].delay',ctx),5000);
  assert.equal(vm.runInContext("$('event-notification').hidden",ctx),false);
  vm.runInContext('[...timers.values()][0].callback()',ctx);
  assert.equal(vm.runInContext("$('event-notification').hidden",ctx),true);
});

test('disabled pop-up notifications do not show event messages',()=>{
  const ctx=createEventsContext();
  vm.runInContext("window.WarfrontSettings.notificationsEnabled=()=>false; notifyRandomEvent()",ctx);
  assert.equal(vm.runInContext("$('event-notification').hidden",ctx),true);
  assert.equal(vm.runInContext('timers.size',ctx),0);
});

test('combat notifications restart their five-second timer when replaced',()=>{
  const troops=fs.readFileSync(path.join(__dirname,'..','src','modules','joukot.js'),'utf8');
  const start=troops.indexOf('function showBattleMessage(');
  const end=troops.indexOf('function captureBattledRegion(',start);
  assert.ok(start>=0&&end>start);
  const timers=new Map();
  let nextTimer=0,resetCount=0;
  const combatToast={hidden:true,textContent:'',get offsetWidth(){if(this.hidden)resetCount++;return 0;}};
  const window={WarfrontSettings:{notificationsEnabled:()=>true}};
  const ctx=vm.createContext({combatToast,timers,window,
    setTimeout:(callback,delay)=>{const id=++nextTimer;timers.set(id,{callback,delay});return id;},
    clearTimeout:id=>timers.delete(id)});
  vm.runInContext(`let combatToastTimer=null; ${troops.slice(start,end)} showBattleMessage(null,'first'); showBattleMessage(null,'second');`,ctx);
  assert.equal(resetCount,2);
  assert.equal(combatToast.hidden,false);
  assert.equal(combatToast.textContent,'second');
  assert.equal(timers.size,1);
  assert.equal([...timers.values()][0].delay,5000);
  [...timers.values()][0].callback();
  assert.equal(combatToast.hidden,true);
  window.WarfrontSettings.notificationsEnabled=()=>false;
  timers.clear();
  vm.runInContext("showBattleMessage(null,'suppressed')",ctx);
  assert.equal(combatToast.hidden,true);
  assert.equal(timers.size,0);
});

test('LAN players retain event effects and countdowns during another player’s turn', () => {
  const ctx=createEventsContext();
  vm.runInContext(`
    restoreRandomEvents({version:2,daysUntil:10,pending:null,active:[],lastEvent:null});
    window.LAN_MODE=true;
    window.LAN_PROFILES={guest:{randomEvents:{version:2,daysUntil:2,pending:null,
      active:[{id:'equipment',option:0,daysLeft:1}],lastEvent:null}}};
    globalThis.invalidateEconomyCache=()=>{};
  `,ctx);
  assert.equal(vm.runInContext("getEventModifier('guest','attack')",ctx),1.1);
  vm.runInContext('processRandomEvents()',ctx);
  assert.equal(vm.runInContext("getEventModifier('guest','attack')",ctx),1);
  assert.equal(vm.runInContext('window.LAN_PROFILES.guest.randomEvents.daysUntil',ctx),1);
  vm.runInContext('processRandomEvents()',ctx);
  assert.equal(vm.runInContext('window.LAN_PROFILES.guest.randomEvents.pending.id',ctx),'factory');
});

test('decision prices are rounded and the displayed price is charged', () => {
  const ctx=createEventsContext();
  vm.runInContext(`
    income=151410;cash=300000;
    restoreRandomEvents({version:2,daysUntil:1,pending:null,active:[],lastEvent:null});
    processRandomEvents();eventOverlay.hidden=false;renderRandomEvents();
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext('randomEventState.pending.costs',ctx)),[300000,750000,0]);
  assert.equal(vm.runInContext("$('event-options').children[0].children[4].textContent",ctx),'€300,000');
  assert.equal(vm.runInContext("$('event-options').children[1].children[4].textContent",ctx),'€750,000');
  vm.runInContext('chooseRandomEvent(0)',ctx);
  assert.equal(vm.runInContext('cash',ctx),0);
  assert.deepEqual(Array.from(vm.runInContext('roundedEventPrices(324999,775000)',ctx)),[300000,800000]);
  assert.deepEqual(Array.from(vm.runInContext('roundedEventPrices(300001,300002)',ctx)),[300000,350000]);
  assert.throws(()=>vm.runInContext('roundedEventPrices(Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)',ctx),/safe integer/);
});

test('next events are between six and twelve calendar months away and never on the first', () => {
  const ctx = createEventsContext();
  for (const [start, earliest, latest] of [
    ['2024-01-31', '2024-07-31', '2025-01-31'],
    ['2024-08-31', '2025-02-28', '2025-08-31'],
    ['2024-02-29', '2024-08-29', '2025-02-28'],
    ['2024-12-01', '2025-06-01', '2025-12-01']
  ]) {
    ctx.start=Date.parse(start+'T00:00:00Z');
    for (const sample of [0,0.2,0.5,0.9,0.999999]) {
      ctx.sample=sample;
      const target=vm.runInContext(`
        GameTime.state.timestamp=start;Math.random=()=>sample;
        start+randomEventDelay()*86400000
      `,ctx);
      assert.ok(target>=Date.parse(earliest+'T00:00:00Z'));
      assert.ok(target<=Date.parse(latest+'T00:00:00Z'));
      assert.notEqual(new Date(target).getUTCDate(),1);
    }
  }
});

test('skipping is free even in debt and for pending decisions from older saves', () => {
  const ctx=createEventsContext();
  vm.runInContext(`
    restoreRandomEvents({version:2,daysUntil:0,pending:{id:'border',costs:[250000,750000,150000]},
      active:[{id:'medical',option:0,daysLeft:42}],lastEvent:'medical'});
    cash=-100;eventOverlay.hidden=false;renderRandomEvents();
  `,ctx);
  assert.equal(vm.runInContext("$('event-skip').disabled",ctx),false);
  assert.equal(vm.runInContext("$('event-skip').textContent",ctx),'Skip event · Free');
  vm.runInContext('skipRandomEvent()',ctx);
  assert.equal(vm.runInContext('cash',ctx),-100);
  assert.equal(vm.runInContext('randomEventState.pending',ctx),null);
  assert.equal(vm.runInContext('randomEventState.active.length',ctx),1);
  assert.equal(vm.runInContext('randomEventState.lastEvent',ctx),'border');
  vm.runInContext('income=1000000',ctx);
  assert.deepEqual(Array.from(vm.runInContext('eventCosts()',ctx)),[2000000,5000000,0]);
});

test('decision buttons update as funds become available', () => {
  const ctx=createEventsContext();
  vm.runInContext(`
    restoreRandomEvents({version:2,daysUntil:0,pending:{id:'border',costs:[250000,750000,150000]},
      active:[],lastEvent:null});
    eventOverlay.hidden=false;cash=100000;renderRandomEvents();
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext("$('event-options').children.map(button=>button.disabled)",ctx)),[true,true]);
  assert.equal(vm.runInContext("$('event-skip').disabled",ctx),false);
  assert.match(vm.runInContext("$('event-status').textContent",ctx),/Skip for free/);
  vm.runInContext('cash=250000;renderRandomEvents()',ctx);
  assert.deepEqual(Array.from(vm.runInContext("$('event-options').children.map(button=>button.disabled)",ctx)),[false,true]);
  assert.equal(vm.runInContext("$('event-skip').disabled",ctx),false);
});

test('standard options provide a benefit and premium options have a stronger benefit and small drawback', () => {
  const ctx=createEventsContext();
  const events=JSON.parse(vm.runInContext('JSON.stringify(RANDOM_EVENTS)',ctx));
  const detrimental=(key,value)=>key==='upkeep'?value>1:value<1;
  for(const event of events){
    const [standard,premium]=event.options;
    const standardEffects=Object.entries(standard.effects);
    const premiumEffects=Object.entries(premium.effects);
    assert.ok(standardEffects.some(([key,value])=>!detrimental(key,value)&&value!==1),event.id);
    assert.ok(standardEffects.every(([key,value])=>!detrimental(key,value)),event.id);
    const drawbacks=premiumEffects.filter(([key,value])=>detrimental(key,value));
    assert.equal(drawbacks.length,1,event.id);
    assert.ok(drawbacks.every(([key,value])=>key==='upkeep'?value<=1.08:value>=0.95),event.id);
    assert.ok(premiumEffects.some(([key,value])=>!detrimental(key,value)&&value>=1.25),event.id);
  }
});

test('every event choice has a paid temporary effect that expires', () => {
  const ctx = createEventsContext();
  const events = vm.runInContext('RANDOM_EVENTS.map(event=>({id:event.id,count:event.options.length}))', ctx);
  assert.ok(events.length > 6);
  for (const event of events) {
    assert.equal(event.count, 2);
    for (let option = 0; option < event.count; option++) {
      ctx.eventId = event.id;
      ctx.option = option;
      vm.runInContext(`
        restoreRandomEvents({version:2,daysUntil:0,pending:{id:eventId,costs:[250000,750000,150000]},active:[],lastEvent:null});
        cash=1000000;chooseRandomEvent(option);
      `, ctx);
      assert.equal(vm.runInContext('cash', ctx), option === 0 ? 750000 : 250000);
      assert.equal(vm.runInContext('randomEventState.active.length', ctx), 1);
      assert.ok(vm.runInContext("Object.keys(randomEventById.get(eventId).options[option].effects).every(key=>getEventModifier(me,key)!==1)", ctx));
      vm.runInContext(`
        var duration=randomEventState.active[0].daysLeft;
        cash=0;
        for(let day=0;day<duration;day++)processRandomEvents();
      `, ctx);
      assert.equal(vm.runInContext('randomEventState.active.length', ctx), 0);
    }
  }
});

test('event saves retain decisions and effects and reject malformed values', () => {
  const ctx = createEventsContext();
  vm.runInContext(`
    restoreRandomEvents({version:2,daysUntil:0,pending:{id:'border',costs:[250000,750000,150000]},
      active:[{id:'medical',option:1,daysLeft:42}],lastEvent:'medical'});
    const saved=getRandomEventSave();
    resetRandomEvents();restoreRandomEvents(saved);
  `, ctx);
  assert.equal(vm.runInContext('randomEventState.pending.id', ctx), 'border');
  assert.equal(vm.runInContext("getEventModifier('player','health')", ctx), 1.25);
  assert.equal(vm.runInContext('randomEventState.active[0].daysLeft', ctx), 42);
  assert.doesNotThrow(() => vm.runInContext("validateRandomEvents({...saved,pending:{id:'border',costs:[250000,750000,0]}})",ctx));
  assert.throws(() => vm.runInContext("validateRandomEvents({...saved,pending:{id:'border',costs:[30,10]}})", ctx), /Invalid saved event/);
  assert.throws(() => vm.runInContext("validateRandomEvents({...saved,pending:{id:'border',costs:[250000,750000,-1]}})",ctx),/Invalid saved event/);
  assert.throws(() => vm.runInContext("validateRandomEvents({...saved,active:[{id:'medical',option:1,daysLeft:-1}]})", ctx), /Invalid saved event/);
  vm.runInContext('restoreRandomEvents(undefined)', ctx);
  assert.equal(vm.runInContext('randomEventState.pending', ctx), null);
});

test('older event saves retain their active effects and pending decisions receive new prices', () => {
  const ctx=createEventsContext();
  vm.runInContext(`
    restoreRandomEvents({daysUntil:0,pending:{id:'border',costs:[10,30]},
      active:[{id:'factory',option:0,daysLeft:42}],lastEvent:'factory'});
    const migrated=getRandomEventSave();
    restoreRandomEvents(migrated);
  `,ctx);
  assert.equal(vm.runInContext("getEventModifier('player','income')",ctx),0.9);
  assert.equal(vm.runInContext("getEventModifier('player','construction')",ctx),1.1);
  assert.equal(vm.runInContext('randomEventState.active[0].daysLeft',ctx),42);
  assert.deepEqual(Array.from(vm.runInContext('randomEventState.pending.costs',ctx)),[250000,750000,0]);
});

test('saved pending prices are rounded without changing their event or active effects', () => {
  const ctx=createEventsContext();
  vm.runInContext(`
    restoreRandomEvents({version:2,daysUntil:0,pending:{id:'border',costs:[302820,757050,0]},
      active:[{id:'medical',option:0,daysLeft:42}],lastEvent:'medical'});
    const saved=getRandomEventSave();restoreRandomEvents(saved);
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext('randomEventState.pending.costs',ctx)),[300000,750000,0]);
  assert.equal(vm.runInContext('randomEventState.pending.id',ctx),'border');
  assert.equal(vm.runInContext("getEventModifier(me,'health')",ctx),1.1);
});
