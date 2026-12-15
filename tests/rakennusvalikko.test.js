const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'modules', 'tapahtumat.js'),
  'utf8'
).replace(/\r\n/g, '\n');
const renderStart = source.indexOf('function renderManagementConstruction(){');
const renderEnd = source.indexOf('\nfunction renderManagementMilitary(){', renderStart);
const economyStart = source.indexOf('function postEconomyState(){');
const economyEnd = source.indexOf('\nfunction exactMoney(', economyStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart);
assert.ok(economyStart >= 0 && economyEnd > economyStart);

function createPanel() {
  const context = vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor() { this.children=[]; this.dataset={}; this.textContent=''; }
      append(...children) { this.children.push(...children); }
      appendChild(child) { this.children.push(child); }
      replaceChildren(...children) { this.children=children; }
      setAttribute() {}
      querySelectorAll() { return []; }
    }
    const createdElements=[];
    const document={
      activeElement:null,
      createElement:()=>{const element=new Element();createdElements.push(element);return element;}
    };
    const managementPanel={hidden:false};
    const managementPanelTitle=new Element();
    const managementPanelStatus=new Element();
    const managementPanelContent=new Element();
    let activeManagementTab='construction';
    let managementConstructionRenderKey=null;
    let currentConstruction={
      canBuild:true,
      treasury:455950,
      stateOptions:[{
        id:'port',name:'Port',cost:500000,days:25,monthlyIncome:5000,
        effect:'Enables fast troop movement.',level:0,queued:0,maxLevel:10,disabled:false
      }],
      cities:[{
        id:'capital',name:'Capital',population:100,treasury:0,coastal:false,capital:true,selected:true,
        buildings:{bank:1},
        options:[]
      }]
    };
    let lastBuildButton;
    const sel='region1';
    const window={ECONOMY:{formatMoney:value=>String(value)}};
    const CONSTRUCTION_ICONS={port:'port.svg'};
    const getConstructionData=()=>currentConstruction;
    const constructionOptionDetails=()=> 'Level 0/10';
    const createManagementCard=(icon,title,details,label,disabled,data)=>{
      const card=new Element();
      lastBuildButton=new Element();
      lastBuildButton.disabled=disabled;
      lastBuildButton.dataset=data;
      card.appendChild(lastBuildButton);
      return card;
    };
    function postTimeState() {}
    function postLawsState() {}
    function updateConstructionInterface() {}
    ${source.slice(renderStart, renderEnd)}
    ${source.slice(economyStart, economyEnd)}
  `, context);
  return context;
}

test('construction affordability refreshes without showing bank controls in the building panel', () => {
  const context = createPanel();
  vm.runInContext('renderManagementConstruction()', context);
  assert.equal(vm.runInContext('lastBuildButton.disabled', context), true);
  assert.equal(vm.runInContext(
    "createdElements.some(element=>element.dataset.action==='management-borrow-loan'&&!element.disabled)",
    context
  ), false);

  vm.runInContext('currentConstruction.treasury=655050; postEconomyState()', context);

  assert.equal(vm.runInContext('lastBuildButton.disabled', context), false);
  assert.equal(vm.runInContext('managementPanel.hidden', context), false);
  assert.match(vm.runInContext('managementPanelStatus.textContent', context), /655050/);
});
