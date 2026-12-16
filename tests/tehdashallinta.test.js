const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'ydin.js'), 'utf8');
const economy = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'talous.js'), 'utf8');
const rendering = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'piirto.js'), 'utf8');
function section(source, start, end) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  assert.ok(first >= 0 && last > first, `Missing construction section: ${start}`);
  return source.slice(first, last);
}

function createGame() {
  const context = vm.createContext({getEventModifier:()=>1});
  vm.runInContext(`
    class Element {
      constructor() {
        this.attributes={}; this.dataset={}; this.children=[];
        const classes=new Set();
        this.classList={add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name)};
        this.textContent=''; this.hidden=false;
        this.isConnected=true;
      }
      setAttribute(name,value){this.attributes[name]=value;}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      querySelector(name){return this.children.find(child=>name[0]==='.'?child.classList.contains(name.slice(1)):child.tag===name);}
      remove(){this.isConnected=false;}
      focus(){}
    }
    const elements=new Map();
    const $=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
    const document={createElementNS:(_,tag)=>Object.assign(new Element(),{tag})};
    const svg={getScreenCTM:()=>({a:2}),classList:{add:()=>{},remove:()=>{}}};
    const vb={w:2600},getMaxViewWidth=()=>2600,isMapPointInView=()=>true;
    const svgNamespace='svg',constructionLayer=new Element(),constructionOverlay=new Element();
    const constructionMarkers=new Map(),regionBuildings=new Map([
      ['a',{factory:0,farm:0,development:0,port:0}],['b',{factory:0,farm:0,development:0,port:0}]
    ]);
    const constructionPositions=new Map(),constructionPurchases=new Map(),constructionIncome=new Map(),CONSTRUCTION_MOVE_COST=500000;
    const cityBuildings=new Map([['one',{hospital:0}],['two',{hospital:0}]]);
    const cityById=new Map([['one',{id:'one',city:'First',regionId:'a'}],['two',{id:'two',city:'Second',regionId:'a'}]]);
    const ships=[],coasts=new Map([['a',[{x:10,y:10}]],['b',[]]]);
    const getCoastalBoundaryPoints=id=>coasts.get(id);
    const supportPortLaunch=(regionId,port)=>({x:port.x,y:port.y+1});
    const supportPortAvailable=(regionId,city)=>Boolean(city?city.coastal:coasts.get(regionId).length);
    const releasedPorts=[],releaseSupportFacility=(kind,id,owner)=>{releasedPorts.push({kind,id,owner});};
    const supportBuildingDamage=new Map(),showBattleMessage=()=>{};
    const citiesByRegion=new Map([['a',[cityById.get('one'),cityById.get('two')]],['b',[]]]);
    const regions=new Map(['a','b'].map(id=>[id,{isPointInFill:point=>point.x>=0&&point.x<=200&&point.y>=0&&point.y<=200}]));
    const constructionQueue=[],constructionDamage=new Map(),AIR_STRIKE_BUILDING_HEALTH=2000,R={a:{lp:[100,200],name:'State'},b:{lp:[100,200],name:'Other State'}};
    ${section(core, 'const CONSTRUCTION_TYPES=', 'const isMapPreview=')}
    const owner={a:'player',b:'player'},me='player',laws={conscription:3,corporateTax:0};
    const CORPORATE_TAX_LEVELS=[0,10,15,20,25,30,40];
    ${section(economy, 'function getPurchaseCost(', 'function getControlledPopulation()')}
    const wars=new Set(),isAtWarWith=id=>wars.has(id);
    const CONSCRIPTION_LEVELS=new Map([[3,0],[10,10]]);
    const treasury={balance:2000000,total:()=>treasury.balance,spend:(_,cost)=>{
      if(treasury.balance<cost)return false;treasury.balance-=cost;return true;
    },credit:credits=>{credits.forEach(amount=>{treasury.balance+=amount;});},
    accounts:new Map([['one',{balance:0}],['two',{balance:0}]])};
    const nationName=id=>id,isMapPreview=false;
    const window={ECONOMY:{formatMoney:value=>String(value)}};
    const controlPanel={contentWindow:{postMessage:()=>{}}};
    let activeConstruction=null,constructionReturnFocus=null,shipManagementOpen=false,aircraftManagementOpen=false,nextConstructionId=1,pendingConstructionPlacement=null;
    let sel='a',selectedCityId=null,troopMoveSelection=null,selectedShipId=null,selectedAircraftId=null;
    const select=(id,cityId=null)=>{sel=id;selectedCityId=cityId;};
    const postEconomyState=()=>updateConstructionInterface(),postControlState=()=>{};
    ${section(economy, 'function getConstructionOption(', 'initializeTroopGarrisons();')}
    ${section(rendering, 'const constructionMarkerKey=', 'function renderSupportMarkers(')}
    ${section(rendering, 'function getConstructionLocation(', 'function postTroopInterfaceState()')}
  `, context);
  return context;
}

test('every construction type has an existing icon', () => {
  const ctx = createGame();
  const icons = vm.runInContext('Object.entries(CONSTRUCTION_TYPES).map(([id])=>[id,CONSTRUCTION_ICONS[id]])', ctx);
  for (const [id, icon] of icons) {
    assert.ok(icon, `Missing icon mapping for ${id}`);
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', 'construction icons', icon)), `Missing icon file for ${id}`);
  }
});

test('a coastal state without cities can build and manage its own port', () => {
  const ctx = createGame();
  vm.runInContext("treasury.balance=3000000; coasts.set('b',[{x:10,y:10}]); select('b')", ctx);
  assert.equal(vm.runInContext("getConstructionData('b').stateOptions.some(option=>option.id==='port')", ctx), true);
  assert.equal(vm.runInContext("startConstruction('b','port',null,{x:100,y:100})", ctx), undefined);
  assert.equal(vm.runInContext('treasury.balance', ctx), 3000000);
  assert.equal(vm.runInContext("startConstruction('b','port',null,{x:10,y:10})", ctx), true);
  vm.runInContext('for(let i=0;i<25;i++)advanceConstruction()', ctx);
  assert.equal(vm.runInContext("regionBuildings.get('b').port", ctx), 1);
  assert.equal(vm.runInContext("getConstructionData('b').statePort.id", ctx), 'region:b');
  assert.equal(vm.runInContext("constructionPositions.get(constructionMarkerKey('b','port',null)).x", ctx), 10);
  vm.runInContext("openConstructionInterface('b','port')", ctx);
  assert.equal(vm.runInContext("activeConstruction.buildingId", ctx), 'port');
  vm.runInContext("ships.push({baseCityId:'region:b'}); closeConstructionInterface(); beginConstructionPlacement({mode:'move',regionId:'b',buildingId:'port',cityId:null}); finishConstructionPlacement({x:11,y:10})", ctx);
  assert.equal(vm.runInContext("constructionPositions.get(constructionMarkerKey('b','port',null)).x", ctx), 10);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1500000);
  vm.runInContext("cancelConstructionPlacement(); openConstructionInterface('b','port'); sellConstructionLevel()", ctx);
  assert.equal(vm.runInContext("releasedPorts[0].id", ctx), 'region:b');
  assert.equal(vm.runInContext("regionBuildings.get('b').port", ctx), 0);
});

test('inland states cannot construct a state port', () => {
  const ctx = createGame();
  vm.runInContext("select('b')", ctx);
  assert.equal(vm.runInContext("getConstructionData('b').stateOptions.some(option=>option.id==='port')", ctx), false);
  assert.equal(vm.runInContext("startConstruction('b','port',null,{x:10,y:10})", ctx), undefined);
  assert.equal(vm.runInContext('treasury.balance', ctx), 2000000);
});

test('every ground unit has an existing unit sprite', () => {
  const context=vm.createContext({window:{}});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src','troops','joukot.js'),'utf8'),context);
  const units=vm.runInContext('Object.entries(GROUND_UNITS)',context);
  for(const [unitId,definition] of units){
    assert.ok(definition.sprite,`Missing sprite mapping for ${unitId}`);
    assert.ok(fs.existsSync(path.join(__dirname,'..','src','troops','unit_sprite',definition.sprite)),
      `Missing sprite file for ${unitId}: ${definition.sprite}`);
  }
});

test('new aircraft and ship sprites are assigned to their matching unit types', () => {
  const context=vm.createContext({window:{}});
  for(const file of ['ilmavoimat.js','laivasto.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src','troops',file),'utf8'),context);
  }
  const units=vm.runInContext('({...AIR_UNITS,...NAVAL_ASSETS})',context);
  const sprites={
    Stealth_Fighter:'stealth_jet (1).png',GroundAttack:'atackker (1).png',
    Destroyer:'destrpyer (1).png',Frigate:'frigate (1).png',Cruiser:'cruiser (1).png',
    aircraftCarrier:'carrier (1).png',Submarine:'submarine (1).png',NuclearSubmarine:'nuclear_submarine (1).png'
  };
  for(const [unitId,sprite] of Object.entries(sprites)){
    assert.equal(units[unitId].sprite,sprite);
    assert.ok(fs.existsSync(path.join(__dirname,'..','src','troops','unit_sprite',sprite)),sprite);
  }
});

test('construction markers stay hidden for non-player nations outside war', () => {
  const rendering=fs.readFileSync(path.join(__dirname,'..','src','modules','piirto.js'),'utf8');
  assert.ok(rendering.includes('const visibleOwner=owner[regionId]===me'));
  assert.ok(rendering.includes('typeof isAtWarWith'));
  assert.ok(rendering.includes('isMapPreview||!visibleOwner'));
  assert.ok(rendering.includes('refreshConstructionMarkers'));
});

test('unit portraits use deployment-relative sprite paths with cache busting', () => {
  for(const file of ['joukko_kayttoliittyma.html','joukko.html','rekrytointi.html']){
    const source=fs.readFileSync(path.join(__dirname,'..','src','troops',file),'utf8');
    assert.match(source,/\.\.\/troops\/unit_sprite\/\$\{[^}]+\}\?v=unit-sprites/);
    assert.match(source,/image\.onerror\s*=/);
  }
  const rendering=fs.readFileSync(path.join(__dirname,'..','src','modules','piirto.js'),'utf8');
  assert.ok(rendering.includes('../troops/unit_sprite/${sprite}?v=unit-sprites'));
});

test('management tabs open a centered panel with unit and building cards', () => {
  const mapSource=fs.readFileSync(path.join(__dirname,'..','src','map','kartta.html'),'utf8');
  const controlSource=fs.readFileSync(path.join(__dirname,'..','src','nation_control','ohjaus.html'),'utf8');
  const eventsSource=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  assert.match(mapSource,/id="management-panel"/);
  assert.match(controlSource,/type:\s*'management-panel-open'/);
  assert.match(eventsSource,/renderManagementRecruitment/);
  assert.match(eventsSource,/renderManagementConstruction/);
  assert.match(eventsSource,/renderManagementMilitary/);
  assert.match(eventsSource,/renderManagementDebug/);
  assert.match(eventsSource,/management-debug-annex-nation/);
  assert.match(eventsSource,/management-debug-annex-state/);
  assert.match(eventsSource,/Add €1,000,000,000/);
  assert.match(eventsSource,/debug-fps-counter/);
  assert.ok(eventsSource.includes('../troops/unit_sprite/${definition.sprite'));
  assert.ok(eventsSource.includes('../construction icons/${encodeURIComponent(icon)}'));
});

test('debug annex transfers only foreign states and refreshes ownership-dependent state',()=>{
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const start=events.indexOf('function annexDebugRegions(');
  const end=events.indexOf('\nfunction createManagementCard(',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const me='player',owner={enemy:'enemy',owned:'player'};
    const regions=new Map([['enemy',{}],['owned',{}]]);
    const calls=[];
    const setRegionOwner=(id,nationId,transferred)=>{owner[id]=nationId;calls.push([...transferred]);};
    const updateControlledPopulations=()=>calls.push('population');
    const refreshWarFrontlines=()=>calls.push('frontlines');
    const render=options=>calls.push(options);
    const postEconomyState=()=>calls.push('economy');
    const postControlState=()=>calls.push('control');
    ${events.slice(start,end)}
  `,ctx);
  assert.equal(vm.runInContext("annexDebugRegions(['enemy','owned','missing','enemy'])",ctx),1);
  assert.equal(vm.runInContext("owner.enemy==='player'",ctx),true);
  assert.deepEqual(Array.from(vm.runInContext('calls[0]',ctx)),['enemy']);
  assert.equal(vm.runInContext("calls.includes('population')&&calls.includes('frontlines')&&calls.includes('economy')&&calls.includes('control')",ctx),true);
  assert.equal(vm.runInContext('annexDebugRegions(["owned"])',ctx),0);
});

test('FPS debug display reports sampled frames and stops when disabled',()=>{
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const start=events.indexOf('function updateFpsCounter(');
  const end=events.indexOf('\nfunction annexDebugRegions(',start);
  assert.ok(start>=0&&end>start);
  const elements=new Map(),callbacks=new Map();
  let nextFrameId=0,removed=false;
  const document={
    getElementById:id=>elements.get(id)||null,
    createElement:()=>({
      setAttribute(){},
      remove(){removed=true;elements.delete(this.id);}
    }),
    body:{appendChild(element){elements.set(element.id,element);}}
  };
  const ctx=vm.createContext({
    document,
    performance:{now:()=>0},
    requestAnimationFrame:callback=>{const id=++nextFrameId;callbacks.set(id,callback);return id;},
    cancelAnimationFrame:id=>callbacks.delete(id)
  });
  vm.runInContext(`
    let fpsCounterEnabled=false,fpsCounterFrame=null,fpsCounterFrames=0,fpsCounterStart=0;
    ${events.slice(start,end)}
    setFpsCounterEnabled(true);
  `,ctx);
  for(let frame=1;frame<=60;frame++){
    const frameId=vm.runInContext('fpsCounterFrame',ctx);
    const callback=callbacks.get(frameId);
    callbacks.delete(frameId);
    callback(frame*1000/60);
  }
  assert.equal(elements.get('debug-fps-counter').textContent,'FPS: 60');
  const lastFrame=vm.runInContext('fpsCounterFrame',ctx);
  vm.runInContext('setFpsCounterEnabled(false)',ctx);
  assert.equal(callbacks.has(lastFrame),false);
  assert.equal(removed,true);
});

test('construction management panel separates state and city buildings', () => {
  const eventsSource=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const economySource=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  assert.ok(eventsSource.includes("stateHeading.textContent='State buildings'"));
  assert.ok(eventsSource.includes("cityHeading.textContent='City buildings'"));
  assert.ok(eventsSource.includes("dataset.action='management-select-city'"));
  assert.ok(eventsSource.includes("Select a city to view its buildings."));
  assert.ok(eventsSource.includes("Coastal city required"));
  assert.ok(economySource.includes("'commercial','bank','hospital','airport','port'"));
});

test('construction cards show per-level income and non-income benefits for states and cities', () => {
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const slice=(source,start,end)=>{
    const first=source.indexOf(start),last=source.indexOf(end,first);
    assert.ok(first>=0&&last>first);
    return source.slice(first,last);
  };
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.dataset={};this.textContent='';}
      append(...items){this.children.push(...items);}
      appendChild(item){this.children.push(item);}
      replaceChildren(){this.children=[];}
      setAttribute(){}
    }
    const document={createElement:()=>new Element()};
    const window={ECONOMY:{formatMoney:value=>value>=1000?value/1000+'k':String(value)}};
    ${slice(core,'const CONSTRUCTION_TYPES=','const isMapPreview=')}
    const option=id=>({...CONSTRUCTION_TYPES[id],id,level:0,queued:0,disabled:false});
    const sel='state',managementPanelTitle=new Element(),managementPanelContent=new Element(),managementPanelStatus=new Element();
    let managementConstructionRenderKey=null;
    const getConstructionData=()=>({treasury:1000000,canBuild:true,
      stateOptions:[option('factory'),option('development'),option('market'),option('mine')],
      cities:[{id:'city',name:'City',population:100,treasury:500,coastal:false,selected:true,
        options:[option('bank'),option('hospital'),{...option('port'),coastalRequired:true}]}]});
    ${slice(events,'function createManagementCard(', 'function supportUnitIconPath(')}
    ${slice(events,'function constructionOptionDetails(', 'function renderManagementMilitary(')}
    renderManagementConstruction();
  `,ctx);
  assert.match(vm.runInContext('managementPanelContent.children[0].children[2].children[0].children[1].children[1].textContent',ctx),/Base \+€35k\/month per level/);
  assert.match(vm.runInContext('managementPanelContent.children[0].children[2].children[1].children[1].children[1].textContent',ctx),/No direct income · \+10% state and city income per level/);
  assert.match(vm.runInContext('managementPanelContent.children[0].children[2].children[2].children[1].children[1].textContent',ctx),/Base \+€20k\/month per level/);
  assert.match(vm.runInContext('managementPanelContent.children[0].children[2].children[3].children[1].children[1].textContent',ctx),/Base \+€25k\/month per level/);
  assert.match(vm.runInContext('managementPanelContent.children[1].children[2].children[0].children[1].children[1].textContent',ctx),/Base \+€45k\/month per level/);
  assert.match(vm.runInContext('managementPanelContent.children[1].children[2].children[1].children[1].children[1].textContent',ctx),/No direct income · Reduces expected deaths/);
  assert.match(vm.runInContext('managementPanelContent.children[1].children[2].children[2].children[1].children[1].textContent',ctx),/Coastal city required.*Base \+€5k\/month per level/);
});

test('troop recruitment uses one 30-day slot per state and queues later recruits', () => {
  const coreSource=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const economySource=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  assert.ok(coreSource.includes('RECRUITMENT_TRAINING_DAYS=30'));
  assert.ok(economySource.includes('troopRecruitmentQueue'));
  assert.ok(economySource.includes('getRegionRecruitmentQueue(regionId)'));
  assert.ok(economySource.includes('remainingDays:RECRUITMENT_TRAINING_DAYS'));
});

function createAiEconomy() {
  const aiSource=fs.readFileSync(path.join(__dirname,'..','src','ai_nation','tekoaly_talous.js'),'utf8');
  const ledgerSource=fs.readFileSync(path.join(__dirname,'..','src','economy','talous.js'),'utf8');
  const context=vm.createContext({window:{},Date,getEventModifier:()=>1});
  vm.runInContext(`
    let randomValues=[];
    Math.random=()=>randomValues.length?randomValues.shift():0;
    const nationIds=['player','ai'];
    const ids=['capital','player-region'];
    const N={player:{name:'Player',virtual:false},ai:{name:'AI Nation',virtual:false}};
    const me='player';
    let owner={capital:'ai','player-region':'player'};
    const CITIES=[
      {country:'AI Nation',city:'Capital',capital:true,regionId:'capital',id:'ai:capital',population:100000,x:10,y:20,coastal:false},
      {country:'Player',city:'Player Capital',capital:true,regionId:'player-region',id:'player:capital',population:100000,x:30,y:40,coastal:false}
    ];
    const R={capital:{lp:[10,20]},'player-region':{lp:[30,40]}};
    const regionIdsByOwner=new Map([['player',new Set(['player-region'])],['ai',new Set(['capital'])]]);
    const regionBuildings=new Map([
      ['capital',{factory:0,farm:0,development:0,market:0,mine:0,solar:0,barracks:0,railway:0,nuclear:0,port:0}],
      ['player-region',{factory:0,farm:0,development:0,market:0,mine:0,solar:0,barracks:0,railway:0,nuclear:0,port:0}]
    ]);
    const cityBuildings=new Map([
      ['ai:capital',{airport:0,port:0,commercial:0,bank:1,hospital:0}],
      ['player:capital',{airport:0,port:0,commercial:0,bank:1,hospital:0}]
    ]);
    const citiesByRegion=new Map([['capital',[CITIES[0]]],['player-region',[CITIES[1]]]]);
    const cityById=new Map(CITIES.map(city=>[city.id,city]));
    const constructionPositions=new Map(),constructionPurchases=new Map(),constructionQueue=[];
    let nextConstructionId=1,activeConstruction=null;
    const constructionMarkerKey=(regionId,buildingId,cityId)=>JSON.stringify([regionId,buildingId,cityId]);
    const syncConstructionMarker=()=>{};
    const constructionReports=[];
    const reportConstructionResult=(...args)=>constructionReports.push(args);
    let registered=null;
    const GameTime={onDay:fn=>{registered=fn;}};
    ${section(core, 'const CONSTRUCTION_TYPES=', 'const isMapPreview=')}
    ${ledgerSource}
    const treasury=window.ECONOMY.createLedger(CITIES,ids,owner);
    treasury.credit(new Map([['ai:capital',1500000]]));
    const laws={corporateTax:0};
    const CORPORATE_TAX_LEVELS=[0,10,15,20,25,30,40];
    ${section(economy, 'function getPurchaseCost(', 'function getControlledPopulation()')}
    ${section(economy, 'function getConstructionOption(', 'function getConstructionData(')}
    ${section(economy, 'function advanceConstruction(){', 'function resetConstruction(){')}
    ${aiSource}
  `,context);
  return context;
}

test('AI construction pays the actual upgrade price and follows the construction queue', () => {
  const context=createAiEconomy();
  assert.equal(vm.runInContext("regionBuildings.get('capital').factory",context),1);
  vm.runInContext('randomValues=[0.6,0.1,0]',context);
  vm.runInContext("window.AI_ECONOMY.processQuarter(new Date(Date.UTC(2022,3,1)))",context);
  assert.equal(vm.runInContext("treasury.total('ai')",context),300000);
  assert.equal(vm.runInContext("constructionQueue[0].cost",context),2700000);
  assert.equal(vm.runInContext("constructionQueue[0].nationId",context),'ai');
  assert.equal(vm.runInContext("regionBuildings.get('capital').factory",context),1);
  vm.runInContext("window.AI_ECONOMY.processQuarter(new Date(Date.UTC(2022,3,1)))",context);
  assert.equal(vm.runInContext('constructionQueue.length',context),1);
  vm.runInContext("for(let i=0;i<19;i++)advanceConstruction()",context);
  assert.equal(vm.runInContext("regionBuildings.get('capital').factory",context),1);
  vm.runInContext('advanceConstruction()',context);
  assert.equal(vm.runInContext("regionBuildings.get('capital').factory",context),2);
  assert.equal(vm.runInContext("constructionPurchases.get(constructionMarkerKey('capital','factory',null))[0].cost",context),2700000);
  assert.equal(vm.runInContext('constructionReports.length',context),0);
  assert.equal(vm.runInContext("treasury.total('player')",context),1500000);
});

test('construction completion notifies the player without playing a sound',()=>{
  const ctx=createAiEconomy(),sounds=[],notices=[];
  ctx.WarfrontAudio={play:sound=>sounds.push(sound)};
  ctx.showBattleMessage=(region,message)=>notices.push({region,message});
  vm.runInContext(`
    constructionQueue.push(
      {id:41,regionId:'capital',nationId:'ai',buildingId:'factory',cityId:null,cost:0,remainingDays:1},
      {id:42,regionId:'player-region',nationId:'player',buildingId:'factory',cityId:null,cost:0,remainingDays:1}
    );
    advanceConstruction();
  `,ctx);
  assert.deepEqual(sounds,[]);
  assert.deepEqual(notices,[{region:'player-region',message:'Factory completed.'}]);
});

test('AI only queues affordable buildings and can build after receiving funds', () => {
  const context=createAiEconomy();
  vm.runInContext("treasury.spend('ai',3100000,true); randomValues=[0.6,0.1]",context);
  vm.runInContext("window.AI_ECONOMY.processQuarter(new Date(Date.UTC(2022,3,1)))",context);
  assert.equal(vm.runInContext('constructionQueue.length',context),0);
  assert.equal(vm.runInContext("treasury.total('ai')",context),-100000);
  vm.runInContext("treasury.credit(new Map([['ai:capital',200000]])); randomValues=[0.6,0.1]",context);
  vm.runInContext("window.AI_ECONOMY.processQuarter(new Date(Date.UTC(2022,6,1)))",context);
  assert.equal(vm.runInContext('constructionQueue.length',context),0);
  assert.equal(vm.runInContext("treasury.total('ai')",context),100000);
  vm.runInContext("treasury.credit(new Map([['ai:capital',500000]])); randomValues=[0.6,0.9,0]",context);
  vm.runInContext("window.AI_ECONOMY.processQuarter(new Date(Date.UTC(2022,9,1)))",context);
  assert.equal(vm.runInContext('constructionQueue[0].buildingId',context),'farm');
  assert.equal(vm.runInContext('constructionQueue[0].cost',context),600000);
  assert.equal(vm.runInContext("treasury.total('ai')",context),0);
});

test('AI city buildings are paid for and cancelled if their state changes owner', () => {
  const context=createAiEconomy();
  vm.runInContext("randomValues=[0.6,0.9,0]; window.AI_ECONOMY.processQuarter(new Date(Date.UTC(2022,3,1)))",context);
  assert.equal(vm.runInContext('constructionQueue[0].buildingId',context),'commercial');
  assert.equal(vm.runInContext('constructionQueue[0].cityId',context),'ai:capital');
  assert.equal(vm.runInContext("treasury.total('ai')",context),1800000);
  vm.runInContext("owner.capital='player'; advanceConstruction()",context);
  assert.equal(vm.runInContext('constructionQueue.length',context),0);
  assert.equal(vm.runInContext("cityBuildings.get('ai:capital').commercial",context),0);
});

test('construction markers grow with zoom but keep their chosen coordinates', () => {
  const ctx = createGame();
  vm.runInContext(`
    regionBuildings.get('a').factory=1;
    regionBuildings.get('a').farm=1;
    constructionPositions.set(constructionMarkerKey('a','factory',null),{x:20,y:30});
    constructionPositions.set(constructionMarkerKey('a','farm',null),{x:50,y:60});
    syncConstructionMarker('a','factory');
    syncConstructionMarker('a','farm');
  `, ctx);
  const size = () => {
    const transform = vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','factory',null)).attributes.transform", ctx);
    return Number(transform.match(/scale\(([^)]+)\)$/)[1]) * 2 * 20;
  };
  assert.equal(size(), 20);
  vm.runInContext('vb.w=1300; updateConstructionMarkerSizes()', ctx);
  assert.equal(size(), 31);
  vm.runInContext('vb.w=40; updateConstructionMarkerSizes()', ctx);
  assert.ok(size() > 41 && size() <= 42);
  const transforms = vm.runInContext('[...constructionMarkers.values()].map(m=>m.attributes.transform)', ctx);
  assert.match(transforms[0], /^translate\(20 30\)/);
  assert.match(transforms[1], /^translate\(50 60\)/);
});

test('state and city markers appear on completion, stay distinct and reset', () => {
  const ctx = createGame();
  vm.runInContext(`
    constructionPositions.set(constructionMarkerKey('a','factory',null),{x:10,y:10});
    constructionPositions.set(constructionMarkerKey('a','hospital','one'),{x:20,y:20});
    constructionPositions.set(constructionMarkerKey('a','hospital','two'),{x:30,y:30});
    constructionQueue.push(
      {id:1,cost:450000,regionId:'a',buildingId:'factory',cityId:null,remainingDays:2,totalDays:2},
      {id:2,cost:450000,regionId:'a',buildingId:'hospital',cityId:'one',remainingDays:2,totalDays:2},
      {id:3,cost:450000,regionId:'a',buildingId:'hospital',cityId:'two',remainingDays:2,totalDays:2}
    );
    constructionQueue.forEach(project=>syncConstructionMarker(project.regionId,project.buildingId,project.cityId));
    advanceConstruction();
  `, ctx);
  assert.equal(vm.runInContext('constructionMarkers.size', ctx), 3);
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','factory',null)).querySelector('.construction-progress').textContent", ctx), '50%');
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','hospital','one')).querySelector('.construction-progress').textContent", ctx), 'Queued');
  vm.runInContext('advanceConstruction()', ctx);
  assert.equal(vm.runInContext('constructionMarkers.size', ctx), 3);
  assert.match(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','hospital','one')).attributes['aria-label']", ctx), /First, State/);
  assert.match(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','hospital','two')).attributes['aria-label']", ctx), /Second, State/);
  assert.equal(vm.runInContext("new Set([...constructionMarkers.values()].map(m=>m.attributes.transform)).size", ctx), 3);
  vm.runInContext("owner.a='enemy'; syncConstructionMarker('a','factory')", ctx);
  assert.equal(vm.runInContext("constructionMarkers.has(constructionMarkerKey('a','factory',null))", ctx), false);
  vm.runInContext("wars.add('enemy'); syncConstructionMarker('a','factory')", ctx);
  assert.match(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','factory',null)).attributes['aria-label']", ctx), /enemy/);
  vm.runInContext("constructionIncome.set(constructionMarkerKey('a','factory',null),50000)", ctx);
  vm.runInContext('resetConstruction()', ctx);
  assert.equal(vm.runInContext('constructionMarkers.size', ctx), 0);
  assert.equal(vm.runInContext('constructionIncome.size', ctx), 0);
  assert.equal(vm.runInContext('constructionOverlay.hidden', ctx), true);
});

test('one project per state progresses in order, while other states build independently', () => {
  const ctx = createGame();
  vm.runInContext(`
    treasury.balance=4000000;
    startConstruction('a','farm',null,{x:20,y:30});
    startConstruction('a','hospital','one',{x:40,y:50});
    startConstruction('a','farm',null);
    select('b');
    startConstruction('b','farm',null,{x:60,y:70});
    openConstructionInterface('a','hospital','one');
  `, ctx);
  assert.match(vm.runInContext("$('construction-projects').textContent", ctx), /Queued #2: 25 days to build/);
  assert.deepEqual(Array.from(vm.runInContext("getConstructionData('a').projects.map(project=>project.queuePosition)", ctx)), [1,2,3]);
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','hospital','one')).querySelector('.construction-progress').textContent", ctx), 'Queued');
  vm.runInContext('for(let i=0;i<15;i++)advanceConstruction(); updateConstructionInterface()', ctx);
  assert.equal(vm.runInContext("regionBuildings.get('a').farm", ctx), 1);
  assert.equal(vm.runInContext("regionBuildings.get('b').farm", ctx), 1);
  assert.equal(vm.runInContext("cityBuildings.get('one').hospital", ctx), 0);
  assert.equal(vm.runInContext("getRegionConstructionProjects('a')[0].remainingDays", ctx), 25);
  assert.match(vm.runInContext("$('construction-projects').textContent", ctx), /In progress: 25 days left/);
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','hospital','one')).querySelector('.construction-progress').textContent", ctx), '0%');
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','farm',null)).querySelector('.construction-progress').textContent", ctx), 'Queued');
  vm.runInContext('for(let i=0;i<25;i++)advanceConstruction()', ctx);
  assert.equal(vm.runInContext("cityBuildings.get('one').hospital", ctx), 1);
  assert.equal(vm.runInContext("regionBuildings.get('a').farm", ctx), 1);
  assert.equal(vm.runInContext("getRegionConstructionProjects('a')[0].remainingDays", ctx), 15);
  vm.runInContext('for(let i=0;i<15;i++)advanceConstruction()', ctx);
  assert.equal(vm.runInContext("regionBuildings.get('a').farm", ctx), 2);
  assert.equal(vm.runInContext("getRegionConstructionProjects('a').length", ctx), 0);
});

test('management shows the selected building, effect, income and its own upgrade queue', () => {
  const ctx = createGame();
  vm.runInContext(`
    treasury.balance=3000000;
    regionBuildings.get('a').farm=2;
    constructionPositions.set(constructionMarkerKey('a','farm',null),{x:20,y:30});
    regionBuildings.get('a').development=2;
    constructionIncome.set(constructionMarkerKey('a','farm',null),123400);
    laws.conscription=10;
    constructionQueue.push({regionId:'a',buildingId:'farm',cityId:null,remainingDays:7,totalDays:15});
    syncConstructionMarker('a','farm');
    openConstructionInterface('a','farm');
  `, ctx);
  assert.equal(vm.runInContext("$('construction-title').textContent", ctx), 'Farm');
  assert.match(vm.runInContext("$('construction-effect').textContent", ctx), /population growth/);
  assert.equal(vm.runInContext("$('construction-base-income').textContent", ctx), '€40,000 / month');
  assert.equal(vm.runInContext("$('construction-adjusted-income').textContent", ctx), '≈€43,200 / month');
  assert.equal(vm.runInContext("$('construction-total-income').textContent", ctx), '€123,400');
  assert.match(vm.runInContext("$('construction-projects').textContent", ctx), /7 days left/);
  assert.equal(vm.runInContext("$('construction-upgrade').disabled", ctx), false);
  vm.runInContext("treasury.balance=100; updateConstructionInterface()", ctx);
  assert.equal(vm.runInContext("$('construction-upgrade').disabled", ctx), true);
  vm.runInContext("treasury.balance=20000000; owner.a='enemy'; updateConstructionInterface()", ctx);
  assert.equal(vm.runInContext("$('construction-upgrade').disabled", ctx), true);
  assert.match(vm.runInContext("$('construction-availability').textContent", ctx), /only upgrade/);
  vm.runInContext("owner.a='player'; regionBuildings.get('a').farm=9; updateConstructionInterface()", ctx);
  assert.equal(vm.runInContext("$('construction-upgrade').textContent", ctx), 'Maximum level reached');
});

test('city management keeps city-specific queues and identifies non-income effects', () => {
  const ctx = createGame();
  vm.runInContext(`
    cityBuildings.get('one').hospital=1;
    cityBuildings.get('two').hospital=1;
    constructionPositions.set(constructionMarkerKey('a','hospital','one'),{x:20,y:30});
    constructionQueue.push(
      {regionId:'a',buildingId:'hospital',cityId:'one',remainingDays:3,totalDays:25},
      {regionId:'a',buildingId:'hospital',cityId:'two',remainingDays:8,totalDays:25}
    );
    syncConstructionMarker('a','hospital','one');
    openConstructionInterface('a','hospital','one');
  `, ctx);
  assert.match(vm.runInContext("$('construction-location').textContent", ctx), /First, State/);
  assert.match(vm.runInContext("$('construction-effect').textContent", ctx), /expected deaths/);
  assert.equal(vm.runInContext("$('construction-base-income').textContent", ctx), '€0 / month');
  assert.equal(vm.runInContext("$('construction-total-income').textContent", ctx), '€0');
  assert.match(vm.runInContext("$('construction-projects').textContent", ctx), /3 days left/);
  assert.doesNotMatch(vm.runInContext("$('construction-projects').textContent", ctx), /8 days left/);
});

test('solar construction and queued upgrades each cost 900k', () => {
  const ctx=createGame();
  vm.runInContext("regionBuildings.get('a').solar=0; startConstruction('a','solar',null); finishConstructionPlacement({x:20,y:30})",ctx);
  assert.equal(vm.runInContext('treasury.balance',ctx),1100000);
  assert.equal(vm.runInContext("getConstructionOption('a','solar').cost",ctx),900000);
  vm.runInContext("startConstruction('a','solar',null)",ctx);
  assert.equal(vm.runInContext('treasury.balance',ctx),200000);
  assert.deepEqual(Array.from(vm.runInContext('constructionQueue.map(project=>project.cost)',ctx)),[900000,900000]);
  vm.runInContext("for(let i=0;i<40;i++)advanceConstruction()",ctx);
  assert.equal(vm.runInContext("regionBuildings.get('a').solar",ctx),2);
  assert.equal(vm.runInContext("getConstructionOption('a','solar').cost",ctx),900000);
  assert.equal(vm.runInContext("getConstructionOption('a','farm').cost",ctx),600000);
});

test('construction placement and completion do not play sounds',()=>{
  const ctx=createGame(),sounds=[];
  ctx.WarfrontAudio={play:sound=>sounds.push(sound)};
  vm.runInContext("startConstruction('a','factory',null)",ctx);
  assert.deepEqual(sounds,[]);
  vm.runInContext("finishConstructionPlacement({x:300,y:30})",ctx);
  assert.deepEqual(sounds,[]);
  vm.runInContext("cancelConstructionPlacement(); startConstruction('a','factory',null); treasury.balance=0; finishConstructionPlacement({x:20,y:30})",ctx);
  assert.deepEqual(sounds,[]);
  vm.runInContext('treasury.balance=2000000',ctx);
  vm.runInContext("finishConstructionPlacement({x:20,y:30})",ctx);
  assert.deepEqual(sounds,[]);
  vm.runInContext("for(let i=0;i<20;i++)advanceConstruction()",ctx);
  assert.deepEqual(sounds,[]);
  vm.runInContext("beginConstructionPlacement({mode:'move',regionId:'a',buildingId:'factory',cityId:null})",ctx);
  assert.deepEqual(sounds,[]);
});

test('placement charges only after a valid click and shows construction progress', () => {
  const ctx = createGame();
  vm.runInContext("startConstruction('a','farm',null)", ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 2000000);
  assert.equal(vm.runInContext('constructionQueue.length', ctx), 0);
  vm.runInContext('finishConstructionPlacement({x:300,y:30})', ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 2000000);
  assert.ok(vm.runInContext('pendingConstructionPlacement', ctx));
  vm.runInContext('cancelConstructionPlacement()', ctx);
  assert.equal(vm.runInContext('constructionMarkers.size', ctx), 0);
  vm.runInContext("startConstruction('a','farm',null); finishConstructionPlacement({x:20,y:30})", ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1400000);
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','farm',null)).querySelector('.construction-progress').textContent", ctx), '0%');
  vm.runInContext('for(let i=0;i<5;i++)advanceConstruction()', ctx);
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','farm',null)).querySelector('.construction-progress').textContent", ctx), '33%');
  vm.runInContext('for(let i=0;i<10;i++)advanceConstruction()', ctx);
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','farm',null)).querySelector('.construction-count').textContent", ctx), '×1');
  assert.equal(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','farm',null)).querySelector('.construction-progress').textContent", ctx), '');
});

test('selling refunds 40% of each completed level price and keeps queued work', () => {
  const ctx = createGame();
  vm.runInContext(`
    treasury.balance=4000000;
    startConstruction('a','farm',null);
    finishConstructionPlacement({x:20,y:30});
    for(let i=0;i<15;i++)advanceConstruction();
    startConstruction('a','farm',null);
    for(let i=0;i<15;i++)advanceConstruction();
    startConstruction('a','farm',null);
    openConstructionInterface('a','farm');
    constructionIncome.set(constructionMarkerKey('a','farm',null),50000);
  `, ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 400000);
  vm.runInContext('sellConstructionLevel()', ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 880000);
  assert.equal(vm.runInContext("regionBuildings.get('a').farm", ctx), 1);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','farm',null))", ctx), 50000);
  vm.runInContext('sellConstructionLevel()', ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1120000);
  assert.equal(vm.runInContext('constructionMarkers.size', ctx), 1);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','farm',null))", ctx), 50000);
  assert.equal(vm.runInContext("$('construction-sell').disabled", ctx), true);
  vm.runInContext('sellConstructionLevel()', ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1120000);
  vm.runInContext('for(let i=0;i<15;i++)advanceConstruction(); sellConstructionLevel()', ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1840000);
  assert.equal(vm.runInContext('constructionMarkers.size', ctx), 0);
  assert.equal(vm.runInContext('constructionPositions.size', ctx), 0);
  assert.equal(vm.runInContext('constructionIncome.size', ctx), 0);
});

test('moving uses the current corporate tax and charges only after a valid click', () => {
  const ctx = createGame();
  vm.runInContext(`
    treasury.balance=2200000;
    startConstruction('a','farm',null);
    finishConstructionPlacement({x:20,y:30});
    beginConstructionPlacement({mode:'move',regionId:'a',buildingId:'farm',cityId:null});
    finishConstructionPlacement({x:300,y:30});
  `, ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1600000);
  assert.equal(vm.runInContext("constructionPositions.get(constructionMarkerKey('a','farm',null)).x", ctx), 20);
  vm.runInContext('cancelConstructionPlacement()', ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 1600000);
  vm.runInContext(`
    treasury.balance=2200000;
    laws.corporateTax=20;
    beginConstructionPlacement({mode:'move',regionId:'a',buildingId:'farm',cityId:null});
    finishConstructionPlacement({x:60,y:70});
  `, ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 475000);
  assert.match(vm.runInContext("constructionMarkers.get(constructionMarkerKey('a','farm',null)).attributes.transform", ctx), /^translate\(60 70\)/);
  vm.runInContext(`
    beginConstructionPlacement({mode:'move',regionId:'a',buildingId:'farm',cityId:null});
    owner.a='enemy';
    finishConstructionPlacement({x:80,y:90});
  `, ctx);
  assert.equal(vm.runInContext('treasury.balance', ctx), 475000);
  assert.equal(vm.runInContext("constructionPositions.get(constructionMarkerKey('a','farm',null)).x", ctx), 60);
  assert.equal(vm.runInContext('pendingConstructionPlacement', ctx), null);
});
