const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const {createGame,navalDefinitions}=require('./helpers/tukipeli');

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
  vm.runInContext("purchaseMultiplier=1.5; treasury.balance=3300; aircraft.splice(1,1); processSupportAI()",ctx);
  assert.equal(vm.runInContext('constructionQueue.length',ctx),1);
  assert.equal(vm.runInContext('treasury.balance',ctx),2400);
  vm.runInContext("cityBuildings.get('enemy-base').airport=1; processSupportAI(); processSupportAI()",ctx);
  assert.equal(vm.runInContext('troopRecruitmentQueue.length',ctx),1);
  assert.equal(vm.runInContext('troopRecruitmentQueue[0].unitId',ctx),'Fighter');
  assert.equal(vm.runInContext('treasury.balance',ctx),1200);
});

test('AI construction and support recruitment charge adjusted purchase prices',()=>{
  const ctx=createGame();
  vm.runInContext("purchaseMultiplier=2; treasury.balance=5000; aircraft.splice(1,1); processSupportAI()",ctx);
  assert.equal(vm.runInContext('constructionQueue[0].cost',ctx),1200);
  assert.equal(vm.runInContext('treasury.balance',ctx),3800);
  vm.runInContext("cityBuildings.get('enemy-base').airport=1; processSupportAI()",ctx);
  assert.equal(vm.runInContext('troopRecruitmentQueue[0].cost',ctx),1600);
  assert.equal(vm.runInContext('treasury.balance',ctx),2200);
});

test('AI fighters acquire and damage player aircraft during war',()=>{
  const ctx=createGame();
  vm.runInContext("cityBuildings.get('enemy-base').airport=1; processSupportAI(); processSupportUnits(); processSupportUnits()",ctx);
  assert.equal(vm.runInContext('defender.attack.kind',ctx),'aircraft');
  assert.ok(vm.runInContext('attacker.health<500',ctx));
});

test('AI builds a coastal port and queues a frigate for its navy',()=>{
  const ctx=createGame();
  vm.runInContext(`
    treasury.balance=2000000;
    cityById.get('enemy-base').coastal=true;
    CONSTRUCTION_TYPES.port={cost:500000,days:25};
    processSupportAI();
  `,ctx);
  assert.ok(vm.runInContext("constructionQueue.some(project=>project.buildingId==='port')",ctx));
  assert.equal(vm.runInContext('treasury.balance',ctx),1499400);
  vm.runInContext("cityBuildings.get('enemy-base').port=1; processSupportAI()",ctx);
  assert.equal(vm.runInContext("troopRecruitmentQueue[0].category",ctx),'ship');
  assert.equal(vm.runInContext("troopRecruitmentQueue[0].unitId",ctx),'Frigate');
  assert.equal(vm.runInContext('treasury.balance',ctx),1149400);
});

test('AI warships automatically bombard reachable enemy coastal troops',()=>{
  const ctx=createGame();
  vm.runInContext(`
    isSupportWater=()=>true;
    supportPortLaunch=()=>({x:20,y:0});
    const getCoastalBoundaryPoints=()=>[{x:20,y:0}];
    ships.push({id:3,ownerId:'enemy',type:'Frigate',baseCityId:'enemy-base',homeRegionId:'b',
      x:30,y:0,route:[],health:NAVAL_ASSETS.Frigate.maxHealth,dockedPortId:null,
      attackRegionId:null,attackOwnerId:null});
    processSupportAI();
  `,ctx);
  assert.equal(vm.runInContext('ships[0].attackRegionId',ctx),'a');
  vm.runInContext('for(let day=0;day<5;day++)processSupportUnits()',ctx);
  assert.ok(vm.runInContext("!troopsByRegion.get('a').length||troopsByRegion.get('a')[0].health<300",ctx));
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
  const timeSource=fs.readFileSync(path.join(__dirname,'..','src','time','aika.js'),'utf8');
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

test('game clock clamps elapsed time and processes no more than three days per tick',()=>{
  const timeSource=fs.readFileSync(path.join(__dirname,'..','src','time','aika.js'),'utf8');
  const ctx=vm.createContext({});
  vm.runInContext(`let now=0; const performance={now:()=>now}; ${timeSource}`,ctx);
  vm.runInContext('let days=0; GameTime.onDay(()=>days++); GameTime.setSpeed(5); now=10000; GameTime.tick()',ctx);
  assert.equal(vm.runInContext('days',ctx),3);
  assert.ok(vm.runInContext('GameTime.getDayProgress()>=0&&GameTime.getDayProgress()<1',ctx));
  vm.runInContext('now=20000; GameTime.tick(true)',ctx);
  assert.equal(vm.runInContext('days',ctx),3);
});
