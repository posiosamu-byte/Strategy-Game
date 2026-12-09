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
