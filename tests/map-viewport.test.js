const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'app.js'), 'utf8');
function section(start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing map viewport section: ${start}`);
  return source.slice(first, last);
}

function createViewport(width, height) {
  const context = vm.createContext({ width, height });
  vm.runInContext(`
    const MAPW=2600, MAPH=2540, MIN_MAP_ZOOM_WIDTH=40;
    const svg={
      getBoundingClientRect:()=>({width,height}),
      setAttribute:()=>{},
      getScreenCTM:()=>({inverse:()=>({})})
    };
    const cityLayer={classList:{toggle:()=>{}}};
    const updateCityLabelSizes=()=>{},updateConstructionMarkerSizes=()=>{},layoutLabels=()=>{};
    class DOMPoint {
      constructor(x,y){this.x=x;this.y=y;}
      matrixTransform(){return this;}
    }
    ${section('const vb={x:0,y:0,w:MAPW,h:MAPH};', 'function updatePreviewCountry')}
    ${section('function zoom(f,cx,cy){', "svg.addEventListener('wheel'")}
  `, context);
  return context;
}

test('default view fills wide and tall viewports while keeping every edge reachable', () => {
  const ctx = createViewport(1600, 900);
  vm.runInContext('resetMapView()', ctx);
  assert.equal(vm.runInContext('vb.w', ctx), 2600);
  assert.equal(vm.runInContext('vb.w/vb.h', ctx), 1600 / 900);
  assert.ok(vm.runInContext('vb.y > 0 && vb.y + vb.h < MAPH', ctx));
  assert.equal(vm.runInContext('vb.y=-1000; apply(); vb.y', ctx), 0);
  assert.equal(vm.runInContext('vb.y=5000; apply(); vb.y + vb.h', ctx), 2540);

  vm.runInContext('width=600; height=1000; resizeMapView()', ctx);
  assert.equal(vm.runInContext('vb.h', ctx), 2540);
  assert.equal(vm.runInContext('vb.w/vb.h', ctx), 600 / 1000);
  assert.equal(vm.runInContext('vb.x=-1000; apply(); vb.x', ctx), 0);
  assert.equal(vm.runInContext('vb.x=5000; apply(); vb.x + vb.w', ctx), 2600);
});

test('zoom and resize preserve an in-bounds center and reset restores full view', () => {
  const ctx = createViewport(1600, 900);
  vm.runInContext('resetMapView(); zoom(0.5,1300,1270)', ctx);
  assert.equal(vm.runInContext('vb.w', ctx), 1300);
  vm.runInContext('width=1200; resizeMapView()', ctx);
  assert.equal(vm.runInContext('vb.x + vb.w/2', ctx), 1300);
  assert.equal(vm.runInContext('vb.y + vb.h/2', ctx), 1270);
  assert.equal(vm.runInContext('vb.w/vb.h', ctx), 1200 / 900);
  vm.runInContext('zoom(100,1300,1270)', ctx);
  assert.equal(vm.runInContext('vb.w', ctx), 2600);
  vm.runInContext('zoom(0.5,1300,1270); resetMapView()', ctx);
  assert.equal(vm.runInContext('vb.w', ctx), 2600);
  assert.equal(vm.runInContext('vb.x', ctx), 0);
});
