const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = [
  'modules/piirto.js',
  'modules/kartta.js'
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
    const updateCityLabelSizes=()=>{},updateTroopMarkerSizes=()=>{},updateSupportMarkerSizes=()=>{},updateShipMarkerSizes=()=>{},updateAircraftMarkerSizes=()=>{},updateConstructionMarkerSizes=()=>{},scheduleViewportMarkerRender=()=>{},layoutLabels=()=>{};
    class DOMPoint {
      constructor(x,y){this.x=x;this.y=y;}
      matrixTransform(){return this;}
    }
    ${section('const vb={x:0,y:0,w:MAPW,h:MAPH};', 'function updatePreviewCountry')}
    ${section('function zoom(f,cx,cy){', "svg.addEventListener('wheel'")}
  `, context);
  return context;
}

test('country data loads before the core and game scripts', () => {
  const map=fs.readFileSync(path.join(__dirname,'..','src','map','kartta.html'),'utf8');
  const scripts=[...map.matchAll(/<script\b([^>]*)>/gi)].map(match=>match[1]);
  const names=['maatiedot.js','ydin.js','modules/joukot.js','peli.js'];
  const indices=names.map(name=>scripts.findIndex(attributes=>{
    const src=attributes.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    return src&&src[1].split('?')[0].endsWith(name);
  }));
  assert.ok(indices.every(index=>index>=0));
  assert.ok(indices.every((index,position)=>position===0||indices[position-1]<index));
  indices.forEach(index=>{
    assert.match(scripts[index],/\bdefer\b/i);
    assert.doesNotMatch(scripts[index],/\basync\b|\btype\s*=\s*["']module["']/i);
  });
  const data=fs.readFileSync(path.join(__dirname,'..','src','map','maatiedot.js'),'utf8');
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const guard=core.slice(0,core.indexOf('const FORMABLE_NATIONS='));
  const context=vm.createContext({window:{}});
  vm.runInContext(data,context);
  assert.doesNotThrow(()=>vm.runInContext(guard,context));
});

test('ground unit data loads independently in single-player and LAN modes', () => {
  for(const file of ['joukot.js','joukot_lan.js']){
    const data=fs.readFileSync(path.join(__dirname,'..','src','troops',file),'utf8');
    const context=vm.createContext({window:{}});
    vm.runInContext(data,context);
    assert.ok(context.window.GROUND_UNITS.infantry);
    assert.ok(context.window.GROUND_UNITS.tank);
  }
});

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

test('render requests coalesce into one animation frame with combined updates', () => {
  const game=fs.readFileSync(path.join(__dirname,'..','src','modules','peli.js'),'utf8');
  const start=game.indexOf('function render(options={}){');
  const end=game.indexOf('\n// Nosta valittu maa',start);
  assert.ok(start>=0&&end>start);
  const callbacks=[],ctx=vm.createContext({requestAnimationFrame:callback=>callbacks.push(callback)});
  vm.runInContext(`
    const ids=['a','b'],rendered=[],dirty=[];
    let renderScheduled=false,renderAllRegions=false,renderBorders=false,renderLabels=false;
    const renderedRegionIds=new Set();
    const markMoveTargetsDirty=()=>dirty.push('move');
    const markTroopMarkersDirty=()=>dirty.push('troops');
    const markSupportMarkersDirty=()=>dirty.push('support');
    const renderFrame=options=>rendered.push(options);
    ${game.slice(start,end)}
  `,ctx);

  vm.runInContext("render({regionIds:['a'],updateBorders:false,updateLabels:false}); render({regionIds:['b'],updateBorders:true,updateLabels:false})",ctx);
  assert.equal(callbacks.length,1);
  assert.equal(vm.runInContext('rendered.length',ctx),0);
  callbacks.shift()();
  assert.deepEqual(Array.from(vm.runInContext('rendered[0].regionIds',ctx)),['a','b']);
  assert.equal(vm.runInContext('rendered[0].updateBorders',ctx),true);
  assert.equal(vm.runInContext('rendered[0].updateLabels',ctx),false);
  assert.equal(vm.runInContext("dirty.join(',')",ctx),'move');
});

test('troop and support marker layers rebuild only when marked dirty',()=>{
  const game=fs.readFileSync(path.join(__dirname,'..','src','modules','peli.js'),'utf8');
  const start=game.indexOf('function renderFrame({regionIds,updateBorders,updateLabels})');
  const end=game.indexOf('\nfunction render(options={})',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const ids=[],regions=new Map(),owner={},sel=null,me='player';
    let troopMarkersDirty=false,supportMarkersDirty=false,moveTargetsDirty=false;
    let lastMoveSelectionSignature='';
    const troopMoveSelection=null;
    let troopRenders=0,supportRenders=0;
    const renderTroopMarkers=()=>troopRenders++,renderSupportMarkers=()=>supportRenders++;
    const postLawsState=()=>{},postEconomyState=()=>{},updateWarWidget=()=>{};
    const postControlState=()=>{},postTroopInterfaceState=()=>{},refreshManagementPanel=()=>{};
    const getOwnedMoveTargets=()=>[],getWarMoveTargets=()=>[];
    ${game.slice(start,end)}
    renderFrame({regionIds:[],updateBorders:false,updateLabels:false});
  `,ctx);
  assert.equal(vm.runInContext('troopRenders+supportRenders',ctx),0);
  vm.runInContext('troopMarkersDirty=true; supportMarkersDirty=true; renderFrame({regionIds:[],updateBorders:false,updateLabels:false})',ctx);
  assert.equal(vm.runInContext('troopRenders',ctx),1);
  assert.equal(vm.runInContext('supportRenders',ctx),1);
});

test('hidden iframes receive only changed state while visible frames stay current',()=>{
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const start=events.indexOf('const iframeStateCache=new WeakMap();');
  const end=events.indexOf('\nfunction getSelectedPlayerTroops()',start);
  assert.ok(start>=0&&end>start);
  const hiddenPosts=[];
  const hiddenFrame={
    contentWindow:{postMessage:payload=>hiddenPosts.push(payload)},
    contentDocument:{},
    getClientRects:()=>[]
  };
  const hiddenContext=vm.createContext({frame:hiddenFrame});
  vm.runInContext(`
    const iframeStateCache=new WeakMap();
    ${events.slice(start+events.slice(start).indexOf('\n')+1,end)}
    postFrameState(frame,{value:1}); postFrameState(frame,{value:1}); postFrameState(frame,{value:2});
  `,hiddenContext);
  assert.equal(hiddenPosts.length,2);
  const visiblePosts=[];
  const visibleFrame={
    contentWindow:{postMessage:payload=>visiblePosts.push(payload)},
    contentDocument:{},
    getClientRects:()=>[{}]
  };
  const visibleContext=vm.createContext({frame:visibleFrame});
  vm.runInContext(`
    const iframeStateCache=new WeakMap();
    ${events.slice(start+events.slice(start).indexOf('\n')+1,end)}
    postFrameState(frame,{value:1}); postFrameState(frame,{value:1});
  `,visibleContext);
  assert.equal(visiblePosts.length,2);
});

test('coastline outlines are built under the land without changing region paths', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','map','kartta.html'),'utf8');
  const coastIndex=html.indexOf('<g id="coast">'),landIndex=html.indexOf('<g id="land">');
  assert.ok(coastIndex>=0&&landIndex>coastIndex);
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const start=core.indexOf('function buildCoastline(){');
  const end=core.indexOf('\nCITIES.forEach',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const sourcePaths=['M0 0L10 0Z','M10 0L20 0Z'];
    const land={querySelectorAll:()=>sourcePaths.map(d=>({getAttribute:()=>d}))};
    const coast={children:[],appendChild(fragment){this.children.push(...fragment.children);}};
    const $=()=>coast,svgNamespace='svg';
    const document={
      createDocumentFragment:()=>({children:[],appendChild(child){this.children.push(child);}}),
      createElementNS:()=>({setAttribute(name,value){this[name]=value;}})
    };
    ${core.slice(start,end)}
  `,ctx);
  assert.deepEqual(Array.from(vm.runInContext("coast.children.map(outline=>outline.d)",ctx)),['M0 0L10 0Z','M10 0L20 0Z']);
});

test('multipart national boundaries retain their absolute positions and East Tyrol border', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','map','kartta.html'),'utf8');
  const borderLayer=html.slice(html.indexOf('<g id="borders">'),html.indexOf('</g>',html.indexOf('<g id="borders">')));
  const borders=[...borderLayer.matchAll(/<path class="b" data-a="([^"]+)" data-b="([^"]+)" d="([^"]+)"/g)];
  assert.ok(borders.length>0);
  for(const [,a,b,d] of borders){
    assert.doesNotMatch(d.slice(1),/m/,`${a}/${b} has a relative subpath`);
  }
  const tyrol=borders.find(([,a,b])=>a==='it_trentino_alto_adige'&&b==='at_tirol');
  assert.ok(tyrol);
  assert.match(tyrol[3],/M796\.39 1538\.75l-1\.54 -\.5/);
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

test('off-screen map points are excluded with a small render padding', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const vb={x:100,y:200,w:300,h:200};
    ${section('function isMapPointInView(', 'let viewportMarkerFrame=null;')}
  `,ctx);
  assert.equal(vm.runInContext('isMapPointInView(150,250)',ctx),true);
  assert.equal(vm.runInContext('isMapPointInView(400,400)',ctx),true);
  assert.equal(vm.runInContext('isMapPointInView(50,250)',ctx),false);
  assert.equal(vm.runInContext('isMapPointInView(150,500)',ctx),false);
});

test('country labels keep their priority and reappear when overlap or viewport changes', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const calls=[];
    const makeLabel=()=>({
      style:new Proxy({},{set(target,key,value){calls.push('write');target[key]=value;return true;}}),
      getBoundingClientRect(){
        calls.push('read');
        const x=parseFloat(this.style.left),y=parseFloat(this.style.top);
        return {left:x-10,right:x+10,top:y-5,bottom:y+5,width:20};
      }
    });
    const labelRecords=[
      {id:'small',label:makeLabel(),area:10,point:{x:54,y:50},baseFontSize:12},
      {id:'large',label:makeLabel(),area:100,point:{x:50,y:50},baseFontSize:12},
      {id:'outside',label:makeLabel(),area:1,point:{x:250,y:50},baseFontSize:12}
    ];
    const svg={
      getBoundingClientRect:()=>({left:0,top:0,right:200,bottom:200}),
      getScreenCTM:()=>({}),
      createSVGPoint:()=>({matrixTransform(){return {x:this.x,y:this.y};}})
    };
    const vb={w:500},MIN_MAP_ZOOM_WIDTH=40;
    const CITY_SHRINK_START_WIDTH=400,CITY_SHRINK_END_WIDTH=50,COUNTRY_LABEL_CLOSE_ZOOM_SHRINK=0.15;
    const isMapPreview=false,me='large';
    ${section('function layoutLabels(){', 'let frontlineBorderPaths=null;')}
    layoutLabels();
  `,ctx);
  assert.equal(vm.runInContext("calls.slice(calls.indexOf('read'),calls.lastIndexOf('read')).includes('write')",ctx),false);
  assert.deepEqual(Array.from(vm.runInContext('labelRecords.map(record=>record.label.style.display)',ctx)),
    ['none','block','none']);
  vm.runInContext('labelRecords[0].point.x=120; labelRecords[2].point.x=180; layoutLabels()',ctx);
  assert.deepEqual(Array.from(vm.runInContext('labelRecords.map(record=>record.label.style.display)',ctx)),
    ['block','block','block']);
  vm.runInContext('vb.w=40; layoutLabels()',ctx);
  assert.deepEqual(Array.from(vm.runInContext('labelRecords.map(record=>record.label.style.display)',ctx)),
    ['none','none','none']);
});

test('off-screen cities are hidden and restored with current sizing when the viewport moves', () => {
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const start=core.indexOf('function updateCityLabelSizes(){');
  const end=core.indexOf('const owner={}',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const makeCity=(x,y,name)=>({
      x,y,capital:true,group:{style:{}},
      marker:{attributes:{},setAttribute(name,value){this.attributes[name]=value;}},
      label:{textContent:name,style:{},attributes:{},setAttribute(name,value){this.attributes[name]=value;}}
    });
    const cityMarkers=[makeCity(50,50,'Near'),makeCity(1000,50,'Far')];
    const vb={x:0,y:0,w:100,h:100},svg={getScreenCTM:()=>({a:2})};
    const CITY_SHRINK_START_WIDTH=400,CITY_SHRINK_END_WIDTH=50;
    const CAPITAL_MARKER_RADIUS=2.5,MINOR_CITY_MARKER_RADIUS=2.25;
    ${core.slice(start,end)}
    updateCityLabelSizes();
  `,ctx);
  assert.equal(vm.runInContext('cityMarkers[0].group.style.display',ctx),'');
  assert.equal(vm.runInContext('cityMarkers[1].group.style.display',ctx),'none');
  assert.equal(vm.runInContext("cityMarkers[1].marker.attributes.r",ctx),undefined);
  vm.runInContext('vb.x=950; vb.w=200; updateCityLabelSizes()',ctx);
  assert.equal(vm.runInContext('cityMarkers[0].group.style.display',ctx),'none');
  assert.equal(vm.runInContext('cityMarkers[1].group.style.display',ctx),'');
  assert.ok(vm.runInContext('cityMarkers[1].marker.attributes.r>0',ctx));
});

test('troop markers stay compact at close zoom and group offsets scale with them', () => {
  const ctx = vm.createContext({});
  vm.runInContext(`
    let matrixScale=1,visible=true;
    const vb={w:100,h:100};
    const svg={
      getScreenCTM:()=>matrixScale===null?null:({a:matrixScale}),
      getBoundingClientRect:()=>({width:visible?1000:0,height:visible?1000:0})
    };
    let frame=null;
    const requestAnimationFrame=callback=>{frame=callback;return 1;};
    const R={region:{lp:[100,200]}};
    const markers=[-9.5,9.5].map(offset=>({
      dataset:{renderRegion:'region',offset:String(offset)},
      setAttribute(name,value){this[name]=value;}
    }));
    const troopLayer={querySelectorAll:()=>markers};
    ${section('let troopMarkerSizeFrame=null;', 'const constructionMarkerKey=')}
  `, ctx);
  vm.runInContext('updateTroopMarkerSizes()', ctx);
  assert.equal(vm.runInContext('markers[0].transform', ctx), 'translate(90.5 200) scale(1)');
  vm.runInContext('matrixScale=10; updateTroopMarkerSizes()', ctx);
  const scaled = vm.runInContext('markers.map(marker=>marker.transform)', ctx);
  const values = scaled.map(value => value.match(/^translate\(([^ ]+) 200\) scale\(([^)]+)\)$/).slice(1).map(Number));
  assert.ok(Math.abs(values[0][1] * 10 * 17 - 28) < 1e-10);
  assert.ok(Math.abs((values[1][0] - values[0][0]) / values[0][1] - 19) < 1e-10);
  vm.runInContext('matrixScale=1; updateTroopMarkerSizes()', ctx);
  assert.equal(vm.runInContext('markers[1].transform', ctx), 'translate(109.5 200) scale(1)');
  vm.runInContext('matrixScale=null; updateTroopMarkerSizes()', ctx);
  assert.match(vm.runInContext('markers[0].transform',ctx),/scale\(0\.164705/);
  vm.runInContext('visible=false; matrixScale=1; updateTroopMarkerSizes()',ctx);
  assert.match(vm.runInContext('markers[0].transform',ctx),/scale\(0\)$/);
  vm.runInContext('visible=true; matrixScale=10; frame()',ctx);
  assert.match(vm.runInContext('markers[0].transform',ctx),/scale\(0\.164705/);
});

test('frontline troop markers show manpower on both sides and move toward their shared border', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(tagName){
        this.tagName=tagName;this.children=[];this.attributes={};this.dataset={};
        this.classes=new Set();this.classList={
          add:name=>this.classes.add(name),
          toggle:(name,value)=>value?this.classes.add(name):this.classes.delete(name)
        };
      }
      setAttribute(name,value){this.attributes[name]=value;}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
    }
    let borderSamples=0;
    const border={
      dataset:{a:'ally',b:'enemy'},
      getTotalLength:()=>100,
      getPointAtLength:distance=>{borderSamples++;return {x:50,y:distance-50};}
    };
    const document={
      querySelectorAll:()=>[border],
      createElementNS:(_,tag)=>new Element(tag)
    };
    const svgNamespace='svg',me='player';
    const R={ally:{name:'Ally',lp:[0,0]},enemy:{name:'Enemy',lp:[100,0]}};
    const owner={ally:'player',enemy:'enemy'};
    const neighborsByRegion=new Map([['ally',new Set(['enemy'])],['enemy',new Set(['ally'])]]);
    const frontlineAssignments=new Map([[1,'enemy']]);
    const troopsByRegion=new Map([
      ['ally',[{id:1,type:'infantry',count:1,health:10000}]],
      ['enemy',[{id:2,type:'infantry',count:2,health:20000}]]
    ]);
    const selectedTroopIds=new Set();
    const GROUND_UNITS={infantry:{name:'Infantry',maxHealth:10000,sprite:'infantry.png'}};
    const troopLayer={
      children:[],
      replaceChildren(){this.children=[];},
      appendChild(marker){this.children.push(marker);}
    };
    const isAtWarWith=id=>id==='enemy',friendlyNations=()=>false,isMapPointInView=()=>true;
    const getTroopHealth=unit=>unit.health;
    const getTroopMaxHealth=unit=>unit.count*10000;
    const getStackManpower=units=>units.reduce((sum,unit)=>
      sum+unit.count*10000*unit.health/getTroopMaxHealth(unit),0);
    const updateTroopMarkerSizes=()=>{};
    ${section('let frontlineBorderPaths=null;', 'let troopMarkerSizeFrame=null;')}
    renderTroopMarkers();
  `,ctx);
  assert.equal(vm.runInContext('troopLayer.children.length',ctx),2);
  assert.match(vm.runInContext('troopLayer.children[0].attributes.transform',ctx),/^translate\(41 /);
  assert.match(vm.runInContext('troopLayer.children[1].attributes.transform',ctx),/^translate\(59 /);
  assert.ok(vm.runInContext(`
    Math.abs(Number(troopLayer.children[0].attributes.transform.match(/translate\\(41 ([^)]+)/)[1]))<5
    &&Math.abs(Number(troopLayer.children[1].attributes.transform.match(/translate\\(59 ([^)]+)/)[1]))<5
  `,ctx));
  assert.deepEqual(Array.from(vm.runInContext(
    "troopLayer.children.map(marker=>marker.children.find(child=>child.classes.has('troop-manpower-label')).textContent)",
    ctx
  )),['10K','20K']);
  assert.equal(vm.runInContext("troopLayer.children[1].classes.has('enemy')",ctx),true);
  const samples=vm.runInContext('borderSamples',ctx);
  vm.runInContext('renderTroopMarkers()',ctx);
  assert.equal(vm.runInContext('borderSamples',ctx),samples);
  vm.runInContext("owner.enemy='other'; renderTroopMarkers()",ctx);
  assert.equal(vm.runInContext("troopLayer.children[0].attributes.transform",ctx),'translate(0 0)');
  vm.runInContext(`
    troopsByRegion.get('ally').push({id:3,type:'infantry',count:1,health:10000,
      movement:{currentRegionId:'ally',destinationId:'enemy',enemyCapture:true}});
    renderTroopMarkers();
  `,ctx);
  assert.equal(vm.runInContext("troopLayer.children.filter(marker=>marker.dataset.renderRegion==='ally').length",ctx),2);
  assert.match(vm.runInContext("troopLayer.children[1].attributes['aria-label']",ctx),/marching from Ally to Enemy/);
  vm.runInContext("troopsByRegion.get('ally')[1].movement.battling=true; renderTroopMarkers()",ctx);
  assert.equal(vm.runInContext("troopLayer.children.find(marker=>marker.dataset.unitIds==='3').classes.has('battling')",ctx),true);
  assert.match(vm.runInContext("troopLayer.children.find(marker=>marker.dataset.unitIds==='3').attributes['aria-label']",ctx),/attacking Enemy · in battle/);
  assert.equal(vm.runInContext(
    "troopLayer.children.find(marker=>marker.dataset.unitIds==='3').children.find(child=>child.classes.has('troop-attack-indicator')).attributes.href",
    ctx
  ),'../kuvake/attack.png?v=attack-indicator');
  assert.equal(vm.runInContext(
    "troopLayer.children.find(marker=>marker.dataset.unitIds==='3').children.find(child=>child.classes.has('troop-attack-indicator')).attributes.transform",
    ctx
  ),'rotate(0 30 0)');
  assert.equal(vm.runInContext(
    "troopLayer.children.find(marker=>marker.dataset.unitIds==='3').children.find(child=>child.classes.has('troop-attack-indicator')).attributes.x",
    ctx
  ),'9');
  assert.equal(vm.runInContext(
    "troopLayer.children.find(marker=>marker.dataset.unitIds==='3').children.find(child=>child.classes.has('troop-attack-indicator')).attributes.width",
    ctx
  ),'42');
  assert.equal(vm.runInContext(
    "troopLayer.children.find(marker=>marker.dataset.unitIds==='3').children.find(child=>child.classes.has('troop-attack-indicator')).attributes.height",
    ctx
  ),'27');
  vm.runInContext(`
    owner.enemy='enemy';
    troopsByRegion.get('enemy')[0].movement={
      currentRegionId:'enemy',destinationId:'ally',enemyCapture:true,battling:true
    };
    renderTroopMarkers();
  `,ctx);
  assert.match(vm.runInContext("troopLayer.children.find(marker=>marker.dataset.unitIds==='2').attributes['aria-label']",ctx),/attacking Ally · in battle/);
  const enemyAttackAngle=vm.runInContext(
    "Number(troopLayer.children.find(marker=>marker.dataset.unitIds==='2').children.find(child=>child.classes.has('troop-attack-indicator')).attributes.transform.match(/rotate\\(([-\\d.]+)/)[1])",
    ctx
  );
  assert.ok(enemyAttackAngle>150&&enemyAttackAngle<210);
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
    const vb={x:-1000,y:-1000,w:2000,h:2000};
    const isMapPointInView=(x,y,padding=25)=>x>=vb.x-padding&&x<=vb.x+vb.w+padding
      &&y>=vb.y-padding&&y<=vb.y+vb.h+padding;
    const me='player',isMapPreview=false,R={a:{name:'A',lp:[10,20]}},owner={a:'player'};
    let targetX=100;
    const isAtWarWith=()=>false,friendlyNations=()=>false,isShipVisibleTo=()=>true,supportBase=unit=>({x:unit.x,y:unit.y}),supportTarget=()=>({x:targetX,y:20});
    const AIR_UNITS={fighter:{name:'Fighter',sprite:'fighter.png',AirMaxHealth:1000,range:280}},NAVAL_ASSETS={ship:{name:'Ship',sprite:'transport_ship.png',range:280,airRange:120,maxHealth:10000}},GROUND_UNITS={aa:{airRange:120}};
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
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[2].attributes.href",ctx),'../troops/unit_sprite/fighter.png?v=unit-sprites');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].children[2].attributes.href",ctx),'../troops/unit_sprite/transport_ship.png?v=unit-sprites');
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[4].attributes.width",ctx),'13.5');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].children[4].attributes.width",ctx),'4.5');
  vm.runInContext("aircraft[0].target={x:70,y:80}; ships[0].route=[{x:20,y:30},{x:40,y:50}]; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['ship-destinations'].children[0].attributes.transform",ctx),'translate(70 80) scale(1)');
  assert.equal(vm.runInContext("layers['ship-destinations'].children[1].attributes.transform",ctx),'translate(40 50) scale(1)');
  vm.runInContext("aircraft[0].target=null; ships[0].route=[]; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['ship-destinations'].children.length",ctx),0);
  vm.runInContext("delete AIR_UNITS.fighter.sprite; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[2].tagName",ctx),'path');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].attributes['aria-pressed']",ctx),'false');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].attributes.transform",ctx),'translate(10 34) scale(1)');
  vm.runInContext("aircraft[0].health=250; aircraft[1].health=250; ships[0].health=0; renderSupportMarkers()",ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children[0].children[4].attributes.width",ctx),'4.5');
  assert.equal(vm.runInContext("layers['ships-layer'].children[0].children[4].attributes.width",ctx),'0');
  assert.equal(vm.runInContext("layers['aircraft-range'].children.at(-1).attributes.r",ctx),'120');
  assert.equal(vm.runInContext("layers['missile-layer'].children[0].children[0].attributes.href",ctx),'../troops/unit_sprite/missile.png');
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
  vm.runInContext(`
    Object.assign(vb,{x:200,y:0,w:50,h:50});
    aircraft[0].x=0;aircraft[0].y=20;
    targetX=300;
    supportMissiles[0].x=150;supportMissiles[0].y=20;
    renderSupportMarkers();
  `,ctx);
  assert.equal(vm.runInContext("layers['aircraft-layer'].children.length",ctx),0);
  assert.ok(vm.runInContext("layers['aircraft-range'].children.length",ctx)>0);
  assert.equal(vm.runInContext("layers['missile-layer'].children.length",ctx),1);
  vm.runInContext('supportMissiles[0].x=0; renderSupportMarkers()',ctx);
  assert.equal(vm.runInContext("layers['missile-layer'].children.length",ctx),0);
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

test('interrupted map drags release the pointer without triggering a selection', () => {
  const ctx=vm.createContext({});
  vm.runInContext(`
    const listeners={},windowListeners={};
    const svg={addEventListener:(name,fn)=>{listeners[name]=fn;},getScreenCTM:()=>({inverse:()=>({a:1})})};
    const window={addEventListener:(name,fn)=>{windowListeners[name]=fn;}};
    const outline={setAttribute:()=>{},removeAttribute:()=>{}};
    const document={createElementNS:()=>outline,getElementById:()=>({parentNode:{appendChild:()=>{}}})};
    const regions=new Map(),tip={hidden:false,style:{}},vb={x:100,y:100};
    let applications=0,selections=0;
    const cancelCampaignZoom=()=>{},apply=()=>{applications++;},select=()=>{selections++;};
    const pendingConstructionPlacement=null,troopMoveSelection=null,supportOrdersActive=false;
    const target={closest:()=>null};
    ${section('const P=new Map();', "window.addEventListener('keydown'")}
    const mouse=(type,x,buttons=1)=>({pointerId:1,pointerType:'mouse',type,clientX:x,clientY:0,buttons,target});
  `,ctx);
  vm.runInContext("listeners.pointerdown(mouse('pointerdown',0)); listeners.pointermove(mouse('pointermove',10)); listeners.pointerleave(mouse('pointerleave',10)); listeners.pointerup(mouse('pointerup',10,0))",ctx);
  assert.equal(vm.runInContext('applications',ctx),1);
  assert.equal(vm.runInContext('P.size',ctx),0);
  assert.equal(vm.runInContext('selections',ctx),0);
  vm.runInContext("listeners.pointerdown(mouse('pointerdown',10)); listeners.pointermove(mouse('pointermove',20,0))",ctx);
  assert.equal(vm.runInContext('applications',ctx),1);
  assert.equal(vm.runInContext('P.size',ctx),0);
  vm.runInContext("listeners.pointerdown(mouse('pointerdown',20)); windowListeners.blur(); listeners.pointerup(mouse('pointerup',20,0))",ctx);
  assert.equal(vm.runInContext('P.size',ctx),0);
  assert.equal(vm.runInContext('selections',ctx),0);
  vm.runInContext("listeners.pointerdown(mouse('pointerdown',20)); listeners.lostpointercapture(mouse('lostpointercapture',20))",ctx);
  assert.equal(vm.runInContext('P.size',ctx),0);
  assert.equal(vm.runInContext('let prevented=false; listeners.dragstart({preventDefault:()=>{prevented=true;}}); prevented',ctx),true);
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
