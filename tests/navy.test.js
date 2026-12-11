const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first);
  return source.slice(first, last);
}
function game() {
  const ctx = vm.createContext({ window: {
    ECONOMY: { formatMoney: String },
    NAVAL_NAVIGATION: { findWaterRoute: (ship, point) => [point] }
  } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'navy.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'troops.js'), 'utf8'), ctx);
  vm.runInContext(`
    const ships=[], aircraft=[], me='player', owner={state:'player',enemy:'enemy',inland:'enemy'};
    const R={state:{name:'Home'},enemy:{name:'Enemy'},inland:{name:'Inland'}};
    const regionBuildings=new Map([['state',{port:0}]]);
    const troopsByRegion=new Map([['state',[]],['enemy',[]],['inland',[]]]),troopMovements=new Map();
    const wars=new Set(),isAtWarWith=id=>wars.has(id),showBattleMessage=()=>{},render=()=>{};
    const coast=new Map([['enemy',[{x:30,y:30}]],['inland',[]]]);
    const getCoastalBoundaryPoints=id=>coast.get(id)||[];
    let sel='state', nextShipId=1, nextTroopId=1, selectedShipId=null, manpower=1000, launch={x:1,y:2};
    const cityById=new Map([['port',{id:'port',city:'Harbor',regionId:'state',x:1,y:2}]]);
    const cityBuildings=new Map([['port',{port:1}]]);
    ${section('const statePortPositions=', 'const ships=[]')}
    const treasury={balance:1000000,total:()=>treasury.balance,spend:(_,cost)=>{treasury.balance-=cost;}};
    const getAvailableManpower=()=>manpower;
    const getPortLaunchPoint=city=>city.id==='port'?launch:(city.launch||{x:city.x,y:city.y});
    const renderShipMarkers=()=>{},updateShipManagement=()=>{};
    let isWaterPoint=point=>point.x>=0&&point.x<=700&&point.y>=0&&point.y<=700;
    const MAPW=700,MAPH=700;
    ${section('function createTroop(', 'function getGarrisonSize(')}
    ${section('function getTroopCount(', 'let combatToastTimer=')}
    ${section('function recruitShip(', 'function processTroopRegeneration(')}
    ${section('function processShipMovements(', 'const constructionQueue=')}
    ${section('function calculateTroopUpkeep(', 'function calculateMonthlyEconomy(')}
  `, ctx);
  return ctx;
}

test('a completed owned port recruits a ship, charges money, and keeps independent ownership', () => {
  const ctx = game();
  assert.equal(vm.runInContext("recruitShip('state','Frigate','port').success", ctx), true);
  assert.equal(vm.runInContext('treasury.balance', ctx), 650000);
  assert.equal(vm.runInContext('ships[0].ownerId', ctx), 'player');
  vm.runInContext("owner.state='enemy'", ctx);
  assert.equal(vm.runInContext("calculateTroopUpkeep('player')", ctx), 7000);
  assert.equal(vm.runInContext("calculateTroopUpkeep('enemy')", ctx), 0);
});

test('recruitment rejects invalid ports, funds, manpower, and missing water without charging', () => {
  const ctx = game();
  vm.runInContext("cityBuildings.get('port').port=0", ctx);
  assert.equal(vm.runInContext("recruitShip('state','Frigate','port').success", ctx), false);
  vm.runInContext("cityBuildings.get('port').port=1; treasury.balance=1", ctx);
  assert.match(vm.runInContext("recruitShip('state','Frigate','port').message", ctx), /money/);
  vm.runInContext('treasury.balance=1000000; manpower=0', ctx);
  assert.match(vm.runInContext("recruitShip('state','Frigate','port').message", ctx), /manpower/);
  vm.runInContext('manpower=1000; launch=null', ctx);
  assert.match(vm.runInContext("recruitShip('state','Frigate','port').message", ctx), /water/);
  assert.equal(vm.runInContext("recruitShip('state','constructor','port').success", ctx), false);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1000000);
  assert.equal(vm.runInContext('ships.length', ctx), 0);
});

test('ships advance along their route over multiple days', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); ships[0].route=[{x:1,y:12},{x:31,y:12}]; processShipMovements()", ctx);
  assert.equal(vm.runInContext('ships[0].x', ctx), 3);
  assert.equal(vm.runInContext('ships[0].y', ctx), 12);
  vm.runInContext('processShipMovements(); processShipMovements(); processShipMovements()', ctx);
  assert.equal(vm.runInContext('ships[0].x', ctx), 31);
  assert.equal(vm.runInContext('ships[0].route.length', ctx), 0);
});

test('recalling docks a ship on arrival and deploying unlocks it', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); ships[0].x=40", ctx);
  assert.equal(vm.runInContext("manageShipAtPort(1,'port','recall').success", ctx), true);
  assert.equal(vm.runInContext("ships[0].returningPortId", ctx), 'port');
  vm.runInContext('processShipMovements()', ctx);
  assert.equal(vm.runInContext('ships[0].dockedPortId', ctx), null);
  vm.runInContext('processShipMovements(); processShipMovements(); processShipMovements()', ctx);
  assert.equal(vm.runInContext('ships[0].dockedPortId', ctx), 'port');
  assert.equal(vm.runInContext('ships[0].route.length', ctx), 0);
  assert.equal(vm.runInContext("manageShipAtPort(1,'port','deploy').success", ctx), true);
  assert.equal(vm.runInContext('ships[0].dockedPortId', ctx), null);
});

test('invalid return orders preserve the current route and do not dock ships', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); ships[0].route=[{x:30,y:30}]; window.NAVAL_NAVIGATION.findWaterRoute=()=>null", ctx);
  assert.equal(vm.runInContext("manageShipAtPort(1,'port','recall').success", ctx), false);
  assert.equal(vm.runInContext('ships[0].route[0].x', ctx), 30);
  assert.equal(vm.runInContext('ships[0].returningPortId', ctx), null);
  vm.runInContext("owner.state='enemy'", ctx);
  assert.equal(vm.runInContext("manageShipAtPort(1,'port','recall').success", ctx), false);
});

test('losing a port releases docked ships and cancels returns without changing ownership', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); recruitShip('state','Frigate','port'); ships[0].dockedPortId='port'; ships[1].returningPortId='port'; ships[1].route=[{x:1,y:2}]", ctx);
  assert.equal(vm.runInContext("releasePortShips('port','player')", ctx), 2);
  assert.equal(vm.runInContext('ships[0].dockedPortId', ctx), null);
  assert.equal(vm.runInContext('ships[1].returningPortId', ctx), null);
  assert.equal(vm.runInContext('ships[1].route.length', ctx), 0);
  assert.equal(vm.runInContext("ships.every(ship=>ship.ownerId==='player')", ctx), true);
});

test('port ship list displays operating and inactive combat stats with the appropriate action', () => {
  const ctx = vm.createContext({ window: { ECONOMY: { formatMoney: String } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'navy.js'), 'utf8'), ctx);
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.dataset={};this.textContent='';}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
    }
    const list=new Element(),document={createElement:()=>new Element()};
    const $=()=>list,me='player',owner={state:'player'};
    const activeConstruction={regionId:'state',cityId:'port',buildingId:'port'};
    const shipManagementOpen=true,cityBuildings=new Map([['port',{port:1}]]);
    const cityById=new Map([['port',{city:'Harbor'}]]);
    const statePortId=id=>'region:'+id,getPort=id=>cityById.get(id),getPortLevel=()=>1;
    const getPortLaunchPoint=()=>null,shipInRange=()=>false;
    const ships=[
      {id:1,type:'Frigate',ownerId:'player',homeRegionId:'state',baseCityId:'port',dockedPortId:'port',route:[],health:4000},
      {id:2,type:'Destroyer',ownerId:'player',homeRegionId:'other',route:[],health:10000}
    ];
    ${section('function updateShipManagement(', 'function postTroopInterfaceState(')}
    updateShipManagement();
  `, ctx);
  assert.equal(vm.runInContext('list.children.length', ctx), 1);
  assert.equal(vm.runInContext('list.children[0].children[0].children[0].textContent', ctx), 'Frigate #1 · Docked at Harbor');
  assert.match(vm.runInContext('list.children[0].children[0].children[1].textContent', ctx), /Speed 12 map units\/day · Crew 150 · Upkeep €7000\/month/);
  assert.match(vm.runInContext('list.children[0].children[0].children[2].textContent', ctx), /Bombardment 200\/day · Naval defence 150 \(not active yet\) · Max health 4,000/);
  assert.equal(vm.runInContext('list.children[0].children[1].textContent', ctx), 'Deploy');
});

test('ship range is centered on its base port and rejects out-of-range returns', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); ships[0].route=[{x:20,y:20}]; cityById.set('far',{id:'far',city:'Far',regionId:'state',x:300,y:2,launch:{x:300,y:2}}); cityBuildings.set('far',{port:1})", ctx);
  assert.equal(vm.runInContext("shipInRange(ships[0],{x:261,y:2})", ctx), true);
  assert.equal(vm.runInContext("shipInRange(ships[0],{x:262,y:2})", ctx), false);
  assert.match(vm.runInContext("manageShipAtPort(1,'far','recall').message", ctx), /range/);
  assert.equal(vm.runInContext('ships[0].route[0].x', ctx), 20);
});

test('a ship can rebase to another controlled state after it arrives', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); owner.other='player'; cityById.set('other',{id:'other',city:'Other',regionId:'other',x:240,y:2,launch:{x:240,y:2}}); cityBuildings.set('other',{port:1})", ctx);
  assert.equal(vm.runInContext("manageShipAtPort(1,'other','recall').success", ctx), true);
  assert.equal(vm.runInContext("ships[0].baseCityId", ctx), 'port');
  vm.runInContext('for(let i=0;i<20;i++)processShipMovements()', ctx);
  assert.equal(vm.runInContext("ships[0].baseCityId", ctx), 'other');
  assert.equal(vm.runInContext("ships[0].dockedPortId", ctx), 'other');
  assert.equal(vm.runInContext("manageShipAtPort(1,'other','deploy').success", ctx), true);
  assert.equal(vm.runInContext("shipInRange(ships[0],{x:490,y:2})", ctx), true);
});

test('ships can use a state port as a base, including after it is sold', () => {
  const ctx = game();
  vm.runInContext("statePortPositions.set('state',{x:10,y:20}); regionBuildings.get('state').port=1", ctx);
  assert.equal(vm.runInContext("recruitShip('state','Frigate','region:state').success", ctx), true);
  assert.equal(vm.runInContext("ships[0].baseCityId", ctx), 'region:state');
  assert.equal(vm.runInContext("manageShipAtPort(1,'region:state','recall').success", ctx), true);
  vm.runInContext('processShipMovements()', ctx);
  assert.equal(vm.runInContext("ships[0].dockedPortId", ctx), 'region:state');
  assert.equal(vm.runInContext("releasePortShips('region:state','player')", ctx), 1);
  vm.runInContext("regionBuildings.get('state').port=0", ctx);
  assert.equal(vm.runInContext("shipInRange(ships[0],{x:10,y:20})", ctx), true);
  assert.equal(vm.runInContext("ships[0].dockedPortId", ctx), null);
});

test('warships bombard only reachable enemy coastal troops without capturing or taking damage', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); ships[0].route=[{x:5,y:5}]; troopsByRegion.get('enemy').push(createTroop('infantry')); troopsByRegion.get('inland').push(createTroop('infantry'))", ctx);
  assert.equal(vm.runInContext("orderShipBombardment(ships[0],'enemy').success", ctx), false);
  vm.runInContext("wars.add('enemy')", ctx);
  assert.match(vm.runInContext("orderShipBombardment(ships[0],'inland').message", ctx), /coastal/);
  assert.equal(vm.runInContext('ships[0].route[0].x', ctx), 5);
  vm.runInContext("coast.set('enemy',[{x:400,y:400}])", ctx);
  assert.equal(vm.runInContext("orderShipBombardment(ships[0],'enemy').success", ctx), false);
  assert.equal(vm.runInContext('ships[0].route[0].x', ctx), 5);
  vm.runInContext("coast.set('enemy',[{x:30,y:30}])", ctx);
  assert.equal(vm.runInContext("orderShipBombardment(ships[0],'enemy').success", ctx), true);
  vm.runInContext("for(let i=0;i<3;i++)processShipMovements()", ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('enemy')[0].health", ctx), 1200);
  vm.runInContext("processShipMovements()", ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('enemy')[0].health", ctx), 1000);
  vm.runInContext("for(let i=0;i<5;i++)processShipMovements()", ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('enemy').length", ctx), 0);
  assert.equal(vm.runInContext("ships[0].health", ctx), 4000);
  assert.equal(vm.runInContext("ships[0].attackRegionId", ctx), null);
  assert.equal(vm.runInContext('owner.enemy', ctx), 'enemy');
});

test('naval bombardment stops when peace is made or the target changes hands', () => {
  const ctx = game();
  vm.runInContext("recruitShip('state','Frigate','port'); troopsByRegion.get('enemy').push(createTroop('infantry')); wars.add('enemy'); orderShipBombardment(ships[0],'enemy'); wars.clear(); processShipMovements()", ctx);
  assert.equal(vm.runInContext("ships[0].attackRegionId", ctx), null);
  assert.equal(vm.runInContext("ships[0].route.length", ctx), 0);
  assert.equal(vm.runInContext("troopsByRegion.get('enemy')[0].health", ctx), 1200);
  vm.runInContext("wars.add('enemy'); orderShipBombardment(ships[0],'enemy'); owner.enemy='player'; processShipMovements()", ctx);
  assert.equal(vm.runInContext("ships[0].attackRegionId", ctx), null);
  assert.equal(vm.runInContext("troopsByRegion.get('enemy')[0].health", ctx), 1200);
});

test('water routes stay inside range even when a land detour would leave it', () => {
  const ctx = game();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'naval-navigation.js'), 'utf8'), ctx);
  vm.runInContext("recruitShip('state','Frigate','port'); NAVAL_ASSETS.Frigate.range=40; cityById.get('port').x=50; cityById.get('port').y=50; ships[0].x=30; ships[0].y=50; isWaterPoint=({x,y})=>x>=0&&x<=100&&y>=0&&y<=100&&!(x>=48&&x<=52&&y>=10&&y<=90)", ctx);
  assert.ok(vm.runInContext("window.NAVAL_NAVIGATION.findWaterRoute(ships[0],{x:70,y:50},isWaterPoint,100,100,4)", ctx));
  assert.equal(vm.runInContext("getShipWaterRoute(ships[0],{x:70,y:50})", ctx), null);
  vm.runInContext("isWaterPoint=({x,y})=>x>=0&&x<=100&&y>=0&&y<=100&&!(x>=48&&x<=52&&y>=30&&y<=70)", ctx);
  assert.equal(vm.runInContext("getShipWaterRoute(ships[0],{x:70,y:50}).every(point=>shipInRange(ships[0],point)&&isWaterPoint(point))", ctx), true);
});

test('ship routes use the fine grid to navigate narrow channels', () => {
  const ctx = game();
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'naval-navigation.js'), 'utf8'), ctx);
  vm.runInContext("recruitShip('state','Frigate','port'); ships[0].x=10; ships[0].y=30; isWaterPoint=({x,y})=>x>=0&&x<=60&&y>=0&&y<=60&&!(x>=25&&x<=35&&(y<41||y>43))", ctx);
  assert.ok(vm.runInContext('getShipWaterRoute(ships[0],{x:50,y:30})', ctx));
});

test('ship range circle follows the selected ship base and disappears on deselection', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.attributes={};this.children=[];this.dataset={};this.classList={add:()=>{},toggle:()=>{}};}
      setAttribute(name,value){this.attributes[name]=String(value);}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
    }
    const document={createElementNS:()=>new Element()},svgNamespace='svg',shipLayer=new Element(),shipRangeLayer=new Element();
    const ships=[{id:1,type:'Frigate',ownerId:'player',baseCityId:'port',health:4000}],me='player';
    let selectedShipId=1;
    const NAVAL_ASSETS={Frigate:{name:'Frigate',maxHealth:4000,range:260}},cityById=new Map([['port',{x:15,y:25}]]),getPort=id=>cityById.get(id);
    const isMapPreview=false,syncShipDestinations=()=>{},updateShipMarkerSizes=()=>{},isAtWarWith=()=>false;
    ${section('function renderShipMarkers(', 'function updateShipMarkerSizes(')}
    renderShipMarkers();
  `, ctx);
  assert.equal(vm.runInContext("shipRangeLayer.children[0].attributes.cx", ctx), '15');
  assert.equal(vm.runInContext("shipRangeLayer.children[0].attributes.cy", ctx), '25');
  assert.equal(vm.runInContext("shipRangeLayer.children[0].attributes.r", ctx), '260');
  vm.runInContext('selectedShipId=null;renderShipMarkers()', ctx);
  assert.equal(vm.runInContext('shipRangeLayer.children.length', ctx), 0);
});

test('port management lists eligible ships from other states for rebasing and deployment', () => {
  const ctx = vm.createContext({ window: { ECONOMY: { formatMoney: String } } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'navy.js'), 'utf8'), ctx);
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.dataset={};this.textContent='';}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
    }
    const list=new Element(),document={createElement:()=>new Element()},$=()=>list;
    const me='player',owner={state:'player'};
    const activeConstruction={regionId:'state',cityId:'port',buildingId:'port'};
    const shipManagementOpen=true,cityBuildings=new Map([['port',{port:1}]]);
    const cityById=new Map([['port',{city:'Harbor'}],['elsewhere',{city:'Elsewhere'}]]);
    const statePortId=id=>'region:'+id,getPort=id=>cityById.get(id),getPortLevel=()=>1;
    const getPortLaunchPoint=()=>({x:1,y:2}),shipInRange=ship=>ship.id===1;
    const ships=[
      {id:1,type:'Frigate',ownerId:'player',homeRegionId:'other',baseCityId:'elsewhere',dockedPortId:null,route:[],health:4000},
      {id:2,type:'Frigate',ownerId:'player',homeRegionId:'other',baseCityId:'port',dockedPortId:'port',route:[],health:4000},
      {id:3,type:'Frigate',ownerId:'player',homeRegionId:'other',baseCityId:'elsewhere',dockedPortId:null,route:[],health:4000}
    ];
    ${section('function updateShipManagement(', 'function postTroopInterfaceState(')}
    updateShipManagement();
  `, ctx);
  assert.equal(vm.runInContext('list.children.length', ctx), 2);
  assert.equal(vm.runInContext('list.children[0].children[1].dataset.action', ctx), 'recall');
  assert.equal(vm.runInContext('list.children[1].children[1].dataset.action', ctx), 'deploy');
});

test('destination markers persist during movement, follow new orders, and disappear on arrival', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.attributes={};this.children=[];this.classList={add:()=>{}};this.removed=false;}
      setAttribute(name,value){this.attributes[name]=value;}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      remove(){this.removed=true;}
    }
    const svgNamespace='svg',document={createElementNS:()=>new Element()};
    const svg={getScreenCTM:()=>({a:2})};
    const shipDestinationLayer=new Element(),shipDestinationMarkers=new Map(),me='player';
    const ships=[
      {id:1,ownerId:'player',route:[{x:2,y:3},{x:20,y:30}]},
      {id:2,ownerId:'enemy',route:[{x:5,y:5}]}
    ];
    ${section('function syncShipDestinations(', 'function selectShip(')}
    syncShipDestinations();updateShipDestinationSizes();
    const original=shipDestinationMarkers.get(1);
  `, ctx);
  assert.equal(vm.runInContext('shipDestinationMarkers.size', ctx), 1);
  assert.equal(vm.runInContext("original.attributes.transform", ctx), 'translate(20 30) scale(0.5)');
  vm.runInContext("ships[0].route.shift(); syncShipDestinations(); updateShipDestinationSizes()", ctx);
  assert.equal(vm.runInContext('shipDestinationMarkers.get(1)===original', ctx), true);
  vm.runInContext("ships[0].route=[{x:40,y:50}]; syncShipDestinations(); updateShipDestinationSizes()", ctx);
  assert.equal(vm.runInContext("original.attributes.transform", ctx), 'translate(40 50) scale(0.5)');
  vm.runInContext('ships[0].route=[]; syncShipDestinations()', ctx);
  assert.equal(vm.runInContext('shipDestinationMarkers.size', ctx), 0);
  assert.equal(vm.runInContext('original.removed', ctx), true);
});
