const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing section: ${start}`);
  return source.slice(first, last);
}
function game() {
  const ctx = vm.createContext({ window: {}, DOMPoint: class { constructor(x, y) { this.x=x; this.y=y; } } });
  for (const file of ['Air.js', 'troops.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', file), 'utf8'), ctx);
  }
  vm.runInContext(`
    const me='player',owner={home:'player',friendly:'player',enemy:'enemy',neutral:'neutral'};
    const regionIdsByOwner=new Map([
      ['player',new Set(['home','friendly'])],['enemy',new Set(['enemy'])],['neutral',new Set(['neutral'])]
    ]);
    const R={home:{name:'Home',lp:[10,10]},friendly:{name:'Friendly',lp:[40,10]},enemy:{name:'Enemy',lp:[90,10]},neutral:{name:'Neutral',lp:[70,10]}};
    const cityById=new Map([
      ['base',{id:'base',city:'Base',regionId:'home',x:10,y:10}],
      ['other',{id:'other',city:'Other',regionId:'friendly',x:50,y:10}],
      ['far',{id:'far',city:'Far',regionId:'friendly',x:600,y:10}]
    ]);
    const cityBuildings=new Map([['base',{airport:1}],['other',{airport:1}],['far',{airport:1}]]);
    const regionBuildings=new Map([['enemy',{factory:2}]]);
    const constructionDamage=new Map(),constructionPositions=new Map(),constructionPurchases=new Map(),constructionIncome=new Map();
    const AIR_STRIKE_BUILDING_HEALTH=2000,CONSTRUCTION_TYPES={factory:{name:'Factory'},airport:{name:'Airport'}};
    const constructionMarkerKey=(region,building,city)=>JSON.stringify([region,building,city]);
    const getConstructionProjects=()=>[],syncConstructionMarker=()=>{};
    const troopsByRegion=new Map(Object.keys(owner).map(id=>[id,[]]));
    const regions=new Map([
      ['friendly',{isPointInFill:p=>p.x>=30&&p.x<60}],
      ['neutral',{isPointInFill:p=>p.x>=60&&p.x<80}],
      ['enemy',{isPointInFill:p=>p.x>=80&&p.x<120}]
    ]);
    const neighborsByRegion=new Map(Object.keys(owner).map(id=>[id,new Set()]));
    const citiesByRegion=new Map(),dirtyLabels=new Set(),entrenchmentByRegion=new Map(),constructionMarkers=new Map();
    const troopMovements=new Map(),selectedTroopIds=new Set(),frontlineAssignments=new Map(),ships=[];
    const NAVAL_ASSETS={Frigate:{name:'Frigate',maxHealth:4000,upkeep:3500,manpower:150}},MAPW=1000,MAPH=1000,isMapPreview=true;
    let sel='home',nextTroopId=1,selectedShipId=null,troopMoveSelection=null,manpower=100000;
    const pendingConstructionPlacement=null,autoAdvanceEnabled=false,frontlineEnabledEnemyId=null;
    const wars=new Set(),isAtWarWith=id=>wars.has(id),$=()=>({});
    const treasury={balance:10000000,total:()=>treasury.balance,spend:(_,cost)=>{treasury.balance-=cost;}};
    const getAvailableManpower=()=>manpower,getGarrisonSize=()=>0,processTroopRegeneration=()=>false;
    const statePortId=id=>'region:'+id,releasePortShips=()=>0,renderShipMarkers=()=>{},refreshAllBorders=()=>{},updateConstructionInterface=()=>{};
    const updateAircraftManagement=()=>{},showBattleMessage=()=>{},render=()=>{},postEconomyState=()=>{};
    ${section('const aircraft=[],aircraftLayer=', '// Rajat:')}
    ${section('function createTroop(', 'function getGarrisonSize(')}
    ${section('function getTroopCount(', 'let combatToastTimer=')}
    ${section('function ensureEnemyDefenders(', 'function getTroopTravelSchedule(')}
    ${section('function cancelTroopMovement(', 'function showBattleMessage(')}
    ${section('function captureBattledRegion(', 'function processWarGoalJustifications(')}
    ${section('function setRegionOwner(', 'function refreshAllBorders(')}
    ${section('function calculateManpowerUsed(', 'function getAvailableManpower(')}
    ${section('function calculateTroopUpkeep(', 'function calculateMonthlyEconomy(')}
  `, ctx);
  return ctx;
}
const run = (ctx, expression) => vm.runInContext(expression, ctx);

test('aircraft recruitment validates airport, money and manpower without charging on failure', () => {
  const ctx = game();
  run(ctx, "cityBuildings.get('base').airport=0");
  assert.equal(run(ctx, "recruitAircraft('home','Transport','base').success"), false);
  run(ctx, "cityBuildings.get('base').airport=1; treasury.balance=1");
  assert.match(run(ctx, "recruitAircraft('home','Transport','base').message"), /money/);
  run(ctx, 'treasury.balance=1000000; manpower=0');
  assert.match(run(ctx, "recruitAircraft('home','Transport','base').message"), /manpower/);
  run(ctx, 'manpower=100000');
  assert.equal(run(ctx, "recruitAircraft('home','constructor','base').success"), false);
  assert.equal(run(ctx, "recruitAircraft('home','Transport','base').success"), true);
  assert.equal(run(ctx, 'treasury.balance'), 500000);
  assert.equal(run(ctx, 'aircraft[0].ownerId'), 'player');
});

test('each aircraft can reach its increased range but not beyond it', () => {
  const ctx = game();
  for (const [type, range] of [['Fighter', 360], ['Stealth_Fighter', 440], ['Bomber', 600], ['GroundAttack', 360], ['Transport', 480]]) {
    ctx.type = type;
    ctx.range = range;
    assert.equal(run(ctx, "aircraftInRange({type,baseCityId:'base'},{x:10+range,y:10})"), true, type);
    assert.equal(run(ctx, "aircraftInRange({type,baseCityId:'base'},{x:11+range,y:10})"), false, type);
  }
});

test('range, movement, recall, rebasing and airport loss preserve aircraft ownership', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base')");
  assert.equal(run(ctx, "aircraftInRange(aircraft[0],{x:490,y:10})"), true);
  assert.equal(run(ctx, "aircraftInRange(aircraft[0],{x:491,y:10})"), false);
  assert.equal(run(ctx, "manageAircraft(1,'far','recall').success"), false);
  assert.equal(run(ctx, "manageAircraft(1,'other','recall').success"), true);
  run(ctx, 'processAircraftMovements()');
  assert.equal(run(ctx, 'aircraft[0].x'), 20);
  run(ctx, 'processAircraftMovements(); processAircraftMovements(); processAircraftMovements()');
  assert.equal(run(ctx, "aircraft[0].grounded && aircraft[0].baseCityId==='other'"), true);
  assert.equal(run(ctx, "manageAircraft(1,'base','deploy').success"), false);
  assert.equal(run(ctx, "releaseAirportAircraft('other','player')"), 1);
  assert.equal(run(ctx, "aircraft[0].grounded===false && aircraft[0].ownerId==='player'"), true);
  assert.equal(run(ctx, "manageAircraft(1,'base','recall').success"), true);
  assert.equal(run(ctx, "releaseAirportAircraft('base','player')"), 1);
  assert.equal(run(ctx, 'aircraft[0].target'), null);
});

test('loading splits paratrooper stacks, keeps health and upkeep, and enforces the three-unit capacity', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base'); troopsByRegion.get('home').push(createTroop('paratrooper',6)); troopsByRegion.get('home')[0].health=3600");
  const before = run(ctx, "({used:calculateManpowerUsed(),upkeep:calculateTroopUpkeep('player')})");
  assert.equal(run(ctx, "loadAircraftTroops(aircraft[0],'base',1,3).success"), true);
  assert.equal(run(ctx, "aircraft[0].cargo[0].health"), 1800);
  assert.equal(run(ctx, "troopsByRegion.get('home')[0].health"), 1800);
  assert.equal(run(ctx, "aircraft[0].cargo[0].count"), 3);
  assert.equal(run(ctx, "calculateManpowerUsed()"), before.used);
  assert.equal(run(ctx, "calculateTroopUpkeep('player')"), before.upkeep);
  assert.equal(run(ctx, "loadAircraftTroops(aircraft[0],'base',1,1).success"), false);
  run(ctx, "aircraft[0].cargo=[]; troopsByRegion.get('home')[0].movement={}");
  assert.equal(run(ctx, "loadAircraftTroops(aircraft[0],'base',1,1).success"), false);
});

test('drops reject water and neutral land while preserving cargo, and deploy on friendly land', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base'); troopsByRegion.get('home').push(createTroop('paratrooper',2)); loadAircraftTroops(aircraft[0],'base',1,2)");
  run(ctx, 'aircraft[0].x=200');
  assert.equal(run(ctx, 'dropAircraftTroops(aircraft[0]).success'), false);
  run(ctx, 'aircraft[0].x=70');
  assert.equal(run(ctx, 'dropAircraftTroops(aircraft[0]).success'), false);
  assert.equal(run(ctx, 'aircraft[0].cargo[0].count'), 2);
  run(ctx, 'aircraft[0].x=40');
  assert.equal(run(ctx, 'dropAircraftTroops(aircraft[0]).success'), true);
  assert.equal(run(ctx, "troopsByRegion.get('friendly')[0].count"), 2);
  assert.equal(run(ctx, 'aircraft[0].cargo.length'), 0);
  assert.equal(run(ctx, 'calculateManpowerUsed()'), 20100);
});

test('wartime drops participate in ground battles and capture without duplicating troops', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base'); troopsByRegion.get('home').push(createTroop('paratrooper',2)); loadAircraftTroops(aircraft[0],'base',1,2); aircraft[0].x=90");
  assert.equal(run(ctx, 'dropAircraftTroops(aircraft[0]).success'), false);
  run(ctx, "wars.add('enemy'); troopsByRegion.get('enemy').push(createTroop('infantry',1))");
  assert.equal(run(ctx, 'dropAircraftTroops(aircraft[0]).success'), true);
  assert.equal(run(ctx, "troopsByRegion.get('enemy').length"), 1);
  run(ctx, 'processTroopMovements()');
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health<1200"), true);
  run(ctx, "troopsByRegion.get('enemy').length=0; processTroopMovements()");
  assert.equal(run(ctx, 'owner.enemy'), 'player');
  assert.equal(run(ctx, "troopsByRegion.get('enemy').length"), 1);
  assert.equal(run(ctx, "troopsByRegion.get('home').length"), 0);
  assert.equal(run(ctx, 'troopMovements.size'), 0);
});

test('airborne landings in empty enemy states must defeat a defender before capturing', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base'); troopsByRegion.get('home').push(createTroop('paratrooper',2)); loadAircraftTroops(aircraft[0],'base',1,2); aircraft[0].x=90; wars.add('enemy')");
  assert.equal(run(ctx, 'dropAircraftTroops(aircraft[0]).success'), true);
  assert.equal(run(ctx, "troopsByRegion.get('enemy').length"), 1);
  assert.equal(run(ctx, 'owner.enemy'), 'enemy');
  run(ctx, 'processTroopMovements()');
  assert.equal(run(ctx, 'owner.enemy'), 'enemy');
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health<1200"), true);
  assert.equal(run(ctx, "troopsByRegion.get('home')[0].health<2800"), true);
  run(ctx, "for(let day=0;day<1000&&owner.enemy!=='player'&&troopMovements.size;day++)processTroopMovements()");
  assert.equal(run(ctx, 'owner.enemy'), 'player');
  assert.equal(run(ctx, "troopsByRegion.get('enemy').length"), 1);
  assert.equal(run(ctx, "troopsByRegion.get('home').length"), 0);
});

test('airborne attacks relocate if their staging state is lost and stop after peace', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base'); troopsByRegion.get('home').push(createTroop('paratrooper')); loadAircraftTroops(aircraft[0],'base',1,1); aircraft[0].x=90; wars.add('enemy'); dropAircraftTroops(aircraft[0]); setRegionOwner('home','enemy')");
  assert.equal(run(ctx, "troopsByRegion.get('friendly')[0].movement.fromRegionId"), 'friendly');
  assert.equal(run(ctx, "troopsByRegion.get('home').length"), 0);
  run(ctx, "wars.clear(); processTroopMovements()");
  assert.equal(run(ctx, "troopsByRegion.get('friendly')[0].movement"), undefined);
  assert.equal(run(ctx, "owner.enemy"), 'enemy');
});

test('aircraft markers avoid the base icon and destinations persist until arrival', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.attributes={};this.children=[];this.dataset={};this.classList={add:()=>{}};}
      setAttribute(name,value){this.attributes[name]=String(value);}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      remove(){this.removed=true;}
    }
    const me='player',svgNamespace='svg',document={createElementNS:()=>new Element()};
    const svg={getScreenCTM:()=>({a:2})},shipDestinationLayer=new Element();
    const marker=new Element(); marker.dataset.aircraftId='1';
    const aircraftLayer={querySelectorAll:()=>[marker]},aircraftDestinationMarkers=new Map();
    const cityById=new Map([['base',{x:10,y:20}]]);
    const aircraft=[{id:1,ownerId:'player',baseCityId:'base',x:10,y:20,target:{x:50,y:60}}];
    ${section('function updateAircraftMarkerSizes(', 'function selectAircraft(')}
    syncAircraftDestinations();updateAircraftMarkerSizes();
    const destination=aircraftDestinationMarkers.get(1);
  `, ctx);
  assert.equal(run(ctx, 'marker.attributes.transform'), 'translate(28.666666666666668 20) scale(0.7777777777777778)');
  assert.equal(run(ctx, 'destination.attributes.transform'), 'translate(50 60) scale(0.5)');
  run(ctx, 'aircraft[0].target={x:70,y:80}; syncAircraftDestinations(); updateAircraftMarkerSizes()');
  assert.equal(run(ctx, 'aircraftDestinationMarkers.get(1)===destination'), true);
  assert.equal(run(ctx, 'destination.attributes.transform'), 'translate(70 80) scale(0.5)');
  run(ctx, 'aircraft[0].x=50; aircraft[0].y=60; aircraft[0].target=null; aircraft[0].attack={}; updateAircraftMarkerSizes()');
  assert.equal(run(ctx, 'marker.attributes.transform'), 'translate(62 60) scale(0.7777777777777778)');
  run(ctx, 'aircraft[0].target=null; syncAircraftDestinations()');
  assert.equal(run(ctx, 'destination.removed'), true);
});

test('strikes require a wartime target in range and a non-transport aircraft', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Transport','base'); recruitAircraft('home','Bomber','base'); troopsByRegion.get('enemy').push(createTroop('infantry')); const attack={kind:'troops',ownerId:'enemy',unitIds:[1]}");
  assert.equal(run(ctx, "orderAircraftAttack(aircraft[0],attack).success"), false);
  assert.equal(run(ctx, "orderAircraftAttack(aircraft[1],attack).success"), false);
  run(ctx, "wars.add('enemy'); R.enemy.lp=[900,10]");
  assert.equal(run(ctx, "orderAircraftAttack(aircraft[1],attack).success"), false);
  run(ctx, "R.enemy.lp=[90,10]");
  assert.equal(run(ctx, "orderAircraftAttack(aircraft[1],attack).success"), true);
});

test('aircraft fly to enemy troops and repeatedly strike until peace or destruction', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Bomber','base'); troopsByRegion.get('enemy').push(createTroop('infantry',2)); wars.add('enemy'); orderAircraftAttack(aircraft[0],{kind:'troops',ownerId:'enemy',unitIds:[1]})");
  run(ctx, 'processAircraftMovements()');
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health"), 2400);
  run(ctx, 'for(let i=0;i<5;i++)processAircraftMovements()');
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health"), 1600);
  run(ctx, 'processAircraftMovements()');
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health"), 800);
  run(ctx, "wars.clear(); processAircraftMovements()");
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health"), 800);
  assert.equal(run(ctx, 'aircraft[0].attack'), null);
});

test('destroyed troop stacks are removed and recalling cancels an active attack', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Bomber','base'); troopsByRegion.get('enemy').push(createTroop('infantry')); wars.add('enemy'); aircraft[0].x=90; orderAircraftAttack(aircraft[0],{kind:'troops',ownerId:'enemy',unitIds:[1]}); processAircraftMovements(); processAircraftMovements()");
  assert.equal(run(ctx, "troopsByRegion.get('enemy').length"), 0);
  run(ctx, 'processAircraftMovements()');
  assert.equal(run(ctx, 'aircraft[0].attack'), null);
  run(ctx, "troopsByRegion.get('enemy').push(createTroop('infantry')); orderAircraftAttack(aircraft[0],{kind:'troops',ownerId:'enemy',unitIds:[2]}); manageAircraft(1,'base','recall'); processAircraftMovements()");
  assert.equal(run(ctx, "troopsByRegion.get('enemy')[0].health"), 1200);
  assert.equal(run(ctx, 'aircraft[0].attack'), null);
});

test('aircraft track enemy ships and sink them without damaging friendly ships', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Bomber','base'); wars.add('enemy'); ships.push({id:1,type:'Frigate',ownerId:'enemy',x:10,y:10,health:1500,route:[]},{id:2,type:'Frigate',ownerId:'player',x:10,y:10,health:4000,route:[]}); orderAircraftAttack(aircraft[0],{kind:'ship',shipId:1,ownerId:'enemy'}); processAircraftMovements()");
  assert.equal(run(ctx, 'ships[0].health'), 700);
  run(ctx, 'ships[0].x=20; processAircraftMovements()');
  assert.equal(run(ctx, 'ships.length'), 1);
  assert.equal(run(ctx, "ships[0].ownerId"), 'player');
  assert.equal(run(ctx, 'ships[0].health'), 4000);
  run(ctx, 'processAircraftMovements()');
  assert.equal(run(ctx, 'aircraft[0].attack'), null);
});

test('building strikes accumulate damage and remove levels and purchase records', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Bomber','base'); wars.add('enemy'); const key=constructionMarkerKey('enemy','factory',null); constructionPositions.set(key,{x:10,y:10}); constructionPurchases.set(key,[{cost:100},{cost:200}]); constructionIncome.set(key,500); orderAircraftAttack(aircraft[0],{kind:'building',ownerId:'enemy',regionId:'enemy',buildingId:'factory',cityId:null}); processAircraftMovements(); processAircraftMovements()");
  assert.equal(run(ctx, "regionBuildings.get('enemy').factory"), 2);
  assert.equal(run(ctx, 'constructionDamage.get(key)'), 1600);
  run(ctx, 'processAircraftMovements()');
  assert.equal(run(ctx, "regionBuildings.get('enemy').factory"), 1);
  assert.equal(run(ctx, 'constructionDamage.get(key)'), 400);
  assert.equal(run(ctx, 'constructionPurchases.get(key).length'), 1);
  run(ctx, 'processAircraftMovements(); processAircraftMovements(); processAircraftMovements()');
  assert.equal(run(ctx, "regionBuildings.get('enemy').factory"), 0);
  assert.equal(run(ctx, 'constructionDamage.has(key)||constructionPositions.has(key)||constructionPurchases.has(key)||constructionIncome.has(key)'), false);
});

test('destroying an airport releases aircraft grounded there', () => {
  const ctx = game();
  run(ctx, "recruitAircraft('home','Bomber','base'); wars.add('enemy'); cityById.set('enemyAirport',{id:'enemyAirport',city:'Enemy',regionId:'enemy',x:10,y:10}); cityBuildings.set('enemyAirport',{airport:1}); aircraft.push({id:2,type:'Fighter',ownerId:'enemy',baseCityId:'enemyAirport',x:10,y:10,grounded:true,target:null,cargo:[]}); const key=constructionMarkerKey('enemy','airport','enemyAirport'); constructionPositions.set(key,{x:10,y:10}); orderAircraftAttack(aircraft[0],{kind:'building',ownerId:'enemy',regionId:'enemy',buildingId:'airport',cityId:'enemyAirport'}); processAircraftMovements(); processAircraftMovements(); processAircraftMovements()");
  assert.equal(run(ctx, "cityBuildings.get('enemyAirport').airport"), 0);
  assert.equal(run(ctx, 'aircraft[1].grounded'), false);
  assert.equal(run(ctx, "aircraft[1].ownerId"), 'enemy');
});
