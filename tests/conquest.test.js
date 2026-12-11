const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = [
  'modules/troops.js',
  'modules/rendering.js',
  'modules/game.js',
  'modules/events.js'
].map(file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')).join('\n');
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

test('frontline setup keeps troop stacks separate instead of merging them', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    const me='player',regionId='a';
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
    const troops=troopsByRegion.get(regionId);
    const findTroopRegion=()=>null;
    const getTroopCount=troop=>troop.count||1;
    const getTroopHealth=troop=>troop.health;
    const isAtWarWith=()=>true;
    const cancelTroopMovement=()=>true;
    const render=()=>{};
    const action='set-frontline';
    const event={data:{enemyId:'enemy'}};
    function runSetFrontline(){
      ${section("if(action==='set-frontline'){", "if(action==='auto-advance'){")}
    }
    runSetFrontline();
  `, ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a').length", ctx), 1);
  assert.equal(vm.runInContext("troopsByRegion.get('c').length", ctx), 1);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].id", ctx), 1);
  assert.equal(vm.runInContext("troopsByRegion.get('c')[0].id", ctx), 2);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].count", ctx), 2);
  assert.equal(vm.runInContext("troopsByRegion.get('c')[0].count", ctx), 3);
  assert.equal(vm.runInContext("frontlineAssignments.size", ctx), 2);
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

test('troop interface provides all bordering wartime nations for frontline selection', () => {
  const source=fs.readFileSync(path.join(__dirname,'..','src','troops','troopinterface.html'),'utf8');
  assert.match(source,/data\.borderingNationIds/);
  assert.match(source,/dataset\.enemyId=choice\.id/);
  assert.match(source,/action:'set-frontline'/);
});

test('AI moves troops toward the nation attacking its territory', () => {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','ai_military.js'),'utf8');
  const ctx=vm.createContext({window:{},Math});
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
    ${aiSource}
  `,ctx);
  assert.equal(vm.runInContext("window.AI_MILITARY.onAttack('ai','player')",ctx),true);
  assert.equal(vm.runInContext("troopMovements.has(1)",ctx),true);
  assert.equal(vm.runInContext("troopMovements.get(1).destinationId",ctx),'border');
  assert.equal(vm.runInContext("window.AI_MILITARY.aiFrontlines.get('ai')",ctx),'player');
});

test('AI recruitment adds infantry or tanks during attacks and when monthly income is positive', () => {
  const source=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','ai_military.js'),'utf8');
  assert.ok(source.includes("'infantry','tank'"));
  assert.ok(source.includes('recruitWhenAttacked'));
  assert.ok(source.includes('processPeaceRecruitment'));
  assert.ok(source.includes('economy.netIncome<=0'));
  assert.ok(source.includes("date.getUTCDate()!==1"));
});

test('AI starts auto advance only with at least 20 percent troop advantage', () => {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','ai_military.js'),'utf8');
  const ctx=vm.createContext({window:{},Math});
  vm.runInContext(`
    const nationIds=['ai','enemy'];
    const me='enemy';
    const owner={border:'ai',enemy1:'enemy',enemy2:'enemy'};
    const regionIdsByOwner=new Map([['ai',new Set(['border'])],['enemy',new Set(['enemy1','enemy2'])]]);
    const neighborsByRegion=new Map([
      ['border',new Set(['enemy1','enemy2'])],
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
    const getTroopSpeed=()=>4;
    ${aiSource}
  `,ctx);
  assert.equal(vm.runInContext("window.AI_MILITARY.startAutoAdvance('ai','enemy')",ctx),true);
  assert.equal(vm.runInContext("troopMovements.has(1)",ctx),true);
  vm.runInContext("troopsByRegion.get('enemy1')[0].count=3",ctx);
  vm.runInContext("troopMovements.clear(); troopsByRegion.get('border')[0].movement=null",ctx);
  assert.equal(vm.runInContext("window.AI_MILITARY.startAutoAdvance('ai','enemy')",ctx),false);
});

test('frontlines use all bordering nations during peace and auto advance stays war-only', () => {
  const rendering=fs.readFileSync(path.join(__dirname,'..','src','modules','rendering.js'),'utf8');
  const html=fs.readFileSync(path.join(__dirname,'..','src','troops','troopinterface.html'),'utf8');
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','events.js'),'utf8');
  assert.ok(rendering.includes(".filter(ownerId=>ownerId!==me)"));
  assert.ok(rendering.includes('canAutoAdvance:isAtWarWith(frontlineTargetId)'));
  assert.match(html,/!data\.canAutoAdvance/);
  assert.ok(events.includes(".filter(ownerId=>ownerId!==me)"));
});

test('military management lists troops from every player-controlled state', () => {
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','events.js'),'utf8');
  assert.ok(events.includes("[...troopsByRegion.entries()].flatMap"));
  assert.ok(events.includes('owner[regionId]!==me'));
  assert.ok(events.includes('R[regionId].name'));
});

test('war goal stays selected during justification and declare waits for completion', () => {
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','events.js'),'utf8');
  assert.ok(events.includes('warGoalJustifications.set(id'));
  assert.ok(!events.includes("justifiedWarGoals.delete(id)"));
  assert.ok(events.includes('||!warGoalJustifications.get(id)?.complete'));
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
