const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = [
  'modules/joukot.js',
  'modules/piirto.js',
  'modules/peli.js',
  'modules/tapahtumat.js'
].map(file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')).join('\n');
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing conquest section: ${start}`);
  return source.slice(first, last);
}

function createBattleContext() {
  const ctx = vm.createContext({getEventModifier:()=>1});
  vm.runInContext(`
    ${section('const COMBAT_DAMAGE_RATE=', 'const edges=')}
    const GROUND_UNITS={
      infantry:{attack:100,defence:150,maxHealth:1200,manpower:10000}
    };
    const warCasualties=new Map();
    const getTroopCount=troop=>Math.max(0,Number.isFinite(troop.count)?Math.floor(troop.count):1);
    const getTroopHealth=troop=>Math.max(0,Number.isFinite(troop.health)?troop.health:GROUND_UNITS[troop.type].maxHealth*getTroopCount(troop));
    const getTroopMaxHealth=troop=>Math.max(GROUND_UNITS[troop.type].maxHealth*getTroopCount(troop),Number.isFinite(troop.maxHealth)?troop.maxHealth:0);
    ${section('function getStackCombatPower(', 'let combatToastTimer')}
  `, ctx);
  return ctx;
}

test('troop region lookup uses its index and repairs missing entries',()=>{
  const troops=fs.readFileSync(path.join(__dirname,'..','src','modules','joukot.js'),'utf8');
  const lookup=troops.slice(troops.indexOf('function findTroopRegion('),troops.indexOf('\nfunction getDefenderRetreatRegion('));
  assert.ok(lookup.length>0);
  const indexed=vm.createContext({});
  vm.runInContext(`
    const troop={id:7},troopRegionById=new Map([[7,'home']]);
    const troopsByRegion={
      get:regionId=>regionId==='home'?[troop]:null,
      [Symbol.iterator](){throw new Error('unexpected full troop scan');}
    };
    ${lookup}
  `,indexed);
  assert.equal(vm.runInContext("findTroopRegion(7).regionId",indexed),'home');

  const stale=vm.createContext({});
  vm.runInContext(`
    const troop={id:8},troopRegionById=new Map();
    const troopsByRegion=new Map([['away',[troop]]]);
    const registerTroopRegion=(unit,regionId)=>troopRegionById.set(unit.id,regionId);
    ${lookup}
  `,stale);
  assert.equal(vm.runInContext("findTroopRegion(8).regionId",stale),'away');
  assert.equal(vm.runInContext("troopRegionById.get(8)",stale),'away');
});

function createGroundBalanceContext() {
  const ctx = vm.createContext({ window: {},getEventModifier:()=>1 });
  const definitions = fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'joukot.js'), 'utf8');
  vm.runInContext(`
    ${definitions}
    ${section('const COMBAT_DAMAGE_RATE=', 'const edges=')}
    let nextTroopId=1;
    const troopMovements=new Map(),warCasualties=new Map();
    ${section('function createTroop(', 'function getGarrisonSize(')}
    ${section('function getTroopSpeed(', 'let combatToastTimer')}
    function attackWith(type) {
      return resolveTroopBattleRound([createTroop(type)], [createTroop('infantry')]).attackDamage;
    }
    function damageFractionAgainst(type) {
      const defender=createTroop(type);
      resolveTroopBattleRound([createTroop('infantry')], [defender]);
      return 1-defender.health/defender.maxHealth;
    }
  `, ctx);
  return ctx;
}

test('artillery hits harder than tanks but takes a larger share of damage', () => {
  const ctx = createGroundBalanceContext();
  assert.ok(vm.runInContext("attackWith('artillery') > attackWith('tank')", ctx));
  assert.ok(vm.runInContext("damageFractionAgainst('artillery') > damageFractionAgainst('tank')", ctx));
  assert.ok(vm.runInContext("damageFractionAgainst('artillery') > damageFractionAgainst('infantry')", ctx));
});

test('self-propelled artillery trades firepower for mobility and protection', () => {
  const ctx = createGroundBalanceContext();
  assert.ok(vm.runInContext("attackWith('spa') < attackWith('artillery')", ctx));
  assert.ok(vm.runInContext("getTroopSpeed(createTroop('spa')) > getTroopSpeed(createTroop('artillery'))", ctx));
  assert.ok(vm.runInContext("damageFractionAgainst('spa') < damageFractionAgainst('artillery')", ctx));
});

test('regular infantry holds off attacks better than specialized infantry', () => {
  const ctx = createGroundBalanceContext();
  assert.ok(vm.runInContext("damageFractionAgainst('infantry') < damageFractionAgainst('paratrooper')", ctx));
  assert.ok(vm.runInContext("damageFractionAgainst('infantry') < damageFractionAgainst('motorized')", ctx));
});

test('national event modifiers affect only the intended combatant', () => {
  const ctx = createGroundBalanceContext();
  const attack = "resolveTroopBattleRound([createTroop('infantry')],[createTroop('infantry')],0,0,'player','enemy').attackDamage";
  const defence = "resolveTroopBattleRound([createTroop('infantry')],[createTroop('infantry')],0,0,'player','enemy').defenceDamage";
  const base = vm.runInContext(attack, ctx);
  const baseDefence = vm.runInContext(defence, ctx);
  ctx.getEventModifier=(nation,key)=>nation==='player'&&key==='attack'?1.1:1;
  assert.ok(vm.runInContext(attack, ctx)>base);
  ctx.getEventModifier=(nation,key)=>nation==='enemy'&&key==='defence'?1.1:1;
  assert.ok(vm.runInContext(attack, ctx)<base);
  ctx.getEventModifier=(nation,key)=>nation==='enemy'&&key==='attack'?1.1:1;
  assert.ok(vm.runInContext(defence, ctx)>baseDefence);
  ctx.getEventModifier=(nation,key)=>nation==='player'&&key==='defence'?1.1:1;
  assert.ok(vm.runInContext(defence, ctx)<baseDefence);
});

test('frontline infantry protects lower-exposure artillery', () => {
  const ctx = createGroundBalanceContext();
  const damage = vm.runInContext(`
    const infantry=createTroop('infantry'),artillery=createTroop('artillery');
    applyStackDamage([infantry,artillery],300);
    [1-infantry.health/infantry.maxHealth,1-artillery.health/artillery.maxHealth];
  `,ctx);
  assert.ok(damage[0]>damage[1]);
});

test('defenders gain a defence advantage and troop markers have a smaller on-screen target', () => {
  const rendering = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'piirto.js'), 'utf8');
  assert.match(rendering, /28\/\(17\*screenScale\)/);

  const ctx = createBattleContext();
  const result = vm.runInContext(`
    const attackers=[{id:1,type:'infantry',count:1,health:1200,maxHealth:1200}],
      defenders=[{id:2,type:'infantry',count:1,health:1200,maxHealth:1200}];
    resolveTroopBattleRound(attackers,defenders,0,0);
  `, ctx);

  assert.ok(result.attackDamage>0);
  assert.ok(result.defenceDamage>result.attackDamage);
});

test('entrenchment increases defence only and is capped', () => {
  const ctx = createBattleContext();
  const result = vm.runInContext(`
    function battle(entrenchment) {
      return resolveTroopBattleRound(
        [{id:1,type:'infantry',count:2,health:2400,maxHealth:2400}],
        [{id:2,type:'infantry',count:1,health:1200,maxHealth:1200}],
        0,entrenchment
      );
    }
    [battle(0),battle(0.5),battle(1),battle(1.5)];
  `, ctx);
  for (const [index, entrenchment] of [0, 0.5, 1, 1].entries()) {
    const defence=150*1.3*(1+0.4*entrenchment);
    assert.ok(Math.abs(result[index].attackDamage - 1200*0.075*200/(200+defence)) < 1e-10);
    assert.ok(Math.abs(result[index].defenceDamage - 2400*0.075*100/(100+300)) < 1e-10);
  }
});

test('troop panel expands and shrinks with its contents without losing height when hidden', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'nation_control', 'ohjaus.html'), 'utf8');
  const start = html.indexOf('    function observeTroopFrame() {');
  const end = html.indexOf('    function sendRecruitmentState()', start);
  assert.ok(start >= 0 && end > start);
  const ctx = vm.createContext({ console });
  vm.runInContext(`
    let height = 0, troopFrameObserver = null, sent = 0;
    const body = {getBoundingClientRect: () => ({height})};
    const troopFrame = {contentDocument: {body}, style: {height: '220px'}};
    class ResizeObserver {
      constructor(callback) { this.callback = callback; this.disconnected = false; }
      observe(element) { this.element = element; }
      disconnect() { this.disconnected = true; }
    }
    function sendTroopState() { sent++; }
    ${html.slice(start, end)}
    observeTroopFrame();
    const firstObserver = troopFrameObserver;
  `, ctx);
  assert.equal(vm.runInContext('sent', ctx), 1);
  vm.runInContext('height = 432.2; troopFrameObserver.callback()', ctx);
  assert.equal(vm.runInContext('troopFrame.style.height', ctx), '433px');
  vm.runInContext('height = 108; troopFrameObserver.callback()', ctx);
  assert.equal(vm.runInContext('troopFrame.style.height', ctx), '108px');
  vm.runInContext('height = 0; troopFrameObserver.callback()', ctx);
  assert.equal(vm.runInContext('troopFrame.style.height', ctx), '108px');
  vm.runInContext('observeTroopFrame()', ctx);
  assert.equal(vm.runInContext('firstObserver.disconnected', ctx), true);
  assert.equal(vm.runInContext('sent', ctx), 2);
});

test('battle captures repaint the state and refresh both country labels', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    const me='player',owner={home:'player',enemy:'enemy'};
    const nationsAtWar=(first,second)=>first!==second;
    const regionIdsByOwner=new Map([['player',new Set(['home'])],['enemy',new Set(['enemy'])]]);
    const dirtyLabels=new Set(),entrenchmentByRegion=new Map(),constructionMarkers=new Map();
    const citiesByRegion=new Map(),releaseSupportFacility=()=>{},statePortId=id=>'region:'+id,releasePortShips=()=>0,renderShipMarkers=()=>{};
    const pendingConstructionPlacement=null,window={};
    const troop={id:1,health:100},movement={
      fromRegionId:'home',destinationId:'enemy',enemyCapture:true,battling:true
    };
    troop.movement=movement;
    const homeTroops=[troop],troopsByRegion=new Map([['home',homeTroops],['enemy',[]]]);
    const troopMovements=new Map([[1,movement]]),frontlineAssignments=new Map();
    const autoAdvanceEnabled=false,frontlineEnabledEnemyId=null,R={enemy:{name:'Enemy'}};
    let rendered=null;
    const processTroopRegeneration=()=>false;
    const findTroopRegion=()=>({regionId:'home',troops:homeTroops,troop});
    const getTroopHealth=unit=>unit.health;
    const refreshAllBorders=()=>{},updateConstructionInterface=()=>{},postEconomyState=()=>{};
    const showBattleMessage=()=>{},render=options=>{rendered=options;};
    ${section('function processTroopMovements(){', 'function showBattleMessage(')}
    ${section('function captureBattledRegion(', 'function processWarGoalJustifications(')}
    ${section('function setRegionOwner(', 'function refreshAllBorders(')}
    processTroopMovements();
  `, ctx);
  assert.equal(vm.runInContext('owner.enemy', ctx), 'player');
  assert.equal(vm.runInContext("regionIdsByOwner.get('enemy').size", ctx), 0);
  assert.equal(vm.runInContext("regionIdsByOwner.get('player').has('enemy')", ctx), true);
  assert.equal(vm.runInContext("dirtyLabels.has('enemy') && dirtyLabels.has('player')", ctx), true);
  assert.deepEqual(Array.from(vm.runInContext('rendered.regionIds', ctx)), ['enemy']);
  assert.equal(vm.runInContext('rendered.updateBorders && rendered.updateLabels', ctx), true);
});

function captureGame() {
  const ctx=vm.createContext({console:{error:()=>{}}});
  vm.runInContext(`
    const me='player',owner={home:'player',enemy:'enemy',claimed:'enemy',safe:'enemy'};
    let warEnabled=true;
    const nationsAtWar=(first,second)=>warEnabled&&first!==second;
    const regionIdsByOwner=new Map([['player',new Set(['home'])],['enemy',new Set(['enemy','claimed','safe'])]]);
    const neighborsByRegion=new Map([
      ['home',new Set(['enemy'])],['enemy',new Set(['home','claimed','safe'])],
      ['claimed',new Set(['enemy'])],['safe',new Set(['enemy'])]
    ]);
    const R=Object.fromEntries(Object.keys(owner).map(id=>[id,{name:id}]));
    const troopsByRegion=new Map(Object.keys(owner).map(id=>[id,[]]));
    const troopMovements=new Map(),selectedTroopIds=new Set(),frontlineAssignments=new Map();
    const citiesByRegion=new Map(),dirtyLabels=new Set(),entrenchmentByRegion=new Map(),constructionMarkers=new Map();
    const pendingConstructionPlacement=null,autoAdvanceEnabled=false,frontlineEnabledEnemyId=null,window={};
    let troopMoveSelection=null;
    const getTroopHealth=troop=>troop.health,getTroopCount=troop=>troop.count;
    const processTroopRegeneration=()=>false,releaseSupportFacility=()=>{},refreshAllBorders=()=>{},updateConstructionInterface=()=>{},postEconomyState=()=>{},render=()=>{},showBattleMessage=()=>{};
    const removeDestroyedTroops=troops=>{for(let i=troops.length-1;i>=0;i--)if(troops[i].health<=0)troops.splice(i,1);};
    let round={attackerWithdraw:false,defendersRetreating:[]},lastAttackers=[];
    const resolveTroopBattleRound=attackers=>{lastAttackers=attackers;return round;};
    ${section('function findTroopRegion(', 'function getTroopTravelSchedule(')}
    ${section('function cancelTroopMovement(', 'function showBattleMessage(')}
    ${section('function captureBattledRegion(', 'function processWarGoalJustifications(')}
    ${section('function setRegionOwner(', 'function refreshAllBorders(')}
  `,ctx);
  return ctx;
}

test('separate allied armies do not merge into one attacker during a battle',()=>{
  const ctx=captureGame();
  vm.runInContext(`
    owner.safe='third';
    const first={id:1,count:1,health:100},second={id:2,count:1,health:100};
    first.movement={fromRegionId:'home',destinationId:'enemy',attackerOwner:'player',enemyCapture:true,battling:true};
    second.movement={fromRegionId:'safe',destinationId:'enemy',attackerOwner:'third',enemyCapture:true,battling:true};
    troopsByRegion.get('home').push(first);troopsByRegion.get('safe').push(second);
    troopsByRegion.get('enemy').push({id:3,count:1,health:100});
    troopMovements.set(1,first.movement);troopMovements.set(2,second.movement);
    processTroopMovements();
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext('lastAttackers.map(troop=>troop.id)',ctx)),[1]);
  assert.equal(vm.runInContext('troopMovements.has(2)',ctx),true);
});

test('a pending attack is cancelled when its nations are no longer at war',()=>{
  const ctx=captureGame();
  vm.runInContext(`
    const attacker={id:1,count:1,health:100};
    attacker.movement={fromRegionId:'home',destinationId:'enemy',attackerOwner:'player',enemyCapture:true,battling:true};
    troopsByRegion.get('home').push(attacker);troopMovements.set(1,attacker.movement);
    warEnabled=false;
    processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext('troopMovements.size',ctx),0);
  assert.equal(vm.runInContext('owner.enemy',ctx),'enemy');
});

test('surrounded defenders keep fighting and cannot become the captor’s troops', () => {
  const ctx=captureGame();
  vm.runInContext(`
    neighborsByRegion.set('enemy',new Set(['home']));
    const attacker={id:1,count:1,health:100},defender={id:2,count:1,health:8};
    const movement={fromRegionId:'home',destinationId:'enemy',attackerOwner:'player',enemyCapture:true,battling:true};
    attacker.movement=movement;
    troopsByRegion.get('home').push(attacker);
    troopsByRegion.get('enemy').push(defender);
    troopMovements.set(attacker.id,movement);
    round.defendersRetreating=[defender];
    processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext('owner.enemy',ctx),'enemy');
  assert.equal(vm.runInContext("troopsByRegion.get('enemy')[0].health",ctx),8);
  assert.equal(vm.runInContext("captureBattledRegion('enemy',[{troop:attacker,troops:troopsByRegion.get('home'),regionId:'home',movement}],'enemy')",ctx),false);
  vm.runInContext('defender.health=0; round.defendersRetreating=[]; processTroopMovements()',ctx);
  assert.equal(vm.runInContext('owner.enemy',ctx),'player');
  assert.deepEqual(Array.from(vm.runInContext("troopsByRegion.get('enemy').map(t=>t.id)",ctx)),[1]);
});

test('retreating defenders retain their units and cancel their previous movement', () => {
  const ctx=captureGame();
  vm.runInContext(`
    const attacker={id:1,count:1,health:100},defender={id:2,count:1,health:8};
    const movement={fromRegionId:'home',destinationId:'enemy',attackerOwner:'player',enemyCapture:true,battling:true};
    const defenderMovement={fromRegionId:'enemy',destinationId:'safe',enemyCapture:false,elapsedDays:0,totalDays:10,hopDays:[10],path:['enemy','safe']};
    attacker.movement=movement;defender.movement=defenderMovement;
    troopsByRegion.get('home').push(attacker);troopsByRegion.get('enemy').push(defender);
    troopMovements.set(1,movement);troopMovements.set(2,defenderMovement);
    round.defendersRetreating=[defender];
    processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext('owner.enemy',ctx),'player');
  assert.equal(vm.runInContext("troopsByRegion.get('claimed')[0].id",ctx),2);
  assert.equal(vm.runInContext("troopsByRegion.get('claimed')[0].health",ctx),8);
  assert.equal(vm.runInContext('troopMovements.has(2)',ctx),false);
  assert.equal(vm.runInContext('defender.movement',ctx),undefined);
});

test('a retreating defender cannot continue a battle already queued from its old state', () => {
  const ctx=captureGame();
  vm.runInContext(`
    const attacker={id:1,count:1,health:100},defender={id:2,count:1,health:8};
    const attack={fromRegionId:'home',destinationId:'enemy',attackerOwner:'player',enemyCapture:true,battling:true};
    const counterattack={fromRegionId:'enemy',destinationId:'home',attackerOwner:'enemy',enemyCapture:true,battling:true};
    attacker.movement=attack;defender.movement=counterattack;
    troopsByRegion.get('home').push(attacker);troopsByRegion.get('enemy').push(defender);
    troopMovements.set(1,attack);troopMovements.set(2,counterattack);
    round.defendersRetreating=[defender];
    processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext('owner.home',ctx),'player');
  assert.equal(vm.runInContext('owner.enemy',ctx),'player');
  assert.equal(vm.runInContext("troopsByRegion.get('claimed')[0].id",ctx),2);
});

test('peace transfers relocate defenders outside all claimed states and remove them only on full annexation', () => {
  const ctx=captureGame();
  const diplomacy=fs.readFileSync(path.join(__dirname,'..','src','modules','diplomatia.js'),'utf8');
  const transfer=diplomacy.slice(diplomacy.indexOf('function transferWarGoalRegions('),diplomacy.indexOf('function getAIBorderWarGoal('));
  vm.runInContext(`
    const activeWarWidgetNation='enemy',peaceOptions={hidden:false};
    const activeWars=new Map([['enemy',{goal:{annexFully:false,regionIds:new Set(['enemy','claimed'])}}]]);
    const endWorldWar=()=>{activeWars.delete('enemy');return true;};
    const justifiedWarGoals=new Map(),warGoalJustifications=new Map();
    const getWarSurrenderProgress=()=>100,getWarGoal=()=>null;
    const forceDemands={addEventListener(_,fn){this.click=fn;}};
    window.POPULATION_DATA={updateControlledPopulations:()=>{}};
    ${transfer}
    ${section("forceDemands.addEventListener('click'", 'function postControlState(')}
    const defender={id:2,count:2,health:150,movement:{fromRegionId:'enemy'}};
    troopsByRegion.get('enemy').push(defender);
    troopMovements.set(2,defender.movement);selectedTroopIds.add(2);frontlineAssignments.set(2,'player');
    forceDemands.click();
  `,ctx);
  assert.equal(vm.runInContext('owner.enemy',ctx),'player');
  assert.equal(vm.runInContext("troopsByRegion.get('safe')[0].id",ctx),2);
  assert.equal(vm.runInContext("troopsByRegion.get('safe')[0].health",ctx),150);
  assert.equal(vm.runInContext('troopMovements.has(2)',ctx),false);
  assert.equal(vm.runInContext("troopsByRegion.get('enemy').length+troopsByRegion.get('claimed').length",ctx),0);
  vm.runInContext("activeWars.set('enemy',{goal:{annexFully:true}}); forceDemands.click()",ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('safe').length",ctx),0);
  assert.equal(vm.runInContext('selectedTroopIds.has(2)||frontlineAssignments.has(2)',ctx),false);
});

test('a lost player state evacuates its troops and cancels a pending move order', () => {
  const ctx=captureGame();
  vm.runInContext(`
    owner.reserve='player';regionIdsByOwner.get('player').add('reserve');
    neighborsByRegion.get('home').add('reserve');neighborsByRegion.set('reserve',new Set(['home']));
    troopsByRegion.set('reserve',[]);
    const troop={id:3,count:1,health:70,movement:{fromRegionId:'home'}};
    troopsByRegion.get('home').push(troop);troopMovements.set(3,troop.movement);
    selectedTroopIds.add(3);troopMoveSelection={unitId:3,fromRegionId:'home'};
    setRegionOwner('home','enemy');
  `,ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('reserve')[0].health",ctx),70);
  assert.equal(vm.runInContext("troopsByRegion.get('home').length",ctx),0);
  assert.equal(vm.runInContext('troopMovements.has(3)',ctx),false);
  assert.equal(vm.runInContext('selectedTroopIds.has(3)',ctx),true);
  assert.equal(vm.runInContext('troopMoveSelection',ctx),null);
});

test('frontline setup keeps troop stacks separate instead of merging them', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    const me='player';
    const owner={a:'player',c:'player',b:'enemy'};
    const selectedTroopIds=new Set();
    const frontlineAssignments=new Map();
    let frontlineEnabledEnemyId=null,autoAdvanceEnabled=false;
    const neighborsByRegion=new Map([
      ['a',new Set(['b','c'])],
      ['c',new Set(['b','a'])],
      ['b',new Set(['a','c'])]
    ]);
    const regionIdsByOwner=new Map([
      ['player',new Set(['a','c'])],
      ['enemy',new Set(['b'])]
    ]);
    const first={id:1,type:'infantry',count:2,health:200,maxHealth:200};
    const second={id:2,type:'infantry',count:3,health:300,maxHealth:300};
    const troopsByRegion=new Map([['a',[first,second]],['c',[]]]);
    const getTroopCount=troop=>troop.count||1;
    const GROUND_UNITS={infantry:{name:'Infantry'}},R={a:{name:'A'},c:{name:'C'}};
    const cancelTroopMovement=()=>true;
    ${section('function getSelectedPlayerTroops(){', 'function closeManagementPanel(){')}
    selectAllPlayerTroops();
    assignPlayerFrontline('enemy',getSelectedPlayerTroops());
  `, ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a').length", ctx), 1);
  assert.equal(vm.runInContext("troopsByRegion.get('c').length", ctx), 1);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].id", ctx), 1);
  assert.equal(vm.runInContext("troopsByRegion.get('c')[0].id", ctx), 2);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].count", ctx), 2);
  assert.equal(vm.runInContext("troopsByRegion.get('c')[0].count", ctx), 3);
  assert.equal(vm.runInContext("frontlineAssignments.size", ctx), 2);
});

test('select all and frontline choices cover the whole country and exclude foreign units', () => {
  const ctx=vm.createContext({console:{error:()=>{}}});
  vm.runInContext(`
    const me='player',owner={a:'player',b:'player',x:'enemy',y:'other'};
    const regionIdsByOwner=new Map([['player',new Set(['a','b'])]]);
    const neighborsByRegion=new Map([
      ['a',new Set(['x'])],['b',new Set(['y'])],
      ['x',new Set(['a'])],['y',new Set(['b'])]
    ]);
    const troopsByRegion=new Map([
      ['a',[{id:1,type:'infantry',count:2}]],
      ['b',[{id:2,type:'tank',count:1}]],
      ['x',[{id:3,type:'infantry',count:1}]],['y',[]]
    ]);
    const selectedTroopIds=new Set(),frontlineAssignments=new Map();
    let frontlineEnabledEnemyId=null,autoAdvanceEnabled=false;
    const GROUND_UNITS={infantry:{name:'Infantry'},tank:{name:'Tank'}};
    const R={a:{name:'A'},b:{name:'B'}};
    const getTroopCount=troop=>troop.count;
    const cancelTroopMovement=()=>{};
    ${section('function getSelectedPlayerTroops(){', 'function closeManagementPanel(){')}
    selectAllPlayerTroops();
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext('getPlayerBorderingNationIds()',ctx)),['enemy','other']);
  assert.deepEqual(Array.from(vm.runInContext('[...selectedTroopIds]',ctx)),[1,2]);
  assert.match(vm.runInContext('getSelectedTroopSummary(getSelectedPlayerTroops())',ctx),/3 units in 2 groups.*Infantry ×2 \(A\).*Tank ×1 \(B\)/);
  vm.runInContext("selectedTroopIds.delete(1); assignPlayerFrontline('enemy',getSelectedPlayerTroops())",ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a').length",ctx),2);
  assert.equal(vm.runInContext("frontlineAssignments.has(1)",ctx),false);
  assert.equal(vm.runInContext("frontlineAssignments.get(2)",ctx),'enemy');
  assert.equal(vm.runInContext("assignPlayerFrontline('not-bordering',getSelectedPlayerTroops())",ctx),false);
});

test('military and map selections include owned aircraft and ships without enabling ground orders', () => {
  const ctx=vm.createContext({console});
  vm.runInContext(`
    class Element {
      constructor(tag='div'){
        this.tag=tag;this.children=[];this.dataset={};this.attributes={};this.listeners={};
        this.classList={toggle:()=>{}};
      }
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
      setAttribute(name,value){this.attributes[name]=value;}
      querySelector(selector){return this.children.find(child=>child.tag===selector);}
      addEventListener(name,fn){this.listeners[name]=fn;}
    }
    const document={createElement:tag=>new Element(tag),addEventListener:()=>{}};
    const me='player',sel='a',owner={a:'player'},R={a:{name:'A'}};
    const CITIES=[],cityBuildings=new Map(),regionBuildings=new Map([['a',{port:0}]]);
    const troopsByRegion=new Map([['a',[]]]),regionIdsByOwner=new Map([['player',new Set(['a'])]]);
    const neighborsByRegion=new Map([['a',new Set()]]);
    const selectedTroopIds=new Set(),selectedAircraftIds=new Set(),selectedShipIds=new Set();
    const aircraft=[
      {id:1,ownerId:'player',baseCityId:'base',homeRegionId:'a',type:'fighter'},
      {id:2,ownerId:'player',baseCityId:'base',homeRegionId:'a',type:'fighter'},
      {id:3,ownerId:'enemy',baseCityId:'base',homeRegionId:'a',type:'fighter'}
    ];
    const ships=[{id:1,ownerId:'player',baseCityId:'base',homeRegionId:'a',type:'ship'}];
    const AIR_UNITS={fighter:{name:'Fighter',AirMaxHealth:100}},NAVAL_ASSETS={ship:{name:'Ship',maxHealth:100}},GROUND_UNITS={};
    const CONSTRUCTION_ICONS={airport:'airport.png',port:'port.png'};
    const managementPanel=new Element(),managementPanelTitle=new Element(),managementPanelStatus=new Element();
    const managementPanelContent=new Element(),closeButton=new Element(),$=()=>closeButton;
    let managementMilitaryRenderKey=null,managementFrontlineOptionsOpen=false,autoAdvanceEnabled=false,supportOrdersActive=false;
    const nationName=id=>id,getTroopCount=()=>1,getTroopHealth=()=>100,getTroopMaxHealth=()=>100;
    const closeManagementPanel=()=>{},showBattleMessage=()=>{},supportBase=()=>({regionId:'a'});
    let cargoRequest=null;
    const loadSupportCargo=(unit,id,amount,kind)=>{cargoRequest={unit,id,amount,kind};return {success:true,message:'Loaded.'};};
    function render(){renderManagementMilitary();}
    ${section('function getSelectedPlayerTroops(){', 'function closeManagementPanel(){')}
    ${section('function createManagementCard(', 'function openManagementPanel(')}
    ${section('function renderManagementMilitary(){', 'function postEconomyState(){')}
    function click(button){managementPanelContent.listeners.click({target:{closest:()=>button}});}
    renderManagementMilitary();
  `,ctx);
  assert.equal(vm.runInContext("managementPanelContent.children[0].children[2].disabled",ctx),true);
  vm.runInContext("click(managementPanelContent.children[2].children[1].children[0].children[2])",ctx);
  assert.deepEqual(Array.from(vm.runInContext('[...selectedAircraftIds]',ctx)),[1]);
  assert.equal(vm.runInContext("managementPanelContent.children[2].children[1].children[0].children[2].attributes['aria-pressed']",ctx),'true');
  assert.equal(vm.runInContext("managementPanelContent.children[0].children[3].disabled",ctx),true);
  vm.runInContext("toggleSupportSelection('aircraft','base','fighter')",ctx);
  assert.deepEqual(Array.from(vm.runInContext('[...selectedAircraftIds]',ctx)),[1,2]);
  vm.runInContext("toggleSupportSelection('aircraft','base','fighter')",ctx);
  assert.equal(vm.runInContext('selectedAircraftIds.size',ctx),0);
  vm.runInContext("click(managementPanelContent.children[0].children[0])",ctx);
  assert.deepEqual(Array.from(vm.runInContext('[...selectedAircraftIds]',ctx)),[1,2]);
  assert.deepEqual(Array.from(vm.runInContext('[...selectedShipIds]',ctx)),[1]);
  vm.runInContext("click(managementPanelContent.children[0].children[1])",ctx);
  assert.equal(vm.runInContext('getSelectedSupportUnits().length',ctx),0);
  vm.runInContext(`
    AIR_UNITS.transport={name:'Transport Aircraft',AirMaxHealth:100,capacity:3};
    NAVAL_ASSETS.transport={name:'Transport Ship',maxHealth:100,capacity:3};
    GROUND_UNITS.infantry={name:'Infantry'};GROUND_UNITS.paratrooper={name:'Paratrooper'};
    aircraft[0].type='transport';aircraft[0].cargo=[];
    ships[0].type='transport';ships[0].cargo=[];
    troopsByRegion.get('a').push({id:10,type:'infantry'},{id:11,type:'paratrooper'});
    renderManagementMilitary();
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext(`
    managementPanelContent.children[2].children[1].children[0].children[1].children[2]
      .children.find(child=>child.dataset.role==='support-cargo').children.map(option=>option.value)
  `,ctx)),['11']);
  assert.deepEqual(Array.from(vm.runInContext(`
    managementPanelContent.children[3].children[1].children[0].children[1].children[2]
      .children.find(child=>child.dataset.role==='support-cargo').children.map(option=>option.value)
  `,ctx)),['10','11']);
  vm.runInContext(`
    const card={querySelector:selector=>({value:selector.includes('amount')?'2':'10'})};
    click({dataset:{action:'management-support-cargo',category:'ship',unitId:'1',operation:'load'},closest:()=>card});
  `,ctx);
  assert.equal(vm.runInContext('cargoRequest.kind',ctx),'ship');
  assert.equal(vm.runInContext('cargoRequest.id',ctx),10);
  assert.equal(vm.runInContext('cargoRequest.amount',ctx),2);
  vm.runInContext(`
    owner.other='player';owner.foreign='enemy';R.other={name:'Other'};
    regionIdsByOwner.get('player').add('other');
    neighborsByRegion.set('other',new Set());
    regionBuildings.set('other',{port:1});
    CITIES.push({id:'local',regionId:'a',city:'Local'},{id:'remote',regionId:'other',city:'Remote'},
      {id:'enemy-port',regionId:'foreign',city:'Enemy'});
    cityBuildings.set('local',{port:1,airport:0});cityBuildings.set('remote',{port:1,airport:0});
    cityBuildings.set('enemy-port',{port:1,airport:0});
    ships[0].baseCityId='remote';ships[0].dockedPortId='remote';
    managementMilitaryRenderKey=null;renderManagementMilitary();
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext(`
    managementPanelContent.children[3].children[1].children[0].children[1].children[2]
      .children.find(child=>child.dataset.role==='support-base').children.map(option=>option.value)
  `,ctx)),['local','remote','region:other']);
  assert.equal(vm.runInContext(`
    managementPanelContent.children[3].children[1].children[0].children[1].children[2]
      .children.find(child=>child.dataset.action==='management-support-base').dataset.operation
  `,ctx),'deploy');
});

test('auto advance routes a troop to reachable owned frontline land', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const me='player';
    const owner={a:'player',c:'player',d:'enemy'};
    const neighborsByRegion=new Map([
      ['a',new Set(['c'])],
      ['c',new Set(['a','d'])],
      ['d',new Set(['c'])]
    ]);
    let movementDestination=null;
    const isAtWarWith=()=>true;
    const cancelTroopMovement=()=>{};
    const getShortestOwnedPath=()=>['a','c'];
    const getTroopSpeed=()=>4;
    const startTroopMovementToOwnedRegion=(troop,from,destination)=>{
      movementDestination=destination;
      return true;
    };
    const troop={id:1};
    ${section('function startTroopAdvanceAgainst(', 'function cancelTroopMovement(')}
  `,ctx);
  assert.equal(vm.runInContext("startTroopAdvanceAgainst(troop,'a','enemy')",ctx), true);
  assert.equal(vm.runInContext('movementDestination',ctx),'c');
});

test('land journeys take three times their previous days', () => {
  const ctx=vm.createContext({getEventModifier:()=>1,owner:{a:'player'}});
  vm.runInContext(`
    const regionBuildings=new Map([
      ['a',{railway:0,port:0}],['b',{railway:0,port:0}],['c',{railway:0,port:0}]
    ]);
    const getTroopSpeed=troop=>troop.speed;
    ${section('function getTroopTravelSchedule(', 'function startTroopMovementToOwnedRegion(')}
    const infantry={speed:4},tank={speed:8};
  `,ctx);
  assert.equal(vm.runInContext("getTroopTravelSchedule(infantry,['a','b']).totalDays",ctx),6);
  assert.equal(vm.runInContext("getTroopTravelSchedule(tank,['a','b']).totalDays",ctx),3);
  assert.equal(vm.runInContext("getTroopTravelSchedule(infantry,['a','b','c']).totalDays",ctx),9);
  assert.equal(vm.runInContext("getTroopTravelSchedule(infantry,['a','b','c']).hopDays.reduce((a,b)=>a+b,0)",ctx),9);
  vm.runInContext("regionBuildings.get('a').railway=2",ctx);
  assert.equal(vm.runInContext("getTroopTravelSchedule(infantry,['a','b']).totalDays",ctx),3);
  assert.equal(vm.runInContext("getTroopAttackTravelDays(infantry)",ctx),6);
});

test('ground movement reaches its destination only after the slower travel time', () => {
  const ctx=vm.createContext({getEventModifier:()=>1});
  vm.runInContext(`
    const me='player',owner={a:'player',b:'player'},R={a:{name:'A'},b:{name:'B'}};
    const regionBuildings=new Map([['a',{railway:0}],['b',{railway:0}]]);
    const troop={id:1,speed:4},troopsByRegion=new Map([['a',[troop]],['b',[]]]);
    const troopMovements=new Map(),frontlineAssignments=new Map(),autoAdvanceEnabled=false;
    const processTroopRegeneration=()=>false,render=()=>{},getTroopSpeed=unit=>unit.speed;
    const getShortestOwnedPath=()=>['a','b'];
    const canTransferTroops=()=>false;
    const findTroopRegion=id=>{for(const [regionId,troops] of troopsByRegion){const unit=troops.find(t=>t.id===id);if(unit)return {regionId,troops,troop:unit};}return null;};
    ${section('function getTroopTravelSchedule(', 'function startTroopAdvanceAgainst(')}
    ${section('function cancelTroopMovement(', 'function showBattleMessage(')}
    startTroopMovementToOwnedRegion(troop,'a','b');
    for(let i=0;i<5;i++)processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a').length",ctx),1);
  assert.equal(vm.runInContext('troop.movement.remainingDays',ctx),1);
  vm.runInContext('processTroopMovements()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('b')[0].id",ctx),1);
});

test('ground movement targets require a connected land route', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const me='player',owner={a:'player',b:'player',c:'player',enemy:'enemy',island:'enemy'};
    const regions=new Map(Object.keys(owner).map(id=>[id,{}]));
    const regionBuildings=new Map(),hasCityBuilding=()=>false;
    const neighborsByRegion=new Map([
      ['a',new Set(['b'])],['b',new Set(['a','enemy'])],['c',new Set()],
      ['enemy',new Set(['b'])],['island',new Set()]
    ]);
    const isAtWarWith=()=>true;
    ${section('function getShortestOwnedPath(', 'function createTroop(')}
  `,ctx);
  assert.equal(vm.runInContext("getShortestOwnedPath('a','c')",ctx),null);
  assert.deepEqual(Array.from(vm.runInContext("getOwnedMoveTargets('a')",ctx)),['b']);
  assert.deepEqual(Array.from(vm.runInContext("getWarMoveTargets('b')",ctx)),['enemy']);
});

function createFacilityTravelContext(){
  const ctx=vm.createContext({console,getEventModifier:()=>1});
  vm.runInContext(`
    const me='player',owner={home:'player',port:'player',island:'player',inland:'player',other:'player',enemy:'enemy'};
    const regions=new Map(Object.keys(owner).map(id=>[id,{}]));
    const R=Object.fromEntries(Object.keys(owner).map(id=>[id,{name:id}]));
    const neighborsByRegion=new Map([
      ['home',new Set(['port'])],['port',new Set(['home'])],
      ['island',new Set(['inland'])],['inland',new Set(['island'])],
      ['other',new Set()],['enemy',new Set()]
    ]);
    const regionBuildings=new Map(Object.keys(owner).map(id=>[id,{railway:0,port:0}]));
    const cityFacilities=new Map(Object.keys(owner).map(id=>[id,{port:0,airport:0}]));
    const hasCityBuilding=(id,type)=>cityFacilities.get(id)[type]>0;
    const troop={id:1,speed:4},troopsByRegion=new Map(Object.keys(owner).map(id=>[id,[]]));
    troopsByRegion.get('home').push(troop);
    const troopMovements=new Map(),frontlineAssignments=new Map(),autoAdvanceEnabled=false,frontlineEnabledEnemyId=null;
    const window={LAN_PROFILES:{}},nationsAtWar=(first,second)=>first!==second;
    const processTroopRegeneration=()=>false,render=()=>{},getTroopSpeed=unit=>unit.speed;
    const markTroopMarkersDirty=()=>{},markMoveTargetsDirty=()=>{},isAtWarWith=()=>false;
    const findTroopRegion=id=>{for(const [regionId,troops] of troopsByRegion){const unit=troops.find(t=>t.id===id);if(unit)return {regionId,troops,troop:unit};}return null;};
    let troopMoveSelection=null;
    ${section('function getShortestOwnedPath(', 'function createTroop(')}
    ${section('function getTroopTravelSchedule(', 'function cancelTroopMovement(')}
    ${section('function cancelTroopMovement(', 'function showBattleMessage(')}
    ${section('function moveSelectedTroop(', '// Palauttaa kaikki omistukset')}
    function order(from,destination){
      troopMoveSelection={unitId:troop.id,fromRegionId:from};
      return moveSelectedTroop(destination);
    }
  `,ctx);
  return ctx;
}

test('LAN frontlines and facility routes continue for inactive players',()=>{
  const ctx=createFacilityTravelContext();
  vm.runInContext(`
    for(const id of ['home','port','island','inland'])owner[id]='host';
    regionBuildings.get('port').port=1;cityFacilities.get('island').port=1;
    neighborsByRegion.get('inland').add('enemy');
    window.LAN_PROFILES.host={autoAdvanceEnabled:true,frontlineEnabledEnemyId:'enemy',
      frontlineAssignments:[[1,'enemy']]};
  `,ctx);
  assert.equal(vm.runInContext("startTroopMovementToOwnedRegion(troop,'home','inland','host')",ctx),true);
  for(let day=0;day<30;day++){
    vm.runInContext('processTroopMovements()',ctx);
    if(vm.runInContext("troop.movement?.destinationId==='enemy'",ctx))break;
  }
  assert.equal(vm.runInContext("troop.movement?.destinationId",ctx),'enemy');
  assert.equal(vm.runInContext("troop.movement?.enemyCapture",ctx),true);
});

test('owned matching ports and airports connect otherwise unreachable states',()=>{
  const ctx=createFacilityTravelContext();
  vm.runInContext(`
    regionBuildings.get('port').port=1;
    cityFacilities.get('island').port=1;
    cityFacilities.get('other').airport=1;
    cityFacilities.get('enemy').port=1;
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext("getShortestOwnedPath('home','inland')",ctx)),['home','port','island','inland']);
  assert.ok(Array.from(vm.runInContext("getOwnedMoveTargets('home')",ctx)).includes('inland'));
  assert.equal(vm.runInContext("getShortestOwnedPath('home','other')",ctx),null);
  assert.equal(vm.runInContext("getShortestOwnedPath('home','enemy')",ctx),null);
  vm.runInContext("cityFacilities.get('island').airport=1",ctx);
  assert.deepEqual(Array.from(vm.runInContext("getShortestOwnedPath('home','other')",ctx)),['home','port','island','other']);
});

test('facility transfers are instant while land legs still take time',()=>{
  const ctx=createFacilityTravelContext();
  vm.runInContext(`
    regionBuildings.get('port').port=1;cityFacilities.get('island').port=1;
    troopsByRegion.get('home').splice(0,1);troopsByRegion.get('port').push(troop);
  `,ctx);
  assert.equal(vm.runInContext("order('port','island')",ctx),true);
  assert.equal(vm.runInContext("troopsByRegion.get('island')[0]===troop && !troop.movement",ctx),true);
  vm.runInContext(`
    troopsByRegion.get('island').splice(0,1);troopsByRegion.get('home').push(troop);
    order('home','inland');
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext('troop.movement.hopDays',ctx)).map(n=>n===0),[false,true,false]);
  assert.ok(vm.runInContext('troop.movement.totalDays>0',ctx));
  vm.runInContext('while(troop.movement)processTroopMovements()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('inland')[0]===troop",ctx),true);
});

test('airports instantly transfer ground troops without an aircraft',()=>{
  const ctx=createFacilityTravelContext();
  vm.runInContext(`
    cityFacilities.get('home').airport=1;cityFacilities.get('other').airport=1;
  `,ctx);
  assert.equal(vm.runInContext("order('home','other')",ctx),true);
  assert.equal(vm.runInContext("troopsByRegion.get('other')[0]===troop && !troop.movement",ctx),true);
});

test('a pending facility transfer is cancelled if a port is lost',()=>{
  const ctx=createFacilityTravelContext();
  vm.runInContext(`
    regionBuildings.get('port').port=1;cityFacilities.get('island').port=1;
    order('home','inland');
    cityFacilities.get('island').port=0;
    processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('home')[0]===troop && !troop.movement",ctx),true);
});

test('losing a port after a transfer does not cancel the rest of the march',()=>{
  const ctx=createFacilityTravelContext();
  vm.runInContext(`
    regionBuildings.get('port').port=1;cityFacilities.get('island').port=1;
    order('home','inland');
    while(troop.movement.currentRegionId!=='island')processTroopMovements();
    cityFacilities.get('island').port=0;
    processTroopMovements();
  `,ctx);
  assert.equal(vm.runInContext('Boolean(troop.movement)',ctx),true);
  vm.runInContext('while(troop.movement)processTroopMovements()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('inland')[0]===troop",ctx),true);
});

test('ground attack orders cannot bypass transports to reach non-adjacent enemies', () => {
  const ctx=vm.createContext({getEventModifier:()=>1});
  vm.runInContext(`
    const me='player',owner={home:'player',land:'enemy',sea:'enemy',air:'enemy'};
    const R=Object.fromEntries(Object.keys(owner).map(id=>[id,{name:id}]));
    const neighborsByRegion=new Map([['home',new Set(['land'])]]);
    const troop={id:1},troopsByRegion=new Map([['home',[troop]]]),troopMovements=new Map();
    const isAtWarWith=()=>true,getTroopSpeed=()=>4,render=()=>{},markTroopMarkersDirty=()=>{},markMoveTargetsDirty=()=>{};
    const cancelTroopMovement=unit=>{troopMovements.delete(unit.id);delete unit.movement;};
    let troopMoveSelection=null;
    ${section('function getTroopTravelSchedule(', 'function startTroopMovementToOwnedRegion(')}
    ${section('function startTroopAdvanceAgainst(', 'function cancelTroopMovement(')}
    ${section('function moveSelectedTroop(', '// Palauttaa kaikki omistukset')}
    function order(id){
      troopMoveSelection={unitId:1,fromRegionId:'home'};
      const started=moveSelectedTroop(id),days=troop.movement?.totalDays;
      cancelTroopMovement(troop);
      return {started,days};
    }
  `,ctx);
  assert.equal(vm.runInContext("order('land').days",ctx),6);
  assert.equal(vm.runInContext("order('sea').started",ctx),false);
  assert.equal(vm.runInContext("order('air').started",ctx),false);
  assert.equal(vm.runInContext("startTroopAdvanceAgainst(troop,'home','enemy')",ctx),true);
  assert.equal(vm.runInContext('troop.movement.totalDays',ctx),6);
});

test('troop interface provides all bordering wartime nations for frontline selection', () => {
  const source=fs.readFileSync(path.join(__dirname,'..','src','troops','joukko_kayttoliittyma.html'),'utf8');
  assert.match(source,/data\.borderingNationIds/);
  assert.match(source,/dataset\.enemyId=choice\.id/);
  assert.match(source,/action:'set-frontline'/);
});

test('unit interface displays selections and opens frontline choices on demand', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','troops','joukko_kayttoliittyma.html'),'utf8');
  const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  const ctx=vm.createContext({console});
  vm.runInContext(`
    class Element {
      constructor(){
        this.children=[]; this.dataset={}; this.listeners={}; this.attributes={};
        this.classList={toggle:()=>{},add:()=>{}};
      }
      appendChild(child){this.children.push(child); return child;}
      append(...children){this.children.push(...children);}
      replaceChildren(){this.children=[];}
      setAttribute(name,value){this.attributes[name]=value;}
      addEventListener(name,listener){this.listeners[name]=listener;}
      querySelector(selector){
        const action=selector.match(/data-action="([^"]+)"/)[1];
        return this.children.find(child=>child.dataset.action===action);
      }
      closest(){return this;}
    }
    const elements={};
    ['state-name','empty','status','selection','units','command-actions','frontline-options']
      .forEach(id=>elements[id]=new Element());
    ['select-all-units','clear-selected-units','set-frontline','auto-advance'].forEach(action=>{
      const button=new Element(); button.dataset.action=action;
      elements['command-actions'].appendChild(button);
    });
    const document={getElementById:id=>elements[id],createElement:()=>new Element()};
    const messages=[],listeners={};
    const parent={postMessage:message=>messages.push(message)};
    const window={parent,GROUND_UNITS:{infantry:{name:'Infantry',maxHealth:100}},ECONOMY:{formatMoney:n=>n},
      addEventListener:(name,listener)=>{listeners[name]=listener;}};
    ${script}
    const state={type:'troop-interface-state',regionId:'a',name:'A',controllable:true,
      units:[{id:1,type:'infantry',count:2}],selectedUnitIds:[1],
      selectedSummary:'Selected: 2 units in 1 groups · Infantry ×2 (A)',
      borderingNationIds:[{id:'x',name:'X'},{id:'y',name:'Y'}],moveTargets:[]};
    listeners.message({source:parent,data:state});
  `,ctx);
  assert.match(vm.runInContext("elements.selection.textContent",ctx),/Infantry ×2 \(A\)/);
  assert.equal(vm.runInContext("elements['frontline-options'].hidden",ctx),true);
  vm.runInContext(`
    const command=elements['command-actions'];
    const frontline=command.querySelector('[data-action="set-frontline"]');
    command.listeners.click({target:frontline});
  `,ctx);
  assert.equal(vm.runInContext("elements['frontline-options'].hidden",ctx),false);
  assert.deepEqual(Array.from(vm.runInContext("elements['frontline-options'].children.map(button=>button.textContent)",ctx)),['X','Y']);
  vm.runInContext(`
    listeners.message({source:parent,data:state});
    const options=elements['frontline-options'];
    options.listeners.click({target:options.children[1]});
  `,ctx);
  assert.equal(vm.runInContext("messages[0].enemyId",ctx),'y');
  assert.equal(vm.runInContext("messages[0].action",ctx),'set-frontline');
});

test('AI moves troops toward the nation attacking its territory', () => {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','tekoaly_sotavoima.js'),'utf8');
  const ctx=vm.createContext({window:{},Math,getEventModifier:()=>1});
  vm.runInContext(`
    const me='player';
    const nationIds=['ai','player'];
    const ids=['home','border','enemy'];
    const owner={home:'ai',border:'ai',enemy:'player'};
    const regionIdsByOwner=new Map([['ai',new Set(['home','border'])],['player',new Set(['enemy'])]]);
    const neighborsByRegion=new Map([
      ['home',new Set(['border'])],
      ['border',new Set(['home','enemy'])],
      ['enemy',new Set(['border'])]
    ]);
    const R={home:{name:'Home'},border:{name:'Border'},enemy:{name:'Enemy'}};
    const regionBuildings=new Map(['home','border','enemy'].map(id=>[id,{railway:0}]));
    const troop={id:1,movement:null};
    const troopsByRegion=new Map([['home',[troop]],['border',[]],['enemy',[]]]);
    const troopMovements=new Map();
    const cancelTroopMovement=()=>{};
    const getTroopSpeed=()=>4;
    ${section('function getTroopTravelSchedule(', 'function startTroopMovementToOwnedRegion(')}
    ${aiSource}
  `,ctx);
  assert.equal(vm.runInContext("window.AI_MILITARY.onAttack('ai','player')",ctx),true);
  assert.equal(vm.runInContext("troopMovements.has(1)",ctx),true);
  assert.equal(vm.runInContext("troopMovements.get(1).destinationId",ctx),'border');
  assert.equal(vm.runInContext("troopMovements.get(1).totalDays",ctx),6);
  assert.equal(vm.runInContext("window.AI_MILITARY.aiFrontlines.get('ai')",ctx),'player');
});

test('declaring war immediately assigns an AI frontline and moves troops to the border', () => {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','tekoaly_sotavoima.js'),'utf8');
  const diplomacy=fs.readFileSync(path.join(__dirname,'..','src','modules','diplomatia.js'),'utf8');
  const ctx=vm.createContext({window:{},Math,getEventModifier:()=>1});
  vm.runInContext(`
    const me='player',id='ai',sel='border',action='declare-war';
    const nationIds=['player','ai'],GameTime={onDay:()=>{}};
    const owner={home:'ai',border:'ai',enemy:'player'};
    const regionIdsByOwner=new Map([['ai',new Set(['home','border'])],['player',new Set(['enemy'])]]);
    const neighborsByRegion=new Map([
      ['home',new Set(['border'])],
      ['border',new Set(['home','enemy'])],
      ['enemy',new Set(['border'])]
    ]);
    const R={home:{name:'Home'},border:{name:'Border'},enemy:{name:'Enemy'}};
    const regionBuildings=new Map();
    const troop={id:1};
    const troopsByRegion=new Map([['home',[troop]],['border',[]],['enemy',[]]]);
    const troopMovements=new Map(),activeWars=new Map();
    const justifiedWarGoals=new Map([['ai',{regionIds:new Set(['border'])}]]);
    const warGoalJustifications=new Map([['ai',{complete:false}]]);
    const cancelTroopMovement=()=>{};
    const $=()=>({addEventListener:()=>{}});
    const getTroopSpeed=()=>4;
    ${section('function getTroopTravelSchedule(', 'function startTroopMovementToOwnedRegion(')}
    const render=()=>{};
    const console={error:()=>{}};
    ${aiSource}
    ${diplomacy}
    function declareWar(){
      ${section("if(action==='declare-war'){", "}else if(action==='recruit-aircraft'||action==='recruit-ship'){")}
      }
    }
    declareWar();
  `,ctx);
  assert.equal(vm.runInContext("activeWars.has('ai')",ctx),false);
  assert.equal(vm.runInContext("window.AI_MILITARY.aiFrontlines.has('ai')",ctx),false);
  vm.runInContext("warGoalJustifications.get('ai').complete=true; declareWar();",ctx);
  assert.equal(vm.runInContext("activeWars.has('ai')",ctx),true);
  assert.equal(vm.runInContext("window.AI_MILITARY.aiFrontlines.get('ai')",ctx),'player');
  assert.equal(vm.runInContext("troopMovements.get(1).destinationId",ctx),'border');
});

test('AI recruitment adds infantry or tanks during attacks and when monthly income is positive', () => {
  const source=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','tekoaly_sotavoima.js'),'utf8');
  assert.ok(source.includes("'infantry','tank'"));
  assert.ok(source.includes('recruitWhenAttacked'));
  assert.ok(source.includes('processPeaceRecruitment'));
  assert.ok(source.includes('economy.netIncome<=0'));
  assert.ok(source.includes("date.getUTCDate()!==1"));
});

test('AI starts auto advance only with at least 20 percent troop advantage', () => {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','tekoaly_sotavoima.js'),'utf8');
  const ctx=vm.createContext({window:{},Math,getEventModifier:()=>1});
  vm.runInContext(`
    const nationIds=['ai','enemy'];
    const me='enemy';
    const owner={border:'ai',enemy1:'enemy',enemy2:'enemy'};
    const regionIdsByOwner=new Map([['ai',new Set(['border'])],['enemy',new Set(['enemy1','enemy2'])]]);
    const neighborsByRegion=new Map([
      ['border',new Set(['enemy1'])],
      ['enemy1',new Set(['border'])],
      ['enemy2',new Set(['border'])]
    ]);
    const R={border:{name:'Border'},enemy1:{name:'Enemy 1'},enemy2:{name:'Enemy 2'}};
    const regionBuildings=new Map([['border',{railway:0}],['enemy1',{railway:0}],['enemy2',{railway:0}]]);
    const troopsByRegion=new Map([
      ['border',[{id:1,count:3,type:'infantry'}]],
      ['enemy1',[{id:2,count:1,type:'infantry'}]],
      ['enemy2',[{id:3,count:1,type:'infantry'}]]
    ]);
    const troopMovements=new Map();
    const getTroopCount=troop=>troop.count||1;
    const getTroopHealth=troop=>troop.health??(troop.count||1)*1200;
    const GROUND_UNITS={infantry:{name:'Infantry',maxHealth:1200,manpower:10000,money:250000}};
    let nextTroopId=10;
    const createTroop=(type,count=1)=>({
      id:nextTroopId++,
      type,
      count,
      health:GROUND_UNITS[type].maxHealth*count,
      maxHealth:GROUND_UNITS[type].maxHealth*count
    });
    const getTroopSpeed=()=>4;
    ${section('function getTroopTravelSchedule(', 'function startTroopMovementToOwnedRegion(')}
    ${aiSource}
  `,ctx);
  vm.runInContext("troopsByRegion.get('enemy1')[0].count=3",ctx);
  assert.equal(vm.runInContext("window.AI_MILITARY.startAutoAdvance('ai','enemy')",ctx),false);
  vm.runInContext("troopsByRegion.get('enemy1')[0].count=1",ctx);
  assert.equal(vm.runInContext("window.AI_MILITARY.startAutoAdvance('ai','enemy')",ctx),true);
  assert.equal(vm.runInContext("[...troopMovements.values()][0].totalDays",ctx),6);
});

test('AI spreads troop stacks evenly and surrender cancels both-war movement', () => {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','tekoaly_sotavoima.js'),'utf8');
  assert.ok(aiSource.includes('base=Math.floor(count/parts)'));
  assert.ok(aiSource.includes('borderRegions[0]'));
  assert.ok(aiSource.includes('function endWar(nationId,enemyId,'));
  const eventsSource=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  assert.ok(eventsSource.includes('endWorldWar(activeWars.get(enemyId)?.war)'));
});

test('frontlines use all bordering nations during peace and auto advance stays war-only', () => {
  const rendering=fs.readFileSync(path.join(__dirname,'..','src','modules','piirto.js'),'utf8');
  const html=fs.readFileSync(path.join(__dirname,'..','src','troops','joukko_kayttoliittyma.html'),'utf8');
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  assert.ok(rendering.includes('getPlayerBorderingNationIds()'));
  assert.ok(rendering.includes('canAutoAdvance:isAtWarWith(frontlineTargetId)'));
  assert.match(html,/!data\.canAutoAdvance/);
  assert.ok(events.includes('if(owner[neighborId]!==me)nations.add(owner[neighborId])'));
});

test('military management lists troops from every player-controlled state', () => {
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  assert.ok(events.includes("[...troopsByRegion.entries()].flatMap"));
  assert.ok(events.includes('owner[regionId]!==me'));
  assert.ok(events.includes('R[regionId].name'));
});

test('control buttons open their panel on every click without staying pressed', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','nation_control','ohjaus.html'),'utf8');
  const start=html.indexOf("if (button.dataset.action === 'management-tab') {");
  const end=html.indexOf("if (button.dataset.action === 'recruit-unit') {",start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const messages=[],window={parent:{postMessage:message=>messages.push(message)}};
    function click(tab){
      const button={dataset:{action:'management-tab',tab}};
      ${html.slice(start,end)}
    }
    ['overview','military','construction','recruit','alliances','alliances'].forEach(click);
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext('messages.map(message=>message.tab)',ctx)),
    ['overview','military','construction','recruit','alliances','alliances']);
  const tabs=html.slice(html.indexOf("tabs.className = 'management-tabs'"),html.indexOf('details.appendChild(tabs);'));
  assert.doesNotMatch(tabs,/aria-pressed/);
  assert.doesNotMatch(tabs,/\['debug', 'Debug'\]/);
  assert.match(html,/id="alliance-tab"[^>]*data-tab="alliances"/);
});

test('foreign diplomacy offers war goals without instant annex buttons', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','nation_control','ohjaus.html'),'utf8');
  const start=html.indexOf('    function render(state) {');
  const end=html.indexOf("    control.addEventListener('click'",start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(tag=''){this.tag=tag;this.children=[];this.dataset={};this.classList={toggle:()=>{},remove:()=>{}};}
      appendChild(child){this.children.push(child);}
      append(...children){this.children.push(...children);}
      replaceChildren(){this.children=[];}
      addEventListener(){}
    }
    const document={createElement:tag=>new Element(tag),createTextNode:text=>({textContent:text})};
    const window={ECONOMY:{formatMoney:value=>String(value)}};
    const nationControls={},germanControls={},czechControls={},yugoslavControls={},nordicControls={};
    const playerName={},stat={},warJustification={},warJustificationTitle={},warJustificationText={},warJustificationProgress={};
    const details=new Element(),modeTitle={},warGoalPanel={},warStatus={},warGoalTarget={},warGoalRegions=new Element(),annexFully={},declareWar={},warStatusText={};
    const sendTroopState=()=>{},renderDecisions=()=>{},addParagraph=(parent,text)=>parent.appendChild({textContent:text});
    let latestState=null,activeTabRegionId=null,constructionNotice='',warGoalDraft=null;
    ${html.slice(start,end)}
    const state={playerId:'player',playerName:'Player',heldCount:1,totalRegions:2,
      selected:{id:'foreign',name:'Foreign',ownerId:'enemy',ownerName:'Enemy',coreName:'Enemy',
        enemyTreasury:100,enemyRegions:[{id:'foreign',name:'Foreign'}],atWar:false}};
    render(state);
  `,ctx);
  assert.equal(vm.runInContext("details.children.filter(child=>child.tag==='button').length",ctx),1);
  assert.equal(vm.runInContext('warGoalPanel.hidden',ctx),false);
  assert.equal(vm.runInContext('warGoalRegions.children.length',ctx),1);
  vm.runInContext('state.selected.atWar=true; render(state)',ctx);
  assert.equal(vm.runInContext('warGoalPanel.hidden',ctx),true);
  assert.equal(vm.runInContext('warStatus.hidden',ctx),false);
});

test('removed annex actions cannot transfer territory', () => {
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const start=events.indexOf('  if(event.source!==controlPanel.contentWindow||!event.data)return;');
  const end=events.indexOf('\n});',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const errors=[],console={error:message=>errors.push(message)};
    const controlPanel={contentWindow:{}},owner={foreign:'enemy'},me='player',sel='foreign';
    const regionIdsByOwner=new Map([['enemy',new Set(['foreign'])]]);
    const hasAdjacentTerritory=()=>true,setRegionOwner=(id,nation)=>{owner[id]=nation;};
    const updateControlledPopulations=()=>{},postEconomyState=()=>{},render=()=>{};
    function receive(requestAction){
      const event={source:controlPanel.contentWindow,data:{type:'control-action',action:requestAction,id:'foreign'}};
      ${events.slice(start,end)}
    }
    receive('annex'); receive('annex-nation');
  `,ctx);
  assert.equal(vm.runInContext('owner.foreign',ctx),'enemy');
  assert.equal(vm.runInContext('errors.length',ctx),2);
  assert.ok(vm.runInContext("errors.every(message=>message.startsWith('Unknown control panel action'))",ctx));
});

test('war goal menu preserves checked regions across daily rerenders', () => {
  const control=fs.readFileSync(path.join(__dirname,'..','src','nation_control','ohjaus.html'),'utf8');
  assert.ok(control.includes('let warGoalDraft = null'));
  assert.ok(control.includes('warGoalDraft.regionIds.has(region.id)'));
  assert.ok(control.includes('checkbox.checked = checked'));
  assert.ok(control.includes("checkbox.addEventListener('change'"));
});

test('war goal stays selected during justification and declare waits for completion', () => {
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  assert.ok(events.includes('warGoalJustifications.set(id'));
  const justify=events.slice(events.indexOf("}else if(action==='justify-war-goal'){"),
    events.indexOf("}else if(action==='declare-war'){"));
  assert.ok(!justify.includes("justifiedWarGoals.delete(id)"));
  assert.ok(events.includes('||!warGoalJustifications.get(id)?.complete'));
});

test('peace menu contains war flags, war name, casualties and peace requirements', () => {
  const map=fs.readFileSync(path.join(__dirname,'..','src','map','kartta.html'),'utf8');
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  assert.match(map,/id="peace-own-flag"/);
  assert.match(map,/id="peace-enemy-flag"/);
  assert.match(map,/id="peace-war-name"/);
  assert.match(map,/id="peace-casualties"/);
  assert.match(map,/id="surrender"/);
  assert.ok(events.includes('peace-requirements'));
  assert.ok(events.includes('getWarSurrenderProgress'));
  assert.ok(events.includes('getNationCasualties'));
});

test('move highlighting computes reachable regions once per render', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const ids=['start','owned','enemy','island'],me='player';
    const owner={start:me,owned:me,enemy:'enemy',island:me};
    const toggles={};
    const regions=new Map(ids.map(id=>[id,{classList:{toggle:(name,value)=>{toggles[id]=value;}}}]));
    let troopMoveSelection={fromRegionId:'start'},ownedCalls=0,warCalls=0;
    const getOwnedMoveTargets=()=>{ownedCalls++;return ['owned'];};
    const getWarMoveTargets=()=>{warCalls++;return ['enemy'];};
    const renderTroopMarkers=()=>{},renderSupportMarkers=()=>{},postLawsState=()=>{},postEconomyState=()=>{};
    const updateWarWidget=()=>{},postControlState=()=>{},postTroopInterfaceState=()=>{};
    const refreshManagementPanel=()=>{};
    let moveTargetsDirty=true,lastMoveSelectionSignature=null;
    const troopMarkersDirty=false,supportMarkersDirty=false;
    const activeManagementTab=null;
    ${section('function renderFrame({regionIds,updateBorders,updateLabels})', 'function render(options={})')}
    renderFrame({regionIds:[],updateBorders:false,updateLabels:false});
  `,ctx);
  assert.equal(vm.runInContext('ownedCalls',ctx),1);
  assert.equal(vm.runInContext('warCalls',ctx),1);
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('toggles',ctx))),
    {start:false,owned:true,enemy:true,island:false});
  vm.runInContext('troopMoveSelection=null; renderFrame({regionIds:[],updateBorders:false,updateLabels:false})',ctx);
  assert.equal(vm.runInContext('Object.values(toggles).some(Boolean)',ctx),false);
});

test('labels follow remaining territory and region colors use the actual owner', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    const owner={player:'player',enemy:'player',other:'enemy'};
    const initialOwner={player:'player',enemy:'enemy',other:'enemy'};
    const initialCount={player:1,enemy:2};
    const regionIdsByOwner=new Map([['player',new Set(['player','enemy'])],['enemy',new Set(['other'])]]);
    const geometry=id=>({id,area:100,point:{x:id==='player'?100:id==='enemy'?200:700,y:200},path:{isPointInFill:()=>false}});
    const regionGeometry=new Map(['player','enemy','other'].map(id=>[id,geometry(id)]));
    const label=(left)=>({style:{},getBoundingClientRect:()=>({left,right:left+50,top:200,bottom:220,width:50})});
    const labelRecords=[
      {id:'player',label:label(100)},
      {id:'enemy',label:label(700)}
    ];
    const dirtyLabels=new Set(['player','enemy']);
    const svg={
      getBoundingClientRect:()=>({left:0,top:0,right:1000,bottom:1000}),
      getScreenCTM:()=>({}),
      createSVGPoint:()=>({matrixTransform(){return {x:this.x,y:this.y};}})
    };
    const N={player:{},enemy:{}},vb={w:500},MIN_MAP_ZOOM_WIDTH=40;
    const CITY_SHRINK_START_WIDTH=400,CITY_SHRINK_END_WIDTH=50,COUNTRY_LABEL_CLOSE_ZOOM_SHRINK=0.15;
    const isMapPreview=false,me='player';
    ${section('function updateLabelTerritories(){', 'function renderTroopMarkers(){')}
    updateLabelTerritories(); layoutLabels();
  `, ctx);
  assert.equal(vm.runInContext("labelRecords[1].label.style.display", ctx), 'block');
  vm.runInContext("regionIdsByOwner.get('enemy').clear(); dirtyLabels.add('enemy'); updateLabelTerritories(); layoutLabels()", ctx);
  assert.equal(vm.runInContext("labelRecords[1].label.style.display", ctx), 'none');

  vm.runInContext(`
    const ids=['enemy','other'],sel=null,troopMoveSelection=null;
    const constructionMarkers=new Map(),isAtWarWith=()=>false;
    const colors={player:'#123456',enemy:'#abcdef'},col=id=>colors[owner[id]];
    const regions=new Map(ids.map(id=>[id,{style:{},classList:{toggle:()=>{}}}]));
    const renderTroopMarkers=()=>{},renderSupportMarkers=()=>{},renderShipMarkers=()=>{},renderAircraftMarkers=()=>{},postLawsState=()=>{},postEconomyState=()=>{};
    const updateWarWidget=()=>{},postControlState=()=>{},postTroopInterfaceState=()=>{};
    const refreshManagementPanel=()=>{},moveTargetsDirty=false,lastMoveSelectionSignature='';
    const troopMarkersDirty=false,supportMarkersDirty=false;
    const getOwnedMoveTargets=()=>[],getWarMoveTargets=()=>[];
    const activeManagementTab=null;
    ${section('function renderFrame({regionIds,updateBorders,updateLabels})', 'function render(options={})')}
    renderFrame({regionIds:ids,updateBorders:false,updateLabels:false});
  `, ctx);
  assert.equal(vm.runInContext("regions.get('enemy').style.fill", ctx), '#123456');
  assert.equal(vm.runInContext("regions.get('other').style.fill", ctx), '#abcdef');
});
