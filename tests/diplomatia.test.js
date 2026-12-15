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
    const calls=[],window={AI_MILITARY:{aiFrontlines:new Map(),
      onAttack:(nation,enemy)=>{calls.push(['attack',nation,enemy]);window.AI_MILITARY.aiFrontlines.set(nation,enemy);},
      endWar:(nation,enemy)=>{calls.push(['end',nation,enemy]);window.AI_MILITARY.aiFrontlines.delete(nation);window.AI_MILITARY.aiFrontlines.delete(enemy);}
    }};
    const GameTime={onDay:fn=>{GameTime.update=fn;}};
    const nationName=id=>id,showBattleMessage=()=>{},render=()=>{};
    ${source}
  `,ctx);
  return ctx;
}

test('alliances require peaceful neighbours and no player war goal',()=>{
  const ctx=createDiplomacy();
  assert.equal(vm.runInContext("offerAlliance('player','c').success",ctx),false);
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

test('AI declares wars on other AI nations and settles AI-only wars after four years',()=>{
  const ctx=createDiplomacy();
  vm.runInContext(`
    offerAlliance('player','a');
    const values=[0.9,0,0];
    Math.random=()=>values.shift();
    processWorldDiplomacy(new Date('2024-01-01T00:00:00Z'));
    const war=[...worldWars][0];
  `,ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),1);
  assert.equal(vm.runInContext('war.attacker',ctx),'a');
  assert.equal(vm.runInContext('war.defender',ctx),'b');
  assert.equal(vm.runInContext('activeWars.size',ctx),0);
  vm.runInContext("war.days=1459; processWorldDiplomacy(new Date('2024-01-02T00:00:00Z'))",ctx);
  assert.equal(vm.runInContext('worldWars.size',ctx),0);
});
