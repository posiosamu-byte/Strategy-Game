const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = [
  'modules/rendering.js',
  'modules/map.js'
].map(file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')).join('\n');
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
    const updateCityLabelSizes=()=>{},updateTroopMarkerSizes=()=>{},updateSupportMarkerSizes=()=>{},updateShipMarkerSizes=()=>{},updateAircraftMarkerSizes=()=>{},updateConstructionMarkerSizes=()=>{},layoutLabels=()=>{};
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

test('troop markers stay compact at close zoom and group offsets scale with them', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    let matrixScale=1;
    const svg={getScreenCTM:()=>({a:matrixScale})};
    const R={region:{lp:[100,200]}};
    const markers=[-9.5,9.5].map(offset=>({
      dataset:{renderRegion:'region',offset:String(offset)},
      setAttribute(name,value){this[name]=value;}
    }));
    const troopLayer={querySelectorAll:()=>markers};
    ${section('function updateTroopMarkerSizes(){', 'const constructionMarkerKey=')}
  `, ctx);
  vm.runInContext('updateTroopMarkerSizes()', ctx);
  assert.equal(vm.runInContext('markers[0].transform', ctx), 'translate(90.5 200) scale(1)');
  vm.runInContext('matrixScale=10; updateTroopMarkerSizes()', ctx);
  const scaled = vm.runInContext('markers.map(marker=>marker.transform)', ctx);
  const values = scaled.map(value => value.match(/^translate\(([^ ]+) 200\) scale\(([^)]+)\)$/).slice(1).map(Number));
  assert.ok(Math.abs(values[0][1] * 10 * 17 - 40) < 1e-10);
  assert.ok(Math.abs((values[1][0] - values[0][0]) / values[0][1] - 19) < 1e-10);
  vm.runInContext('matrixScale=1; updateTroopMarkerSizes()', ctx);
  assert.equal(vm.runInContext('markers[1].transform', ctx), 'translate(109.5 200) scale(1)');
});

test('completed aircraft and ships render at their bases and scale with the map', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.dataset={};this.style={};this.attributes={};this.classList={add:()=>{}};}
      setAttribute(name,value){this.attributes[name]=value;}
      getAttribute(name){return this.attributes[name];}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
      querySelectorAll(){return this.children;}
    }
    const layers={'aircraft-layer':new Element(),'ships-layer':new Element()};
    const $=id=>layers[id],document={createElementNS:()=>new Element()},svgNamespace='svg';
    let scale=1;
    const svg={getScreenCTM:()=>({a:scale})};
    const me='player',isMapPreview=false,R={a:{name:'A'}};
    const AIR_UNITS={fighter:{name:'Fighter'}},NAVAL_ASSETS={ship:{name:'Ship'}};
    const aircraft=[
      {ownerId:'player',baseCityId:'city',homeRegionId:'a',type:'fighter',x:10,y:20},
      {ownerId:'player',baseCityId:'city',homeRegionId:'a',type:'fighter',x:10,y:20},
      {ownerId:'enemy',baseCityId:'city',homeRegionId:'a',type:'fighter',x:10,y:20}
    ];
    const ships=[{ownerId:'player',baseCityId:'city',homeRegionId:'a',type:'ship',x:10,y:20}];
    ${section('const constructionMarkerKey=', 'function getConstructionLocation(')}
    renderSupportMarkers();
  `,ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children.length",ctx),1);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].attributes['aria-label']",ctx),'2 Fighter in A');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].attributes.transform",ctx),'translate(10 34) scale(1)');
  vm.runInContext('scale=10; updateSupportMarkerSizes()',ctx);
  assert.match(vm.runInContext("layers['aircraft-layer'].children[0].attributes.transform",ctx),/scale\(0\.155/);
});

test('campaign camera animates even with reduced motion and stops on cancellation', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    const MAPW=2600,MAPH=2540;
    const vb={x:0,y:500,w:2600,h:1462.5};
    const R={a:{},b:{}},ids=['a','b'],owner={a:'de',b:'fi'};
    const regions=new Map([
      ['a',{getBBox:()=>({x:700,y:1200,width:150,height:200})}],
      ['b',{getBBox:()=>({x:1000,y:700,width:120,height:250})}]
    ]);
    const svg={getBoundingClientRect:()=>({width:1600,height:900})};
    const labelRecords=[],me='fi';
    const window={matchMedia:()=>({matches:true})};
    let callback=null,frameId=0;
    const requestAnimationFrame=fn=>{callback=fn;return ++frameId;};
    const cancelAnimationFrame=()=>{callback=null;};
    const resetMapView=()=>Object.assign(vb,{x:0,y:500,w:2600,h:1462.5});
    const apply=()=>{};
    ${section('function getCountryView(', 'function zoom(f,cx,cy){')}
  `, ctx);
  vm.runInContext('startCampaignZoom(); callback(100); callback(1100)', ctx);
  assert.ok(vm.runInContext('vb.w < 2600 && vb.w > getCountryView(me).w', ctx));
  vm.runInContext('callback(2100)', ctx);
  assert.ok(vm.runInContext('Math.abs(vb.w-getCountryView(me).w)<1e-8', ctx));
  assert.equal(vm.runInContext('vb.x + vb.w/2', ctx), 1060);
  vm.runInContext('startCampaignZoom(); cancelCampaignZoom()', ctx);
  assert.equal(vm.runInContext('callback', ctx), null);
});
