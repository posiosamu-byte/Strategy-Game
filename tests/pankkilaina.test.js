const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const core = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'ydin.js'), 'utf8');
const economy = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'talous.js'), 'utf8');
const bankStart = economy.indexOf('function getBankLoanData(');
const bankEnd = economy.indexOf('\nfunction getConstructionOption(', bankStart);
assert.ok(bankStart >= 0 && bankEnd > bankStart);

function createBank() {
  const context = vm.createContext({});
  vm.runInContext(`
    const LOAN_LIMIT_PER_BANK_LEVEL=500000;
    const LOAN_MONTHLY_INTEREST_RATE=0.01;
    const cities=[
      {id:'capital',regionId:'r1',capital:true,country:'Nation'},
      {id:'foreign-capital',regionId:'r2',capital:true,country:'Other'}
    ];
    const cityById=new Map(cities.map(city=>[city.id,city]));
    const cityBuildings=new Map([
      ['capital',{bank:1}],
      ['foreign-capital',{bank:1}]
    ]);
    const owner={r1:'de',r2:'fr'};
    const loanBalances=new Map([['de',0],['fr',0]]);
    const loanInterestBalances=new Map([['de',0],['fr',0]]);
    const resolveCityNationId=country=>country==='Nation'?'de':'fr';
    let cash=0;
    const treasury={
      total:()=>cash,
      credit:credits=>credits.forEach((amount)=>{cash+=amount;}),
      spend:(_,amount)=>{if(cash<amount)return false;cash-=amount;return true;}
    };
    const window={ECONOMY:{formatMoney:String}};
    ${economy.slice(bankStart, bankEnd)}
  `, context);
  return context;
}

test('capital bank loans are capped, accrue monthly interest, and can be repaid manually', () => {
  const context = createBank();
  assert.equal(vm.runInContext("getBankLoanData('de','capital').limit", context), 500000);
  assert.equal(vm.runInContext("getBankLoanData('de','foreign-capital').enabled", context), false);
  vm.runInContext("takeBankLoan('de','capital',300000)", context);
  assert.equal(vm.runInContext('cash', context), 300000);
  assert.equal(vm.runInContext("loanBalances.get('de')", context), 300000);
  assert.equal(vm.runInContext("takeBankLoan('de','capital',200001).success", context), false);
  assert.equal(vm.runInContext('cash', context), 300000);

  vm.runInContext('accrueBankLoanInterest()', context);
  assert.equal(vm.runInContext("loanBalances.get('de')", context), 303000);
  assert.equal(vm.runInContext("loanInterestBalances.get('de')", context), 3000);
  vm.runInContext("repayBankLoan('de','capital',1000)", context);
  assert.equal(vm.runInContext("loanBalances.get('de')", context), 302000);
  assert.equal(vm.runInContext("loanInterestBalances.get('de')", context), 2000);
  vm.runInContext("repayBankLoan('de','capital',99000)", context);
  assert.equal(vm.runInContext('cash', context), 200000);
  assert.equal(vm.runInContext("loanBalances.get('de')", context), 203000);
  assert.equal(vm.runInContext("loanInterestBalances.get('de')", context), 0);
});

test('loan repayment is blocked when cash is negative', () => {
  const context = createBank();
  vm.runInContext("takeBankLoan('de','capital',100000); cash=-1", context);
  const result = vm.runInContext("repayBankLoan('de','capital',1)", context);
  assert.equal(result.success, false);
  assert.equal(vm.runInContext("loanBalances.get('de')", context), 100000);
});

test('new game capital banks start at level one', () => {
  const start = core.indexOf('const cityBuildings=new Map(');
  const end = core.indexOf('\nconst loanBalances=', start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({});
  vm.runInContext(`
    const CITIES=[
      {id:'capital',capital:true},
      {id:'other-city',capital:false}
    ];
    ${core.slice(start, end)}
  `, context);
  assert.equal(vm.runInContext("cityBuildings.get('capital').bank", context), 1);
  assert.equal(vm.runInContext("cityBuildings.get('other-city').bank", context), 0);
});

test('resetting a campaign restores capital banks', () => {
  const start = economy.indexOf('function resetConstruction(){');
  const end = economy.indexOf('\ninitializeTroopGarrisons();', start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({});
  vm.runInContext(`
    const regionBuildings=new Map([['region',{factory:2}]]);
    const cityBuildings=new Map([
      ['capital',{bank:4,commercial:2}],
      ['other-city',{bank:3,commercial:1}]
    ]);
    const cityById=new Map([
      ['capital',{capital:true}],
      ['other-city',{capital:false}]
    ]);
    const constructionQueue=[],troopRecruitmentQueue=[];
    let nextConstructionId=5;
    const cancelConstructionPlacement=()=>{};
    const constructionPositions=new Map([['position',{}]]);
    const constructionPurchases=new Map([['purchase',[]]]);
    const constructionIncome=new Map([['income',1]]);
    const constructionMarkers=new Map();
    const closeConstructionInterface=()=>{};
    ${economy.slice(start, end)}
    resetConstruction();
  `, context);
  assert.equal(vm.runInContext("cityBuildings.get('capital').bank", context), 1);
  assert.equal(vm.runInContext("cityBuildings.get('other-city').bank", context), 0);
});
