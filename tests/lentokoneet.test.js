const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {createGame,airDefinitions}=require('./helpers/tukipeli');

const run=(ctx,expression)=>vm.runInContext(expression,ctx);
const troops=fs.readFileSync(path.join(__dirname,'..','src','modules','joukot.js'),'utf8');
const support=fs.readFileSync(path.join(__dirname,'..','src','modules','tukijarjestelma.js'),'utf8');
const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
function section(source,start,end){
  const first=source.indexOf(start),last=source.indexOf(end,first);
  assert.ok(first>=0&&last>first,`Missing section: ${start}`);
  return source.slice(first,last);
}

function landingGame(){
  const ctx=vm.createContext({window:{},console,getEventModifier:()=>1,DOMPoint:class{constructor(x,y){this.x=x;this.y=y;}}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src','troops','joukot.js'),'utf8'),ctx);
  vm.runInContext(`
    const me='player',owner={home:'player',enemy:'enemy'};
    const regionIdsByOwner=new Map([['player',new Set(['home'])],['enemy',new Set(['enemy'])]]);
    const neighborsByRegion=new Map([['home',new Set(['enemy'])],['enemy',new Set(['home'])]]);
    const R={home:{name:'Home'},enemy:{name:'Enemy'}};
    const regions=new Map([['enemy',{isPointInFill:point=>point.x===90}]]);
    const cityById=new Map([['base',{id:'base',regionId:'home',city:'Base',x:10,y:10}]]);
    const troopsByRegion=new Map([['home',[]],['enemy',[]]]);
    const troopMovements=new Map(),frontlineAssignments=new Map(),selectedTroopIds=new Set();
    const citiesByRegion=new Map(),dirtyLabels=new Set(),entrenchmentByRegion=new Map(),constructionMarkers=new Map();
    const warCasualties=new Map([['player',0],['enemy',0]]);
    const activeWars=new Map([['enemy',{}]]),autoAdvanceEnabled=false,frontlineEnabledEnemyId=null,pendingConstructionPlacement=null;
    let nextTroopId=1,troopMoveSelection=null;
    const isAtWarWith=id=>activeWars.has(id),getGarrisonSize=()=>0;
    const nationsAtWar=(first,second)=>first!==second
      &&((first===me&&isAtWarWith(second))||(second===me&&isAtWarWith(first)));
    const processTroopRegeneration=()=>false,releaseSupportFacility=()=>{},refreshAllBorders=()=>{},
      updateConstructionInterface=()=>{},postEconomyState=()=>{},render=()=>{},showBattleMessage=()=>{};
    ${section(troops,'function createTroop(', 'function getGarrisonSize(')}
    ${section(troops,'function getTroopCount(', 'let combatToastTimer=')}
    ${section(troops,'function ensureEnemyDefenders(', 'function getTroopTravelSchedule(')}
    ${section(troops,'function cancelTroopMovement(', 'function showBattleMessage(')}
    ${section(troops,'function captureBattledRegion(', 'function processWarGoalJustifications(')}
    ${section(troops,'function setRegionOwner(', 'function refreshAllBorders(')}
    ${section(support,'function supportBase(', 'function supportInRange(')}
    ${section(support,'function supportEnemies(', 'function supportTarget(')}
    ${section(support,'function deploySupportCargo(', 'function processSupportAI(')}
    const plane={ownerId:'player',baseCityId:'base',x:90,y:10,target:null,grounded:false,cargo:[createTroop('paratrooper',2)]};
  `,ctx);
  return ctx;
}

test('each aircraft can reach its range but not beyond it',()=>{
  const ctx=createGame();
  for(const [type,definition] of Object.entries(airDefinitions)){
    ctx.type=type;
    ctx.range=definition.range;
    assert.equal(run(ctx,"supportInRange({type,baseCityId:'home'},{x:range,y:0},airDefinitions)"),true,type);
    assert.equal(run(ctx,"supportInRange({type,baseCityId:'home'},{x:range+1,y:0},airDefinitions)"),false,type);
  }
});

test('aircraft rebase and airport loss preserves ownership and cancels returns',()=>{
  const ctx=createGame();
  run(ctx,"cityById.set('other',{id:'other',regionId:'a',city:'Other',x:40,y:0});cityBuildings.set('other',{airport:1})");
  assert.equal(run(ctx,"manageSupportBase(attacker,'aircraft','other','recall').success"),true);
  run(ctx,'for(let day=0;day<4;day++)processSupportUnits()');
  assert.equal(run(ctx,"attacker.grounded&&attacker.baseCityId==='other'"),true);
  assert.equal(run(ctx,"manageSupportBase(attacker,'aircraft','other','deploy').success"),true);
  assert.equal(run(ctx,"manageSupportBase(attacker,'aircraft','home','recall').success"),true);
  run(ctx,"releaseSupportFacility('aircraft','home','player')");
  assert.equal(run(ctx,'attacker.target'),null);
  assert.equal(run(ctx,'attacker.ownerId'),'player');
});

test('loaded paratroopers retain manpower and upkeep',()=>{
  const ctx=createGame();
  run(ctx,`
    GROUND_UNITS.paratrooper.upkeep=5;
    attacker.type='Transport';troop.type='paratrooper';
    ${section(economy,'function calculateManpowerUsed(', 'function getAvailableManpower(')}
    ${section(economy,'function calculateTroopUpkeep(', 'function getRecruitmentDefinition(')}
  `);
  const before=run(ctx,"[calculateManpowerUsed(),calculateTroopUpkeep('player')]");
  assert.equal(run(ctx,'loadSupportCargo(attacker,10,2).success'),true);
  assert.deepEqual(Array.from(run(ctx,"[calculateManpowerUsed(),calculateTroopUpkeep('player')]")),Array.from(before));
  assert.equal(run(ctx,'attacker.cargo[0].health'),200);
  assert.equal(run(ctx,'troop.health'),100);
});

test('airborne drops reject water and neutral land but deploy on friendly land',()=>{
  const ctx=createGame();
  run(ctx,`
    attacker.type='Transport';troop.type='paratrooper';loadSupportCargo(attacker,10,2);
    owner.friendly='player';owner.neutral='neutral';troopsByRegion.set('friendly',[]);
    regions.set('neutral',{isPointInFill:point=>point.x===70});
    regions.set('friendly',{isPointInFill:point=>point.x===40});
    attacker.x=200;
  `);
  assert.equal(run(ctx,'dropSupportCargo(attacker).success'),false);
  run(ctx,'attacker.x=70');
  assert.equal(run(ctx,'dropSupportCargo(attacker).success'),false);
  assert.equal(run(ctx,'attacker.cargo[0].count'),2);
  run(ctx,'attacker.x=40');
  assert.equal(run(ctx,'dropSupportCargo(attacker).success'),true);
  assert.equal(run(ctx,"troopsByRegion.get('friendly')[0].count"),2);
  assert.equal(run(ctx,'attacker.cargo.length'),0);
});

test('airborne landings fight a defender before capturing an empty enemy state',()=>{
  const ctx=landingGame();
  assert.equal(run(ctx,'dropSupportCargo(plane).success'),true);
  assert.equal(run(ctx,"troopsByRegion.get('enemy').length"),1);
  assert.equal(run(ctx,'owner.enemy'),'enemy');
  run(ctx,'processTroopMovements()');
  assert.ok(run(ctx,"troopsByRegion.get('enemy')[0].health<1200"));
  assert.ok(run(ctx,"troopsByRegion.get('home')[0].health<2800"));
  run(ctx,"for(let day=0;day<1000&&owner.enemy!=='player'&&troopMovements.size;day++)processTroopMovements()");
  assert.equal(run(ctx,'owner.enemy'),'player');
  assert.equal(run(ctx,"troopsByRegion.get('enemy').length"),1);
  assert.equal(run(ctx,"troopsByRegion.get('home').length"),0);
  assert.equal(run(ctx,'troopMovements.size'),0);
});

test('transport aircraft cannot attack and fighters require a wartime target in range',()=>{
  const ctx=createGame();
  run(ctx,"attacker.type='Transport'");
  assert.equal(run(ctx,"orderSupportAttack(attacker,{kind:'troops',ownerId:'enemy',ids:[11]}).success"),false);
  run(ctx,"attacker.type='Fighter';activeWars.clear()");
  assert.equal(run(ctx,"orderSupportAttack(attacker,{kind:'troops',ownerId:'enemy',ids:[11]}).success"),false);
  run(ctx,"activeWars.set('enemy',{});R.b.lp=[200,0]");
  assert.equal(run(ctx,"orderSupportAttack(attacker,{kind:'troops',ownerId:'enemy',ids:[11]}).success"),false);
  run(ctx,'R.b.lp=[30,0]');
  assert.equal(run(ctx,"orderSupportAttack(attacker,{kind:'troops',ownerId:'enemy',ids:[11]}).success"),true);
});

test('destroying an airport releases aircraft grounded there',()=>{
  const ctx=createGame();
  run(ctx,`
    cityBuildings.get('enemy-base').airport=1;defender.grounded=true;
    const key=constructionMarkerKey('b','airport','enemy-base');
    constructionPositions.set(key,{x:30,y:0});
    fireSupportMissile(attacker,{x:30,y:0},
      {kind:'building',attacker:'player',ownerId:'enemy',regionId:'b',buildingId:'airport',cityId:'enemy-base'},1000);
    processSupportMissiles();
  `);
  assert.equal(run(ctx,"cityBuildings.get('enemy-base').airport"),0);
  assert.equal(run(ctx,'defender.grounded'),false);
  assert.equal(run(ctx,'defender.ownerId'),'enemy');
});
