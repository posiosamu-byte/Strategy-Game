// Puolustusliitot ja sotien osapuolet tallennetaan valtioiden tunnuksilla.
const alliances=new Map(nationIds.map(id=>[id,new Set()]));
const worldWars=new Set();

function areAllied(first,second){
  return alliances.get(first)?.has(second)||false;
}

function nationsBorder(first,second){
  for(const regionId of regionIdsByOwner.get(first)||[]){
    for(const neighborId of neighborsByRegion.get(regionId)||[]){
      if(owner[neighborId]===second)return true;
    }
  }
  return false;
}

function nationsAtWar(first,second){
  if(first===second)return false;
  for(const war of worldWars){
    if((war.attackers.has(first)&&war.defenders.has(second))
      ||(war.defenders.has(first)&&war.attackers.has(second)))return true;
  }
  return false;
}

function friendlyNations(first,second){
  if(first===second||areAllied(first,second))return true;
  for(const war of worldWars){
    if((war.attackers.has(first)&&war.attackers.has(second))
      ||(war.defenders.has(first)&&war.defenders.has(second)))return true;
  }
  return false;
}

function nationHasWar(nationId){
  for(const war of worldWars){
    if(war.attackers.has(nationId)||war.defenders.has(nationId))return true;
  }
  return false;
}

function getWarringAINations(){
  const nations=new Set();
  for(const war of worldWars){
    for(const id of [...war.attackers,...war.defenders]){
      if(id!==me)nations.add(id);
    }
  }
  return nations;
}

function offerAlliance(first,second){
  if(first===second||!alliances.has(first)||!alliances.has(second)
    ||!regionIdsByOwner.get(first)?.size||!regionIdsByOwner.get(second)?.size){
    return {success:false,message:'Alliance requires two existing nations.'};
  }
  if(areAllied(first,second))return {success:false,message:'These nations are already allied.'};
  if(nationHasWar(first)||nationHasWar(second)){
    return {success:false,message:'Both nations must be at peace to form an alliance.'};
  }
  if(!nationsBorder(first,second)){
    return {success:false,message:'The nation only accepts alliances with its neighbours.'};
  }
  if((first===me&&(justifiedWarGoals.has(second)||warGoalJustifications.has(second)))
    ||(second===me&&(justifiedWarGoals.has(first)||warGoalJustifications.has(first)))){
    return {success:false,message:'Cancel the war goal before proposing an alliance.'};
  }
  alliances.get(first).add(second);
  alliances.get(second).add(first);
  return {success:true,message:`${nationName(second)} accepted the defensive alliance.`};
}

function endAlliance(first,second){
  if(!areAllied(first,second))return {success:false,message:'These nations are not allied.'};
  alliances.get(first).delete(second);
  alliances.get(second).delete(first);
  return {success:true,message:`The alliance with ${nationName(second)} has ended.`};
}

function refreshWarFrontlines(){
  const military=window.AI_MILITARY;
  if(!military)return;
  for(const nationId of getWarringAINations()){
    const current=military.aiFrontlines.get(nationId);
    if(current&&nationsAtWar(nationId,current)&&nationsBorder(nationId,current))continue;
    const opponents=new Set();
    for(const war of worldWars){
      const side=war.attackers.has(nationId)?war.defenders:
        war.defenders.has(nationId)?war.attackers:null;
      if(side)side.forEach(id=>opponents.add(id));
    }
    const enemy=[...opponents].find(id=>nationsBorder(nationId,id));
    if(enemy)military.onAttack(nationId,enemy);
    else military.aiFrontlines.delete(nationId);
  }
}

function startWorldWar(attacker,defender,goal=null){
  if(attacker===defender||!alliances.has(attacker)||!alliances.has(defender)
    ||!regionIdsByOwner.get(attacker)?.size||!regionIdsByOwner.get(defender)?.size){
    return {success:false,message:'War requires two existing nations.'};
  }
  if(areAllied(attacker,defender))return {success:false,message:'Allies cannot declare war on each other.'};
  if(nationsAtWar(attacker,defender))return {success:false,message:'These nations are already at war.'};
  const defenders=new Set([defender,...[...alliances.get(defender)]
    .filter(id=>regionIdsByOwner.get(id)?.size)]);
  if(defenders.has(attacker))return {success:false,message:'A nation cannot attack its own ally.'};
  for(const ally of defenders){
    if(areAllied(attacker,ally)){
      return {success:false,message:'An ally of the defender is also your ally.'};
    }
    if(nationsAtWar(attacker,ally)){
      return {success:false,message:'A defender is already fighting the attacker in another war.'};
    }
    if([...defenders].some(other=>nationsAtWar(ally,other))){
      return {success:false,message:'The defender’s allies are already fighting each other.'};
    }
  }
  const war={attacker,defender,attackers:new Set([attacker]),defenders,goal,days:0};
  worldWars.add(war);
  if(attacker===me){
    defenders.forEach(id=>activeWars.set(id,{opponentId:id,goal:id===defender?goal:null,war}));
  }else if(defenders.has(me)){
    activeWars.set(attacker,{opponentId:attacker,goal:null,war});
  }
  refreshWarFrontlines();
  return {success:true,war};
}

function endWorldWar(war){
  if(!worldWars.has(war))return false;
  worldWars.delete(war);
  for(const [enemyId,entry] of activeWars){
    if(entry.war!==war)continue;
    activeWars.delete(enemyId);
    justifiedWarGoals.delete(enemyId);
    warGoalJustifications.delete(enemyId);
  }
  if(window.AI_MILITARY){
    war.attackers.forEach(attacker=>war.defenders.forEach(defender=>{
      window.AI_MILITARY.endWar(attacker,defender,true);
    }));
    refreshWarFrontlines();
  }
  return true;
}

function resetDiplomacy(){
  worldWars.clear();
  alliances.forEach(partners=>partners.clear());
}

function processWorldDiplomacy(date){
  let changed=false;
  for(const war of [...worldWars]){
    war.days++;
    if(war.days>=1460&&!war.attackers.has(me)&&!war.defenders.has(me)){
      endWorldWar(war);
      changed=true;
    }
    refreshWarFrontlines();
  }
  if(date.getUTCDate()===1&&date.getUTCMonth()===0){
    const candidates=[],allianceCandidates=[];
    for(const [nationId,regionIds] of regionIdsByOwner){
      if(nationId===me||!regionIds.size||nationHasWar(nationId))continue;
      const neighbours=new Set();
      for(const regionId of regionIds){
        for(const neighborId of neighborsByRegion.get(regionId)||[]){
          const other=owner[neighborId];
          if(other&&other!==nationId&&regionIdsByOwner.get(other)?.size)neighbours.add(other);
        }
      }
      for(const other of neighbours){
        if(!areAllied(nationId,other)&&!nationHasWar(other)){
          candidates.push([nationId,other]);
          if(other!==me)allianceCandidates.push([nationId,other]);
        }
      }
    }
    if(allianceCandidates.length&&Math.random()<0.25){
      const [first,second]=allianceCandidates[Math.floor(Math.random()*allianceCandidates.length)];
      if(offerAlliance(first,second).success)changed=true;
    }
    if(candidates.length&&Math.random()<0.2){
      const [attacker,defender]=candidates[Math.floor(Math.random()*candidates.length)];
      const result=startWorldWar(attacker,defender);
      if(result.success){
        changed=true;
        if(result.war.defenders.has(me)){
          const message=defender===me
            ?`${nationName(attacker)} declared war on you. Your defensive allies joined the war.`
            :`${nationName(attacker)} declared war on ${nationName(defender)}. Your defensive alliance joins the war.`;
          showBattleMessage(sel,message);
        }
      }
    }
  }
  if(changed)render({regionIds:[],updateBorders:false,updateLabels:false});
}

GameTime.onDay(processWorldDiplomacy);
