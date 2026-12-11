const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ctx = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'troops', 'naval-navigation.js'), 'utf8'), ctx);
const { findWaterRoute } = ctx.window.NAVAL_NAVIGATION;

test('ships route around land and every segment remains over water', () => {
  const isWater = ({ x, y }) => x >= 0 && x <= 100 && y >= 0 && y <= 100
    && !(x >= 40 && x <= 60 && y <= 75);
  const start = { x: 10, y: 30 }, end = { x: 90, y: 30 };
  const route = findWaterRoute(start, end, isWater, 100, 100, 5);
  assert.ok(route && route.length > 1);
  let previous = start;
  for (const point of route) {
    const steps = Math.ceil(Math.hypot(point.x - previous.x, point.y - previous.y) * 2);
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : 0;
      assert.ok(isWater({ x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t }));
    }
    previous = point;
  }
  assert.equal(previous.x, end.x);
  assert.equal(previous.y, end.y);
});

test('routes reject land destinations and disconnected bodies of water', () => {
  const isWater = ({ x, y }) => x >= 0 && x <= 100 && y >= 0 && y <= 100 && (x < 40 || x > 60);
  assert.equal(findWaterRoute({ x: 10, y: 10 }, { x: 50, y: 10 }, isWater, 100, 100, 5), null);
  assert.equal(findWaterRoute({ x: 10, y: 10 }, { x: 90, y: 10 }, isWater, 100, 100, 5), null);
});

test('a small island blocks a direct route', () => {
  const isWater = ({ x, y }) => x >= 0 && x <= 60 && y >= 0 && y <= 60
    && !(x >= 25.3 && x <= 25.7 && y >= 20 && y <= 40);
  const route = findWaterRoute({ x: 10, y: 30 }, { x: 50, y: 30 }, isWater, 60, 60, 5);
  assert.ok(route && route.length > 1);
});

test('a bounded fine-grid search can navigate a narrow channel', () => {
  const isWater = ({ x, y }) => x >= 0 && x <= 60 && y >= 0 && y <= 60
    && !(x >= 25 && x <= 35 && (y < 41 || y > 43));
  const start = { x: 10, y: 30 }, end = { x: 50, y: 30 };
  assert.equal(findWaterRoute(start, end, isWater, 60, 60, 4), null);
  assert.equal(findWaterRoute(start, end, isWater, 60, 60, 2, 1), null);
  const route = findWaterRoute(start, end, isWater, 60, 60, 2, 3000);
  assert.ok(route && route.length > 1);
  let previous = start;
  for (const point of route) {
    const steps = Math.ceil(Math.hypot(point.x - previous.x, point.y - previous.y) * 4);
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : 0;
      assert.ok(isWater({ x: previous.x + (point.x - previous.x) * t, y: previous.y + (point.y - previous.y) * t }));
    }
    previous = point;
  }
});
