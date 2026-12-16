const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'economy', 'talous.js'), 'utf8'), context);
const { allocate, createLedger, formatMoney } = context.window.ECONOMY;

test('money formatting handles boundaries, negative values and large amounts', () => {
  for (const [amount, expected] of [
    [999, '999'], [1000, '1k'], [550000, '550k'], [999999, '1m'],
    [11000000, '11m'], [-1250000, '-1.25m'], [1000000000, '1b']
  ]) assert.equal(formatMoney(amount), expected);
  assert.throws(() => formatMoney(Infinity));
});

test('HUD receives current available manpower and displays whole people', () => {
  const events = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'tapahtumat.js'), 'utf8');
  const start = events.indexOf('function postTimeState(){');
  const end = events.indexOf("timeGui.addEventListener('load',postTimeState)", start);
  assert.ok(start >= 0 && end > start);
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'time', 'aikapalkki.html'), 'utf8');
  const script = html.slice(html.lastIndexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>'));
  const ctx = vm.createContext({ ECONOMY: context.window.ECONOMY });
  vm.runInContext(`
    const errors = [], listeners = {}, elements = {};
    const parent = {};
    const window = {parent, ECONOMY, addEventListener:(type,fn)=>listeners[type]=fn};
    parent.postMessage=()=>{};
    const document = {
      getElementById(id) {
        return elements[id] ||= {textContent:'', classList:{toggle(){}}, addEventListener(){}};
      },
      querySelectorAll:()=>[]
    };
    const console = {error:message=>errors.push(message)};
    ${script}
    let available = 12345.9, sent;
    const me='player', N={player:{population:100000,populationChangePercent:0}};
    const timeGui={contentWindow:{postMessage:data=>{sent=data;}}};
    const GameTime={state:{timestamp:Date.UTC(2022,0,1),paused:false,speed:1}};
    let money=1500000;
    const treasury={total:()=>money};
    const calculateMonthlyEconomy=()=>({income:100,upkeep:50,netIncome:50});
    const economyOverlay={hidden:true};
    const renderEconomyDetails=()=>{};
    const getAvailableManpower=()=>available;
    ${events.slice(start, end)}
    postTimeState();
    listeners.message({source:parent,data:sent});
  `, ctx);
  assert.equal(vm.runInContext('sent.availableManpower', ctx), 12345);
  assert.equal(vm.runInContext("elements['manpower-value'].textContent", ctx), '12,345');
  vm.runInContext('available=2345; postTimeState(); listeners.message({source:parent,data:sent})', ctx);
  assert.equal(vm.runInContext("elements['manpower-value'].textContent", ctx), '2,345');
  vm.runInContext('sent.availableManpower=-1; listeners.message({source:parent,data:sent})', ctx);
  assert.equal(vm.runInContext("elements['manpower-value'].textContent", ctx), '2,345');
  assert.equal(vm.runInContext('errors.length', ctx), 1);
  vm.runInContext('money=-500; postTimeState(); listeners.message({source:parent,data:sent})', ctx);
  assert.equal(vm.runInContext('sent.money', ctx), -500);
  assert.equal(vm.runInContext("elements['money-value'].textContent", ctx), '-500');
  assert.equal(vm.runInContext('errors.length', ctx), 1);
});

test('money HUD opens the detailed finance popup with a click or keyboard activation', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'time', 'aikapalkki.html'),
    'utf8'
  );
  const script = html.slice(html.lastIndexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>'));
  const listeners = {};
  const messages = [];
  const elements = new Map();
  const parent = {postMessage:message=>messages.push(message)};
  const window = {
    parent,
    ECONOMY:context.window.ECONOMY,
    addEventListener:(type,listener)=>listeners[type]=listener
  };
  const document = {
    getElementById:id=>{
      if(!elements.has(id)){
        const element={textContent:'',classList:{toggle(){}},listeners:{}};
        element.addEventListener=(type,listener)=>element.listeners[type]=listener;
        elements.set(id,element);
      }
      return elements.get(id);
    },
    querySelectorAll:()=>[]
  };
  const ctx=vm.createContext({window,document,Intl,Date,console});
  vm.runInContext(script,ctx);

  const moneyPanel=elements.get('money-panel');
  moneyPanel.listeners.click();
  assert.equal(messages.at(-1).type,'economy-details-open');
  let prevented=false;
  moneyPanel.listeners.keydown({key:' ',preventDefault(){prevented=true;}});
  assert.equal(prevented,true);
  assert.equal(messages.at(-1).type,'economy-details-open');
});

test('monthly net income distinguishes gains, losses and zero', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','time','aikapalkki.html'),'utf8');
  const script=html.slice(html.lastIndexOf('<script>')+'<script>'.length,html.lastIndexOf('</script>'));
  const listeners={},elements={};
  const parent={postMessage(){}};
  const document={
    getElementById(id){
      if(!elements[id]){
        const classes=new Set();
        elements[id]={textContent:'',classes,classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)},
          addEventListener(){}};
      }
      return elements[id];
    },
    querySelectorAll:()=>[]
  };
  const ctx=vm.createContext({window:{parent,ECONOMY:context.window.ECONOMY,
    addEventListener:(type,fn)=>listeners[type]=fn},document,Intl,Date,console});
  vm.runInContext(script,ctx);
  const data={type:'time-state',timestamp:Date.UTC(2022,0,1),money:0,income:100,upkeep:50,
    netIncome:50,population:0,availableManpower:0,populationChangePercent:0,paused:false,speed:1};
  const net=elements['monthly-net'];
  for(const [amount,positive,negative,sign] of [[50,true,false,'+'],[-50,false,true,'−'],[0,false,false,'+']]){
    data.netIncome=amount;
    listeners.message({source:parent,data});
    assert.equal(net.classes.has('positive'),positive);
    assert.equal(net.classes.has('negative'),negative);
    assert.equal(net.textContent,`Monthly ${sign}€${Math.abs(amount)}`);
  }
});

test('treasury HUD displays a negative balance', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'economy', 'talouspalkki.html'),
    'utf8'
  );
  const script = html.slice(html.lastIndexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>'));
  const listeners = {};
  const parent = {};
  const moneyValue = {textContent:'0'};
  const ctx = vm.createContext({
    window: {
      parent,
      ECONOMY: context.window.ECONOMY,
      addEventListener:(type,fn)=>listeners[type]=fn
    },
    document:{getElementById:()=>moneyValue},
    console
  });
  vm.runInContext(script, ctx);
  listeners.message({source:parent,data:{type:'economy-state',money:-500}});
  assert.equal(moneyValue.textContent, '-500');
});

test('allocation preserves every euro, including for large safe integers', () => {
  assert.deepEqual(Array.from(allocate(7, [1, 1, 1])), [3, 2, 2]);
  const shares = allocate(Number.MAX_SAFE_INTEGER, [Number.MAX_SAFE_INTEGER, 1]);
  assert.equal(shares[0] + shares[1], Number.MAX_SAFE_INTEGER);
  assert.throws(() => allocate(1, [0, 0]));
});

test('monthly finance breakdown separates base, buildings, development, taxes and upkeep', () => {
  const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8')
    .replace(/\r\n/g,'\n');
  const events=economy;
  const start=events.indexOf('function calculateMonthlyEconomy(');
  const end=events.indexOf('\nfunction postLawsState(',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({window:{ECONOMY:context.window.ECONOMY},getEventModifier:()=>1});
  vm.runInContext(`
    const me='player';
    const regionIdsByOwner=new Map([['player',new Set(['r1'])]]);
    const city={id:'capital',capital:true,population:200000};
    const citiesByRegion=new Map([['r1',[city]]]);
    const regionBuildings=new Map([['r1',{development:1,factory:2}]]);
    const cityBuildings=new Map([['capital',{bank:1}]]);
    const CONSTRUCTION_TYPES={
      factory:{name:'Factory',monthlyIncome:1000},
      development:{name:'Development'},
      bank:{name:'Bank',monthlyIncome:500}
    };
    const TAXATION_REVENUE_PER_100K=new Map([[20,100]]);
    const CONSCRIPTION_LEVELS=new Map([[1,0]]);
    const laws={taxation:20,corporateTax:0,conscription:1};
    const getBuildingIncome=buildings=>Object.entries(buildings)
      .reduce((sum,[id,level])=>sum+level*(CONSTRUCTION_TYPES[id]?.monthlyIncome||0),0);
    const getRegionMonthlyIncome=(regionId,baseIncome)=>{
      const buildings=regionBuildings.get(regionId);
      const cityIncome=citiesByRegion.get(regionId)
        .reduce((sum,item)=>sum+getBuildingIncome(cityBuildings.get(item.id)),0);
      return Math.round((baseIncome+getBuildingIncome(buildings)+cityIncome)
        *(1+buildings.development*0.1));
    };
    const constructionMarkerKey=(regionId,buildingId,cityId)=>regionId+':'+buildingId+':'+(cityId||'');
    const calculateTroopUpkeep=(_,sources)=>{
      sources.set('ground:infantry',{label:'Infantry',amount:125});
      return 125;
    };
    ${economy.slice(economy.indexOf('function getNationLaws('),economy.indexOf('function getTaxManpowerPenalty('))}
    ${events.slice(start,end)}
  `,ctx);

  const result=vm.runInContext('calculateMonthlyEconomy(me,false,true)',ctx);
  const incomeSources=Array.from(result.incomeSources);
  const incomeByLabel=new Map(incomeSources.map(source=>[source.label,source.amount]));
  assert.equal(result.income,11550);
  assert.equal(incomeSources.reduce((sum,source)=>sum+source.amount,0),result.income);
  assert.deepEqual([...incomeByLabel.entries()].sort(),[
    ['Bank',500],
    ['Base income',2000],
    ['Development bonus',450],
    ['Factory',2000],
    ['Taxes',6600]
  ]);
  assert.equal(result.upkeep,125);
  assert.deepEqual(Array.from(result.upkeepSources).map(source=>[source.label,source.amount]),[
    ['Infantry',125]
  ]);
  ctx.getEventModifier=(nation,key)=>nation==='player'&&key==='income'?1.1:1;
  const boosted=vm.runInContext('calculateMonthlyEconomy(me,true,true)',ctx);
  assert.equal(boosted.income,12705);
  assert.equal([...boosted.credits.values()].reduce((sum,value)=>sum+value,0),boosted.income);
  assert.equal(Array.from(boosted.incomeSources).reduce((sum,source)=>sum+source.amount,0),boosted.income);
});

test('monthly economy results are cached by nation and request shape until invalidated', () => {
  const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8')
    .replace(/\r\n/g,'\n');
  const start=economy.indexOf('function calculateMonthlyEconomy(');
  const end=economy.indexOf('\nfunction calculateMonthlyEconomyUncached(',start);
  const invalidationStart=economy.indexOf('function invalidateEconomyCache(');
  const invalidationEnd=economy.indexOf('\n}',invalidationStart)+2;
  assert.ok(start>=0&&end>start&&invalidationStart>=0&&invalidationEnd>invalidationStart);
  const ctx=vm.createContext({});
  vm.runInContext(`
    const monthlyEconomyCache=new Map();
    let calculations=0;
    function calculateMonthlyEconomyUncached(nation,track,breakdown){
      return {calculation:++calculations,nation,track,breakdown};
    }
    ${economy.slice(invalidationStart,invalidationEnd)}
    ${economy.slice(start,end)}
  `,ctx);

  assert.equal(vm.runInContext("calculateMonthlyEconomy('player')===calculateMonthlyEconomy('player')",ctx),true);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('player',true).calculation",ctx),2);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('enemy').calculation",ctx),3);
  vm.runInContext("invalidateEconomyCache('player')",ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('player').calculation",ctx),4);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('enemy').calculation",ctx),3);
  vm.runInContext('invalidateEconomyCache()',ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('enemy').calculation",ctx),5);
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

test('monthly upkeep can create debt while regular spending stays within available money', () => {
  const ledger = createLedger([{ id: 'capital', regionId: 'r1', population: 1 }],
    ['r1'], { r1: 'one' });
  assert.equal(ledger.spend('one', 1600000, true), true);
  assert.equal(ledger.total('one'), -100000);
  assert.equal(ledger.accounts.get('region:r1').balance, -100000);

  ledger.credit(new Map([['capital', 150000]]));
  assert.equal(ledger.total('one'), 50000);
  assert.equal(ledger.spend('one', 50001), false);
  assert.equal(ledger.total('one'), 50000);
});

test('troop regeneration is halved and pauses for units in battle', () => {
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  const rateStart=core.indexOf('const REGEN_HEALTH_PER_DAY=');
  const rateEnd=core.indexOf(';',rateStart)+1;
  assert.ok(rateStart>=0&&rateEnd>rateStart);
  const ctx=vm.createContext({window:{}});
  vm.runInContext(`
    ${core.slice(rateStart,rateEnd)}
    const AI_REGEN_RATE_MULTIPLIER=0.5;
    const me='player',owner={player:'player',ai:'ai'};
    const troopsByRegion=new Map([
      ['player',[{id:1,type:'infantry',health:500}]],
      ['ai',[{id:2,type:'infantry',health:500},{id:3,type:'infantry',health:500}]]
    ]);
    const troopMovements=new Map([[3,{battling:true}]]);
    const GROUND_UNITS={infantry:{maxHealth:1000,manpower:100}};
    const getTroopMaxHealth=()=>1000,getTroopHealth=troop=>troop.health;
    const getAvailableManpower=()=>1000;
    let manpowerSpent=0;
    ${economy.slice(economy.indexOf('function processTroopRegeneration()'),
      economy.indexOf('function processEntrenchment()'))}
  `,ctx);
  assert.equal(vm.runInContext('processTroopRegeneration()',ctx),true);
  assert.equal(vm.runInContext("troopsByRegion.get('player')[0].health",ctx),515);
  assert.equal(vm.runInContext("troopsByRegion.get('ai')[0].health",ctx),507.5);
  assert.equal(vm.runInContext("troopsByRegion.get('ai')[1].health",ctx),500);
});

test('LAN human armies use their own manpower for regeneration', () => {
  const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  const ctx=vm.createContext({window:{LAN_HUMAN_NATIONS:new Set(['guest']),
    LAN_PROFILES:{guest:{manpowerSpent:0}}}});
  vm.runInContext(`
    const REGEN_HEALTH_PER_DAY=0.015,AI_REGEN_RATE_MULTIPLIER=0.5;
    const me='host',owner={a:'guest'};
    const troopsByRegion=new Map([['a',[{id:1,type:'infantry',health:500}]]]);
    const troopMovements=new Map(),GROUND_UNITS={infantry:{maxHealth:1000,manpower:100}};
    const getTroopMaxHealth=()=>1000,getTroopHealth=troop=>troop.health;
    let available=1000,manpowerSpent=0;
    const getAvailableManpower=()=>available;
    ${economy.slice(economy.indexOf('function processTroopRegeneration()'),
      economy.indexOf('function processEntrenchment()'))}
  `,ctx);
  vm.runInContext('processTroopRegeneration()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].health",ctx),515);
  assert.equal(vm.runInContext('window.LAN_PROFILES.guest.manpowerSpent',ctx),1.5);
  vm.runInContext('available=0;processTroopRegeneration()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a')[0].health",ctx),515);
});

test('tax laws change revenue, manpower and purchase prices at the exact level boundaries', () => {
    const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
    const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
    const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
    const ctx=vm.createContext({window:{ECONOMY:context.window.ECONOMY},getEventModifier:()=>1});
    vm.runInContext(`
      ${section(core,'const CONSCRIPTION_LEVELS=', '// Käytetty miesvoima')}
      const me='player',owner={a:'player',b:'enemy'},N={player:{population:1000000}};
      const regionIdsByOwner=new Map([['player',new Set(['a'])],['enemy',new Set(['b'])]]);
      const city={id:'city',regionId:'a',population:1000000,capital:false};
      const citiesByRegion=new Map([['a',[city]],['b',[]]]);
      const regionBuildings=new Map([['a',{barracks:2}],['b',{barracks:0}]]);
      const cityBuildings=new Map([['city',{}]]),constructionQueue=[];
      const GROUND_UNITS={infantry:{money:250000}};
      const CONSTRUCTION_TYPES={factory:{name:'Factory',scope:'state',cost:450000,days:20,maxLevel:10},barracks:{}};
      const calculateTroopUpkeep=()=>0,calculateManpowerUsed=()=>5000,troopRecruitmentQueue=[];
      let manpowerSpent=0;
      ${section(economy,'function getNationLaws(', 'function calculateManpowerUsed(')}
      ${section(economy,'function getAvailableManpower(', 'function processTroopRegeneration()')}
      ${section(economy,'function calculateMonthlyEconomy(', 'function postLawsState(')}
      ${section(economy,'function getBuildingIncome(', 'function getFarmGrowthBonuses(')}
      ${section(economy,'function getConstructionOption(', 'function getRegionConstructionProjects(')}
    `,ctx);
    for(const [rate,penalty,capacity] of [[10,0,30000],[15,0,30000],[20,1,20000],[25,2,10000],[30,3,0],[40,4,0]]){
      vm.runInContext(`laws.taxation=${rate}`,ctx);
      assert.equal(vm.runInContext('getTaxManpowerPenalty()',ctx),penalty);
      assert.equal(vm.runInContext('getManpowerCapacity()',ctx),capacity);
    }
    vm.runInContext('laws.conscription=1; laws.taxation=15',ctx);
    assert.equal(vm.runInContext('getManpowerCapacity()',ctx),10000);
    vm.runInContext('laws.taxation=20',ctx);
    assert.equal(vm.runInContext('getManpowerCapacity()',ctx),0);
    assert.equal(vm.runInContext('getAvailableManpower()',ctx),0);
    vm.runInContext('laws.taxation=40',ctx);
    assert.equal(vm.runInContext('getManpowerCapacity()',ctx),0);
    vm.runInContext('laws.conscription=15',ctx);
    assert.equal(vm.runInContext('getManpowerCapacity()',ctx),110000);
    vm.runInContext('laws.conscription=3',ctx);
    vm.runInContext('laws.taxation=20',ctx);
    assert.equal(vm.runInContext('calculateMonthlyEconomy().income',ctx),4300);
    assert.equal(vm.runInContext("calculateMonthlyEconomy('enemy').income",ctx),0);
    for(const [rate,level] of [[0,0],[10,1],[15,2],[20,3],[25,4],[30,5],[40,6]]){
      vm.runInContext(`laws.corporateTax=${rate}`,ctx);
      assert.equal(vm.runInContext('getPurchaseCost(1000)',ctx),3000+150*level);
    }
    vm.runInContext('laws.corporateTax=20',ctx);
    assert.equal(vm.runInContext('calculateMonthlyEconomy().income',ctx),4300);
    assert.equal(vm.runInContext("getConstructionOption('a','factory').cost",ctx),1552500);
    assert.equal(vm.runInContext("getInfantryRecruitmentCost('a')",ctx),776250);
    assert.equal(vm.runInContext("getPurchaseCost(1000,'enemy')",ctx),3000);
    vm.runInContext('laws.corporateTax=7',ctx);
    assert.throws(()=>vm.runInContext('getPurchaseCost(1000)',ctx),/Invalid corporate tax/);
});

test('laws accept the revised conscription levels and reject removed levels', () => {
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const coreStart=core.indexOf('const CONSCRIPTION_LEVELS=');
  const coreEnd=core.indexOf('// Käytetty miesvoima',coreStart);
  const marker=events.indexOf("if(event.source===nationGui.contentWindow&&event.data&&event.data.type==='open-laws')");
  const start=events.lastIndexOf("window.addEventListener('message',event=>{",marker);
  const end=events.indexOf('GameTime.onDay(date=>{',start);
  assert.ok(coreStart>=0&&coreEnd>coreStart&&marker>=0&&start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    ${core.slice(coreStart,coreEnd)}
    const listeners=[],errors=[],window={addEventListener:(_,handler)=>listeners.push(handler)};
    const console={error:message=>errors.push(message)};
    const nationGui={contentWindow:{}},lawsFrame={contentWindow:{}};
    const managementPanel={hidden:true};
    let manpowerSpent=7,updates=0;
    const postLawsState=()=>updates++,postTimeState=()=>{},updateConstructionInterface=()=>{},postControlState=()=>{};
    const refreshManagementPanel=()=>{};
    ${events.slice(start,end)}
    const selectLaw=value=>listeners[0]({source:lawsFrame.contentWindow,data:{type:'laws-action',action:'set-law',category:'conscription',value}});
  `,ctx);
  for(const level of [1,2,3,5,10,15]){
    vm.runInContext(`selectLaw(${level})`,ctx);
    assert.equal(vm.runInContext('laws.conscription',ctx),level);
  }
  assert.equal(vm.runInContext('manpowerSpent',ctx),0);
  vm.runInContext('selectLaw(20); selectLaw(40)',ctx);
  assert.equal(vm.runInContext('laws.conscription',ctx),15);
  assert.equal(vm.runInContext('updates',ctx),6);
  assert.equal(vm.runInContext('errors.length',ctx),2);
});

test('laws state reports whole available manpower and the visible tax capacity loss', () => {
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  const ctx=vm.createContext({window:{},getEventModifier:()=>1});
  vm.runInContext(`
    ${section(core,'const CONSCRIPTION_LEVELS=', '// Käytetty miesvoima')}
    const me='player',N={player:{population:1000000}};
    laws.conscription=2;
    const getAvailableManpower=()=>8000.75,calculateMonthlyEconomy=()=>({netIncome:0});
    const nationName=id=>id;
    let sent;
    const lawsFrame={contentWindow:{postMessage:data=>{sent=data;}}};
    ${section(economy,'function getNationLaws(', 'function calculateManpowerUsed(')}
    ${section(economy,'function postLawsState()', 'function openLaws()')}
    postLawsState();
  `,ctx);
  assert.equal(vm.runInContext('sent.manpower',ctx),8000);
  assert.equal(vm.runInContext('sent.manpowerCapacity',ctx),10000);
  assert.equal(vm.runInContext('sent.taxManpowerPenalty',ctx),1);
  assert.equal(vm.runInContext('sent.taxManpowerLoss',ctx),10000);
  vm.runInContext('laws.taxation=15; postLawsState()',ctx);
  assert.equal(vm.runInContext('sent.manpowerCapacity',ctx),20000);
  assert.equal(vm.runInContext('sent.taxManpowerLoss',ctx),0);
});

test('corporate tax is based on controlled building income, including development and cityless states', () => {
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const economy=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  const section=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  const ctx=vm.createContext({window:{ECONOMY:context.window.ECONOMY},getEventModifier:()=>1});
  vm.runInContext(`
    ${section(core,'const CONSTRUCTION_TYPES=', 'const isMapPreview=')}
    ${section(core,'const CONSCRIPTION_LEVELS=', '// Käytetty miesvoima')}
    const me='player',owner={a:'player',b:'player',c:'enemy'};
    const regionIdsByOwner=new Map([['player',new Set(['a','b'])],['enemy',new Set(['c'])]]);
    const city={id:'city',regionId:'a',population:200000,capital:false};
    const citiesByRegion=new Map([['a',[city]],['b',[]],['c',[]]]);
    const regionBuildings=new Map([
      ['a',{factory:1,development:1}],['b',{farm:1}],['c',{factory:10}]
    ]);
    const cityBuildings=new Map([['city',{bank:1}]]);
    const constructionMarkerKey=(region,building,cityId)=>JSON.stringify([region,building,cityId]);
    const calculateTroopUpkeep=()=>0;
    ${section(economy,'function getNationLaws(', 'function getTaxManpowerPenalty(')}
    ${section(economy,'function calculateMonthlyEconomy(', 'function postLawsState(')}
    ${section(economy,'function getBuildingIncome(', 'function getInfantryRecruitmentCost(')}
  `,ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),109760);
  vm.runInContext('laws.corporateTax=20',ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),131360);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().credits.get('region:b')",ctx),24000);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('player',true).constructionCredits.get(constructionMarkerKey('a','factory',null))",ctx),38500);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('player',true).constructionCredits.get(constructionMarkerKey('a','bank','city'))",ctx),49500);
  vm.runInContext('laws.conscription=5',ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),111656);
  vm.runInContext('laws.conscription=10',ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),84070);
  vm.runInContext('laws.conscription=15',ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),56485);
  vm.runInContext("laws.conscription=3; owner.b='enemy'; regionIdsByOwner.get('player').delete('b'); regionIdsByOwner.get('enemy').add('b')",ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),107360);
  vm.runInContext('laws.corporateTax=0',ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy().income",ctx),89760);
  vm.runInContext("window.LAN_PROFILES={enemy:{laws:{taxation:20,conscription:5,corporateTax:20}}}",ctx);
  assert.equal(vm.runInContext("calculateMonthlyEconomy('enemy').income",ctx),377400);
});

test('monthly payouts accumulate direct construction income with modifiers and ownership changes', () => {
  const source = [
    'modules/ydin.js',
    'modules/talous.js',
    'modules/tapahtumat.js'
  ].map(file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')).join('\n');
  const section = (start, end) => {
    const first = source.indexOf(start), last = source.indexOf(end, first);
    assert.ok(first >= 0 && last > first, `Missing economy section: ${start}`);
    return source.slice(first, last);
  };
  const ctx = vm.createContext({ window: { ECONOMY: context.window.ECONOMY }, getEventModifier:()=>1 });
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
    const laws={taxation:20,corporateTax:0,conscription:10};
    const TAXATION_REVENUE_PER_100K=new Map([[20,100]]);
    const CONSCRIPTION_LEVELS=new Map([[3,0],[10,10],[0,0]]);
    const calculateTroopUpkeep=()=>0;
    const spending=[];
    const treasury={
      balances:new Map(),
      credit(credits){credits.forEach((value,id)=>this.balances.set(id,(this.balances.get(id)||0)+value));},
      total:()=>0,spend:(nationId,amount,allowOverdraft)=>{spending.push([nationId,amount,allowOverdraft]);return true;}
    };
    let day,updates=0,interestAccruals=0;
    const GameTime={onDay:fn=>{day=fn;}};
    const advanceConstruction=()=>{},accrueBankLoanInterest=()=>{interestAccruals++;};
    const postEconomyState=()=>{updates++;},postControlState=()=>{};
    ${section('function getNationLaws(', 'function getTaxManpowerPenalty(')}
    ${section('function calculateMonthlyEconomy(', 'function postLawsState(')}
    ${section('function getBuildingIncome(', 'function getInfantryRecruitmentCost(')}
    ${section('GameTime.onDay(date=>{', 'GameTime.onDay(processTroopMovements);')}
  `, ctx);
  vm.runInContext('calculateMonthlyEconomy(); day(new Date("2022-01-02T00:00:00Z"))', ctx);
  assert.equal(vm.runInContext('constructionIncome.size', ctx), 0);
  vm.runInContext('day(new Date("2022-02-01T00:00:00Z"))', ctx);
  assert.equal(vm.runInContext("treasury.balances.get('city')", ctx), 105930);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','factory',null))", ctx), 34650);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','farm',null))", ctx), 19800);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','bank','city'))", ctx), 44550);
  assert.equal(vm.runInContext("constructionIncome.has(constructionMarkerKey('a','hospital','city'))", ctx), false);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('b','farm',null))", ctx), 20000);
  assert.equal(vm.runInContext('interestAccruals', ctx), 1);
  assert.equal(vm.runInContext('spending.length', ctx), 2);
  assert.equal(vm.runInContext('spending.every(([,amount,allowOverdraft])=>allowOverdraft===true)', ctx), true);

  vm.runInContext(`
    owner.b='player';
    regionIdsByOwner.get('enemy').delete('b');
    regionIdsByOwner.get('player').add('b');
    regionBuildings.get('a').factory=2;
    regionBuildings.get('a').development=0;
    regionBuildings.get('b').market=1;
    regionBuildings.get('b').mine=2;
    laws.conscription=0;
    day(new Date('2022-03-01T00:00:00Z'));
  `, ctx);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','factory',null))", ctx), 104650);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','farm',null))", ctx), 39800);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('a','bank','city'))", ctx), 89550);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('b','farm',null))", ctx), 40000);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('b','market',null))", ctx), 20000);
  assert.equal(vm.runInContext("constructionIncome.get(constructionMarkerKey('b','mine',null))", ctx), 50000);
  assert.equal(vm.runInContext('updates', ctx), 3);
});

test('all unit types share the state queue while different states recruit independently', () => {
  const source=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  const section=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
  const ctx=vm.createContext({getEventModifier:()=>1});
  vm.runInContext(`
    const me='player',owner={a:'player',b:'player',enemy:'enemy'};
    const regions=new Map([['a',{}],['b',{}],['enemy',{}]]);
    const R={a:{name:'A'},b:{name:'B'},enemy:{name:'Enemy'}};
    const city={id:'city',regionId:'a',x:10,y:20};
    const citiesByRegion=new Map([['a',[city]],['b',[]],['enemy',[]]]);
    const cityById=new Map([['city',city]]);
    const cityBuildings=new Map([['city',{airport:0,port:0}]]);
    const regionBuildings=new Map([['a',{port:0}],['b',{port:0}],['enemy',{port:1}]]);
    const AIR_UNITS={fighter:{name:'Fighter',money:800,manpower:100,upkeep:16,AirMaxHealth:1000}};
    const NAVAL_ASSETS={ship:{name:'Ship',money:350,manpower:150,upkeep:7,maxHealth:2000}};
    const GROUND_UNITS={infantry:{name:'Infantry',money:200,manpower:100,upkeep:2}};
    const troopsByRegion=new Map([['a',[]],['b',[]],['enemy',[]]]),troopRecruitmentQueue=[];
    const aircraft=[],ships=[];
    let nextAircraftId=1,nextShipId=1,manpowerSpent=0;
    const RECRUITMENT_TRAINING_DAYS=30;
    const constructionMarkerKey=(region,building,city)=>JSON.stringify([region,building,city]);
    const constructionPositions=new Map([[constructionMarkerKey('b','port',null),{x:30,y:40}]]);
    const createTroop=type=>({type,count:1});
    let launchReady=true;
    const supportPortLaunch=(region,base)=>launchReady?{x:base.x,y:base.y+1}:null;
    const window={};
    const laws={conscription:10,corporateTax:20},N={player:{population:10000}};
    const CORPORATE_TAX_LEVELS=[0,10,15,20,25,30,40];
    const getTaxManpowerPenalty=()=>0;
    ${section('function getPurchaseCost(', 'function getControlledPopulation()')}
    const getTroopCount=troop=>troop.count||1;
    const treasury={balance:5000,total(){return this.balance;},
      spend(_,amount){if(this.balance<amount)return false;this.balance-=amount;return true;}};
    ${section('function getControlledPopulation(){','function processTroopRegeneration(){')}
    ${section('function calculateTroopUpkeep(', 'function calculateMonthlyEconomy(')}
  `,ctx);
  assert.equal(vm.runInContext("recruitSupportUnit('a','fighter','aircraft').success",ctx),false);
  assert.equal(vm.runInContext("recruitSupportUnit('b','ship','ship').success",ctx),false);
  assert.equal(vm.runInContext("recruitSupportUnit('enemy','ship','ship').success",ctx),false);
  assert.equal(vm.runInContext('treasury.balance',ctx),5000);
  vm.runInContext("cityBuildings.get('city').airport=1; regionBuildings.get('b').port=1",ctx);
  assert.equal(vm.runInContext("recruitSupportUnit('a','constructor','aircraft').success",ctx),false);
  vm.runInContext('treasury.balance=1',ctx);
  assert.match(vm.runInContext("recruitSupportUnit('a','fighter','aircraft').message",ctx),/money/);
  vm.runInContext('treasury.balance=5000; N.player.population=100',ctx);
  assert.match(vm.runInContext("recruitSupportUnit('b','ship','ship').message",ctx),/manpower/);
  assert.equal(vm.runInContext('treasury.balance',ctx),5000);
  vm.runInContext('N.player.population=10000',ctx);
  assert.equal(vm.runInContext("recruitSupportUnit('a','fighter','aircraft').success",ctx),true);
  assert.equal(vm.runInContext("recruitSupportUnit('b','ship','ship').success",ctx),true);
  vm.runInContext("startTroopRecruitment('a','infantry',200)",ctx);
  assert.equal(vm.runInContext('treasury.balance',ctx),1032);
  assert.deepEqual(Array.from(vm.runInContext("troopRecruitmentQueue.slice(0,2).map(project=>project.cost)",ctx)),[2760,1208]);
  assert.equal(vm.runInContext('getAvailableManpower()',ctx),650);
  assert.equal(vm.runInContext("calculateTroopUpkeep('player')",ctx),0);
  assert.deepEqual(Array.from(vm.runInContext("getRegionRecruitmentQueue('a').map(project=>project.name)",ctx)),['Fighter','Infantry']);
  vm.runInContext('for(let day=0;day<29;day++)advanceTroopRecruitment()',ctx);
  assert.equal(vm.runInContext('aircraft.length+ships.length',ctx),0);
  vm.runInContext("cityBuildings.get('city').airport=0; launchReady=false; advanceTroopRecruitment()",ctx);
  assert.equal(vm.runInContext('aircraft.length',ctx),0);
  assert.equal(vm.runInContext("getRegionRecruitmentQueue('a')[0].waitingForFacility",ctx),true);
  assert.equal(vm.runInContext("getRegionRecruitmentQueue('b')[0].waitingForLaunch",ctx),true);
  assert.equal(vm.runInContext('ships.length',ctx),0);
  vm.runInContext('launchReady=true;advanceTroopRecruitment()',ctx);
  assert.equal(vm.runInContext("ships[0].baseCityId",ctx),'region:b');
  assert.equal(vm.runInContext("calculateTroopUpkeep('player')",ctx),7);
  vm.runInContext("ships[0].cargo.push({type:'infantry',count:2})",ctx);
  assert.equal(vm.runInContext("calculateTroopUpkeep('player')",ctx),11);
  assert.equal(vm.runInContext("calculateManpowerUsed()",ctx),350);
  vm.runInContext("ships[0].cargo=[]",ctx);
  vm.runInContext("cityBuildings.get('city').airport=1; advanceTroopRecruitment()",ctx);
  assert.equal(vm.runInContext('aircraft.length',ctx),1);
  assert.equal(vm.runInContext("getRegionRecruitmentQueue('a')[0].remainingDays",ctx),30);
  assert.equal(vm.runInContext("calculateTroopUpkeep('player')",ctx),23);
  vm.runInContext('for(let day=0;day<30;day++)advanceTroopRecruitment()',ctx);
  assert.equal(vm.runInContext("troopsByRegion.get('a').length",ctx),1);
  assert.equal(vm.runInContext("recruitSupportUnit('a','ship','ship','city').success",ctx),false);
  vm.runInContext("cityBuildings.get('city').port=1",ctx);
  vm.runInContext('treasury.balance=5000',ctx);
  assert.equal(vm.runInContext("recruitSupportUnit('a','ship','ship','city').success",ctx),true);
  assert.equal(vm.runInContext("troopRecruitmentQueue[0].baseId",ctx),'city');
  vm.runInContext("treasury.balance=0",ctx);
  assert.equal(vm.runInContext("recruitSupportUnit('a','fighter','aircraft').success",ctx),false);
  assert.equal(vm.runInContext('aircraft.length',ctx),1);
  vm.runInContext("owner.a='enemy'; advanceTroopRecruitment()",ctx);
  assert.equal(vm.runInContext("getRegionRecruitmentQueue('a').length",ctx),0);
});

test('all military unit upkeep values reflect the tripled rates', () => {
  const ctx=vm.createContext({window:{}});
  for(const file of ['joukot.js','ilmavoimat.js','laivasto.js']){
    vm.runInContext(fs.readFileSync(path.join(__dirname,'..','src','troops',file),'utf8'),ctx);
  }
  const groundUpkeep=vm.runInContext('Object.fromEntries(Object.entries(GROUND_UNITS).map(([id,unit])=>[id,unit.upkeep]))',ctx);
  assert.deepEqual({...groundUpkeep},{
    infantry:6000,paratrooper:10500,motorized:13500,tank:30000,
    artillery:18000,spa:24000,aa:12000
  });
  const units=vm.runInContext('[...Object.values(AIR_UNITS),...Object.values(NAVAL_ASSETS)]',ctx);
  for(const unit of units)assert.equal(unit.upkeep,unit.money*0.06,unit.name);
});

test('recruitment panel shows aircraft and ships only with completed facilities', () => {
  const source=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const start=source.indexOf('function renderManagementRecruitment(){');
  const end=source.indexOf('function renderManagementConstruction(){',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.textContent='';}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);return child;}
      replaceChildren(){this.children=[];}
    }
    const document={createElement:()=>new Element(),createTextNode:text=>({textContent:text})};
    const managementPanelTitle=new Element(),managementPanelContent=new Element(),managementPanelStatus=new Element();
    let managementRecruitmentRenderKey=null;
    const sel='a',regionBuildings=new Map([['a',{port:0}]]);
    const cityBuildings={airport:0,port:0};
    const hasCityBuilding=(_,building)=>cityBuildings[building]>0;
    const getRegionRecruitmentQueue=()=>[],getAvailableManpower=()=>1000;
    const me='player',treasury={total:()=>2000};
    const laws={corporateTax:0},getPurchaseCost=cost=>cost;
    let infantryCost=200;
    const getInfantryRecruitmentCost=()=>infantryCost;
    const GROUND_UNITS={infantry:{name:'Infantry',money:200,manpower:100}};
    const AIR_UNITS={fighter:{name:'Fighter',money:800,manpower:100,upkeep:8}};
    const NAVAL_ASSETS={ship:{name:'Ship',money:350,manpower:150,upkeep:4}};
    const CONSTRUCTION_ICONS={airport:'airport.jpg',port:'port.svg'};
    const window={ECONOMY:{formatMoney:n=>String(n)}};
    const createManagementCard=(icon,title,details,label,disabled,data)=>{
      const heading=new Element();
      return {icon,title,details,label,disabled,data,querySelector:()=>heading};
    };
    ${source.slice(source.indexOf('function supportUnitIconPath('),source.indexOf('function openManagementPanel('))}
    ${source.slice(start,end)}
    renderManagementRecruitment();
  `,ctx);
  assert.equal(vm.runInContext('managementPanelContent.children[2].children[1].textContent',ctx),'Build an airport in this state to recruit aircraft.');
  assert.equal(vm.runInContext('managementPanelContent.children[3].children[1].textContent',ctx),'Build a port in this state to recruit ships.');
  vm.runInContext("cityBuildings.airport=1; regionBuildings.get('a').port=1; renderManagementRecruitment()",ctx);
  assert.equal(vm.runInContext('managementPanelContent.children[2].children[1].children[0].title',ctx),'Fighter · €800');
  assert.equal(vm.runInContext('managementPanelContent.children[3].children[1].children[0].title',ctx),'Ship · €350');
  assert.equal(vm.runInContext('managementPanelContent.children[3].children[1].children[0].data.category',ctx),'ship');
  vm.runInContext("AIR_UNITS.fighter.sprite='fighter.png'; NAVAL_ASSETS.ship.sprite='transport_ship.png'; managementRecruitmentRenderKey=null; renderManagementRecruitment()",ctx);
  assert.equal(vm.runInContext('managementPanelContent.children[2].children[1].children[0].icon',ctx),'../troops/unit_sprite/fighter.png?v=unit-sprites');
  assert.equal(vm.runInContext('managementPanelContent.children[3].children[1].children[0].icon',ctx),'../troops/unit_sprite/transport_ship.png?v=unit-sprites');
  vm.runInContext('infantryCost=190; renderManagementRecruitment()',ctx);
  assert.equal(vm.runInContext("managementPanelContent.children[1].children[0].querySelector('strong').children[0].textContent",ctx),'€200');
  assert.equal(vm.runInContext("managementPanelContent.children[1].children[0].querySelector('strong').children[1].textContent",ctx),' €190');
  vm.runInContext('infantryCost=200; renderManagementRecruitment()',ctx);
  assert.equal(vm.runInContext("managementPanelContent.children[1].children[0].querySelector('strong').children.length",ctx),0);
});

test('recruitment button shows the original infantry price only when discounted', () => {
  const html=fs.readFileSync(path.join(__dirname,'..','src','troops','rekrytointi.html'),'utf8');
  const start=html.indexOf('    function setRecruitmentPrice(');
  const end=html.indexOf('    if (!stateId',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(tag){this.tag=tag;this.children=[];this.value='';}
      set textContent(value){this.value=value;this.children=[];}
      get textContent(){return this.value;}
      appendChild(child){this.children.push(child);}
    }
    const document={createElement:tag=>new Element(tag),createTextNode:text=>({textContent:text})};
    const window={ECONOMY:{formatMoney:n=>String(n)}};
    const unitDefinitions={infantry:{money:250000}};
    let infantryOriginal=250000;
    const button=new Element('button');
    ${html.slice(start,end)}
    setRecruitmentPrice(button,'infantry',237500);
  `,ctx);
  assert.equal(vm.runInContext("button.children[0].tag",ctx),'s');
  assert.equal(vm.runInContext("button.children[0].textContent",ctx),'€250000');
  assert.equal(vm.runInContext("button.children[2].textContent",ctx),'€237500');
  vm.runInContext("setRecruitmentPrice(button,'infantry',250000)",ctx);
  assert.equal(vm.runInContext("button.children.length",ctx),1);
  assert.equal(vm.runInContext("button.children[0].textContent",ctx),'€250000');
});

test('state ports are offered only on the coast and use the normal construction queue', () => {
  const core=fs.readFileSync(path.join(__dirname,'..','src','modules','ydin.js'),'utf8');
  const source=fs.readFileSync(path.join(__dirname,'..','src','modules','talous.js'),'utf8');
  const section=(text,start,end)=>text.slice(text.indexOf(start),text.indexOf(end,text.indexOf(start)));
  const ctx=vm.createContext({console:{info:()=>{},error:()=>{}},getEventModifier:()=>1});
  vm.runInContext(`
    ${section(core,'const CONSTRUCTION_TYPES=','const isMapPreview=')}
    const me='player',owner={coast:'player',inland:'player'},sel='coast';
    const laws={corporateTax:0};
    const CORPORATE_TAX_LEVELS=[0,10,15,20,25,30,40];
    ${section(source,'function getPurchaseCost(', 'function getControlledPopulation()')}
    const R={coast:{name:'Coast'},inland:{name:'Inland'}};
    const regions=new Map([['coast',{}],['inland',{}]]);
    const regionBuildings=new Map([['coast',{port:0}],['inland',{port:0}]]);
    const citiesByRegion=new Map([['coast',[]],['inland',[]]]),cityBuildings=new Map(),cityById=new Map();
    const getCoastalBoundaryPoints=id=>id==='coast'?[{x:10,y:10}]:[];
    const supportPortAvailable=(id,city)=>city?city.coastal:getCoastalBoundaryPoints(id).length>0;
    const supportPortLaunch=(id,point)=>point;
    const constructionQueue=[],constructionPositions=new Map(),constructionPurchases=new Map();
    const constructionMarkerKey=(region,building,city)=>JSON.stringify([region,building,city]);
    const treasury={balance:2000000,total(){return this.balance;},spend(_,n){this.balance-=n;return true;},accounts:new Map()};
    const selectedCityId=null,controlPanel={contentWindow:{postMessage:()=>{}}};
    const window={ECONOMY:{formatMoney:n=>String(n)}};
    let pendingConstructionPlacement=null,nextConstructionId=1,activeConstruction=null;
    const syncConstructionMarker=()=>{},postEconomyState=()=>{},postControlState=()=>{};
    ${section(source,'function getConstructionOption(', 'function resetConstruction(){')}
  `,ctx);
  assert.equal(vm.runInContext("getConstructionData('coast').stateOptions.some(x=>x.id==='port')",ctx),true);
  assert.equal(vm.runInContext("getConstructionData('inland').stateOptions.some(x=>x.id==='port')",ctx),false);
  assert.equal(vm.runInContext("startConstruction('coast','port',null,{x:100,y:100})",ctx),undefined);
  assert.equal(vm.runInContext('treasury.balance',ctx),2000000);
  assert.equal(vm.runInContext("startConstruction('coast','port',null,{x:10,y:10})",ctx),true);
  vm.runInContext('for(let i=0;i<25;i++)advanceConstruction()',ctx);
  assert.equal(vm.runInContext("regionBuildings.get('coast').port",ctx),1);
  assert.equal(vm.runInContext("getConstructionData('coast').statePort.id",ctx),'region:coast');
  assert.equal(vm.runInContext('treasury.balance',ctx),500000);
  vm.runInContext('treasury.balance=1500000',ctx);
  vm.runInContext("regionBuildings.get('coast').solar=2; startConstruction('coast','solar',null,{x:10,y:10})",ctx);
  assert.equal(vm.runInContext('treasury.balance',ctx),600000);
  assert.equal(vm.runInContext("constructionQueue[0].cost",ctx),900000);
  assert.equal(vm.runInContext("getConstructionOption('coast','solar').cost",ctx),900000);
  ctx.getEventModifier=(nation,key)=>nation==='player'&&key==='construction'?1.2:1;
  vm.runInContext('advanceConstruction()',ctx);
  assert.ok(Math.abs(vm.runInContext('constructionQueue[0].remainingDays',ctx)-18.8)<1e-10);
  assert.equal(vm.runInContext("getConstructionData('coast').projects[0].remainingDays",ctx),19);
});
