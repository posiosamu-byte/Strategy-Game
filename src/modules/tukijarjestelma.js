// Ilma- ja meriyksiköiden liikkeet, tukikohdat ja taistelukäskyt.
let supportOrdersActive=false;
let supportWaterGrid=null;
// Raster of the map (1 = land, 0 = water), built once on first use. Ship pathfinding asks "is this
// point water?" hundreds of thousands of times per search; answering from an array is O(1), while
// DOMPoint + SVGPathElement.isPointInFill against the live SVG made one failed search freeze the game.
let supportWaterMask=null,supportWaterMaskFailed=false;
// Ship routes that were searched and found impossible. The map's water never changes, so a failed
// search can never succeed later and must not be repeated (the AI used to retry it every few days).
const supportRouteFailures=new Set();
const supportBuildingDamage=new Map();
const supportCoastalAvailability=new Map();
const supportMissiles=[];
const SUPPORT_MISSILE_SPEED=40;
const SUPPORT_MISSILE_RELOAD_DAYS=5;
const SUPPORT_MISSILE_DAMAGE_MULTIPLIER=2;
const AIR_COVER_RANGE=150;          // enemy fighters this close to a bombing target contest the air
const AIR_COVER_PENALTY_PER_FIGHTER=0.15;
const AIR_COVER_MIN_MULTIPLIER=0.5;
const AIR_FUEL_RESERVE_DAYS=2;      // aircraft head home when fuel only covers the trip back plus this margin
const AIRFIELD_STRIKE_DAMAGE=0.25;  // share of max health grounded aircraft lose per airport level destroyed
const AIRFIELD_REPAIR_GROUNDED=0.04;
const AIRFIELD_REPAIR_AT_BASE=0.02;
const AI_AIR_ROSTER=['Fighter','Bomber','Fighter','GroundAttack','Stealth_Fighter'];
const SHIP_RELOAD_DAYS=3;
const BOMBARD_EFFICIENCY=0.5;       // shore bombardment: damage per volley = attack x reload x this
const SUB_REVEAL_DAYS=3;            // a submarine stays visible this long after it fires
const AIR_SUB_DETECTION=60;         // airborne aircraft spot stealth ships this close
const PORT_DEFENCE_RANGE=90;
const PORT_DEFENCE_POWER=500;       // per port level
const SHIP_REPAIR_DOCKED=0.03;
const SHIP_REPAIR_AT_PORT=0.01;
const AI_NAVAL_ROSTER=['Frigate','Destroyer','Submarine','Cruiser','Destroyer'];
const portCooldowns=new Map();

function shipReload(ship){
  return NAVAL_ASSETS[ship.type].reload||SHIP_RELOAD_DAYS;
}

// A stealth ship is only visible to enemies that have a detector (or aircraft) close by, or just after it fires.
function isShipDetected(target,byNation){
  const definition=NAVAL_ASSETS[target.type];
  if(!definition.stealth||target.revealed>0)return true;
  const friendly=id=>id===byNation||friendlyNations(byNation,id);
  if(friendly(target.ownerId))return true;
  const near=(unit,range)=>Math.hypot(unit.x-target.x,unit.y-target.y)<=range;
  return ships.some(ship=>friendly(ship.ownerId)&&!ship.dockedPortId
      &&NAVAL_ASSETS[ship.type].detect&&near(ship,NAVAL_ASSETS[ship.type].detect))
    ||aircraft.some(plane=>friendly(plane.ownerId)&&!plane.grounded&&near(plane,AIR_SUB_DETECTION));
}

function isShipVisibleTo(ship,viewerId){
  return isShipDetected(ship,viewerId);
}

function nearestHostileShip(nationId,position,range){
  let best=null,bestDistance=Infinity;
  ships.forEach(ship=>{
    if(ship.dockedPortId||!supportEnemies(nationId,ship.ownerId))return;
    const distance=Math.hypot(ship.x-position.x,ship.y-position.y);
    if(distance>range||distance>=bestDistance||!isShipDetected(ship,nationId))return;
    best=ship;bestDistance=distance;
  });
  return best;
}

// Closest hostile ship to any coastal point of a region, within gun range.
function coastalShipTarget(regionId,nationId,range){
  const coast=getCoastalBoundaryPoints(regionId);
  if(!coast||!coast.length)return null;
  let best=null;
  ships.forEach(ship=>{
    if(ship.dockedPortId||!supportEnemies(nationId,ship.ownerId)||!isShipDetected(ship,nationId))return;
    coast.forEach(point=>{
      const distance=Math.hypot(point.x-ship.x,point.y-ship.y);
      if(distance<=range&&(!best||distance<best.distance))best={ship,point,distance};
    });
  });
  return best;
}

function aircraftReload(plane){
  return AIR_UNITS[plane.type].reload||SUPPORT_MISSILE_RELOAD_DAYS;
}

// Point at 90% of missile range from the target, on the line from the plane to the target.
function airApproachPoint(plane,target){
  const range=AIR_UNITS[plane.type].range;
  const dx=target.x-plane.x,dy=target.y-plane.y,distance=Math.hypot(dx,dy);
  if(distance<=range||distance===0)return null;
  const standoff=range*0.9;
  return {x:target.x-dx/distance*standoff,y:target.y-dy/distance*standoff,chase:true};
}

// Enemy fighters near the target (or allied fighters of the target owner) weaken air strikes on ground targets.
function airCoverMultiplier(defenderId,point){
  let fighters=0;
  aircraft.forEach(plane=>{
    if(plane.grounded||!AIR_UNITS[plane.type].AirAttack)return;
    if(plane.ownerId!==defenderId&&!friendlyNations(defenderId,plane.ownerId))return;
    if(Math.hypot(plane.x-point.x,plane.y-point.y)<=AIR_COVER_RANGE)fighters++;
  });
  ships.forEach(ship=>{
    const cover=NAVAL_ASSETS[ship.type].airCover;
    if(!cover||ship.dockedPortId)return;
    if(ship.ownerId!==defenderId&&!friendlyNations(defenderId,ship.ownerId))return;
    if(Math.hypot(ship.x-point.x,ship.y-point.y)<=AIR_COVER_RANGE)fighters+=cover;
  });
  return Math.max(AIR_COVER_MIN_MULTIPLIER,1-AIR_COVER_PENALTY_PER_FIGHTER*fighters);
}

function removeAircraft(plane){
  const index=aircraft.indexOf(plane);
  if(index<0)return;
  const cargo=(plane.cargo||[]).reduce((sum,troop)=>sum+getStackManpower([troop]),0);
  warCasualties.set(plane.ownerId,(warCasualties.get(plane.ownerId)||0)+AIR_UNITS[plane.type].manpower+cargo);
  aircraft.splice(index,1);
  selectedAircraftIds.delete(plane.id);
  if(!selectedAircraftIds.size&&!selectedShipIds.size)supportOrdersActive=false;
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(plane.ownerId);
}

// Nearest usable airport for an emergency return. Prefers the home base when fuel allows it.
function findAircraftReturnAirport(plane){
  const definition=AIR_UNITS[plane.type];
  const usable=city=>owner[city.regionId]===plane.ownerId&&cityBuildings.get(city.id)?.airport>0;
  const distance=city=>Math.hypot(city.x-plane.x,city.y-plane.y);
  const home=cityById.get(plane.baseCityId);
  if(home&&usable(home)&&distance(home)/definition.speed+AIR_FUEL_RESERVE_DAYS<=plane.fuel)return home;
  let best=null;
  CITIES.forEach(city=>{
    if(usable(city)&&(!best||distance(city)<distance(best)))best=city;
  });
  return best;
}

// Refuels and repairs aircraft that are grounded at, or parked on, their own airport.
function serviceAircraft(plane){
  const definition=AIR_UNITS[plane.type];
  const base=supportBase(plane);
  if(!base||owner[base.regionId]!==plane.ownerId
    ||!recruitmentFacilityAvailable(base.regionId,'aircraft',plane.baseCityId)
    ||!(plane.grounded||Math.hypot(plane.x-base.x,plane.y-base.y)<1))return false;
  let changed=false;
  if(definition.endurance&&plane.fuel!==definition.endurance){plane.fuel=definition.endurance;changed=true;}
  if(plane.health<definition.AirMaxHealth){
    const rate=plane.grounded?AIRFIELD_REPAIR_GROUNDED:AIRFIELD_REPAIR_AT_BASE;
    plane.health=Math.min(definition.AirMaxHealth,plane.health+definition.AirMaxHealth*rate);
    changed=true;
  }
  return changed;
}

// Burns a day of fuel for an airborne aircraft away from base. Returns 'lost' if it crashed.
function burnAircraftFuel(plane){
  const definition=AIR_UNITS[plane.type];
  if(!definition.endurance)return 'ok';
  if(!Number.isFinite(plane.fuel))plane.fuel=definition.endurance;
  const base=supportBase(plane);
  if(base&&!plane.target&&Math.hypot(plane.x-base.x,plane.y-base.y)<1)return 'ok';
  plane.fuel=Math.max(0,plane.fuel-1);
  if(plane.returnCityId){
    if(plane.fuel<=0&&plane.target){
      if(plane.ownerId===me)showBattleMessage(null,`${definition.name} #${plane.id} ran out of fuel and crashed.`);
      removeAircraft(plane);
      return 'lost';
    }
    return 'ok';
  }
  const airport=findAircraftReturnAirport(plane);
  if(!airport){
    if(plane.fuel<=0){
      if(plane.ownerId===me)showBattleMessage(null,`${definition.name} #${plane.id} ran out of fuel with no airport to land at.`);
      removeAircraft(plane);
      return 'lost';
    }
    return 'ok';
  }
  const needed=Math.hypot(airport.x-plane.x,airport.y-plane.y)/definition.speed;
  if(plane.fuel<=needed+AIR_FUEL_RESERVE_DAYS){
    plane.attack=null;
    plane.target={x:airport.x,y:airport.y};
    plane.returnCityId=airport.id;
    if(plane.ownerId===me)showBattleMessage(null,`${definition.name} #${plane.id} is low on fuel and returning to ${airport.city}.`);
  }
  return 'ok';
}

function damageGroundedAircraft(baseId,ownerId,fraction,destroyAll=false){
  let destroyed=0;
  for(let index=aircraft.length-1;index>=0;index--){
    const plane=aircraft[index];
    if(plane.ownerId!==ownerId||!plane.grounded||plane.baseCityId!==baseId)continue;
    plane.health-=destroyAll?plane.health:AIR_UNITS[plane.type].AirMaxHealth*fraction;
    if(plane.health<=0){removeAircraft(plane);destroyed++;}
  }
  if(destroyed&&ownerId===me)showBattleMessage(null,`${destroyed} aircraft were destroyed on the ground.`);
}

function supportBase(unit){
  if(unit.baseCityId.startsWith('region:')){
    const regionId=unit.baseCityId.slice(7);
    const position=constructionPositions.get(constructionMarkerKey(regionId,'port',null));
    return position?{...position,regionId,name:R[regionId].name}:
      Number.isFinite(unit.baseX)&&Number.isFinite(unit.baseY)
        ?{x:unit.baseX,y:unit.baseY,regionId,name:R[regionId].name}:null;
  }
  const city=cityById.get(unit.baseCityId);
  return city?{x:city.x,y:city.y,regionId:city.regionId,name:city.city}:null;
}

function supportInRange(unit,point,definitions){
  const base=supportBase(unit);
  return Boolean(base&&point.x>=0&&point.y>=0&&point.x<=MAPW&&point.y<=MAPH
    &&Math.hypot(point.x-base.x,point.y-base.y)<=definitions[unit.type].range);
}

function buildSupportWaterMask(){
  try{
    const canvas=document.createElement('canvas');
    canvas.width=MAPW;canvas.height=MAPH;
    const context=canvas.getContext('2d',{willReadFrequently:true});
    if(!context||typeof Path2D!=='function')return null;
    context.fillStyle='#000';
    regions.forEach(path=>context.fill(new Path2D(path.getAttribute('d'))));
    const pixels=context.getImageData(0,0,MAPW,MAPH).data;
    const mask=new Uint8Array(MAPW*MAPH);
    for(let index=0;index<mask.length;index++)mask[index]=pixels[index*4+3]>=128?1:0;
    return mask;
  }catch(error){
    console.error('Cannot build the water mask; falling back to slow SVG hit-testing.',error);
    return null;
  }
}

function ensureSupportWaterMask(){
  if(!supportWaterMask&&!supportWaterMaskFailed){
    supportWaterMask=buildSupportWaterMask();
    supportWaterMaskFailed=!supportWaterMask;
  }
  return supportWaterMask;
}

function isSupportWater(point){
  if(point.x<0||point.y<0||point.x>MAPW||point.y>MAPH)return false;
  if(ensureSupportWaterMask()){
    const column=Math.min(MAPW-1,Math.floor(point.x)),row=Math.min(MAPH-1,Math.floor(point.y));
    return supportWaterMask[row*MAPW+column]===0;
  }
  // Fallback: exact but slow hit-testing against the SVG paths.
  const cellSize=50;
  if(!supportWaterGrid){
    supportWaterGrid=new Map();
    regions.forEach(path=>{
      const box=path.getBBox();
      for(let x=Math.floor(box.x/cellSize);x<=Math.floor((box.x+box.width)/cellSize);x++){
        for(let y=Math.floor(box.y/cellSize);y<=Math.floor((box.y+box.height)/cellSize);y++){
          const key=`${x},${y}`;
          if(!supportWaterGrid.has(key))supportWaterGrid.set(key,[]);
          supportWaterGrid.get(key).push(path);
        }
      }
    });
  }
  const paths=supportWaterGrid.get(`${Math.floor(point.x/cellSize)},${Math.floor(point.y/cellSize)}`)||[];
  const position=new DOMPoint(point.x,point.y);
  return !paths.some(path=>path.isPointInFill(position));
}

function supportPortLaunch(regionId,base){
  const candidates=[];
  getCoastalBoundaryPoints(regionId).forEach(coast=>{
    if(Math.hypot(coast.x-base.x,coast.y-base.y)>15)return;
    for(const radius of [2,4,6]){
      for(let index=0;index<16;index++){
        const angle=index*Math.PI/8;
        const point={x:coast.x+Math.cos(angle)*radius,y:coast.y+Math.sin(angle)*radius};
        if(isSupportWater(point))candidates.push(point);
      }
    }
  });
  candidates.sort((a,b)=>Math.hypot(a.x-base.x,a.y-base.y)-Math.hypot(b.x-base.x,b.y-base.y));
  return candidates[0]||null;
}

function supportPortAvailable(regionId,city=null){
  const key=city?city.id:`region:${regionId}`;
  if(!supportCoastalAvailability.has(key)){
    const available=city?city.coastal&&Boolean(supportPortLaunch(regionId,city)):
      getCoastalBoundaryPoints(regionId).some(point=>Boolean(supportPortLaunch(regionId,point)));
    supportCoastalAvailability.set(key,available);
  }
  return supportCoastalAvailability.get(key);
}

// Cheap "is there any water connection at all?" test, flood-filling the water mask pixel by pixel inside the
// ship's range. A route needs an unbroken chain of water pixels from start to destination (the grid search
// samples every 0.25 units, so its path is always one), so when this finds none the expensive grid search
// cannot succeed either and is skipped. It only ever rules routes out; true means "maybe, go search".
let supportFloodVisited=new Uint8Array(0),supportFloodQueue=new Int32Array(0);
function supportWaterConnected(start,destination,base,range){
  if(!ensureSupportWaterMask())return true;
  const radius=Math.ceil(range)+2;
  const x0=Math.max(0,Math.floor(base.x)-radius),x1=Math.min(MAPW-1,Math.floor(base.x)+radius);
  const y0=Math.max(0,Math.floor(base.y)-radius),y1=Math.min(MAPH-1,Math.floor(base.y)+radius);
  const width=x1-x0+1,height=y1-y0+1,limit=(range+2)*(range+2);
  const pixel=(point,axis)=>Math.floor(axis==='x'?point.x:point.y);
  const open=(x,y)=>x>=x0&&x<=x1&&y>=y0&&y<=y1&&supportWaterMask[y*MAPW+x]===0
    &&(x+0.5-base.x)*(x+0.5-base.x)+(y+0.5-base.y)*(y+0.5-base.y)<=limit;
  const sx=pixel(start,'x'),sy=pixel(start,'y'),tx=pixel(destination,'x'),ty=pixel(destination,'y');
  // If either end is not open water the grid search rejects it immediately and cheaply on its own.
  if(!open(sx,sy)||!open(tx,ty))return true;
  if(supportFloodVisited.length<width*height){
    supportFloodVisited=new Uint8Array(width*height);
    supportFloodQueue=new Int32Array(width*height);
  }else supportFloodVisited.fill(0,0,width*height);
  const visited=supportFloodVisited,queue=supportFloodQueue;
  let head=0,tail=0;
  const startIndex=(sy-y0)*width+(sx-x0);
  visited[startIndex]=1;queue[tail++]=startIndex;
  while(head<tail){
    const index=queue[head++],x=x0+index%width,y=y0+Math.floor(index/width);
    if(x===tx&&y===ty)return true;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(!dx&&!dy)continue;
      const nx=x+dx,ny=y+dy;
      if(!open(nx,ny))continue;
      const next=(ny-y0)*width+(nx-x0);
      if(visited[next])continue;
      visited[next]=1;queue[tail++]=next;
    }
  }
  return false;
}

function supportShipRoute(ship,destination){
  if(!supportInRange(ship,destination,NAVAL_ASSETS))return null;
  // A search that finds no route has to flood every reachable water node inside the ship's range, which is
  // by far the most expensive thing the game does. The result depends only on the (static) map, the ship's
  // base and range, and the two endpoints, so remember failures and never search the same one twice.
  const base=supportBase(ship);
  const failureKey=[ship.type,base?Math.round(base.x):'',base?Math.round(base.y):'',
    Math.round(ship.x/4),Math.round(ship.y/4),Math.round(destination.x/4),Math.round(destination.y/4)].join('|');
  if(supportRouteFailures.has(failureKey))return null;
  if(!supportWaterConnected(ship,destination,base,NAVAL_ASSETS[ship.type].range)){
    supportRouteFailures.add(failureKey);
    return null;
  }
  const navigable=point=>supportInRange(ship,point,NAVAL_ASSETS)&&isSupportWater(point);
  for(const spacing of [2,12,8,4]){
    const route=window.NAVAL_NAVIGATION.findWaterRoute(
      // Real routes expand well under 1000 nodes at these spacings; the cap only stops a runaway search.
      ship,destination,navigable,MAPW,MAPH,spacing,spacing===2?3000:15000
    );
    if(route)return route;
  }
  if(supportRouteFailures.size>20000)supportRouteFailures.clear();
  supportRouteFailures.add(failureKey);
  return null;
}

function supportEnemies(first,second){
  return nationsAtWar(first,second);
}

function supportTarget(attack){
  if(!attack||!supportEnemies(attack.attacker,attack.ownerId))return null;
  if(attack.kind==='aircraft'){
    const unit=aircraft.find(item=>item.id===attack.id&&item.ownerId===attack.ownerId&&!item.grounded);
    return unit?{x:unit.x,y:unit.y,unit}:null;
  }
  if(attack.kind==='ship'){
    const unit=ships.find(item=>item.id===attack.id&&item.ownerId===attack.ownerId&&!item.dockedPortId);
    return unit&&isShipDetected(unit,attack.attacker)?{x:unit.x,y:unit.y,unit}:null;
  }
  if(attack.kind==='troops'){
    const units=attack.ids.map(id=>findTroopRegion(id)).filter(item=>
      item&&owner[item.regionId]===attack.ownerId);
    if(!units.length)return null;
    const regionId=units[0].troop.movement?.currentRegionId||units[0].regionId;
    const [x,y]=R[regionId].lp;
    return {x,y,units:units.filter(item=>(item.troop.movement?.currentRegionId||item.regionId)===regionId)};
  }
  if(attack.kind==='building'&&owner[attack.regionId]===attack.ownerId){
    const buildings=attack.cityId?cityBuildings.get(attack.cityId):regionBuildings.get(attack.regionId);
    const key=constructionMarkerKey(attack.regionId,attack.buildingId,attack.cityId);
    const position=constructionPositions.get(key);
    return buildings?.[attack.buildingId]>0&&position?{...position,buildings,key}:null;
  }
  return null;
}

function orderSupportAttack(plane,attack){
  const definition=AIR_UNITS[plane.type];
  if(plane.grounded)return {success:false,message:'Deploy the aircraft before attacking.'};
  if(attack.kind==='aircraft'?!definition.AirAttack:!definition.attack)
    return {success:false,message:'This aircraft cannot attack that target.'};
  const order={...attack,attacker:plane.ownerId,chase:true};
  const target=supportTarget(order);
  if(!target)return {success:false,message:'Choose an available enemy target during a war.'};
  const approach=airApproachPoint(plane,target);
  if(approach&&!supportInRange(plane,approach,AIR_UNITS))
    return {success:false,message:'The target is beyond this aircraft’s operating radius.'};
  plane.attack=order;
  plane.target=approach;
  plane.returnCityId=null;
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  return {success:true,message:approach
    ?`${definition.name} is closing in on the target.`
    :`${definition.name} is firing missiles at the target.`};
}

function orderSupportShipAttack(ship,attack){
  const definition=NAVAL_ASSETS[ship.type];
  if(!definition.navalAttack)return {success:false,message:'This ship has no guns or torpedoes for ship combat.'};
  if(ship.dockedPortId)return {success:false,message:'Deploy the ship before attacking.'};
  const order={kind:'ship',id:attack.id,ownerId:attack.ownerId,attacker:ship.ownerId};
  const target=supportTarget(order);
  if(!target)return {success:false,message:'Choose a visible enemy ship during a war.'};
  let route=[];
  if(Math.hypot(target.x-ship.x,target.y-ship.y)>definition.navalRange){
    route=supportShipRoute(ship,{x:target.x,y:target.y});
    if(!route)return {success:false,message:'No navigable water route to that ship within range was found.'};
  }
  ship.shipAttack=order;ship.chaseDays=4;
  ship.route=route;ship.returningPortId=null;ship.attackRegionId=null;ship.attackOwnerId=null;ship.landingRegionId=null;
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  return {success:true,message:route.length
    ?`${definition.name} is moving to engage the enemy ship.`
    :`${definition.name} is engaging the enemy ship.`};
}

function orderSupportBombardment(ship,regionId){
  if(!NAVAL_ASSETS[ship.type].attack)
    return {success:false,message:'This ship cannot bombard.'};
  if(ship.dockedPortId||!supportEnemies(ship.ownerId,owner[regionId]))
    return {success:false,message:'Choose an enemy coastal state during a war.'};
  if(!troopsByRegion.get(regionId)?.length)
    return {success:false,message:'There are no enemy troops in this state.'};
  const coast=[...getCoastalBoundaryPoints(regionId)].sort((a,b)=>
    Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y));
  for(const point of coast.slice(0,8)){
    const destination=supportPortLaunch(regionId,point);
    if(!destination)continue;
    const route=supportShipRoute(ship,destination);
    if(!route)continue;
    ship.route=route;ship.returningPortId=null;ship.landingRegionId=null;ship.shipAttack=null;
    ship.attackRegionId=regionId;ship.attackOwnerId=owner[regionId];
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    return {success:true,message:`${NAVAL_ASSETS[ship.type].name} is moving to bombard ${R[regionId].name}.`};
  }
  return {success:false,message:'No coastal water route within the ship base range was found.'};
}

function orderSupportMove(unit,kind,point){
  if(kind==='aircraft'){
    if(unit.grounded)return {success:false,message:'Deploy the aircraft before moving.'};
    if(!supportInRange(unit,point,AIR_UNITS))return {success:false,message:'Destination is outside aircraft base range.'};
    unit.target={x:point.x,y:point.y};unit.attack=null;unit.returnCityId=null;
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    return {success:true,message:`${AIR_UNITS[unit.type].name} is flying.`};
  }
  if(unit.dockedPortId)return {success:false,message:'Deploy the ship before moving.'};
  if(!isSupportWater(point))return {success:false,message:'Choose a destination on water.'};
  const route=supportShipRoute(unit,point);
  if(!route)return {success:false,message:'No navigable water route within ship range was found.'};
  unit.route=route;unit.returningPortId=null;unit.attackRegionId=null;unit.attackOwnerId=null;unit.landingRegionId=null;unit.shipAttack=null;
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  return {success:true,message:`${NAVAL_ASSETS[unit.type].name} is moving.`};
}

function orderSupportLanding(ship,regionId){
  if(ship.dockedPortId||!NAVAL_ASSETS[ship.type].capacity||!ship.cargo?.length)
    return {success:false,message:'Deploy a transport ship carrying troops first.'};
  if(owner[regionId]!==ship.ownerId&&!supportEnemies(ship.ownerId,owner[regionId]))
    return {success:false,message:'Choose a controlled or wartime enemy coast.'};
  const coast=[...getCoastalBoundaryPoints(regionId)].sort((a,b)=>
    Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y));
  for(const point of coast.slice(0,8)){
    const destination=supportPortLaunch(regionId,point);
    if(!destination)continue;
    const route=supportShipRoute(ship,destination);
    if(!route)continue;
    ship.route=route;ship.returningPortId=null;ship.attackRegionId=null;ship.attackOwnerId=null;ship.shipAttack=null;
    ship.landingRegionId=regionId;
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    return {success:true,message:`Transport ship is sailing to land troops in ${R[regionId].name}.`};
  }
  return {success:false,message:'No coastal water route within the ship base range was found.'};
}

function orderSelectedSupport(element,point){
  const marker=element.closest('.aircraft-marker,.ship-marker');
  const troopMarker=element.closest('.troop-marker');
  const regionMarker=element.closest('.r');
  const cityMarker=element.closest('.city-dot,.city-label');
  const construction=element.closest('.construction-marker');
  const regionId=troopMarker?troopMarker.dataset.region:
    construction?construction.dataset.region:cityMarker?cityById.get(cityMarker.dataset.cityId)?.regionId:
    regionMarker?regionMarker.id:null;
  let attack=null;
  if(marker&&marker.dataset.ownerId!==me){
    attack={kind:marker.dataset.kind,id:Number(marker.dataset.unitIds.split(',')[0]),ownerId:marker.dataset.ownerId};
  }else if(construction&&regionId&&supportEnemies(me,owner[regionId])){
    attack={kind:'building',regionId,buildingId:construction.dataset.building,
      cityId:construction.dataset.cityId||null,ownerId:owner[regionId]};
  }else if(regionId&&supportEnemies(me,owner[regionId])){
    const ids=troopMarker?troopMarker.dataset.unitIds.split(',').map(Number):
      troopsByRegion.get(regionId).map(unit=>unit.id);
    if(ids.length)attack={kind:'troops',ids,ownerId:owner[regionId]};
  }
  const selectedPlanes=aircraft.filter(unit=>unit.ownerId===me&&selectedAircraftIds.has(unit.id));
  const selectedShips=ships.filter(unit=>unit.ownerId===me&&selectedShipIds.has(unit.id));
  const results=[];
  selectedPlanes.forEach(unit=>results.push(attack?orderSupportAttack(unit,attack):orderSupportMove(unit,'aircraft',point)));
  selectedShips.forEach(unit=>{
    if(attack?.kind==='ship')results.push(orderSupportShipAttack(unit,attack));
    else if(regionId&&NAVAL_ASSETS[unit.type].capacity)results.push(orderSupportLanding(unit,regionId));
    else if(regionId&&supportEnemies(me,owner[regionId]))results.push(orderSupportBombardment(unit,regionId));
    else if(attack)results.push({success:false,message:'Ships cannot attack that target.'});
    else results.push(orderSupportMove(unit,'ship',point));
  });
  const successful=results.filter(result=>result.success).length;
  if(successful){
    selectedAircraftIds.clear();selectedShipIds.clear();supportOrdersActive=false;
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }
  const failures=results.filter(result=>!result.success);
  showBattleMessage(null,failures.length
    ?`${successful} order(s) issued. ${failures[0].message}`
    :results[0]?.message||'No aircraft or ships selected.');
}

function manageSupportBase(unit,kind,baseId,action){
  const city=cityById.get(baseId);
  const regionId=city?city.regionId:baseId.startsWith('region:')?baseId.slice(7):null;
  if(!regionId||owner[regionId]!==unit.ownerId||!recruitmentFacilityAvailable(regionId,kind,baseId))
    return {success:false,message:'This base is not available.'};
  if(action==='deploy'){
    if(kind==='aircraft'){
      if(!unit.grounded||unit.baseCityId!==baseId)return {success:false,message:'Aircraft is not grounded here.'};
      unit.grounded=false;
    }else{
      if(unit.dockedPortId!==baseId)return {success:false,message:'Ship is not docked here.'};
      unit.dockedPortId=null;
    }
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    return {success:true,message:'Unit deployed.'};
  }
  if(action!=='recall')return {success:false,message:'Unknown base action.'};
  if(kind==='aircraft'){
    if(unit.grounded)return {success:false,message:'Deploy the aircraft before rebasing.'};
    if(!supportInRange(unit,city,AIR_UNITS))return {success:false,message:'Airport is outside aircraft base range.'};
    unit.target={x:city.x,y:city.y};unit.attack=null;unit.returnCityId=baseId;
  }else{
    if(unit.dockedPortId)return {success:false,message:'Deploy the ship before rebasing.'};
    const destination=supportPortLaunch(regionId,city||constructionPositions.get(constructionMarkerKey(regionId,'port',null)));
    if(!destination)return {success:false,message:'No water launch point found near this port.'};
    const route=supportShipRoute(unit,destination);
    if(!route)return {success:false,message:'No navigable water route within ship range was found.'};
    unit.route=route;unit.returningPortId=baseId;unit.attackRegionId=null;unit.attackOwnerId=null;unit.landingRegionId=null;unit.shipAttack=null;
  }
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  return {success:true,message:`${kind==='aircraft'?'Aircraft':'Ship'} returning to base.`};
}

function releaseSupportFacility(kind,baseId,formerOwner){
  const units=kind==='aircraft'?aircraft:ships;
  units.forEach(unit=>{
    if(unit.ownerId!==formerOwner)return;
    if(kind==='aircraft'){
      if(unit.baseCityId===baseId)unit.grounded=false;
      if(unit.returnCityId===baseId){unit.returnCityId=null;unit.target=null;}
    }else{
      if(unit.baseCityId===baseId)unit.dockedPortId=null;
      if(unit.returningPortId===baseId){unit.returningPortId=null;unit.route=[];}
    }
  });
}

function loadSupportCargo(unit,troopId,amount,kind='aircraft'){
  const definition=(kind==='aircraft'?AIR_UNITS:NAVAL_ASSETS)[unit.type];
  if(!definition?.capacity)return {success:false,message:'This unit cannot carry troops.'};
  const located=findTroopRegion(troopId);
  if(!located||owner[located.regionId]!==unit.ownerId)
    return {success:false,message:'Choose your own troops.'};
  if(kind==='aircraft'){
    const base=supportBase(unit);
    if(!base||located.regionId!==base.regionId||unit.target
      ||Math.hypot(unit.x-base.x,unit.y-base.y)>0.01
      ||!recruitmentFacilityAvailable(base.regionId,'aircraft',unit.baseCityId))
      return {success:false,message:'The transport must be stationary at its controlled airport.'};
    if(located.troop.type!=='paratrooper')
      return {success:false,message:'Transport aircraft can only carry paratroopers.'};
  }else if(unit.route.length||!getCoastalBoundaryPoints(located.regionId).some(point=>
    Math.hypot(point.x-unit.x,point.y-unit.y)<=12)){
    return {success:false,message:'The transport ship must be stationary beside the troops’ coast.'};
  }
  const used=(unit.cargo||[]).reduce((sum,troop)=>sum+getTroopCount(troop),0);
  if(located.troop.movement||!Number.isInteger(amount)
    ||amount<1||amount>getTroopCount(located.troop)||used+amount>definition.capacity)
    return {success:false,message:'Choose stationary troops within transport capacity.'};
  const troop=located.troop,count=getTroopCount(troop);
  let loaded=troop;
  if(amount<count){
    loaded=createTroop(troop.type,amount);
    loaded.health=getTroopHealth(troop)*amount/count;
    loaded.maxHealth=getTroopMaxHealth(troop)*amount/count;
    if(troop.missileCooldown>0)loaded.missileCooldown=troop.missileCooldown;
    troop.count-=amount;troop.health-=loaded.health;troop.maxHealth-=loaded.maxHealth;
  }else{
    located.troops.splice(located.troops.indexOf(troop),1);
    if(typeof unregisterTroopRegion==='function')unregisterTroopRegion(troop);
    selectedTroopIds.delete(troop.id);frontlineAssignments.delete(troop.id);
  }
  if(!unit.cargo)unit.cargo=[];
  unit.cargo.push(loaded);
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  return {success:true,message:`Loaded ${amount} unit(s).`};
}

function deploySupportCargo(unit,regionId,airborne){
  if(!regionId||!(owner[regionId]===unit.ownerId||supportEnemies(unit.ownerId,owner[regionId])))
    return {success:false,message:'Land troops on controlled or wartime enemy land.'};
  const base=supportBase(unit);
  if(owner[regionId]===unit.ownerId){
    troopsByRegion.get(regionId).push(...unit.cargo);
    unit.cargo.forEach(troop=>{
      if(typeof registerTroopRegion==='function')registerTroopRegion(troop,regionId);
    });
  }else{
    const sourceId=base&&owner[base.regionId]===unit.ownerId?base.regionId:
      [...regionIdsByOwner.get(unit.ownerId)||[]][0];
    if(!sourceId)return {success:false,message:'No controlled state is available for the landing force.'};
    const defenders=ensureEnemyDefenders(regionId);
    if(!defenders.length){
      const defender=createTroop('infantry');
      defenders.push(defender);
      if(typeof registerTroopRegion==='function')registerTroopRegion(defender,regionId);
    }
    unit.cargo.forEach(troop=>{
      troopsByRegion.get(sourceId).push(troop);
      if(typeof registerTroopRegion==='function')registerTroopRegion(troop,sourceId);
      const movement={fromRegionId:sourceId,destinationId:regionId,path:[sourceId,regionId],hopDays:[1],
        totalDays:1,elapsedDays:1,remainingDays:0,currentRegionId:sourceId,
        currentRegionName:R[sourceId].name,destinationRegionName:R[regionId].name,
        enemyCapture:true,battling:true,battleDays:0,airborne,attackerOwner:unit.ownerId};
      troop.movement=movement;troopMovements.set(troop.id,movement);
    });
  }
  unit.cargo=[];
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache();
  return {success:true,message:'Troops deployed.'};
}

function dropSupportCargo(plane){
  if(!plane.cargo.length||plane.target||plane.grounded)
    return {success:false,message:'Deploy a stationary transport carrying troops.'};
  const position=new DOMPoint(plane.x,plane.y);
  const base=supportBase(plane);
  const entry=[...regions].find(([,path])=>path.isPointInFill(position));
  const regionId=base&&Math.hypot(plane.x-base.x,plane.y-base.y)<0.01?base.regionId:entry&&entry[0];
  return deploySupportCargo(plane,regionId,true);
}

function processSupportAI(){
  for(const enemyId of getWarringAINations()){
    const owned=aircraft.filter(plane=>plane.ownerId===enemyId);
    const queued=troopRecruitmentQueue.some(project=>project.nationId===enemyId&&project.category==='aircraft');
    const cities=CITIES.filter(city=>owner[city.regionId]===enemyId);
    let airport=cities.find(city=>cityBuildings.get(city.id).airport>0);
    // Put aircraft back in the air once they have landed, refuelled and repaired.
    owned.forEach(plane=>{
      if(plane.grounded&&plane.health>=AIR_UNITS[plane.type].AirMaxHealth*0.8
        &&(!AIR_UNITS[plane.type].endurance||plane.fuel>=AIR_UNITS[plane.type].endurance))
        manageSupportBase(plane,'aircraft',plane.baseCityId,'deploy');
    });
    if(!airport&&!constructionQueue.some(project=>project.buildingId==='airport'&&owner[project.regionId]===enemyId)){
      const city=cities.find(item=>item.capital)||cities[0];
      const definition=CONSTRUCTION_TYPES.airport;
      const cost=getPurchaseCost(definition.cost,enemyId);
      if(city&&treasury.total(enemyId)>=cost&&treasury.spend(enemyId,cost)){
        const key=constructionMarkerKey(city.regionId,'airport',city.id);
        if(!constructionPositions.has(key))constructionPositions.set(key,{x:city.x,y:city.y});
        constructionQueue.push({id:nextConstructionId++,regionId:city.regionId,nationId:enemyId,buildingId:'airport',
          cityId:city.id,cost,remainingDays:definition.days,totalDays:definition.days});
        syncConstructionMarker(city.regionId,'airport',city.id);
      }
    }
    // Air force grows with the size of the nation and mixes fighters with strike aircraft.
    const desiredAircraft=Math.min(AI_AIR_ROSTER.length,1+Math.floor(cities.length/3));
    if(owned.length<desiredAircraft&&!queued&&airport){
      const unitId=AI_AIR_ROSTER[owned.length%AI_AIR_ROSTER.length];
      const cost=getPurchaseCost(AIR_UNITS[unitId].money,enemyId);
      if(treasury.total(enemyId)>=cost*2&&treasury.spend(enemyId,cost)
        &&!startTroopRecruitment(airport.regionId,unitId,cost,'aircraft',airport.id))
        throw new Error(`Failed to queue an AI ${unitId} for ${enemyId}.`);
    }
    const ownedShips=ships.filter(ship=>ship.ownerId===enemyId);
    const queuedShip=troopRecruitmentQueue.some(project=>
      project.nationId===enemyId&&project.category==='ship');
    let port=cities.find(city=>cityBuildings.get(city.id).port>0);
    const coastalCity=cities.find(city=>city.coastal);
    if(!port&&coastalCity&&!constructionQueue.some(project=>
      project.buildingId==='port'&&owner[project.regionId]===enemyId)){
      const definition=CONSTRUCTION_TYPES.port;
      const cost=getPurchaseCost(definition.cost,enemyId);
      if(treasury.total(enemyId)>=cost
        &&treasury.spend(enemyId,cost)){
        const key=constructionMarkerKey(coastalCity.regionId,'port',coastalCity.id);
        if(!constructionPositions.has(key)){
          constructionPositions.set(key,{x:coastalCity.x,y:coastalCity.y});
        }
        constructionQueue.push({id:nextConstructionId++,regionId:coastalCity.regionId,nationId:enemyId,
          buildingId:'port',cityId:coastalCity.id,cost,
          remainingDays:definition.days,totalDays:definition.days});
        syncConstructionMarker(coastalCity.regionId,'port',coastalCity.id);
      }
    }
    if(!port)port=cities.find(city=>cityBuildings.get(city.id).port>0);
    // Fleet grows with the nation's coastline and mixes escorts, submarines and heavy ships.
    const desiredShips=Math.min(AI_NAVAL_ROSTER.length,1+Math.floor(cities.filter(city=>city.coastal).length/3));
    if(ownedShips.length<desiredShips&&!queuedShip&&port){
      const unitId=AI_NAVAL_ROSTER[ownedShips.length%AI_NAVAL_ROSTER.length];
      const cost=getPurchaseCost(NAVAL_ASSETS[unitId].money,enemyId);
      if(treasury.total(enemyId)>=cost*2&&treasury.spend(enemyId,cost)
        &&!startTroopRecruitment(port.regionId,unitId,cost,'ship',port.id))
        throw new Error(`Failed to queue an AI ${unitId} for ${enemyId}.`);
    }
    ownedShips.forEach(ship=>{
      const definition=NAVAL_ASSETS[ship.type];
      ship.aiWait=Math.max(0,(ship.aiWait||0)-1);
      // Damaged ships go home to repair and come back out once fixed.
      if(ship.dockedPortId){
        if(ship.health>=definition.maxHealth*0.9)manageSupportBase(ship,'ship',ship.dockedPortId,'deploy');
        return;
      }
      if(ship.returningPortId)return;
      if(ship.health<definition.maxHealth*0.4){
        if(!ship.aiWait){
          ship.aiWait=10;
          manageSupportBase(ship,'ship',ship.baseCityId,'recall');
        }
        return;
      }
      if(ship.route.length||ship.attackRegionId||ship.shipAttack||!definition.attack||ship.aiWait)return;
      // Hunt visible enemy ships first, then shell enemy troops on the coast.
      if(definition.navalAttack){
        const prey=ships.filter(other=>!other.dockedPortId&&supportEnemies(enemyId,other.ownerId)
            &&isShipDetected(other,enemyId)&&supportInRange(ship,other,NAVAL_ASSETS))
          .sort((a,b)=>Math.hypot(a.x-ship.x,a.y-ship.y)-Math.hypot(b.x-ship.x,b.y-ship.y))[0];
        if(prey){
          if(orderSupportShipAttack(ship,{kind:'ship',id:prey.id,ownerId:prey.ownerId}).success)return;
          ship.aiWait=5;
          return;
        }
      }
      const targets=[...troopsByRegion].filter(([regionId,units])=>
        supportEnemies(enemyId,owner[regionId])&&units.length&&getCoastalBoundaryPoints(regionId).length)
        .sort(([a],[b])=>{
          const distance=regionId=>Math.min(...getCoastalBoundaryPoints(regionId)
            .map(point=>Math.hypot(point.x-ship.x,point.y-ship.y)));
          return distance(a)-distance(b);
        });
      // Only try the few nearest coasts: each failed attempt is a full route search, and trying every enemy
      // coast for every idle ship on every retry is what made the game collapse to ~2 fps.
      for(const [regionId] of targets.slice(0,3)){
        if(orderSupportBombardment(ship,regionId).success)return;
      }
      ship.aiWait=10;
    });
    for(const plane of owned){
      if(plane.grounded||plane.attack||plane.target)continue;
      const enemies=aircraft.filter(unit=>supportEnemies(enemyId,unit.ownerId)&&!unit.grounded)
        .sort((a,b)=>Math.hypot(a.x-plane.x,a.y-plane.y)-Math.hypot(b.x-plane.x,b.y-plane.y));
      const airTarget=enemies.find(unit=>Math.hypot(unit.x-plane.x,unit.y-plane.y)<=AIR_UNITS[plane.type].range);
      if(airTarget&&AIR_UNITS[plane.type].AirAttack){
        orderSupportAttack(plane,{kind:'aircraft',id:airTarget.id,ownerId:airTarget.ownerId});
        continue;
      }
      if(plane.type==='Bomber'){
        const airfield=CITIES.filter(city=>supportEnemies(enemyId,owner[city.regionId])
          &&cityBuildings.get(city.id).airport>0
          &&constructionPositions.has(constructionMarkerKey(city.regionId,'airport',city.id)))
          .map(city=>({city,position:constructionPositions.get(constructionMarkerKey(city.regionId,'airport',city.id))}))
          .filter(({position})=>Math.hypot(position.x-plane.x,position.y-plane.y)<=AIR_UNITS[plane.type].range)
          .sort((a,b)=>Math.hypot(a.position.x-plane.x,a.position.y-plane.y)
            -Math.hypot(b.position.x-plane.x,b.position.y-plane.y))[0];
        if(airfield&&orderSupportAttack(plane,{kind:'building',regionId:airfield.city.regionId,buildingId:'airport',
          cityId:airfield.city.id,ownerId:owner[airfield.city.regionId]}).success)continue;
      }
      const targets=[...troopsByRegion].filter(([regionId,units])=>supportEnemies(enemyId,owner[regionId])&&units.length)
        .sort(([a],[b])=>Math.hypot(R[a].lp[0]-plane.x,R[a].lp[1]-plane.y)
          -Math.hypot(R[b].lp[0]-plane.x,R[b].lp[1]-plane.y));
      const target=targets.find(([regionId])=>
        Math.hypot(R[regionId].lp[0]-plane.x,R[regionId].lp[1]-plane.y)<=AIR_UNITS[plane.type].range);
      if(target&&AIR_UNITS[plane.type].attack){
        orderSupportAttack(plane,{kind:'troops',ids:target[1].map(unit=>unit.id),ownerId:owner[target[0]]});
        continue;
      }
      const base=supportBase(plane);
      const closest=enemies[0]||(targets[0]?{x:R[targets[0][0]].lp[0],y:R[targets[0][0]].lp[1]}:null);
      if(base&&closest){
        const dx=closest.x-base.x,dy=closest.y-base.y,distance=Math.hypot(dx,dy);
        const range=AIR_UNITS[plane.type].range;
        if(distance>range&&distance<=range*1.8){
          const travel=Math.min(range*0.95,distance-range*0.9);
          orderSupportMove(plane,'aircraft',{x:base.x+dx/distance*travel,y:base.y+dy/distance*travel});
        }
      }
    }
  }
}

function fireSupportMissile(from,target,attack,power,air=false,pierce=0){
  supportMissiles.push({
    air,pierce,
    x:from.x,y:from.y,
    angle:Math.atan2(target.y-from.y,target.x-from.x)*180/Math.PI,
    attack:{...attack},power
  });
}

function damageSupportTroops(units,damage,nationId){
  const troops=units.map(item=>item.troop);
  const before=getStackManpower(troops);
  applyStackDamage(troops,damage);
  if(warCasualties.has(nationId)){
    warCasualties.set(nationId,warCasualties.get(nationId)+Math.max(0,before-getStackManpower(troops)));
  }
  troops.filter(troop=>getTroopHealth(troop)<=0).forEach(troop=>{
    selectedTroopIds.delete(troop.id);frontlineAssignments.delete(troop.id);
  });
  new Set(units.map(item=>item.troops)).forEach(removeDestroyedTroops);
  if(typeof markTroopMarkersDirty==='function')markTroopMarkersDirty();
  if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(nationId);
}

function damageSupportBuilding(target,attack,damage){
  const initialLevel=target.buildings[attack.buildingId];
  let accumulated=(supportBuildingDamage.get(target.key)||0)+damage;
  while(accumulated>=2000&&target.buildings[attack.buildingId]>0){
    accumulated-=2000;
    target.buildings[attack.buildingId]--;
    if(attack.buildingId==='airport'&&attack.cityId&&target.buildings.airport>0)
      damageGroundedAircraft(attack.cityId,attack.ownerId,AIRFIELD_STRIKE_DAMAGE);
    const purchases=constructionPurchases.get(target.key);
    if(purchases?.length){
      purchases.pop();
      if(!purchases.length)constructionPurchases.delete(target.key);
    }
  }
  if(target.buildings[attack.buildingId]){
    supportBuildingDamage.set(target.key,accumulated);
  }else{
    supportBuildingDamage.delete(target.key);
    if(attack.buildingId==='airport'&&attack.cityId)
      damageGroundedAircraft(attack.cityId,attack.ownerId,1,true);
    if(attack.buildingId==='airport'||attack.buildingId==='port'){
      releaseSupportFacility(attack.buildingId==='airport'?'aircraft':'ship',
        attack.cityId||`region:${attack.regionId}`,attack.ownerId);
    }
    if(!getConstructionProjects(attack.regionId,attack.buildingId,attack.cityId).length){
      constructionPositions.delete(target.key);constructionIncome.delete(target.key);
    }
  }
  if(target.buildings[attack.buildingId]!==initialLevel&&typeof invalidateEconomyCache==='function'){
    invalidateEconomyCache();
  }
  if(target.buildings[attack.buildingId]!==initialLevel
    &&(attack.buildingId==='airport'||attack.buildingId==='port')
    &&typeof invalidateTroopTransferRoutes==='function')invalidateTroopTransferRoutes();
  if(!target.buildings[attack.buildingId]
    &&(attack.buildingId==='airport'||attack.buildingId==='port')
    &&typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
  syncConstructionMarker(attack.regionId,attack.buildingId,attack.cityId);
}

function processSupportMissiles(){
  let changed=false;
  for(let index=supportMissiles.length-1;index>=0;index--){
    const missile=supportMissiles[index],attack=missile.attack;
    const target=supportTarget(attack);
    if(!target){
      supportMissiles.splice(index,1);
      changed=true;
      continue;
    }
    const dx=target.x-missile.x,dy=target.y-missile.y,distance=Math.hypot(dx,dy);
    if(distance>SUPPORT_MISSILE_SPEED){
      missile.x+=dx/distance*SUPPORT_MISSILE_SPEED;
      missile.y+=dy/distance*SUPPORT_MISSILE_SPEED;
      missile.angle=Math.atan2(dy,dx)*180/Math.PI;
    }else{
      supportMissiles.splice(index,1);
      const cover=missile.air&&(attack.kind==='troops'||attack.kind==='building')
        ?airCoverMultiplier(attack.ownerId,target):1;
      if(attack.kind==='troops'){
        damageSupportTroops(target.units,missile.power*SUPPORT_MISSILE_DAMAGE_MULTIPLIER*cover,attack.ownerId);
      }else if(attack.kind==='building'){
        damageSupportBuilding(target,attack,missile.power*SUPPORT_MISSILE_DAMAGE_MULTIPLIER*cover);
      }else{
        const defence=attack.kind==='aircraft'?AIR_UNITS[target.unit.type].AirDefence
          :NAVAL_ASSETS[target.unit.type].defence*(1-(missile.pierce||0));
        const damage=Math.max(1,missile.power*missile.power/(missile.power+defence))*SUPPORT_MISSILE_DAMAGE_MULTIPLIER;
        target.unit.health=Math.max(0,target.unit.health-damage);
        if(!target.unit.health){
          const crew=attack.kind==='aircraft'?AIR_UNITS[target.unit.type].manpower:NAVAL_ASSETS[target.unit.type].manpower;
          const cargo=(target.unit.cargo||[]).reduce((sum,troop)=>sum+getStackManpower([troop]),0);
          warCasualties.set(target.unit.ownerId,(warCasualties.get(target.unit.ownerId)||0)+crew+cargo);
          const list=attack.kind==='aircraft'?aircraft:ships;
          list.splice(list.indexOf(target.unit),1);
          (attack.kind==='aircraft'?selectedAircraftIds:selectedShipIds).delete(target.unit.id);
          if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
          if(typeof invalidateEconomyCache==='function')invalidateEconomyCache(target.unit.ownerId);
          if(!selectedAircraftIds.size&&!selectedShipIds.size)supportOrdersActive=false;
        }
      }
    }
    changed=true;
  }
  return changed;
}

function nearestHostileAircraft(nationId,position,range){
  return aircraft.filter(plane=>!plane.grounded&&supportEnemies(nationId,plane.ownerId)
    &&Math.hypot(plane.x-position.x,plane.y-position.y)<=range)
    .sort((a,b)=>Math.hypot(a.x-position.x,a.y-position.y)-Math.hypot(b.x-position.x,b.y-position.y))[0];
}

function processAntiAirFire(){
  let changed=false;
  troopsByRegion.forEach((troops,regionId)=>{
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition?.airAttack||!definition.airRange)return;
      if(troop.missileCooldown>0)troop.missileCooldown--;
      if(troop.missileCooldown>0)return;
      const nationId=owner[regionId];
      const [x,y]=R[troop.movement?.currentRegionId||regionId].lp;
      const position={x,y};
      const target=nearestHostileAircraft(nationId,position,definition.airRange);
      if(!target)return;
      const power=getStackCombatPower([troop],'airAttack');
      if(power<=0)return;
      fireSupportMissile(position,target,
        {kind:'aircraft',id:target.id,ownerId:target.ownerId,attacker:nationId},power);
      troop.missileCooldown=SUPPORT_MISSILE_RELOAD_DAYS;
      changed=true;
    });
  });
  ships.forEach(ship=>{
    const definition=NAVAL_ASSETS[ship.type];
    if(!definition?.airRange)return;
    if(ship.missileCooldown>0)ship.missileCooldown--;
    if(ship.dockedPortId||ship.missileCooldown>0)return;
    const target=nearestHostileAircraft(ship.ownerId,ship,definition.airRange);
    if(!target)return;
    fireSupportMissile(ship,target,
      {kind:'aircraft',id:target.id,ownerId:target.ownerId,attacker:ship.ownerId},definition.airAttack||definition.attack);
    ship.missileCooldown=SUPPORT_MISSILE_RELOAD_DAYS;
    changed=true;
  });
  return changed;
}

function serviceShip(ship){
  const definition=NAVAL_ASSETS[ship.type];
  if(ship.health>=definition.maxHealth)return false;
  const base=supportBase(ship);
  if(!base||owner[base.regionId]!==ship.ownerId
    ||!recruitmentFacilityAvailable(base.regionId,'ship',ship.baseCityId))return false;
  if(!ship.dockedPortId&&((ship.route&&ship.route.length)||Math.hypot(ship.x-base.x,ship.y-base.y)>15))return false;
  const rate=ship.dockedPortId?SHIP_REPAIR_DOCKED:SHIP_REPAIR_AT_PORT;
  ship.health=Math.min(definition.maxHealth,ship.health+definition.maxHealth*rate);
  return true;
}

// Ship-versus-ship gunfire and torpedoes. Uses the ordered target if it is in range, otherwise the nearest enemy.
function fireNavalGuns(ship){
  const definition=NAVAL_ASSETS[ship.type];
  if(!definition.navalAttack||ship.dockedPortId||ship.gunCooldown>0)return false;
  let target=null;
  if(ship.shipAttack){
    const ordered=supportTarget(ship.shipAttack);
    if(ordered&&Math.hypot(ordered.x-ship.x,ordered.y-ship.y)<=definition.navalRange)target=ordered.unit;
  }
  target=target||nearestHostileShip(ship.ownerId,ship,definition.navalRange);
  if(!target)return false;
  const targetDefinition=NAVAL_ASSETS[target.type];
  const power=definition.navalAttack*(targetDefinition.stealth&&definition.asw?definition.asw:1);
  fireSupportMissile(ship,target,{kind:'ship',id:target.id,ownerId:target.ownerId,attacker:ship.ownerId},
    power,false,definition.pierce||0);
  ship.gunCooldown=shipReload(ship);
  if(definition.stealth)ship.revealed=SUB_REVEAL_DAYS;
  return true;
}

// Ports and artillery shoot at hostile ships that come within range of the coast.
function processCoastalDefence(){
  if(!ships.some(ship=>!ship.dockedPortId))return false;
  let changed=false;
  const firePort=(key,nationId,position,level)=>{
    const cooldown=portCooldowns.get(key)||0;
    if(cooldown>0){portCooldowns.set(key,cooldown-1);return;}
    const target=nearestHostileShip(nationId,position,PORT_DEFENCE_RANGE);
    if(!target)return;
    fireSupportMissile(position,target,{kind:'ship',id:target.id,ownerId:target.ownerId,attacker:nationId},
      PORT_DEFENCE_POWER*level);
    portCooldowns.set(key,SHIP_RELOAD_DAYS);
    changed=true;
  };
  CITIES.forEach(city=>{
    const level=cityBuildings.get(city.id)?.port;
    if(level>0)firePort(`city:${city.id}`,owner[city.regionId],{x:city.x,y:city.y},level);
  });
  regionBuildings.forEach((buildings,regionId)=>{
    if(!(buildings.port>0))return;
    const position=constructionPositions.get(constructionMarkerKey(regionId,'port',null));
    if(position)firePort(`region:${regionId}`,owner[regionId],position,buildings.port);
  });
  troopsByRegion.forEach((troops,regionId)=>{
    const nationId=owner[regionId];
    troops.forEach(troop=>{
      const definition=GROUND_UNITS[troop.type];
      if(!definition?.shipAttack)return;
      if(troop.missileCooldown>0){troop.missileCooldown--;return;}
      const hit=coastalShipTarget(troop.movement?.currentRegionId||regionId,nationId,definition.shipRange);
      if(!hit)return;
      const power=getStackCombatPower([troop],'shipAttack');
      if(power<=0)return;
      fireSupportMissile(hit.point,hit.ship,
        {kind:'ship',id:hit.ship.id,ownerId:hit.ship.ownerId,attacker:nationId},power);
      troop.missileCooldown=SHIP_RELOAD_DAYS;
      changed=true;
    });
  });
  return changed;
}

function processSupportUnits(){
  let changed=processSupportMissiles();
  for(const ship of ships){
    if(ship.gunCooldown>0)ship.gunCooldown--;
    if(ship.bombardCooldown>0)ship.bombardCooldown--;
    if(ship.revealed>0)ship.revealed--;
    if(serviceShip(ship))changed=true;
    if(ship.dockedPortId)continue;
    if(ship.shipAttack){
      const target=supportTarget(ship.shipAttack);
      const range=NAVAL_ASSETS[ship.type].navalRange||0;
      if(!target){
        if(ship.ownerId===me)showBattleMessage(null,'Naval attack stopped: the target is no longer visible or available.');
        ship.shipAttack=null;ship.route=[];changed=true;
      }else if(Math.hypot(target.x-ship.x,target.y-ship.y)<=range){
        if(ship.route.length){ship.route=[];changed=true;}
      }else{
        ship.chaseDays=(ship.chaseDays||0)-1;
        if(ship.chaseDays<=0||!ship.route.length){
          const route=supportShipRoute(ship,{x:target.x,y:target.y});
          if(route){ship.route=route;ship.chaseDays=4;}
          else{
            if(ship.ownerId===me)showBattleMessage(null,'Naval attack stopped: the target is out of reach.');
            ship.shipAttack=null;ship.route=[];
          }
          changed=true;
        }
      }
    }
    if(ship.attackRegionId&&(owner[ship.attackRegionId]!==ship.attackOwnerId
      ||!supportEnemies(ship.ownerId,ship.attackOwnerId))){
      ship.attackRegionId=null;ship.attackOwnerId=null;ship.route=[];
      changed=true;
    }
    let remaining=NAVAL_ASSETS[ship.type].speed;
    while(remaining>0&&ship.route.length){
      const target=ship.route[0],distance=Math.hypot(target.x-ship.x,target.y-ship.y);
      if(distance<=remaining){
        ship.x=target.x;ship.y=target.y;remaining-=distance;ship.route.shift();
      }else{
        ship.x+=(target.x-ship.x)*remaining/distance;
        ship.y+=(target.y-ship.y)*remaining/distance;
        remaining=0;
      }
      changed=true;
    }
    if(ship.returningPortId&&!ship.route.length){
      ship.baseCityId=ship.returningPortId;
      const base=supportBase(ship);
      ship.homeRegionId=base.regionId;ship.baseX=base.x;ship.baseY=base.y;
      ship.dockedPortId=ship.returningPortId;
      ship.returningPortId=null;
      changed=true;
    }
    if(ship.landingRegionId&&!ship.route.length){
      const regionId=ship.landingRegionId;
      ship.landingRegionId=null;
      const result=deploySupportCargo(ship,regionId,false);
      if(ship.ownerId===me)showBattleMessage(null,result.message);
      changed=true;
    }
    if(ship.attackRegionId){
      const regionId=ship.attackRegionId,enemy=ship.attackOwnerId;
      const defenders=troopsByRegion.get(regionId);
      if(owner[regionId]!==enemy||!supportEnemies(ship.ownerId,enemy)||!defenders?.length){
        ship.attackRegionId=null;ship.attackOwnerId=null;ship.route=[];
        changed=true;
      }else if(!ship.route.length&&!(ship.bombardCooldown>0)){
        const reload=shipReload(ship);
        damageSupportTroops(defenders.map(troop=>({troop,troops:defenders})),
          NAVAL_ASSETS[ship.type].attack*reload*BOMBARD_EFFICIENCY,enemy);
        ship.bombardCooldown=reload;
        if(NAVAL_ASSETS[ship.type].stealth)ship.revealed=SUB_REVEAL_DAYS;
        changed=true;
      }
    }
    if(fireNavalGuns(ship))changed=true;
  }
  for(const plane of [...aircraft]){
    if(!aircraft.includes(plane))continue;
    if(plane.missileCooldown>0)plane.missileCooldown--;
    if(serviceAircraft(plane))changed=true;
    if(plane.grounded)continue;
    if(burnAircraftFuel(plane)==='lost'){changed=true;continue;}
    if(plane.target){
      const distance=Math.hypot(plane.target.x-plane.x,plane.target.y-plane.y);
      const speed=AIR_UNITS[plane.type].speed;
      if(distance<=speed){
        plane.x=plane.target.x;plane.y=plane.target.y;plane.target=null;
        if(plane.returnCityId){
          plane.baseCityId=plane.returnCityId;
          plane.homeRegionId=cityById.get(plane.baseCityId).regionId;
          plane.returnCityId=null;plane.grounded=true;
        }
      }else{
        plane.x+=(plane.target.x-plane.x)*speed/distance;
        plane.y+=(plane.target.y-plane.y)*speed/distance;
      }
      changed=true;
    }
    if(plane.grounded)continue;
    const definition=AIR_UNITS[plane.type];
    // Armed fighters engage hostile aircraft in range on their own, which also covers retaliation.
    if(!plane.attack&&definition.AirAttack&&!plane.returnCityId){
      const hostile=nearestHostileAircraft(plane.ownerId,plane,definition.range);
      if(hostile)plane.attack={kind:'aircraft',id:hostile.id,ownerId:hostile.ownerId,attacker:plane.ownerId,auto:true};
    }
    if(!plane.attack)continue;
    const quiet=Boolean(plane.attack.auto);
    const target=supportTarget(plane.attack);
    if(!target){
      if(plane.ownerId===me&&!quiet)showBattleMessage(null,'Air attack stopped: the target is no longer available.');
      if(plane.target?.chase)plane.target=null;
      plane.attack=null;changed=true;continue;
    }
    if(Math.hypot(target.x-plane.x,target.y-plane.y)>definition.range){
      const approach=plane.attack.chase&&!plane.returnCityId?airApproachPoint(plane,target):null;
      if(approach&&supportInRange(plane,approach,AIR_UNITS)){
        plane.target=approach;changed=true;continue;
      }
      if(plane.ownerId===me&&!quiet)showBattleMessage(null,'Air attack stopped: the target is beyond this aircraft’s operating radius.');
      if(plane.target?.chase)plane.target=null;
      plane.attack=null;changed=true;continue;
    }
    if(plane.target?.chase)plane.target=null;
    if(plane.missileCooldown>0)continue;
    const power=plane.attack.kind==='aircraft'?definition.AirAttack:definition.attack;
    fireSupportMissile(plane,target,plane.attack,power,true);
    plane.missileCooldown=aircraftReload(plane);
    changed=true;
  }
  if(processAntiAirFire())changed=true;
  if(processCoastalDefence())changed=true;
  if(changed){
    if(typeof markSupportMarkersDirty==='function')markSupportMarkersDirty();
    render({regionIds:[],updateBorders:false,updateLabels:false});
  }
}
