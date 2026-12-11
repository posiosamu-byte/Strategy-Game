const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {createGame}=require('./helpers/support-game');

const run=(ctx,expression)=>vm.runInContext(expression,ctx);
const navigation=fs.readFileSync(path.join(__dirname,'..','src','troops','naval-navigation.js'),'utf8');

function shipGame(){
  const ctx=createGame();
  run(ctx,`
    ships.push({id:3,ownerId:'player',type:'Frigate',baseCityId:'home',homeRegionId:'a',
      baseX:0,baseY:0,x:0,y:0,route:[],health:NAVAL_ASSETS.Frigate.maxHealth,
      dockedPortId:null,returningPortId:null,attackRegionId:null,attackOwnerId:null});
    isSupportWater=()=>true;
    supportPortLaunch=(region,base)=>({x:base.x,y:base.y});
  `);
  return ctx;
}

test('ships advance over multiple days and recall docks only after arrival',()=>{
  const ctx=shipGame();
  run(ctx,"ships[0].route=[{x:0,y:10},{x:30,y:10}];processSupportUnits()");
  assert.equal(run(ctx,'ships[0].y'),6);
  run(ctx,'for(let day=0;day<6;day++)processSupportUnits()');
  assert.equal(run(ctx,'ships[0].x'),30);
  assert.equal(run(ctx,'ships[0].route.length'),0);
  assert.equal(run(ctx,"manageSupportBase(ships[0],'ship','home','recall').success"),true);
  run(ctx,'processSupportUnits()');
  assert.equal(run(ctx,'ships[0].dockedPortId'),null);
  run(ctx,'for(let day=0;day<5;day++)processSupportUnits()');
  assert.equal(run(ctx,'ships[0].dockedPortId'),'home');
  assert.equal(run(ctx,"manageSupportBase(ships[0],'ship','home','deploy').success"),true);
  assert.equal(run(ctx,'ships[0].dockedPortId'),null);
});

test('invalid rebase orders preserve the current route',()=>{
  const ctx=shipGame();
  run(ctx,`
    ships[0].route=[{x:20,y:20}];
    cityById.set('far',{id:'far',regionId:'a',city:'Far',x:500,y:0});
    cityBuildings.set('far',{port:1});
  `);
  assert.equal(run(ctx,"manageSupportBase(ships[0],'ship','far','recall').success"),false);
  assert.equal(run(ctx,'ships[0].route[0].x'),20);
  run(ctx,'window.NAVAL_NAVIGATION.findWaterRoute=()=>null');
  assert.equal(run(ctx,"manageSupportBase(ships[0],'ship','home','recall').success"),false);
  assert.equal(run(ctx,'ships[0].route[0].x'),20);
  assert.equal(run(ctx,'ships[0].returningPortId'),null);
});

test('port loss releases docked ships and cancels returns without changing ownership',()=>{
  const ctx=shipGame();
  run(ctx,`
    ships[0].dockedPortId='home';
    ships.push({...ships[0],id:4,dockedPortId:null,returningPortId:'home',route:[{x:0,y:0}]});
    releaseSupportFacility('ship','home','player');
  `);
  assert.equal(run(ctx,'ships[0].dockedPortId'),null);
  assert.equal(run(ctx,'ships[1].returningPortId'),null);
  assert.equal(run(ctx,'ships[1].route.length'),0);
  assert.equal(run(ctx,"ships.every(ship=>ship.ownerId==='player')"),true);
});

test('ships can rebase to another controlled port and range follows the new base',()=>{
  const ctx=shipGame();
  run(ctx,`
    cityById.set('other',{id:'other',regionId:'a',city:'Other',x:240,y:0});
    cityBuildings.set('other',{port:1});
  `);
  assert.equal(run(ctx,"manageSupportBase(ships[0],'ship','other','recall').success"),true);
  assert.equal(run(ctx,"ships[0].baseCityId"),'home');
  run(ctx,'for(let day=0;day<40;day++)processSupportUnits()');
  assert.equal(run(ctx,'ships[0].baseCityId'),'other');
  assert.equal(run(ctx,'ships[0].dockedPortId'),'other');
  assert.equal(run(ctx,"supportInRange(ships[0],{x:500,y:0},NAVAL_ASSETS)"),true);
  assert.equal(run(ctx,"supportInRange(ships[0],{x:501,y:0},NAVAL_ASSETS)"),false);
});

test('ships retain their state-port base position if the port is sold',()=>{
  const ctx=shipGame();
  run(ctx,`
    const key=constructionMarkerKey('a','port',null);
    constructionPositions.set(key,{x:10,y:20});
    ships[0].baseCityId='region:a';ships[0].baseX=10;ships[0].baseY=20;
    regionBuildings.get('a').port=1;
    releaseSupportFacility('ship','region:a','player');
    regionBuildings.get('a').port=0;constructionPositions.delete(key);
  `);
  assert.equal(run(ctx,'supportBase(ships[0]).x'),10);
  assert.equal(run(ctx,"supportInRange(ships[0],{x:10,y:20},NAVAL_ASSETS)"),true);
});

test('bombardment requires a reachable wartime coastal target and preserves ship health',()=>{
  const ctx=shipGame();
  run(ctx,`
    const getCoastalBoundaryPoints=id=>id==='b'?[{x:30,y:0}]:[];
    ships[0].route=[{x:5,y:5}];activeWars.clear();
  `);
  assert.equal(run(ctx,"orderSupportBombardment(ships[0],'b').success"),false);
  assert.equal(run(ctx,'ships[0].route[0].x'),5);
  run(ctx,"activeWars.set('enemy',{})");
  assert.equal(run(ctx,"orderSupportBombardment(ships[0],'b').success"),true);
  run(ctx,'for(let day=0;day<4;day++)processSupportUnits()');
  assert.equal(run(ctx,'enemyTroop.health'),100);
  run(ctx,'processSupportUnits()');
  assert.equal(run(ctx,"troopsByRegion.get('b').length"),0);
  assert.equal(run(ctx,'ships[0].health'),4000);
  assert.equal(run(ctx,'owner.b'),'enemy');
});

test('water routes stay in base range even when a land detour would leave it',()=>{
  const ctx=shipGame();
  vm.runInContext(navigation,ctx);
  run(ctx,`
    NAVAL_ASSETS.ship.range=40;ships[0].type='ship';
    cityById.get('home').x=50;cityById.get('home').y=50;
    ships[0].x=30;ships[0].y=50;
    isSupportWater=({x,y})=>x>=0&&x<=100&&y>=0&&y<=100&&!(x>=48&&x<=52&&y>=10&&y<=90);
  `);
  assert.ok(run(ctx,"window.NAVAL_NAVIGATION.findWaterRoute(ships[0],{x:70,y:50},isSupportWater,100,100,4)"));
  assert.equal(run(ctx,"supportShipRoute(ships[0],{x:70,y:50})"),null);
  run(ctx,"isSupportWater=({x,y})=>x>=0&&x<=100&&y>=0&&y<=100&&!(x>=48&&x<=52&&y>=30&&y<=70)");
  assert.equal(run(ctx,"supportShipRoute(ships[0],{x:70,y:50}).every(point=>supportInRange(ships[0],point,NAVAL_ASSETS)&&isSupportWater(point))"),true);
});

test('ship routes use the fine grid to navigate narrow channels',()=>{
  const ctx=shipGame();
  vm.runInContext(navigation,ctx);
  run(ctx,`
    ships[0].x=10;ships[0].y=30;
    isSupportWater=({x,y})=>x>=0&&x<=60&&y>=0&&y<=60&&!(x>=25&&x<=35&&(y<41||y>43));
  `);
  assert.ok(run(ctx,'supportShipRoute(ships[0],{x:50,y:30})'));
});
