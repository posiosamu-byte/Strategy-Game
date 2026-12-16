const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','src','modules','diplomatia.js'),'utf8');

function createDiplomacy(){
  const ctx=vm.createContext({});
  vm.runInContext(`
    const nationIds=['player','a','b','c'];
    const me='player',sel='p';
    const owner={p:'player',a:'a',b:'b',c:'c'};
    const regionIdsByOwner=new Map(nationIds.map(id=>[id,new Set([id==='player'?'p':id])]));
    const neighborsByRegion=new Map([
      ['p',new Set(['a','b'])],['a',new Set(['p','b','c'])],
      ['b',new Set(['p','a','c'])],['c',new Set(['a','b'])]
    ]);
    const activeWars=new Map(),justifiedWarGoals=new Map(),warGoalJustifications=new Map();
    const troopsByRegion=new Map(nationIds.map(id=>[id==='player'?'p':id,[]]));
    const aircraft=[],ships=[],getTroopCount=troop=>troop.count;
    const elements={};
    const $=id=>elements[id]||(elements[id]={hidden:true,addEventListener(type,fn){this[type]=fn},focus(){}});
    const getNationFlagPath=id=>id+'.jpg';
    const calls=[],window={POPULATION_DATA:{updateControlledPopulations:()=>calls.push(['population'])},AI_MILITARY:{aiFrontlines:new Map(),
      onAttack:(nation,enemy)=>{calls.push(['attack',nation,enemy]);window.AI_MILITARY.aiFrontlines.set(nation,enemy);},
      endWar:(nation,enemy)=>{calls.push(['end',nation,enemy]);window.AI_MILITARY.aiFrontlines.delete(nation);window.AI_MILITARY.aiFrontlines.delete(enemy);}
    }};
    const GameTime={listeners:[],onDay:fn=>GameTime.listeners.push(fn)};
    const peaceOptions={hidden:true};
    let surrenderProgress=0;
    const calculateSurrenderProgress=(id,captors)=>surrenderProgress;
    const setRegionOwner=(id,next)=>{regionIdsByOwner.get(owner[id]).delete(id);owner[id]=next;regionIdsByOwner.get(next).add(id);};
    const nationName=id=>id,showBattleMessage=()=>{},render=()=>{};
    ${source}
    Math.random=()=>0;
  `,ctx);
  return ctx;
}

test('alliances can cross borders but require peace and no war goal',()=>{
  const ctx=createDiplomacy();
  assert.equal(vm.runInContext("offerAlliance('player','c').success",ctx),true);
  vm.runInContext("justifiedWarGoals.set('a',{})",ctx);
  assert.equal(vm.runInContext("offerAlliance('player','a').success",ctx),false);
  vm.runInContext("justifiedWarGoals.clear()",ctx);
  assert.equal(vm.runInContext("offerAlliance('player','a').success",ctx),true);
  assert.equal(vm.runInContext("areAllied('a','player')",ctx),true);
  assert.equal(vm.runInContext("endAlliance('player','a').success",ctx),true);
  assert.equal(vm.runInContext("areAllied('a','player')",ctx),false);
  vm.runInContext("startWorldWar('a','c')",ctx);
  assert.equal(vm.runInContext("offerAlliance('player','a').success",ctx),false);
});

test('LAN human war goals block alliances and clear when their war ends',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`window.LAN_MODE=true;window.LAN_PROFILES={a:{
    justifiedWarGoals:[['b',{}]],warGoalJustifications:[['b',{}]]
  }}`,ctx);
  assert.equal(vm.runInContext("validateAlliance('a','b').success",ctx),false);
  vm.runInContext("const war=startWorldWar('a','b').war;endWorldWar(war)",ctx);
  assert.equal(vm.runInContext("window.LAN_PROFILES.a.justifiedWarGoals.length",ctx),0);
  assert.equal(vm.runInContext("window.LAN_PROFILES.a.warGoalJustifications.length",ctx),0);
});

test('LAN war justifications progress while another player is active',()=>{
  const source=fs.readFileSync(path.join(__dirname,'..','src','modules','lan_game.js'),'utf8');
  const start=source.indexOf('  function advanceOtherPlayersWarGoals(){');
  const end=source.indexOf('  GameTime.onDay(advanceOtherPlayersWarGoals);',start);
  assert.ok(start>=0&&end>start);
  const ctx=vm.createContext({window:{LAN_PROFILES:{guest:{
    warGoalJustifications:[['target',{elapsedDays:0,totalDays:1,remainingDays:1,
      complete:false,regionIds:['target-state'],annexFully:false}]]
  }}}});
  vm.runInContext(`const me='host';${source.slice(start,end)} advanceOtherPlayersWarGoals();`,ctx);
  assert.equal(ctx.window.LAN_PROFILES.guest.warGoalJustifications[0][1].complete,true);
  assert.equal(ctx.window.LAN_PROFILES.guest.justifiedWarGoals[0][0],'target');
});

test('AI weighs proposer strength and stronger hostile neighbors when accepting',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    troopsByRegion.get('a').push({count:10});
    troopsByRegion.get('p').push({count:2});
    troopsByRegion.get('b').push({count:10});
  `,ctx);
  assert.equal(vm.runInContext("allianceAcceptanceChance('player','a')",ctx),0.24);
  vm.runInContext("troopsByRegion.get('b')[0].count=20",ctx);
  assert.equal(vm.runInContext("allianceAcceptanceChance('player','a')",ctx),0.54);
  vm.runInContext("troopsByRegion.get('p')[0].count=10",ctx);
  assert.ok(Math.abs(vm.runInContext("allianceAcceptanceChance('player','a')",ctx)-0.9)<1e-10);
  vm.runInContext("Math.random=()=>0.95",ctx);
  assert.equal(vm.runInContext("offerAlliance('player','a').success",ctx),false);
  assert.equal(vm.runInContext("areAllied('player','a')",ctx),false);
});

test('alliance strength counts transported troops and ignores allied threats',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    troopsByRegion.get('a').push({count:10});
    troopsByRegion.get('b').push({count:20});
    aircraft.push({ownerId:'player',cargo:[{count:5}]});
    ships.push({ownerId:'player',cargo:[{count:5}]});
    formAlliance('a','b');
  `,ctx);
  assert.equal(vm.runInContext("allianceStrength('player')",ctx),10);
  assert.equal(vm.runInContext("allianceAcceptanceChance('player','a')",ctx),0.6);
});

test('AI proposals show flags and wait for player acceptance or decline',()=>{
  const ctx=createDiplomacy();
  vm.runInContext("offerAlliance('c','player')",ctx);
  assert.equal(vm.runInContext("areAllied('c','player')",ctx),false);
  assert.equal(vm.runInContext("$('alliance-overlay').hidden",ctx),false);
  assert.equal(vm.runInContext("$('alliance-own-flag').src",ctx),'player.jpg');
  assert.equal(vm.runInContext("$('alliance-proposer-flag').src",ctx),'c.jpg');
  assert.equal(vm.runInContext("offerAlliance('b','player').success",ctx),false);
  vm.runInContext("$('alliance-decline').click()",ctx);
  assert.equal(vm.runInContext("areAllied('c','player')",ctx),false);
  assert.equal(vm.runInContext("$('alliance-overlay').hidden",ctx),true);
  vm.runInContext("offerAlliance('c','player'); $('alliance-accept').click()",ctx);
  assert.equal(vm.runInContext("areAllied('c','player')",ctx),true);
});

test('AI can select a distant player for its annual alliance proposal',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    const values=[0,0.99,0,0.99];
    Math.random=()=>values.shift();
    processWorldDiplomacy(new Date('2024-01-01T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext('pendingAllianceProposal',ctx),'c');
  assert.equal(vm.runInContext("areAllied('c','player')",ctx),false);
});

test('player acceptance revalidates proposals that became invalid',()=>{
  const ctx=createDiplomacy();
  vm.runInContext("offerAlliance('a','player'); startWorldWar('a','b'); respondToAlliance(true)",ctx);
  assert.equal(vm.runInContext("areAllied('a','player')",ctx),false);
  assert.equal(vm.runInContext('pendingAllianceProposal',ctx),null);
});

test('alliance panel shows flag pairs for the selected player or foreign nation and refreshes',()=>{
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const renderFunctions=events.slice(events.indexOf('function refreshManagementPanel('),
    events.indexOf('function createManagementCard('));
  const openFunction=events.slice(events.indexOf('function openManagementPanel('),
    events.indexOf('function renderManagementRecruitment('));
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.hidden=true;this.textContent='';}
      append(...children){this.children.push(...children);}
      appendChild(child){this.children.push(child);}
      replaceChildren(){this.children=[];}
    }
    const document={createElement:()=>new Element()};
    const managementPanel=new Element(),managementPanelTitle=new Element();
    const managementPanelContent=new Element(),managementPanelStatus=new Element();
    const me='player',owner={p:'player',a:'a',b:'b'},nationName=id=>id;
    const getNationFlagPath=id=>id+'.jpg';
    const alliances=new Map([['player',new Set(['a'])],['a',new Set(['player','b'])],['b',new Set(['a'])]]);
    let sel=null,activeManagementTab=null,managementFrontlineOptionsOpen=false;
    let managementMilitaryRenderKey=null,managementRecruitmentRenderKey=null,managementConstructionRenderKey=null;
    ${renderFunctions}
    ${openFunction}
    openManagementPanel('alliances');
  `,ctx);
  assert.equal(vm.runInContext('managementPanel.hidden',ctx),false);
  assert.equal(vm.runInContext('managementPanelTitle.textContent',ctx),'player alliances');
  assert.deepEqual(Array.from(vm.runInContext("managementPanelContent.children[0].children.map(n=>n.children[0].src)",ctx)),['player.jpg','a.jpg']);
  vm.runInContext('sel=null; refreshManagementPanel()',ctx);
  assert.equal(vm.runInContext('managementPanelTitle.textContent',ctx),'player alliances');
  vm.runInContext("sel='a'; refreshManagementPanel()",ctx);
  assert.equal(vm.runInContext('managementPanelTitle.textContent',ctx),'a alliances');
  assert.equal(vm.runInContext('managementPanelContent.children.length',ctx),2);
  vm.runInContext("alliances.get('a').clear(); refreshManagementPanel()",ctx);
  assert.equal(vm.runInContext('managementPanelContent.children.length',ctx),0);
  assert.equal(vm.runInContext('managementPanelStatus.textContent',ctx),'No defensive alliances.');
  vm.runInContext("closeManagementPanel(); openManagementPanel('military')",ctx);
  assert.equal(vm.runInContext('managementPanel.hidden',ctx),true);
});

test('defensive allies join AI wars, but the attacker allies do not',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    offerAlliance('player','a');
    offerAlliance('b','c');
    const result=startWorldWar('b','a');
  `,ctx);
  assert.equal(vm.runInContext('result.success',ctx),true);
  assert.equal(vm.runInContext("nationsAtWar('player','b')",ctx),true);
  assert.equal(vm.runInContext("nationsAtWar('c','a')",ctx),false);
  assert.equal(vm.runInContext("activeWars.get('b').war===result.war",ctx),true);
  assert.equal(vm.runInContext("calls.some(call=>call[0]==='attack'&&call[1]==='a'&&call[2]==='b')",ctx),true);
  vm.runInContext("endAlliance('player','a')",ctx);
  assert.equal(vm.runInContext("friendlyNations('player','a')",ctx),true);
  assert.equal(vm.runInContext("nationsAtWar('player','b')",ctx),true);
  assert.equal(vm.runInContext('endWorldWar(result.war)',ctx),true);
  assert.equal(vm.runInContext("nationsAtWar('player','b')",ctx),false);
  assert.equal(vm.runInContext('activeWars.size',ctx),0);
});

test('player attacks bring defending AI allies into the same war and peace ends it',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    offerAlliance('a','c');
    const result=startWorldWar('player','a',{regionIds:new Set(['a'])});
  `,ctx);
  assert.equal(vm.runInContext('result.success',ctx),true);
  assert.equal(vm.runInContext("activeWars.has('a')&&activeWars.has('c')",ctx),true);
  assert.equal(vm.runInContext("nationsAtWar('player','c')",ctx),true);
  assert.equal(vm.runInContext("activeWars.get('c').goal",ctx),null);
  vm.runInContext('endWorldWar(result.war)',ctx);
  assert.equal(vm.runInContext('activeWars.size',ctx),0);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
});

test('wars cannot be started against allies or pull an attacker’s ally into the opposing side',()=>{
  const ctx=createDiplomacy();
  vm.runInContext("offerAlliance('player','a'); offerAlliance('a','c')",ctx);
  assert.equal(vm.runInContext("startWorldWar('player','a').success",ctx),false);
  assert.equal(vm.runInContext("startWorldWar('player','c').success",ctx),false);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
});

test('AI justifies one neighbour for 90 days before declaring with a border-state goal',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    offerAlliance('player','a');
    const values=[0.9,0,0,0.9];
    Math.random=()=>values.shift();
    processWorldDiplomacy(new Date('2024-01-01T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
  assert.equal(vm.runInContext("aiWarJustifications.get('a').defender",ctx),'b');
  assert.equal(vm.runInContext("startAIWarJustification('a','c',true)",ctx),false);
  vm.runInContext("for(let i=0;i<89;i++)processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'))",ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
  vm.runInContext("processWorldDiplomacy(new Date('2024-02-02T00:00:00Z')); const war=[...worldWars][0]",ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),1);
  assert.equal(vm.runInContext('war.attacker',ctx),'a');
  assert.equal(vm.runInContext('war.defender',ctx),'b');
  assert.equal(vm.runInContext('war.goal.annexFully',ctx),false);
  assert.deepEqual(Array.from(vm.runInContext('war.goal.regionIds',ctx)),['b']);
  assert.equal(vm.runInContext('activeWars.size',ctx),0);
});

test('AI may begin a justification each month, including against the player',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    const values=[0.49,0,0.9];
    Math.random=()=>values.shift();
    processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'));
    processWorldDiplomacy(new Date('2024-02-01T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext("aiWarJustifications.get('a').defender",ctx),'player');
  assert.equal(vm.runInContext("aiWarJustifications.get('a').remainingDays",ctx),90);
});

test('monthly justification respects its chance and skips unavailable or allied nations',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    formAlliance('a','player');
    startAIWarJustification('a','b',true);
    Math.random=()=>0.5;
    processWorldDiplomacy(new Date('2024-02-01T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext('aiWarJustifications.size',ctx),1);
  vm.runInContext(`
    const values=[0,0,0];
    Math.random=()=>values.shift();
    processWorldDiplomacy(new Date('2024-03-01T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext("aiWarJustifications.get('a').defender",ctx),'b');
  assert.equal(vm.runInContext("aiWarJustifications.get('b').defender",ctx),'player');
});

test('AI justification is cancelled if war or loss of the border invalidates its target',()=>{
  const ctx=createDiplomacy();
  vm.runInContext("startAIWarJustification('a','b',true)",ctx);
  assert.equal(vm.runInContext("offerAlliance('a','b').success",ctx),false);
  vm.runInContext("neighborsByRegion.get('a').delete('b'); processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'))",ctx);
  assert.equal(vm.runInContext('aiWarJustifications.size',ctx),0);
  vm.runInContext("neighborsByRegion.get('a').add('b'); startAIWarJustification('a','b',true); startWorldWar('player','a'); processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'))",ctx);
  assert.equal(vm.runInContext('aiWarJustifications.size',ctx),0);
  vm.runInContext("startAIWarJustification('b','c',true); resetDiplomacy()",ctx);
  assert.equal(vm.runInContext('aiWarJustifications.size',ctx),0);
});

test('AI annexation goal is chosen at justification and claims every neighbouring state',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    owner.b2='b';owner.b3='b';regionIdsByOwner.get('b').add('b2');regionIdsByOwner.get('b').add('b3');
    neighborsByRegion.get('a').add('b2');
    startAIWarJustification('a','b',true);
    for(let i=0;i<90;i++)processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'));
    const war=[...worldWars][0];
  `,ctx);
  assert.equal(vm.runInContext('war.goal.annexFully',ctx),true);
  assert.deepEqual(Array.from(vm.runInContext('war.goal.regionIds',ctx)),['b','b2']);
});

test('AI enforces border or annexation demands at surrender threshold without taking third-party land',()=>{
  for(const annex of [false,true]){
    const ctx=createDiplomacy();
    vm.runInContext(`
      owner.extra='b'; owner.third='c';
      regionIdsByOwner.get('b').add('extra');regionIdsByOwner.get('c').add('third');
      const goal={annexFully:${annex},regionIds:new Set(['b','third'])};
      const war=startWorldWar('a','b',goal).war;
      surrenderProgress=79;
      processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'));
    `,ctx);
    assert.equal(vm.runInContext('worldWars.has(war)',ctx),true);
    vm.runInContext("surrenderProgress=80; processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'))",ctx);
    assert.equal(vm.runInContext('worldWars.size',ctx),0);
    assert.equal(vm.runInContext('owner.b',ctx),'a');
    assert.equal(vm.runInContext('owner.extra',ctx),annex?'a':'b');
    assert.equal(vm.runInContext('owner.third',ctx),'c');
    assert.equal(vm.runInContext("calls.some(call=>call[0]==='population')",ctx),true);
  }
});

test('after a year AI white-peaces only when its side is not losing territory',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    owner.a2='a';regionIdsByOwner.get('a').add('a2');
    owner.p2='player';regionIdsByOwner.get('player').add('p2');
    const war=startWorldWar('a','player',{annexFully:true,regionIds:new Set(['p'])}).war;
    setRegionOwner('a2','player');
    war.days=364;
    processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext('worldWars.has(war)',ctx),true);
  vm.runInContext("setRegionOwner('p','a'); processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'))",ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
  assert.equal(vm.runInContext('owner.a2',ctx),'player');
  assert.equal(vm.runInContext('owner.p',ctx),'a');
});

test('defending AI makes white peace at one year when it is not losing, without enforcing demands',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    const war=startWorldWar('player','a',{annexFully:true,regionIds:new Set(['a'])}).war;
    war.days=363;
    processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'));
  `,ctx);
  assert.equal(vm.runInContext('worldWars.has(war)',ctx),true);
  vm.runInContext("processWorldDiplomacy(new Date('2024-02-02T00:00:00Z'))",ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
  assert.equal(vm.runInContext('owner.a',ctx),'a');
});

test('AI checks surrender after that day’s combat',()=>{
  const ctx=createDiplomacy();
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const registrations=events.slice(events.indexOf('GameTime.onDay(processTroopMovements);'),events.indexOf('setInterval(()=>{'));
  vm.runInContext(`
    const processTroopMovements=()=>{surrenderProgress=80};
    const processSupportAI=()=>{},processSupportUnits=()=>{},processEntrenchment=()=>{},processWarGoalJustifications=()=>{},processRandomEvents=()=>{};
    ${registrations}
    const war=startWorldWar('a','b',{annexFully:true,regionIds:new Set(['b'])}).war;
    GameTime.listeners.forEach(fn=>fn(new Date('2024-02-02T00:00:00Z')));
  `,ctx);
  assert.equal(vm.runInContext('worldWars.has(war)',ctx),false);
  assert.equal(vm.runInContext('owner.b',ctx),'a');
});

test('surrender weights cities and core states equally and counts only the specified captors',()=>{
  const troops=fs.readFileSync(path.join(__dirname,'..','src','modules','joukot.js'),'utf8');
  const progress=troops.slice(troops.indexOf('function calculateSurrenderProgress('),troops.indexOf('function getNationCasualties('));
  const ctx=vm.createContext({});
  vm.runInContext(`
    const me='player',owner={capital:'a',first:'ally',second:'player',rural:'b',third:'other'};
    let cities=[{regionId:'capital',capital:true},{regionId:'first'},{regionId:'second'}];
    const getNationCities=()=>cities;
    const regionsByCoreNation=new Map([['b',['capital','first','second','rural','third']]]);
    ${progress}
  `,ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('b',new Set(['a','ally']))",ctx),58);
  assert.equal(vm.runInContext("calculateSurrenderProgress('b')",ctx),23);
  vm.runInContext("owner.rural='player'; owner.third='player'",ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('b',new Set(['a','ally','player']))",ctx),100);
});

test('surrender handles nations without cities, without cores, or with only a capital',()=>{
  const troops=fs.readFileSync(path.join(__dirname,'..','src','modules','joukot.js'),'utf8');
  const progress=troops.slice(troops.indexOf('function calculateSurrenderProgress('),troops.indexOf('function getNationCasualties('));
  const ctx=vm.createContext({});
  vm.runInContext(`
    const me='player',owner={capital:'player',other:'nation'};
    let cities=[{regionId:'capital',capital:true}];
    const getNationCities=()=>cities;
    const regionsByCoreNation=new Map([['nation',['capital','other']]]);
    ${progress}
  `,ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('nation')",ctx),75);
  vm.runInContext('cities=[]',ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('nation')",ctx),50);
  vm.runInContext("cities=[{regionId:'capital',capital:true}]; regionsByCoreNation.set('nation',[])",ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('nation')",ctx),100);
  vm.runInContext('cities=[]',ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('nation')",ctx),0);
});

test('surrender progress reaches the peace thresholds at the intended core-state counts',()=>{
  const troops=fs.readFileSync(path.join(__dirname,'..','src','modules','joukot.js'),'utf8');
  const progress=troops.slice(troops.indexOf('function calculateSurrenderProgress('),troops.indexOf('function getNationCasualties('));
  const ctx=vm.createContext({});
  vm.runInContext(`
    const me='player',owner={};
    const cores=Array.from({length:50},(_,i)=>'r'+i);
    cores.forEach((id,i)=>owner[id]=i<29?'player':'nation');
    const cities=[{regionId:'r0',capital:true},{regionId:'r1'}];
    const getNationCities=()=>cities;
    const regionsByCoreNation=new Map([['nation',cores]]);
    ${progress}
  `,ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('nation')",ctx),79);
  vm.runInContext("owner.r29='player'",ctx);
  assert.equal(vm.runInContext("calculateSurrenderProgress('nation')",ctx),80);
});

test('each enemy flag opens its own peace options and uses the correct war sides',()=>{
  const events=fs.readFileSync(path.join(__dirname,'..','src','modules','tapahtumat.js'),'utf8');
  const widget=events.slice(events.indexOf('let activeWarWidgetNation=null;'),events.indexOf('function postControlState()'));
  const ctx=vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor(){this.children=[];this.dataset={};this.attributes={};this.hidden=true;this.listeners={};}
      append(...children){children.forEach(child=>this.appendChild(child));}
      appendChild(child){child.parent=this;this.children.push(child);}
      remove(){this.parent.children=this.parent.children.filter(child=>child!==this);}
      setAttribute(key,value){this.attributes[key]=value;}
      getAttribute(key){return key==='src'?this.src:this.attributes[key];}
      addEventListener(type,fn){this.listeners[type]=fn;}
      closest(){return this;}
      contains(button){return this.children.some(row=>row.children.includes(button));}
      click(){this.listeners.click({target:this});}
    }
    const document={createElement:()=>new Element()};
    const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
    const warWidget=new Element(),warEnemyFlags=new Element(),peaceOptions=new Element();
    const peaceClose=new Element(),whitePeace=new Element(),forceDemands=new Element(),surrenderButton=new Element();
    const me='player',sel='p',nationName=id=>id,getNationFlagPath=id=>id+'.jpg';
    const warA={attackers:new Set(['player']),defenders:new Set(['a']),goal:null};
    const warB={attackers:new Set(['b']),defenders:new Set(['player','ally']),goal:null};
    const activeWars=new Map([['a',{war:warA}],['b',{war:warB}]]);
    const calculateSurrenderProgress=(id,captors)=>id==='a'&&captors.has('player')?40:
      id==='b'&&captors.has('player')&&captors.has('ally')?85:
      id==='player'&&captors.has('b')?60:10;
    const getNationCasualties=()=>0,getWarGoal=()=>null,showBattleMessage=()=>{};
    const ended=[],endWorldWar=war=>{ended.push(war);for(const [id,entry] of activeWars)if(entry.war===war)activeWars.delete(id);return true;};
    const transfers=[],transferWarGoalRegions=(winner,enemy)=>{transfers.push([winner,enemy]);return [];};
    const render=()=>updateWarWidget();
    ${widget}
    updateWarWidget();
  `,ctx);
  assert.equal(vm.runInContext('warEnemyFlags.children.length',ctx),2);
  assert.match(vm.runInContext("warFlagEntries.get('a').button.title",ctx),/40%/);
  assert.match(vm.runInContext("warFlagEntries.get('b').button.title",ctx),/85%/);
  vm.runInContext("warEnemyFlags.listeners.click({target:warFlagEntries.get('b').button})",ctx);
  assert.equal(vm.runInContext('activeWarWidgetNation',ctx),'b');
  assert.equal(vm.runInContext("$('peace-enemy-name').textContent",ctx),'b');
  assert.equal(vm.runInContext("$('peace-own-progress').value",ctx),60);
  assert.equal(vm.runInContext('forceDemands.disabled',ctx),false);
  assert.equal(vm.runInContext('surrenderButton.disabled',ctx),false);
  vm.runInContext('updateWarWidget(); forceDemands.click()',ctx);
  assert.equal(vm.runInContext('ended[0]===warB',ctx),true);
  assert.equal(vm.runInContext('activeWars.has("a")',ctx),true);
  assert.equal(vm.runInContext('warEnemyFlags.children.length',ctx),1);
  assert.deepEqual(Array.from(vm.runInContext('transfers[0]',ctx)),['player','b']);
  vm.runInContext("warEnemyFlags.listeners.click({target:warFlagEntries.get('a').button}); whitePeace.click()",ctx);
  assert.equal(vm.runInContext('warWidget.hidden',ctx),true);
});
