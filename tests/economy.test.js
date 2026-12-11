const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'economy', 'economy.js'), 'utf8'), context);
const { allocate, createLedger, formatMoney } = context.window.ECONOMY;

test('money formatting handles boundaries, negative values and large amounts', () => {
  for (const [amount, expected] of [
    [999, '999'], [1000, '1k'], [550000, '550k'], [999999, '1m'],
    [11000000, '11m'], [-1250000, '-1.25m'], [1000000000, '1b']
  ]) assert.equal(formatMoney(amount), expected);
  assert.throws(() => formatMoney(Infinity));
});

test('allocation preserves every euro, including for large safe integers', () => {
  assert.deepEqual(Array.from(allocate(7, [1, 1, 1])), [3, 2, 2]);
  const shares = allocate(Number.MAX_SAFE_INTEGER, [Number.MAX_SAFE_INTEGER, 1]);
  assert.equal(shares[0] + shares[1], Number.MAX_SAFE_INTEGER);
  assert.throws(() => allocate(1, [0, 0]));
});

test('city funds follow territorial ownership and spending uses the whole treasury', () => {
  const cities = [
    { id: 'a', regionId: 'r1', population: 8000000 },
    { id: 'b', regionId: 'r2', population: 2000000 },
    { id: 'c', regionId: 'r3', population: 2000000 }
  ];
  const owners = { r1: 'one', r2: 'one', r3: 'two', r4: 'two' };
  const ledger = createLedger(cities, Object.keys(owners), owners);
  assert.equal(ledger.total('one'), 1500000);
  assert.equal(ledger.total('two'), 1500000);
  assert.equal(ledger.spend('one', 750000), true);
  assert.equal(ledger.accounts.get('a').balance, 600000);
  assert.equal(ledger.accounts.get('b').balance, 150000);
  assert.equal(ledger.spend('one', 750001), false);
  ledger.credit(new Map([['b', 12345], ['region:r4', 100]]));
  owners.r2 = 'two';
  assert.equal(ledger.total('one'), 600000);
  assert.equal(ledger.total('two'), 1662445);
  owners.r4 = 'one';
  assert.equal(ledger.total('one'), 600100);
  assert.equal(ledger.total('two'), 1662345);
  ledger.reset();
  assert.equal(ledger.accounts.get('a').balance, 1200000);
  assert.equal(ledger.accounts.get('b').balance, 300000);
  assert.equal(ledger.accounts.get('region:r4').balance, 0);
});

test('zero-population cities still receive a fair share of the initial treasury', () => {
  const cities = [
    { id: 'a', regionId: 'r1', population: 0 },
    { id: 'b', regionId: 'r1', population: 0 }
  ];
  const ledger = createLedger(cities, ['r1'], { r1: 'one' });
  assert.equal(ledger.total('one'), 1500000);
  assert.equal(ledger.accounts.get('a').balance, 750000);
  assert.equal(ledger.accounts.get('b').balance, 750000);
});

test('monthly payouts accumulate direct construction income with modifiers and ownership changes', () => {
  const source = [
    'modules/core.js',
    'modules/economy.js',
    'modules/events.js'
  ].map(file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')).join('\n');
  const section = (start, end) => {
    const first = source.indexOf(start), last = source.indexOf(end, first);
    assert.ok(first >= 0 && last > first, `Missing economy section: ${start}`);
    return source.slice(first, last);
  };
  const ctx = vm.createContext({ window: { ECONOMY: context.window.ECONOMY } });
  vm.runInContext(`
    ${section('const CONSTRUCTION_TYPES=', 'const isMapPreview=')}
    const me='player', nationIds=['player','enemy'], owner={a:'player',b:'enemy'};
    const regionIdsByOwner=new Map([['player',new Set(['a'])],['enemy',new Set(['b'])]]);
    const city={id:'city',regionId:'a',population:200000,capital:false};
    const citiesByRegion=new Map([['a',[city]],['b',[]]]);
    const regionBuildings=new Map([
      ['a',{factory:1,farm:1,development:1}],
      ['b',{factory:0,farm:1,development:0}]
    ]);
    const cityBuildings=new Map([['city',{bank:1,hospital:1}]]);
    const constructionIncome=new Map(), constructionQueue=[];
    const constructionMarkerKey=(regionId,buildingId,cityId)=>JSON.stringify([regionId,buildingId,cityId]);
    const laws={taxation:20,conscription:10};
    const TAXATION_REVENUE_PER_100K=new Map([[20,100]]);
    const CONSCRIPTION_LEVELS=new Map([[3,0],[10,10],[0,0]]);
    const calculateTroopUpkeep=()=>0;
    const treasury={
      balances:new Map(),
      credit(credits){credits.forEach((value,id)=>this.balances.set(id,(this.balances.get(id)||0)+value));},
      total:()=>0,spend:()=>true
    };
    let day,updates=0;
    const GameTime={onDay:fn=>{day=fn;}};
    const advanceConstruction=()=>{},postEconomyState=()=>{updates++;},postControlState=()=>{};
    ${section('function calculateMonthlyEconomy(', 'function postLawsState(')}
    ${section('function getBuildingIncome(', 'function getInfantryRecruitmentCost(')}
    ${section('GameTime.onDay(date=>{', 'GameTime.onDay(processTroopMovements);')}
  `, ctx);
  vm.runInContext('calculateMonthlyEconomy(); day(new Date("2022-01-02T00:00:00Z"))', ctx);
  assert.equal(vm.runInContext('constructionIncome.size', ctx), 0);
  vm.runInContext('day(new Date("2022-02-01T00:00:00Z"))', ctx);
  assert.equal(vm.runInContext("treasury.balances.get('city')", ctx), 115020);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','factory',null))", ctx), 49500);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','farm',null))", ctx), 19800);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','bank','city'))", ctx), 44550);
  assert.equal(vm.runInContext("constructionIncome.has(constructionMarkerKey('a','hospital','city'))", ctx), false);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('b','farm',null))", ctx), 20000);

  vm.runInContext(`
    owner.b='player';
    regionIdsByOwner.get('enemy').delete('b');
    regionIdsByOwner.get('player').add('b');
    regionBuildings.get('a').factory=2;
    regionBuildings.get('a').development=0;
    laws.conscription=0;
    day(new Date('2022-03-01T00:00:00Z'));
  `, ctx);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','factory',null))", ctx), 149500);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','farm',null))", ctx), 39800);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','bank','city'))", ctx), 89550);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('b','farm',null))", ctx), 40000);
  assert.equal(vm.runInContext('updates', ctx), 3);
});
