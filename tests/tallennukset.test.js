const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'tallennukset.js'),
  'utf8'
).replace(/\r\n/g, '\n');
const helpers = source.slice(0, source.indexOf('function gameSaveState(){'));
const gameStateStart = source.indexOf('function gameSaveState(){');
const gameStateEnd = source.indexOf('\nfunction validateGameSave(', gameStateStart);
const start = source.indexOf('function validateGameSave(saved){');
const end = source.indexOf('\nfunction restoreGameSave(saved){', start);
assert.ok(gameStateStart >= 0 && gameStateEnd > gameStateStart);
assert.ok(start >= 0 && end > start);

function createValidator() {
  const context = vm.createContext({});
  vm.runInContext(`
    const N = {de:{}, fr:{}};
    const ids = ['region1'];
    const nationIds = ['de', 'fr'];
    const owner = {region1:'de', de:'de', fr:'fr'};
    const CITIES = [{id:'city1'}];
    const treasury = {accounts:new Map([['account1', {}]])};
    const CONSCRIPTION_LEVELS=new Map([[1,0],[2,0],[3,0],[5,0],[10,0],[15,0]]);
    const TAXATION_REVENUE_PER_100K=new Map([[10,0],[15,0],[20,0],[25,0],[30,0],[40,0]]);
    const CORPORATE_TAX_LEVELS=[0,...TAXATION_REVENUE_PER_100K.keys()];
    const readSavedFormedNations=()=>new Map();
    ${source.slice(start, end)}
  `, context);
  return saved => {
    context.saved = saved;
    return vm.runInContext('validateGameSave(saved)', context);
  };
}

function validSave() {
  return {
    version: 1,
    playerId: 'de',
    savedAt: 1,
    data: {
      version: 1,
      time: {timestamp: 1, speed: 1, paused: false, dayProgress: 0},
      owners: {region1: 'fr', de: 'de', fr: 'fr'},
      troops: [['region1', []]],
      regionBuildings: [['region1', {}]],
      cityBuildings: [['city1', {}]],
      accounts: [['account1', 1]],
      cityPopulations: [['city1', 1]],
      nationPopulation: [['de', 1, 0], ['fr', 1, 0]],
      populationBaseline: [['de', 1]],
      mapView: {x: 0, y: 0, w: 1, h: 1},
      entrenchment: [['region1', 0]],
      frontlineAssignments: [],
      warCasualties: [['de', 0], ['fr', 0]],
      wars: [],
      alliances: [['de', []], ['fr', []]],
      constructionQueue: [],
      troopRecruitmentQueue: [],
      aircraft: [],
      ships: [],
      constructionPositions: [],
      constructionPurchases: [],
      constructionIncome: [],
      justifiedWarGoals: [],
      warGoalJustifications: [],
      supportBuildingDamage: [],
      supportMissiles: [],
      aiEconomy: [],
      aiMilitary: {frontlines: [], processedPeaceMonths: []},
      nextIds: {troop: 1, aircraft: 1, ship: 1, construction: 1},
      formables: {
        sovietUnionFormed: false,
        germanReichFormed: false,
        czechoslovakiaFormed: false,
        yugoslaviaFormed: false,
        yugoslaviaPlayerId: null,
        nordicUnionFormed: false,
        nordicUnionPlayerId: null
      },
      selection: {},
      manpowerSpent: 0,
      laws: {conscription: 1, taxation: 10}
    }
  };
}

test('validates nation ownership entries alongside regions', () => {
  assert.doesNotThrow(() => createValidator()(validSave()));
});

test('rejects invalid map bounds before a save can be restored', () => {
  const saved = validSave();
  saved.data.mapView.w = 0;
  assert.throws(() => createValidator()(saved), /incomplete or invalid/);
});

test('campaign snapshots preserve unpaid loan interest', () => {
  const context = vm.createContext({getRandomEventSave:()=>undefined});
  vm.runInContext(`
    const me='de';
    const GameTime={state:{timestamp:1,speed:1,paused:false},getDayProgress:()=>0};
    const owner={},CITIES=[],N={};
    const window={
      POPULATION_DATA:{getSaveState:()=>[]},
      AI_ECONOMY:{getSaveState:()=>[]},
      AI_MILITARY:{getSaveState:()=>[]}
    };
    const treasury={accounts:new Map()};
    const loanBalances=new Map([['de',102000],['fr',0]]);
    const loanInterestBalances=new Map([['de',2000],['fr',0]]);
    const laws={},manpowerSpent=0;
    const troopsByRegion=new Map(),aircraft=[],ships=[],troopRecruitmentQueue=[],constructionQueue=[];
    const regionBuildings=new Map(),cityBuildings=new Map(),constructionPositions=new Map();
    const constructionPurchases=new Map(),constructionIncome=new Map();
    const nextTroopId=1,nextAircraftId=1,nextShipId=1,nextConstructionId=1;
    const entrenchmentByRegion=new Map(),frontlineAssignments=new Map();
    const frontlineEnabledEnemyId=null,autoAdvanceEnabled=false;
    const alliances=new Map(),worldWars=new Set(),justifiedWarGoals=new Map(),pendingAllianceProposal=null;
    const warGoalJustifications=new Map(),aiWarJustifications=new Map(),warCasualties=new Map();
    const formedNationByKey=new Map();
    const sovietUnionFormed=false,germanReichFormed=false,czechoslovakiaFormed=false;
    const yugoslaviaFormed=false,yugoslaviaPlayerId=null,nordicUnionFormed=false,nordicUnionPlayerId=null;
    const supportBuildingDamage=new Map(),supportMissiles=[],vb={x:0,y:0,w:1,h:1};
    const sel=null,selectedCityId=null;
    ${helpers}
    ${source.slice(gameStateStart,gameStateEnd)}
    const snapshot=gameSaveState();
  `, context);
  assert.deepEqual(
    JSON.parse(vm.runInContext('JSON.stringify(snapshot.data.loanInterest)', context)),
    [['de', 2000], ['fr', 0]]
  );
});

test('campaign saves round-trip tax, war goals, territory baselines and AI justifications', () => {
  let eventState={daysUntil:0,pending:{id:'border',costs:[10,30]},
    active:[{id:'medical',option:1,daysLeft:42}],lastEvent:'medical'};
  const context = vm.createContext({console,getRandomEventSave:()=>eventState,
    validateRandomEvents:()=>{},restoreRandomEvents:state=>{eventState=state;}});
  const restoreEnd = source.indexOf('\nfunction postSaveManagerMessage(', end);
  assert.ok(restoreEnd > end);
  vm.runInContext(`
    let me='de',manpowerSpent=0,frontlineEnabledEnemyId=null,autoAdvanceEnabled=false;
    let nextTroopId=1,nextAircraftId=1,nextShipId=1,nextConstructionId=1;
    let sovietUnionFormed=false,germanReichFormed=false,czechoslovakiaFormed=false;
    let yugoslaviaFormed=false,yugoslaviaPlayerId=null,nordicUnionFormed=false,nordicUnionPlayerId=null;
    let sel=null,selectedCityId=null,supportOrdersActive=false,pendingAllianceProposal='fr';
    const formedNationByKey=new Map();
    function rebuildFormedIndex(){}
    const CONSCRIPTION_LEVELS=new Map([[1,0],[2,0],[3,0],[5,0],[10,0],[15,0]]);
    const TAXATION_REVENUE_PER_100K=new Map([[10,0],[15,0],[20,0],[25,0],[30,0],[40,0]]);
    const CORPORATE_TAX_LEVELS=[0,...TAXATION_REVENUE_PER_100K.keys()];
    const nationIds=['de','fr'],ids=['region1'],N={de:{population:1,populationChangePercent:0},fr:{population:1,populationChangePercent:0}};
    const owner={region1:'fr',de:'de',fr:'fr'};
    const regionIdsByOwner=new Map([['de',new Set()],['fr',new Set(['region1'])]]);
    const CITIES=[{id:'city1',population:1}];
    const treasury={accounts:new Map([['account1',{id:'account1',balance:1}]])};
    const loanBalances=new Map([['de',0],['fr',0]]),loanInterestBalances=new Map([['de',0],['fr',0]]);
    const laws={conscription:2,taxation:20,corporateTax:25};
    const troopsByRegion=new Map([['region1',[]]]),troopMovements=new Map(),aircraft=[],ships=[];
    const troopRecruitmentQueue=[],constructionQueue=[],regionBuildings=new Map([['region1',{}]]);
    const cityBuildings=new Map([['city1',{}]]),constructionPositions=new Map(),constructionPurchases=new Map(),constructionIncome=new Map();
    const entrenchmentByRegion=new Map([['region1',0]]),frontlineAssignments=new Map();
    const alliances=new Map([['de',new Set()],['fr',new Set()]]),activeWars=new Map();
    const goal={regionIds:new Set(['region1']),annexFully:false};
    const worldWars=new Set([{attacker:'de',defender:'fr',attackers:new Set(['de']),defenders:new Set(['fr']),
      goal,days:23,attackerRegions:new Set(),defenderRegions:new Set(['region1'])}]);
    const justifiedWarGoals=new Map([['fr',goal]]),warGoalJustifications=new Map([['fr',{...goal,remainingDays:10}]]);
    const aiWarJustifications=new Map([['fr',{defender:'de',annexFully:true,remainingDays:45}]]);
    const warCasualties=new Map([['de',0],['fr',0]]);
    const supportBuildingDamage=new Map(),supportMissiles=[],vb={x:0,y:0,w:1,h:1};
    const selectedAircraftIds=new Set(),selectedShipIds=new Set(),selectedTroopIds=new Set();
    const regions=new Set(['region1']),cityById=new Map();
    const GameTime={state:{timestamp:1,speed:1,paused:false},getDayProgress:()=>0,restore:()=>{}};
    const window={POPULATION_DATA:{getSaveState:()=>[['de',1]],restoreSaveState:()=>{}},
      AI_ECONOMY:{getSaveState:()=>[],restoreSaveState:()=>{}},
      AI_MILITARY:{getSaveState:()=>({frontlines:[],processedPeaceMonths:[]}),restoreSaveState:()=>{}}};
    function render(){} function apply(){} function updateNationFlag(){} function updateWarWidget(){} function showAllianceProposal(){}
    ${source.slice(0,restoreEnd)}
    const saved=JSON.parse(JSON.stringify(gameSaveState()));
    laws.corporateTax=0; aiWarJustifications.clear(); worldWars.clear(); pendingAllianceProposal=null;
    restoreGameSave(saved);
  `, context);
  assert.equal(vm.runInContext('laws.corporateTax', context), 25);
  assert.equal(vm.runInContext('pendingAllianceProposal', context), 'fr');
  assert.equal(vm.runInContext("aiWarJustifications.get('fr').remainingDays", context), 45);
  assert.equal(vm.runInContext("[...worldWars][0].goal.regionIds.has('region1')", context), true);
  assert.equal(vm.runInContext("[...worldWars][0].defenderRegions.has('region1')", context), true);
  assert.equal(vm.runInContext("justifiedWarGoals.get('fr').regionIds.has('region1')", context), true);
  assert.equal(vm.runInContext("warGoalJustifications.get('fr').regionIds.has('region1')", context), true);
  eventState=null;
  vm.runInContext('restoreGameSave(saved)',context);
  assert.equal(eventState.pending.id,'border');
  assert.equal(eventState.active[0].daysLeft,42);
  vm.runInContext(`
    delete saved.data.wars[0].attackerRegions;
    delete saved.data.wars[0].defenderRegions;
    delete saved.data.aiWarJustifications;
    delete saved.data.laws.corporateTax;
    delete saved.data.randomEvents;
    delete saved.data.pendingAllianceProposal;
    restoreGameSave(saved);
  `, context);
  assert.equal(vm.runInContext('laws.corporateTax', context), 0);
  assert.equal(vm.runInContext('pendingAllianceProposal', context), null);
  assert.equal(vm.runInContext('aiWarJustifications.size', context), 0);
  assert.equal(vm.runInContext("[...worldWars][0].defenderRegions.has('region1')", context), true);
  assert.equal(eventState,undefined);
});

test('validates new law levels and rejects malformed saved diplomacy', () => {
  const saved = validSave();
  saved.data.laws = {conscription: 2, taxation: 20, corporateTax: 25};
  saved.data.aiWarJustifications = [['fr', {defender: 'de', annexFully: false, remainingDays: 42}]];
  assert.doesNotThrow(() => createValidator()(saved));
  saved.data.justifiedWarGoals = [['fr', {regionIds: {}, annexFully: false}]];
  assert.throws(() => createValidator()(saved), /invalid values/);
  saved.data.justifiedWarGoals = [];
  saved.data.aiWarJustifications[0][1].remainingDays = 0;
  assert.throws(() => createValidator()(saved), /invalid values/);
  saved.data.aiWarJustifications = [];
  saved.data.laws.conscription = 40;
  assert.throws(() => createValidator()(saved), /invalid values/);
});

test('validates the nation behind a pending alliance proposal', () => {
  const saved=validSave();
  saved.data.pendingAllianceProposal='fr';
  assert.doesNotThrow(()=>createValidator()(saved));
  for(const id of ['de','unknown',42]){
    saved.data.pendingAllianceProposal=id;
    assert.throws(()=>createValidator()(saved),/invalid values/);
  }
});

test('accepts negative treasury balances and validates saved loan balances', () => {
  const saved = validSave();
  saved.data.accounts = [['account1', -50000]];
  saved.data.loans = [['de', 250000], ['fr', 0]];
  saved.data.loanInterest = [['de', 3000], ['fr', 0]];
  assert.doesNotThrow(() => createValidator()(saved));

  saved.data.loanInterest[0][1] = 250001;
  assert.throws(() => createValidator()(saved), /invalid values/);
  saved.data.loanInterest[0][1] = 3000;
  saved.data.loans[0][1] = -1;
  assert.throws(() => createValidator()(saved), /invalid values/);
});
