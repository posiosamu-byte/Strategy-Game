const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','src','modules','support.js'),'utf8');
const navalDefinitions=vm.runInNewContext(
  `${fs.readFileSync(path.join(__dirname,'..','src','troops','navy.js'),'utf8')}\nNAVAL_ASSETS`,
  {window:{}}
);
const airDefinitions=vm.runInNewContext(
  `${fs.readFileSync(path.join(__dirname,'..','src','troops','Air.js'),'utf8')}\nAIR_UNITS`,
  {window:{}}
);

function createGame(){
  const ctx=vm.createContext({console,navalDefinitions,airDefinitions});
  vm.runInContext(`
    const me='player',owner={a:'player',b:'enemy'};
    const R={a:{name:'A',lp:[0,0]},b:{name:'B',lp:[30,0]}};
    const city={id:'home',regionId:'a',city:'Home',x:0,y:0,capital:true};
    const enemyCity={id:'enemy-base',regionId:'b',city:'Enemy',x:30,y:0,capital:true};
    const CITIES=[city,enemyCity],cityById=new Map(CITIES.map(city=>[city.id,city]));
    const cityBuildings=new Map([['home',{airport:1,port:1}],['enemy-base',{airport:0,port:0}]]);
    const regionBuildings=new Map([['a',{port:0}],['b',{port:0}]]);
    const regionIdsByOwner=new Map([['player',new Set(['a'])],['enemy',new Set(['b'])]]);
    const AIR_UNITS={
      Stealth_Fighter:airDefinitions.Stealth_Fighter,
      Fighter:{name:'Fighter',AirAttack:100,attack:30,AirDefence:100,AirMaxHealth:500,money:800,speed:10,range:100,manpower:10},
      GroundAttack:{name:'Ground attack',attack:100,AirDefence:50,AirMaxHealth:400,speed:10,range:100,manpower:10},
      Transport:{...airDefinitions.Transport,AirDefence:20,AirMaxHealth:300,speed:10,range:100,manpower:10}
    };
    const NAVAL_ASSETS={...navalDefinitions,ship:{name:'Ship',attack:50,defence:20,maxHealth:200,speed:5,range:100,manpower:20}};
    const GROUND_UNITS={infantry:{name:'Infantry',manpower:100,maxHealth:100},
      aa:{name:'Anti-air',manpower:100,maxHealth:100,airAttack:100,airRange:120},
      paratrooper:{name:'Paratrooper',manpower:100,maxHealth:100}};
    const troop={id:10,type:'infantry',count:3,health:300,maxHealth:300};
    const enemyTroop={id:11,type:'infantry',count:1,health:100,maxHealth:100};
    const troopsByRegion=new Map([['a',[troop]],['b',[enemyTroop]]]);
    const troopMovements=new Map(),frontlineAssignments=new Map(),selectedTroopIds=new Set();
    const selectedAircraftIds=new Set(),selectedShipIds=new Set();
    const plane=(id,ownerId,baseCityId,type,x)=>({id,ownerId,baseCityId,type,x,y:0,homeRegionId:ownerId==='player'?'a':'b',
      health:AIR_UNITS[type].AirMaxHealth,target:null,attack:null,returnCityId:null,grounded:false,cargo:[]});
    const attacker=plane(1,'player','home','Fighter',0);
    const defender=plane(2,'enemy','enemy-base','Fighter',30);
    const aircraft=[attacker,defender],ships=[];
    const activeWars=new Map([['enemy',{}]]),warCasualties=new Map([['player',0],['enemy',0]]);
    const isAtWarWith=id=>activeWars.has(id);
    const findTroopRegion=id=>{for(const [regionId,troops] of troopsByRegion){const troop=troops.find(item=>item.id===id);if(troop)return {regionId,troops,troop};}return null;};
    const getTroopCount=troop=>troop.count,getTroopHealth=troop=>troop.health,getTroopMaxHealth=troop=>troop.maxHealth;
    const getStackManpower=troops=>troops.reduce((sum,troop)=>sum+troop.health,0);
    const getStackCombatPower=(troops,stat)=>troops.reduce((sum,troop)=>sum+(GROUND_UNITS[troop.type][stat]||0)*troop.health/100,0);
    const applyStackDamage=(troops,damage)=>{troops[0].health=Math.max(0,troops[0].health-damage);if(!troops[0].health)troops[0].count=0;};
    const removeDestroyedTroops=troops=>{for(let i=troops.length-1;i>=0;i--)if(!troops[i].health)troops.splice(i,1);};
    let nextTroopId=100,rendered=0;
    const createTroop=(type,count=1)=>({id:nextTroopId++,type,count,health:100*count,maxHealth:100*count});
    const render=()=>{rendered++;},showBattleMessage=()=>{};
    const MAPW=1000,MAPH=1000,svgNamespace='svg';
    const window={NAVAL_NAVIGATION:{findWaterRoute:(start,end)=>[end]}};
    const constructionPositions=new Map(),constructionPurchases=new Map(),constructionIncome=new Map(),constructionQueue=[],troopRecruitmentQueue=[];
    const constructionMarkerKey=(region,building,city)=>JSON.stringify([region,building,city]);
    const recruitmentFacilityAvailable=(region,kind,base)=>cityById.has(base)&&owner[region]===(region==='a'?'player':'enemy')
      &&cityBuildings.get(base)[kind==='aircraft'?'airport':'port']>0;
    const getConstructionProjects=()=>[],syncConstructionMarker=()=>{},ensureEnemyDefenders=id=>troopsByRegion.get(id);
    const CONSTRUCTION_TYPES={airport:{cost:600,days:30}},treasury={balance:2000,total(){return this.balance;},
      spend(id,cost){if(this.balance<cost)return false;this.balance-=cost;return true;}};
    let nextConstructionId=1;
    const startTroopRecruitment=(regionId,unitId,cost,category,baseId)=>{
      troopRecruitmentQueue.push({regionId,nationId:owner[regionId],unitId,cost,category,baseId});return true;
    };
    class DOMPoint {constructor(x,y){this.x=x;this.y=y;}}
    const regions=new Map(),$=()=>({appendChild:()=>{}}),document={createElementNS:()=>({classList:{add:()=>{}},setAttribute:()=>{},remove:()=>{}})};
    const setTimeout=()=>{};
    ${source}
  `,ctx);
  return ctx;
}

test('fighter missiles travel before impact and reload even when reordered',()=>{
  const ctx=createGame();
  assert.equal(vm.runInContext("orderSupportAttack(attacker,{kind:'aircraft',id:2,ownerId:'enemy'}).success",ctx),true);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('defender.health',ctx),500);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),1);
  vm.runInContext("orderSupportAttack(attacker,{kind:'aircraft',id:2,ownerId:'enemy'}); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('defender.health',ctx),400);
  vm.runInContext('processSupportUnits(); processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),1);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('defender.health',ctx),300);
});

test('a selected stealth fighter can order missiles against enemy aircraft and troops',()=>{
  const ctx=createGame();
  vm.runInContext(`
    attacker.type='Stealth_Fighter'; defender.health=5000;
    selectedAircraftIds.add(attacker.id); supportOrdersActive=true;
    const enemyMarker={dataset:{kind:'aircraft',unitIds:'2',ownerId:'enemy'}};
    orderSelectedSupport({closest:selector=>selector==='.aircraft-marker,.ship-marker'?enemyMarker:null},{x:30,y:0});
    processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext('attacker.attack.kind',ctx),'aircraft');
  assert.equal(vm.runInContext('supportMissiles.length',ctx),1);
  assert.equal(vm.runInContext('defender.health',ctx),5000);
  vm.runInContext('processSupportUnits()',ctx);
  assert.ok(vm.runInContext('defender.health<5000',ctx));
  vm.runInContext(`
    selectedAircraftIds.add(attacker.id); supportOrdersActive=true;
    const enemyTroopMarker={dataset:{region:'b',unitIds:'11'}};
    orderSelectedSupport({closest:selector=>selector==='.troop-marker'?enemyTroopMarker:null},{x:30,y:0});
    processSupportUnits(); processSupportUnits(); processSupportUnits(); processSupportUnits(); processSupportUnits(); processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('b').length",ctx),0);
});

test('missiles home on moving targets and continue after their launcher is destroyed',()=>{
  const ctx=createGame();
  vm.runInContext("defender.x=100; orderSupportAttack(attacker,{kind:'aircraft',id:2,ownerId:'enemy'}); processSupportUnits(); aircraft.splice(0,1); defender.x=110; processSupportUnits()",ctx);
  assert.equal(vm.runInContext('supportMissiles[0].x',ctx),40);
  assert.equal(vm.runInContext('defender.health',ctx),500);
  vm.runInContext('defender.x=120; processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles[0].x',ctx),80);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('defender.health',ctx),400);
});

test('missiles are cancelled when peace is made or their target becomes unavailable',()=>{
  for(const invalidate of ["activeWars.clear()","defender.grounded=true","defender.ownerId='player'","aircraft.splice(1,1)"]){
    const ctx=createGame();
    vm.runInContext(`orderSupportAttack(attacker,{kind:'aircraft',id:2,ownerId:'enemy'}); processSupportUnits(); ${invalidate}; processSupportUnits()`,ctx);
    assert.equal(vm.runInContext('supportMissiles.length',ctx),0,invalidate);
    assert.equal(vm.runInContext('defender.health',ctx),500,invalidate);
    assert.equal(vm.runInContext('attacker.attack',ctx),null,invalidate);
  }
});

test('anti-air targets only the nearest hostile airborne aircraft within range',()=>{
  const ctx=createGame();
  vm.runInContext(`
    troop.type='aa'; troop.count=1; troop.health=100; troop.maxHealth=100;
    defender.x=120;
    aircraft.push(plane(3,'player','home','Fighter',1),plane(4,'neutral','home','Fighter',2),
      plane(5,'enemy','enemy-base','Fighter',3),plane(6,'enemy','enemy-base','Fighter',121));
    aircraft.find(item=>item.id===5).grounded=true;
    processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),1);
  assert.equal(vm.runInContext('supportMissiles[0].attack.id',ctx),2);
  assert.equal(vm.runInContext('defender.health',ctx),500);
  vm.runInContext('processSupportUnits(); processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('defender.health',ctx),400);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),1);
});

test('missile minimum damage is doubled even for a heavily damaged anti-air unit',()=>{
  const ctx=createGame();
  vm.runInContext("troop.type='aa'; troop.count=1; troop.health=1; troop.maxHealth=100; processSupportUnits(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('defender.health',ctx),498);
});

test('anti-air follows its current marching location and enemy anti-air defends too',()=>{
  const ctx=createGame();
  vm.runInContext(`
    enemyTroop.type='aa'; enemyTroop.movement={currentRegionId:'a'};
    attacker.x=120; defender.grounded=true;
    processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),1);
  assert.equal(vm.runInContext('supportMissiles[0].x',ctx),0);
  assert.equal(vm.runInContext('supportMissiles[0].attack.id',ctx),1);
  vm.runInContext("activeWars.clear(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  assert.equal(vm.runInContext('attacker.health',ctx),500);
});

test('anti-air does not fire outside its range or during peace',()=>{
  const ctx=createGame();
  vm.runInContext("troop.type='aa'; defender.x=121; processSupportUnits()",ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  vm.runInContext("defender.x=120; activeWars.clear(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
});

test('destroyers and cruisers fire at nearby hostile aircraft while moving and bombarding',()=>{
  for(const type of ['Destroyer','Cruiser']){
    const ctx=createGame();
    vm.runInContext(`
      defender.x=100; defender.health=5000;
      aircraft.push(plane(3,'player','home','Fighter',5),plane(4,'neutral','home','Fighter',6),
        plane(5,'enemy','enemy-base','Fighter',7));
      aircraft.find(unit=>unit.id===5).grounded=true;
      ships.push({id:3,ownerId:'player',type:'${type}',x:0,y:0,route:[{x:4,y:0}],
        health:10000,dockedPortId:null,returningPortId:null,attackRegionId:'b',attackOwnerId:'enemy'});
      processSupportUnits();
    `,ctx);
    assert.equal(vm.runInContext('supportMissiles.length',ctx),1,type);
    assert.equal(vm.runInContext('supportMissiles[0].attack.id',ctx),2,type);
    assert.equal(vm.runInContext('supportMissiles[0].x',ctx),4,type);
    assert.equal(vm.runInContext('enemyTroop.health',ctx),0,type);
    assert.equal(vm.runInContext('defender.health',ctx),5000,type);
    vm.runInContext('processSupportUnits(); processSupportUnits(); processSupportUnits()',ctx);
    const power=navalDefinitions[type].attack;
    assert.equal(vm.runInContext('defender.health',ctx),5000-2*power*power/(power+100),type);
    assert.equal(vm.runInContext('supportMissiles.length',ctx),0,type);
    vm.runInContext('processSupportUnits(); processSupportUnits()',ctx);
    assert.equal(vm.runInContext('supportMissiles.length',ctx),1,type);
  }
});

test('naval air defense respects range, docking, peace and ship type',()=>{
  for(const type of ['Frigate','aircraftCarrier','Submarine','NuclearSubmarine']){
    const ctx=createGame();
    vm.runInContext(`ships.push({id:3,ownerId:'player',type:'${type}',x:0,y:0,route:[],dockedPortId:null}); processSupportUnits()`,ctx);
    assert.equal(vm.runInContext('supportMissiles.length',ctx),0,type);
  }
  const ctx=createGame();
  vm.runInContext(`
    ships.push({id:3,ownerId:'enemy',type:'Destroyer',x:0,y:0,route:[],dockedPortId:'enemy-base'});
    attacker.x=120; defender.grounded=true;
    processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  vm.runInContext('ships[0].dockedPortId=null; attacker.x=121; processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  vm.runInContext('attacker.x=120; processSupportUnits()',ctx);
  assert.equal(vm.runInContext('supportMissiles[0].attack.id',ctx),1);
  vm.runInContext("activeWars.clear(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('supportMissiles.length',ctx),0);
  assert.equal(vm.runInContext('attacker.health',ctx),500);
});

test('fighter stops firing when its target leaves missile range',()=>{
  const ctx=createGame();
  vm.runInContext("defender.x=90; orderSupportAttack(attacker,{kind:'aircraft',id:2,ownerId:'enemy'}); processSupportUnits(); defender.x=101; processSupportUnits()",ctx);
  assert.equal(vm.runInContext('attacker.attack',ctx),null);
  assert.equal(vm.runInContext('defender.health',ctx),500);
  assert.equal(vm.runInContext('supportMissiles[0].x',ctx),40);
  vm.runInContext('processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('defender.health',ctx),400);
});

test('ground attack missiles require war and range and record troop casualties',()=>{
  const ctx=createGame();
  vm.runInContext("attacker.type='GroundAttack'; enemyTroop.count=3; enemyTroop.health=300; enemyTroop.maxHealth=300",ctx);
  assert.equal(vm.runInContext("orderSupportAttack(attacker,{kind:'aircraft',id:2,ownerId:'enemy'}).success",ctx),false);
  vm.runInContext('attacker.x=500',ctx);
  assert.equal(vm.runInContext("orderSupportAttack(attacker,{kind:'troops',ids:[11],ownerId:'enemy'}).success",ctx),false);
  vm.runInContext('attacker.x=0',ctx);
  assert.equal(vm.runInContext("orderSupportAttack(attacker,{kind:'troops',ids:[11],ownerId:'enemy'}).success",ctx),true);
  vm.runInContext('processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('enemyTroop.health',ctx),100);
  assert.equal(vm.runInContext("warCasualties.get('enemy')",ctx),200);
});

test('aircraft missiles damage enemy buildings and remove a destroyed level',()=>{
  const ctx=createGame();
  vm.runInContext(`
    cityBuildings.get('enemy-base').bank=1;
    const key=constructionMarkerKey('b','bank','enemy-base');
    constructionPositions.set(key,{x:30,y:0});
    constructionPurchases.set(key,[{id:1,cost:100}]);
    supportBuildingDamage.set(key,1945);
  `,ctx);
  assert.equal(vm.runInContext("orderSupportAttack(attacker,{kind:'building',regionId:'b',buildingId:'bank',cityId:'enemy-base',ownerId:'enemy'}).success",ctx),true);
  vm.runInContext('processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext("cityBuildings.get('enemy-base').bank",ctx),0);
  assert.equal(vm.runInContext('constructionPurchases.has(key)',ctx),false);
  assert.equal(vm.runInContext('constructionPositions.has(key)',ctx),false);
});

test('missile damage doubles after ship defence and for building progress',()=>{
  const ctx=createGame();
  vm.runInContext(`
    ships.push({id:3,ownerId:'enemy',type:'ship',x:30,y:0,route:[],health:200,dockedPortId:null});
    orderSupportAttack(attacker,{kind:'ship',id:3,ownerId:'enemy'});
    processSupportUnits(); processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext('ships[0].health',ctx),164);
  vm.runInContext(`
    cityBuildings.get('enemy-base').bank=1;
    const key=constructionMarkerKey('b','bank','enemy-base');
    constructionPositions.set(key,{x:30,y:0});
    orderSupportAttack(attacker,{kind:'building',regionId:'b',buildingId:'bank',cityId:'enemy-base',ownerId:'enemy'});
    processSupportUnits(); processSupportUnits(); processSupportUnits(); processSupportUnits(); processSupportUnits(); processSupportUnits();
  `,ctx);
  assert.equal(vm.runInContext('supportBuildingDamage.get(key)',ctx),60);
});

test('port construction requires an actual nearby water launch point',()=>{
  const ctx=createGame();
  vm.runInContext(`
    const getCoastalBoundaryPoints=id=>id==='a'?[{x:1,y:0}]:[{x:2,y:0}];
    supportPortLaunch=(id,point)=>id==='a'?point:null;
  `,ctx);
  assert.equal(vm.runInContext("supportPortAvailable('a')",ctx),true);
  assert.equal(vm.runInContext("supportPortAvailable('b')",ctx),false);
});

test('aircraft and ships move over days and reject invalid destinations',()=>{
  const ctx=createGame();
  vm.runInContext(`
    isSupportWater=point=>point.y>=0;
    ships.push({id:3,ownerId:'player',type:'ship',baseCityId:'home',homeRegionId:'a',x:0,y:0,
      route:[],health:200,dockedPortId:null,returningPortId:null,attackRegionId:null});
  `,ctx);
  assert.equal(vm.runInContext("orderSupportMove(attacker,'aircraft',{x:101,y:0}).success",ctx),false);
  assert.equal(vm.runInContext("orderSupportMove(ships[0],'ship',{x:10,y:-1}).success",ctx),false);
  assert.equal(vm.runInContext("orderSupportMove(attacker,'aircraft',{x:25,y:0}).success",ctx),true);
  assert.equal(vm.runInContext("orderSupportMove(ships[0],'ship',{x:25,y:0}).success",ctx),true);
  vm.runInContext('processSupportUnits(); processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('attacker.x',ctx),25);
  assert.equal(vm.runInContext('ships[0].x',ctx),15);
  assert.equal(vm.runInContext('attacker.target',ctx),null);
  vm.runInContext('processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('ships[0].x',ctx),25);
  assert.equal(vm.runInContext('ships[0].route.length',ctx),0);
});

test('each ship type travels at half its former daily speed',()=>{
  const speeds={Destroyer:5,Frigate:6,Cruiser:4,aircraftCarrier:3,Submarine:7.5,NuclearSubmarine:10};
  for(const [type,speed] of Object.entries(speeds)){
    const ctx=createGame();
    vm.runInContext(`
      ships.push({id:3,ownerId:'player',type:'${type}',x:0,y:0,route:[{x:100,y:0}],
        health:20000,dockedPortId:null,returningPortId:null,attackRegionId:null});
      processSupportUnits();
    `,ctx);
    assert.equal(vm.runInContext('ships[0].x',ctx),speed,type);
  }
});

test('AI builds an airport and queues an affordable fighter through normal recruitment',()=>{
  const ctx=createGame();
  vm.runInContext("aircraft.splice(1,1); processSupportAI()",ctx);
  assert.equal(vm.runInContext('constructionQueue.length',ctx),1);
  assert.equal(vm.runInContext('treasury.balance',ctx),1400);
  vm.runInContext("cityBuildings.get('enemy-base').airport=1; processSupportAI(); processSupportAI()",ctx);
  assert.equal(vm.runInContext('troopRecruitmentQueue.length',ctx),1);
  assert.equal(vm.runInContext('troopRecruitmentQueue[0].unitId',ctx),'Fighter');
  assert.equal(vm.runInContext('treasury.balance',ctx),600);
});

test('AI fighters acquire and damage player aircraft during war',()=>{
  const ctx=createGame();
  vm.runInContext("cityBuildings.get('enemy-base').airport=1; processSupportAI(); processSupportUnits(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('defender.attack.kind',ctx),'aircraft');
  assert.ok(vm.runInContext('attacker.health<500',ctx));
});

test('warship bombardment waits for arrival and stops at peace',()=>{
  const ctx=createGame();
  vm.runInContext(`
    isSupportWater=()=>true;
    supportPortLaunch=()=>({x:20,y:0});
    const getCoastalBoundaryPoints=()=>[{x:20,y:0}];
    ships.push({id:3,ownerId:'player',type:'ship',baseCityId:'home',homeRegionId:'a',x:0,y:0,
      route:[],health:200,dockedPortId:null,returningPortId:null,attackRegionId:null});
  `,ctx);
  assert.equal(vm.runInContext("orderSupportBombardment(ships[0],'b').success",ctx),true);
  vm.runInContext('processSupportUnits(); processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('enemyTroop.health',ctx),100);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext('enemyTroop.health',ctx),50);
  vm.runInContext("activeWars.clear(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('enemyTroop.health',ctx),50);
  assert.equal(vm.runInContext('ships[0].attackRegionId',ctx),null);
});

test('returning aircraft can deploy and a lost airport cancels its return',()=>{
  const ctx=createGame();
  vm.runInContext('attacker.x=20',ctx);
  assert.equal(vm.runInContext("manageSupportBase(attacker,'aircraft','home','recall').success",ctx),true);
  vm.runInContext('processSupportUnits(); processSupportUnits()',ctx);
  assert.equal(vm.runInContext('attacker.grounded',ctx),true);
  assert.equal(vm.runInContext("manageSupportBase(attacker,'aircraft','home','deploy').success",ctx),true);
  vm.runInContext("attacker.x=20; manageSupportBase(attacker,'aircraft','home','recall'); releaseSupportFacility('aircraft','home','player')",ctx);
  assert.equal(vm.runInContext('attacker.target',ctx),null);
  assert.equal(vm.runInContext('attacker.returnCityId',ctx),null);
});

test('transport aircraft carry only three paratroopers and preserve stack health',()=>{
  const ctx=createGame();
  vm.runInContext("attacker.type='Transport'; troop.missileCooldown=4",ctx);
  assert.equal(vm.runInContext('loadSupportCargo(attacker,10,1).success',ctx),false);
  vm.runInContext("troop.type='paratrooper'; troop.count=4; troop.health=400; troop.maxHealth=400",ctx);
  assert.equal(vm.runInContext('loadSupportCargo(attacker,10,4).success',ctx),false);
  assert.equal(vm.runInContext('loadSupportCargo(attacker,10,2).success',ctx),true);
  assert.equal(vm.runInContext('troop.count',ctx),2);
  assert.equal(vm.runInContext('troop.health',ctx),200);
  assert.equal(vm.runInContext('attacker.cargo[0].health',ctx),200);
  assert.equal(vm.runInContext('attacker.cargo[0].missileCooldown',ctx),4);
  assert.equal(vm.runInContext('loadSupportCargo(attacker,10,2).success',ctx),false);
  assert.equal(vm.runInContext('loadSupportCargo(attacker,10,1).success',ctx),true);
  vm.runInContext("regions.set('a',{isPointInFill:()=>true})",ctx);
  assert.equal(vm.runInContext('dropSupportCargo(attacker).success',ctx),true);
  assert.equal(vm.runInContext("troopsByRegion.get('a').reduce((sum,unit)=>sum+unit.count,0)",ctx),4);
  assert.equal(vm.runInContext('attacker.cargo.length',ctx),0);
});

test('transport ships load at a friendly coast and land troops after sailing',()=>{
  const ctx=createGame();
  vm.runInContext(`
    const getCoastalBoundaryPoints=id=>id==='a'?[{x:0,y:0}]:[{x:30,y:0}];
    supportPortLaunch=(id,point)=>point;
    isSupportWater=()=>true;
    ships.push({id:3,ownerId:'player',type:'Transport',baseCityId:'home',homeRegionId:'a',
      x:0,y:0,route:[],health:6000,dockedPortId:null,cargo:[]});
    owner.b='player';regionIdsByOwner.get('player').add('b');
    troopsByRegion.set('b',[]);troop.count=4;troop.health=400;troop.maxHealth=400;
  `,ctx);
  assert.equal(vm.runInContext("loadSupportCargo(ships[0],10,4,'ship').success",ctx),false);
  assert.equal(vm.runInContext("loadSupportCargo(ships[0],10,3,'ship').success",ctx),true);
  assert.equal(vm.runInContext("loadSupportCargo(ships[0],10,1,'ship').success",ctx),false);
  vm.runInContext(`
    selectedShipIds.add(3);supportOrdersActive=true;
    const destination={id:'b'};
    orderSelectedSupport({closest:selector=>selector==='.r'?destination:null},{x:30,y:0});
  `,ctx);
  assert.equal(vm.runInContext("ships[0].landingRegionId",ctx),'b');
  vm.runInContext('for(let i=0;i<7;i++)processSupportUnits()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('b').length",ctx),0);
  assert.equal(vm.runInContext('ships[0].cargo[0].count',ctx),3);
  vm.runInContext('processSupportUnits()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('b')[0].count",ctx),3);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].health",ctx),100);
  assert.equal(vm.runInContext('ships[0].cargo.length',ctx),0);
});

test('transport ships reject distant or moving loads and neutral landings',()=>{
  const ctx=createGame();
  vm.runInContext(`
    const getCoastalBoundaryPoints=id=>id==='a'?[{x:0,y:0}]:[{x:30,y:0}];
    ships.push({id:3,ownerId:'player',type:'Transport',baseCityId:'home',homeRegionId:'a',
      x:20,y:0,route:[],health:6000,dockedPortId:null,cargo:[]});
  `,ctx);
  assert.equal(vm.runInContext("loadSupportCargo(ships[0],10,1,'ship').success",ctx),false);
  vm.runInContext("ships[0].x=0;ships[0].route=[{x:1,y:0}]",ctx);
  assert.equal(vm.runInContext("loadSupportCargo(ships[0],10,1,'ship').success",ctx),false);
  vm.runInContext("ships[0].route=[];loadSupportCargo(ships[0],10,1,'ship');activeWars.clear()",ctx);
  assert.equal(vm.runInContext("orderSupportLanding(ships[0],'b').success",ctx),false);
  assert.equal(vm.runInContext("ships[0].cargo.length",ctx),1);
});

test('destroying a transport ship records its embarked troops as casualties',()=>{
  const ctx=createGame();
  vm.runInContext(`
    const getCoastalBoundaryPoints=()=>[{x:0,y:0}];
    ships.push({id:3,ownerId:'player',type:'Transport',baseCityId:'home',homeRegionId:'a',
      x:0,y:0,route:[],health:1,dockedPortId:null,cargo:[]});
    loadSupportCargo(ships[0],10,3,'ship');
    supportMissiles.push({x:0,y:0,power:1000,attack:{kind:'ship',id:3,ownerId:'player',attacker:'enemy'}});
    processSupportMissiles();
  `,ctx);
  assert.equal(vm.runInContext('ships.length',ctx),0);
  assert.equal(vm.runInContext("warCasualties.get('player')",ctx),450);
  assert.equal(vm.runInContext("troopsByRegion.get('a').length",ctx),0);
});

test('ship landings start combat and retain cargo if peace interrupts the voyage',()=>{
  for(const peace of [false,true]){
    const ctx=createGame();
    vm.runInContext(`
      const getCoastalBoundaryPoints=id=>id==='a'?[{x:0,y:0}]:[{x:30,y:0}];
      supportPortLaunch=(id,point)=>point;isSupportWater=()=>true;
      ships.push({id:3,ownerId:'player',type:'Transport',baseCityId:'home',homeRegionId:'a',
        x:0,y:0,route:[],health:6000,dockedPortId:null,cargo:[]});
      loadSupportCargo(ships[0],10,3,'ship');
      orderSupportLanding(ships[0],'b');
      ${peace?'activeWars.clear();':''}
      for(let i=0;i<8;i++)processSupportUnits();
    `,ctx);
    assert.equal(vm.runInContext('ships[0].cargo.length',ctx),peace?1:0);
    assert.equal(vm.runInContext('troopMovements.size',ctx),peace?0:1);
    if(!peace){
      assert.equal(vm.runInContext("[...troopMovements.values()][0].destinationId",ctx),'b');
      assert.equal(vm.runInContext("[...troopMovements.values()][0].attackerOwner",ctx),'player');
    }
  }
});

test('missile animation progress follows the game clock and pauses with it',()=>{
  const timeSource=fs.readFileSync(path.join(__dirname,'..','src','time','time.js'),'utf8');
  const ctx=vm.createContext({});
  vm.runInContext(`let now=0; const performance={now:()=>now}; ${timeSource}`,ctx);
  vm.runInContext('now=250; GameTime.tick()',ctx);
  assert.equal(vm.runInContext('GameTime.getDayProgress()',ctx),0.25);
  vm.runInContext('GameTime.toggle(); now=750; GameTime.tick()',ctx);
  assert.equal(vm.runInContext('GameTime.getDayProgress()',ctx),0.25);
  vm.runInContext('GameTime.setSpeed(2); now=1000; GameTime.tick()',ctx);
  assert.equal(vm.runInContext('GameTime.getDayProgress()',ctx),0.75);
  vm.runInContext('now=1500; GameTime.tick(true)',ctx);
  assert.equal(vm.runInContext('GameTime.getDayProgress()',ctx),0.75);
});
