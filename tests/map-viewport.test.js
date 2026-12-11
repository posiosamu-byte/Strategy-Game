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
      constructor(tagName){this.tagName=tagName;this.children=[];this.dataset={};this.style={};this.attributes={};this.classList={add:()=>{},toggle:(name,value)=>{this[name]=value;}};}
      setAttribute(name,value){this.attributes[name]=value;}
      getAttribute(name){return this.attributes[name];}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
      querySelectorAll(){return this.children;}
    }
    const layers={'aircraft-layer':new Element(),'ships-layer':new Element(),
      'aircraft-range':new Element(),'ship-range':new Element(),'ship-destinations':new Element(),
      'missile-layer':new Element()};
    const $=id=>layers[id],document={createElementNS:(_,tag)=>new Element(tag)},svgNamespace='svg';
    let scale=1;
    const svg={getScreenCTM:()=>({a:scale})};
    const me='player',isMapPreview=false,R={a:{name:'A',lp:[10,20]}},owner={a:'player'};
    const isAtWarWith=()=>false,supportBase=unit=>({x:unit.x,y:unit.y}),supportTarget=()=>({x:100,y:20});
    const AIR_UNITS={fighter:{name:'Fighter',sprite:'stealth_jet (1).png',AirMaxHealth:1000}},NAVAL_ASSETS={ship:{name:'Ship',sprite:'destrpyer (1).png',range:280,airRange:120,maxHealth:10000}},GROUND_UNITS={aa:{airRange:120}};
    const troopsByRegion=new Map([['a',[{id:10,type:'aa'}]]]),selectedTroopIds=new Set([10]);
    const supportMissiles=[{x:10,y:20,angle:0,attack:{}}],SUPPORT_MISSILE_SPEED=40;
    let progress=0.5;
    const GameTime={getDayProgress:()=>progress};
    const selectedAircraftIds=new Set([1]),selectedShipIds=new Set();
    const aircraft=[
      {id:1,ownerId:'player',baseCityId:'city',homeRegionId:'a',type:'fighter',x:10,y:20,health:1000},
      {id:2,ownerId:'player',baseCityId:'city',homeRegionId:'a',type:'fighter',x:10,y:20,health:500},
      {id:3,ownerId:'enemy',baseCityId:'city',homeRegionId:'a',type:'fighter',x:10,y:20,health:1000}
    ];
    const ships=[{id:3,ownerId:'player',baseCityId:'city',homeRegionId:'a',type:'ship',x:10,y:20,health:2500,route:[]}];
    ${section('const constructionMarkerKey=', 'function getConstructionLocation(')}
    renderSupportMarkers();
  `,ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children.length",ctx),1);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].attributes['aria-label']",ctx),'2 Fighter based in A · Health 1500/2000');
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].attributes['aria-pressed']",ctx),'mixed');
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].attributes.role",ctx),'button');
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].dataset.kind",ctx),'aircraft');
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].selected",ctx),true);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[2].attributes.href",ctx),'/troops/unit_sprite/stealth_jet%20(1).png?v=unit-sprites');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].children[2].attributes.href",ctx),'/troops/unit_sprite/destrpyer%20(1).png?v=unit-sprites');
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[4].attributes.width",ctx),'13.5');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].children[4].attributes.width",ctx),'4.5');
  vm.runInContext("delete AIR_UNITS.fighter.sprite; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[2].tagName",ctx),'path');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].attributes['aria-pressed']",ctx),'false');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].attributes.transform",ctx),'translate(10 34) scale(1)');
  vm.runInContext("aircraft[0].health=250; aircraft[1].health=250; ships[0].health=0; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[4].attributes.width",ctx),'4.5');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].children[4].attributes.width",ctx),'0');
  assert.equal(vm.runInContext("layers['aircraft-range'].children.at(-1).attributes.r",ctx),'120');
  assert.equal(vm.runInContext("layers['missile-layer'].children[0].children[0].attributes.href",ctx),'/troops/unit_sprite/missile.png');
  assert.equal(vm.runInContext("layers['missile-layer'].children[0].attributes.transform",ctx),'translate(30 20) rotate(0) scale(1)');
  vm.runInContext("selectedShipIds.add(3); ships[0].x=45; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['ship-range'].children[1].attributes.cx",ctx),'45');
  assert.equal(vm.runInContext("layers['ship-range'].children[1].attributes.r",ctx),'120');
  vm.runInContext("selectedShipIds.clear(); renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['ship-range'].children.length",ctx),0);
  vm.runInContext('progress=0.75; updateSupportMissilePositions()',ctx);
  assert.match(vm.runInContext("layers['missile-layer'].children[0].attributes.transform",ctx),/^translate\(40 20\)/);
  vm.runInContext('scale=10; updateSupportMarkerSizes()',ctx);
  assert.match(vm.runInContext("layers['aircraft-layer'].children[0].attributes.transform",ctx),/scale\(0\.155/);
});

test('support map markers respond to pointer and keyboard selection', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const listeners={},svg={addEventListener:(name,fn)=>{listeners[name]=fn;}};
    const document={querySelectorAll:()=>[support]},window={addEventListener:()=>{}};
    const P=new Map(),pendingConstructionPlacement=null,cityById=new Map();
    const me='player';
    let moved=0,troopMoveSelection=null,selectedCityId=null,sel=null,tip={},calls=[];
    const setHoveredRegion=()=>{},render=()=>{},select=()=>{},openTroopInterface=()=>{},openConstructionInterface=()=>{};
    const moveSelectedTroop=id=>calls.push(['move',id]);
    const toggleSupportSelection=(...args)=>calls.push(args);
    ${section('const up=e=>{', "$('construction-upgrade').addEventListener")}
    let focused=false;
    const support={dataset:{kind:'aircraft',baseId:'city',type:'fighter',region:'a',ownerId:'player',unitIds:'1'},focus:()=>{focused=true;}};
    const target={closest:selector=>selector==='.aircraft-marker,.ship-marker'?support:null};
    P.set(1,{});
    listeners.pointerup({pointerId:1,type:'pointerup',target});
    let prevented=false;
    listeners.keydown({key:'Enter',target,preventDefault:()=>{prevented=true;}});
    troopMoveSelection={};
    P.set(2,{});
    listeners.pointerup({pointerId:2,type:'pointerup',target});
  `,ctx);
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('calls',ctx))),[
    ['aircraft','city','fighter',[1]],['aircraft','city','fighter',[1]],['move','a']
  ]);
  assert.equal(vm.runInContext('prevented',ctx),true);
  assert.equal(vm.runInContext('focused',ctx),true);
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
