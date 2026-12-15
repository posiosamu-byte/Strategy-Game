const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'tallennukset.js'),
  'utf8'
).replace(/\r\n/g, '\n');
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
  const context = vm.createContext({});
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
    const alliances=new Map(),worldWars=new Set(),justifiedWarGoals=new Map();
    const warGoalJustifications=new Map(),warCasualties=new Map();
    const sovietUnionFormed=false,germanReichFormed=false,czechoslovakiaFormed=false;
    const yugoslaviaFormed=false,yugoslaviaPlayerId=null,nordicUnionFormed=false,nordicUnionPlayerId=null;
    const supportBuildingDamage=new Map(),supportMissiles=[],vb={x:0,y:0,w:1,h:1};
    const sel=null,selectedCityId=null;
    ${source.slice(gameStateStart,gameStateEnd)}
    const snapshot=gameSaveState();
  `, context);
  assert.deepEqual(
    JSON.parse(vm.runInContext('JSON.stringify(snapshot.data.loanInterest)', context)),
    [['de', 2000], ['fr', 0]]
  );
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
