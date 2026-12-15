const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'tilastot.js'), 'utf8');

function createRankings() {
  const ctx = vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor() {
        this.hidden=true; this.listeners={}; this.children=[]; this.dataset={};
        this.attributes={}; this.classList={add:name=>{this.className=name;}};
      }
      addEventListener(type,fn){this.listeners[type]=fn;}
      appendChild(child){this.children.push(child);}
      replaceChildren(fragment){this.children=fragment.children;}
      focus(){document.activeElement=this;}
      setAttribute(name,value){this.attributes[name]=value;}
      querySelectorAll(){return this.children;}
      contains(element){return this.children.includes(element);}
      closest(){return this;}
      click(){this.listeners.click({target:this});}
    }
    const elements=Object.fromEntries(['rankings-overlay','rankings-open','rankings-close',
      'rankings-categories','rankings-body'].map(id=>[id,new Element()]));
    const $=id=>elements[id];
    const document={
      createElement:()=>new Element(),
      createDocumentFragment:()=>new Element(),
      addEventListener:(type,fn)=>{document[type]=fn;}
    };
    const callbacks=[],frames=[];
    const GameTime={onDay:fn=>callbacks.push(fn)};
    const requestAnimationFrame=fn=>frames.push(fn);
    const me='a',nationIds=['a','b'];
    const N={a:{population:100},b:{population:200}};
    const nationName=id=>({a:'Alpha',b:'Beta'})[id];
    const income={a:{income:700,netIncome:-200},b:{income:300,netIncome:300}};
    const calculateMonthlyEconomy=id=>income[id];
    const regionIdsByOwner=new Map([['a',new Set(['r1'])],['b',new Set(['r2'])]]);
    const regionBuildings=new Map([['r1',{factory:2}],['r2',{farm:1}]]);
    const citiesByRegion=new Map([['r1',[{id:'c1'}]],['r2',[{id:'c2'}]]]);
    const cityBuildings=new Map([['c1',{bank:2}],['c2',{port:3}]]);
    const troopsByRegion=new Map([['r1',[{count:3}]],['r2',[{count:2}]]]);
    const aircraft=[{ownerId:'a',cargo:[{count:2}]}];
    const ships=[{ownerId:'b',cargo:[{count:4}]}];
    const getTroopCount=troop=>troop.count;
    for(const category of ['population','income','buildings','gdp','troops','aircraft','ships']){
      const button=new Element();button.dataset.ranking=category;
      elements['rankings-categories'].children.push(button);
    }
    ${source}
    function choose(metric){
      const button=elements['rankings-categories'].children.find(item=>item.dataset.ranking===metric);
      rankingsCategories.listeners.click({target:button});
    }
    function names(){return rankingsBody.children.map(row=>row.children[1].textContent);}
  `, ctx);
  return ctx;
}

test('rankings use current ownership, completed levels, net income, gross GDP and transported troops', () => {
  const ctx = createRankings();
  const rows = JSON.parse(vm.runInContext('JSON.stringify(collectCountryRankings())', ctx));
  assert.deepEqual(rows, [
    {id:'a',name:'Alpha',population:100,income:-200,gdp:8400,buildings:4,troops:5,aircraft:1,ships:0},
    {id:'b',name:'Beta',population:200,income:300,gdp:3600,buildings:4,troops:6,aircraft:0,ships:1}
  ]);
  vm.runInContext("regionIdsByOwner.get('a').delete('r1'); regionIdsByOwner.get('b').add('r1')", ctx);
  const changed = JSON.parse(vm.runInContext('JSON.stringify(collectCountryRankings())', ctx));
  assert.equal(changed[0].buildings, 0);
  assert.equal(changed[0].troops, 2);
  assert.equal(changed[0].aircraft, 1);
  assert.equal(changed[0].ships, 0);
  assert.equal(changed[1].buildings, 8);
  assert.equal(changed[1].troops, 9);
  assert.equal(changed[1].aircraft, 0);
  assert.equal(changed[1].ships, 1);
});

test('ranking categories sort and refresh while open, and Escape closes the screen', () => {
  const ctx = createRankings();
  vm.runInContext("rankingsOpen.click()", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Beta','Alpha']);
  vm.runInContext("choose('gdp')", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Alpha','Beta']);
  vm.runInContext("choose('income')", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Beta','Alpha']);
  vm.runInContext("choose('buildings')", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Alpha','Beta']);
  vm.runInContext("choose('troops')", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Beta','Alpha']);
  vm.runInContext("choose('aircraft')", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Alpha','Beta']);
  vm.runInContext("choose('ships')", ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Beta','Alpha']);
  vm.runInContext("choose('troops')", ctx);
  vm.runInContext('troopsByRegion.get("r1")[0].count=10; callbacks[0](); callbacks[0](); frames.shift()()', ctx);
  assert.deepEqual(Array.from(vm.runInContext('names()', ctx)), ['Alpha','Beta']);
  assert.equal(vm.runInContext('frames.length', ctx), 0);
  vm.runInContext('document.keydown({key:"Escape",preventDefault(){}})', ctx);
  assert.equal(vm.runInContext('rankingsOverlay.hidden', ctx), true);
  assert.equal(vm.runInContext('document.activeElement === rankingsOpen', ctx), true);
  vm.runInContext('callbacks[0]()', ctx);
  assert.equal(vm.runInContext('frames.length', ctx), 0);
});
