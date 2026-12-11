const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function section(start, end) {
  const first = source.indexOf(start), last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing conquest section: ${start}`);
  return source.slice(first, last);
}

test('battle captures repaint the state and refresh both country labels', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    const me='player',owner={home:'player',enemy:'enemy'};
    const regionIdsByOwner=new Map([['player',new Set(['home'])],['enemy',new Set(['enemy'])]]);
    const dirtyLabels=new Set(),entrenchmentByRegion=new Map(),constructionMarkers=new Map();
    const citiesByRegion=new Map(),statePortId=id=>'region:'+id,releasePortShips=()=>0,renderShipMarkers=()=>{};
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
    const renderTroopMarkers=()=>{},renderShipMarkers=()=>{},renderAircraftMarkers=()=>{},postLawsState=()=>{},postEconomyState=()=>{};
    const updateWarWidget=()=>{},postControlState=()=>{},postTroopInterfaceState=()=>{};
    ${section('function render({regionIds=ids', '// Nosta valittu maa')}
    render({regionIds:ids,updateBorders:false,updateLabels:false});
  `, ctx);
  assert.equal(vm.runInContext("regions.get('enemy').style.fill", ctx), '#123456');
  assert.equal(vm.runInContext("regions.get('other').style.fill", ctx), '#abcdef');
});
