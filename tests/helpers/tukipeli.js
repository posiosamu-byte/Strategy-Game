const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','..','src','modules','tukijarjestelma.js'),'utf8');
const navalDefinitions=vm.runInNewContext(
  `${fs.readFileSync(path.join(__dirname,'..','..','src','troops','laivasto.js'),'utf8')}\nNAVAL_ASSETS`,
  {window:{}}
);
const airDefinitions=vm.runInNewContext(
  `${fs.readFileSync(path.join(__dirname,'..','..','src','troops','ilmavoimat.js'),'utf8')}\nAIR_UNITS`,
  {window:{}}
);

function createGame(){
  const ctx=vm.createContext({console,navalDefinitions,airDefinitions,getEventModifier:()=>1});
  vm.runInContext(`
    const me='player',owner={a:'player',b:'enemy'};
    const R={a:{name:'A',lp:[0,0]},b:{name:'B',lp:[30,0]}};
    const city={id:'home',regionId:'a',city:'Home',x:0,y:0,capital:true};
    const enemyCity={id:'enemy-base',regionId:'b',city:'Enemy',x:30,y:0,capital:true};
    const CITIES=[city,enemyCity],cityById=new Map(CITIES.map(city=>[city.id,city]));
    const cityBuildings=new Map([['home',{airport:1,port:1}],['enemy-base',{airport:0,port:0}]]);
    const regionBuildings=new Map([['a',{port:0}],['b',{port:0}]]);
    const regionIdsByOwner=new Map([['player',new Set(['a'])],['enemy',new Set(['b'])]]);
    const AIR_UNITS={
      Stealth_Fighter:airDefinitions.Stealth_Fighter,
      Fighter:{name:'Fighter',AirAttack:100,attack:30,AirDefence:100,AirMaxHealth:500,money:800,speed:10,range:100,manpower:10},
      GroundAttack:{name:'Ground attack',attack:100,AirDefence:50,AirMaxHealth:400,speed:10,range:100,manpower:10},
      Transport:{...airDefinitions.Transport,AirDefence:20,AirMaxHealth:300,speed:10,range:100,manpower:10}
    };
    const NAVAL_ASSETS={...navalDefinitions,ship:{name:'Ship',attack:50,defence:20,maxHealth:200,speed:5,range:100,manpower:20}};
    const GROUND_UNITS={infantry:{name:'Infantry',manpower:100,maxHealth:100},
      aa:{name:'Anti-air',manpower:100,maxHealth:100,airAttack:100,airRange:120},
      paratrooper:{name:'Paratrooper',manpower:100,maxHealth:100}};
    const troop={id:10,type:'infantry',count:3,health:300,maxHealth:300};
    const enemyTroop={id:11,type:'infantry',count:1,health:100,maxHealth:100};
    const troopsByRegion=new Map([['a',[troop]],['b',[enemyTroop]]]);
    const troopMovements=new Map(),frontlineAssignments=new Map(),selectedTroopIds=new Set();
    const selectedAircraftIds=new Set(),selectedShipIds=new Set();
    const plane=(id,ownerId,baseCityId,type,x)=>({id,ownerId,baseCityId,type,x,y:0,homeRegionId:ownerId==='player'?'a':'b',
      health:AIR_UNITS[type].AirMaxHealth,target:null,attack:null,returnCityId:null,grounded:false,cargo:[]});
    const attacker=plane(1,'player','home','Fighter',0);
    const defender=plane(2,'enemy','enemy-base','Fighter',30);
    const aircraft=[attacker,defender],ships=[];
    const activeWars=new Map([['enemy',{}]]),warCasualties=new Map([['player',0],['enemy',0]]);
    const isAtWarWith=id=>activeWars.has(id);
    const nationsAtWar=(first,second)=>first!==second
      &&((first===me&&isAtWarWith(second))||(second===me&&isAtWarWith(first)));
    const getWarringAINations=()=>activeWars.keys();
    const findTroopRegion=id=>{for(const [regionId,troops] of troopsByRegion){const troop=troops.find(item=>item.id===id);if(troop)return {regionId,troops,troop};}return null;};
    const getTroopCount=troop=>troop.count,getTroopHealth=troop=>troop.health,getTroopMaxHealth=troop=>troop.maxHealth;
    const getStackManpower=troops=>troops.reduce((sum,troop)=>sum+troop.health,0);
    const getStackCombatPower=(troops,stat)=>troops.reduce((sum,troop)=>sum+(GROUND_UNITS[troop.type][stat]||0)*troop.health/100,0);
    const applyStackDamage=(troops,damage)=>{troops[0].health=Math.max(0,troops[0].health-damage);if(!troops[0].health)troops[0].count=0;};
    const removeDestroyedTroops=troops=>{for(let i=troops.length-1;i>=0;i--)if(!troops[i].health)troops.splice(i,1);};
    let nextTroopId=100,rendered=0;
    const createTroop=(type,count=1)=>({id:nextTroopId++,type,count,health:100*count,maxHealth:100*count});
    const render=()=>{rendered++;},showBattleMessage=()=>{};
    const MAPW=1000,MAPH=1000,svgNamespace='svg';
    const window={NAVAL_NAVIGATION:{findWaterRoute:(start,end)=>[end]}};
    const constructionPositions=new Map(),constructionPurchases=new Map(),constructionIncome=new Map(),constructionQueue=[],troopRecruitmentQueue=[];
    const constructionMarkerKey=(region,building,city)=>JSON.stringify([region,building,city]);
    const recruitmentFacilityAvailable=(region,kind,base)=>cityById.has(base)&&owner[region]===(region==='a'?'player':'enemy')
      &&cityBuildings.get(base)[kind==='aircraft'?'airport':'port']>0;
    const getConstructionProjects=()=>[],syncConstructionMarker=()=>{},ensureEnemyDefenders=id=>troopsByRegion.get(id);
    const CONSTRUCTION_TYPES={airport:{cost:600,days:30}},treasury={balance:2000,total(){return this.balance;},
      spend(id,cost){if(this.balance<cost)return false;this.balance-=cost;return true;}};
    let purchaseMultiplier=1;
    const getPurchaseCost=cost=>cost*purchaseMultiplier;
    let nextConstructionId=1;
    const startTroopRecruitment=(regionId,unitId,cost,category,baseId)=>{
      troopRecruitmentQueue.push({regionId,nationId:owner[regionId],unitId,cost,category,baseId});return true;
    };
    class DOMPoint {constructor(x,y){this.x=x;this.y=y;}}
    const regions=new Map(),$=()=>({appendChild:()=>{}}),document={createElementNS:()=>({classList:{add:()=>{}},setAttribute:()=>{},remove:()=>{}})};
    const setTimeout=()=>{};
    ${source}
  `,ctx);
  return ctx;
}

module.exports={createGame,navalDefinitions,airDefinitions};
