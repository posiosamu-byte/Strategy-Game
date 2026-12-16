const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'time', 'aika.js'), 'utf8');

test('the 2x clock advances fourteen days in seven seconds and stops at the limit', () => {
  let now = 0;
  const ctx = vm.createContext({ performance: { now: () => now } });
  vm.runInContext(`${source}
    GameTime.restore({timestamp:0,speed:2,paused:false,dayProgress:0});
    let days=0;
    GameTime.onDay(()=>days++);
  `, ctx);
  for (let i = 0; i < 70; i++) {
    now += 100;
    vm.runInContext('GameTime.tick(false,14-days)', ctx);
  }
  assert.equal(vm.runInContext('days', ctx), 14);
  assert.equal(vm.runInContext('GameTime.state.timestamp', ctx), 14 * 86400000);
  now += 600;
  vm.runInContext('GameTime.tick(false,0)', ctx);
  assert.equal(vm.runInContext('days', ctx), 14);
});

test('a late clock tick cannot overshoot the final day', () => {
  let now = 0;
  const ctx = vm.createContext({ performance: { now: () => now } });
  vm.runInContext(`${source}
    GameTime.restore({timestamp:0,speed:2,paused:false,dayProgress:0.9});
    let days=0;
    GameTime.onDay(()=>days++);
  `, ctx);
  now = 600;
  vm.runInContext('GameTime.tick(false,1)', ctx);
  assert.equal(vm.runInContext('days', ctx), 1);
  assert.equal(vm.runInContext('GameTime.state.timestamp', ctx), 86400000);
});
