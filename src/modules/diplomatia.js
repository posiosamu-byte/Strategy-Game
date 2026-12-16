// Puolustusliitot ja sotien osapuolet tallennetaan valtioiden tunnuksilla.
const alliances=new Map(nationIds.map(id=>[id,new Set()]));
const worldWars=new Set();
const aiWarJustifications=new Map();
let pendingAllianceProposal=null;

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
      if(id!==me&&!window.LAN_HUMAN_NATIONS?.has(id))nations.add(id);
    }
  }
  return nations;
}

function validateAlliance(first,second){
  if(first===second||!alliances.has(first)||!alliances.has(second)
    ||!regionIdsByOwner.get(first)?.size||!regionIdsByOwner.get(second)?.size){
    return {success:false,message:'Alliance requires two existing nations.'};
  }
  if(areAllied(first,second))return {success:false,message:'These nations are already allied.'};
  if(nationHasWar(first)||nationHasWar(second)){
    return {success:false,message:'Both nations must be at peace to form an alliance.'};
  }
  const hasPlayerGoal=(nationId,target)=>{
    if(nationId===me)return justifiedWarGoals.has(target)||warGoalJustifications.has(target);
    const profile=window.LAN_PROFILES?.[nationId];
    return Boolean(profile&&[...(profile.justifiedWarGoals||[]),...(profile.warGoalJustifications||[])]
      .some(([id])=>id===target));
  };
  if(hasPlayerGoal(first,second)||hasPlayerGoal(second,first)
    ||aiWarJustifications.get(first)?.defender===second
    ||aiWarJustifications.get(second)?.defender===first){
    return {success:false,message:'Cancel the war goal before proposing an alliance.'};
  }
  return {success:true};
}

function allianceStrength(nationId){
  let strength=0;
  for(const regionId of regionIdsByOwner.get(nationId)){
    for(const troop of troopsByRegion.get(regionId)||[])strength+=getTroopCount(troop);
  }
  for(const unit of [...aircraft,...ships]){
    if(unit.ownerId===nationId){
      for(const troop of unit.cargo||[])strength+=getTroopCount(troop);
    }
  }
  return strength;
}

function allianceAcceptanceChance(proposer,recipient){
  const own=allianceStrength(recipient),offered=allianceStrength(proposer);
  let strongestNeighbor=0;
  const neighbors=new Set();
  for(const regionId of regionIdsByOwner.get(recipient)){
    for(const neighborId of neighborsByRegion.get(regionId)||[]){
      const neighbor=owner[neighborId];
      if(neighbor&&neighbor!==recipient&&neighbor!==proposer&&!areAllied(recipient,neighbor)){
        neighbors.add(neighbor);
      }
    }
  }
  for(const neighbor of neighbors)strongestNeighbor=Math.max(strongestNeighbor,allianceStrength(neighbor));
  const relativeStrength=Math.min(1,offered/Math.max(1,own));
  const threat=strongestNeighbor>own?Math.min(1,(strongestNeighbor-own)/Math.max(1,own)):0;
  return 0.15+0.45*relativeStrength+0.3*threat;
}

function formAlliance(first,second){
  const valid=validateAlliance(first,second);
  if(!valid.success)return valid;
  alliances.get(first).add(second);
  alliances.get(second).add(first);
  return {success:true,message:`${nationName(second)} accepted the defensive alliance.`};
}

function offerAlliance(first,second){
  const valid=validateAlliance(first,second);
  if(!valid.success)return valid;
  if(second===me){
    if(pendingAllianceProposal!==null)return {success:false,message:'Another alliance proposal is awaiting your response.'};
    pendingAllianceProposal=first;
    showAllianceProposal();
    return {success:true,message:`${nationName(first)} proposed a defensive alliance.`};
  }
  if(window.LAN_HUMAN_NATIONS?.has(second)){
    if(window.LAN_PROPOSALS.some(proposal=>proposal.to===second)){
      return {success:false,message:'That player already has a pending alliance proposal.'};
    }
    window.LAN_PROPOSALS.push({from:first,to:second});
    return {success:true,message:`Alliance proposal sent to ${nationName(second)}.`};
  }
  if(Math.random()>=allianceAcceptanceChance(first,second)){
    return {success:false,message:`${nationName(second)} declined the defensive alliance.`};
  }
  return formAlliance(first,second);
}

function showAllianceProposal(){
  const overlay=$('alliance-overlay');
  overlay.hidden=pendingAllianceProposal===null;
  if(pendingAllianceProposal===null)return;
  const proposer=pendingAllianceProposal;
  $('alliance-own-flag').src=getNationFlagPath(me);
  $('alliance-own-flag').alt=`${nationName(me)} flag`;
  $('alliance-proposer-flag').src=getNationFlagPath(proposer);
  $('alliance-proposer-flag').alt=`${nationName(proposer)} flag`;
  $('alliance-description').textContent=`${nationName(proposer)} proposes a defensive alliance with ${nationName(me)}.`;
  $('alliance-accept').focus();
}

function respondToAlliance(accept){
  if(pendingAllianceProposal===null)return;
  const proposer=pendingAllianceProposal;
  pendingAllianceProposal=null;
  showAllianceProposal();
  const result=accept?formAlliance(proposer,me):{success:false,message:`You declined ${nationName(proposer)}'s alliance proposal.`};
  showBattleMessage(sel,result.success?`You accepted ${nationName(proposer)}'s defensive alliance.`:result.message);
  render({regionIds:[],updateBorders:false,updateLabels:false});
}

$('alliance-accept').addEventListener('click',()=>respondToAlliance(true));
$('alliance-decline').addEventListener('click',()=>respondToAlliance(false));
$('alliance-overlay').addEventListener('keydown',event=>{
  if(event.key!=='Tab')return;
  const first=$('alliance-accept'),last=$('alliance-decline');
  if(event.shiftKey&&document.activeElement===first){
    event.preventDefault();
    last.focus();
  }else if(!event.shiftKey&&document.activeElement===last){
    event.preventDefault();
    first.focus();
  }
});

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
  const war={attacker,defender,attackers:new Set([attacker]),defenders,goal,days:0,
    attackerRegions:new Set(regionIdsByOwner.get(attacker)),
    defenderRegions:new Set([...defenders].flatMap(id=>[...regionIdsByOwner.get(id)]))};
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
  if(window.LAN_MODE){
    for(const [nationId,profile] of Object.entries(window.LAN_PROFILES)){
      if(nationId===me)continue;
      const opponents=war.attackers.has(nationId)?war.defenders:
        war.defenders.has(nationId)?war.attackers:null;
      if(!opponents)continue;
      if(profile.justifiedWarGoals)profile.justifiedWarGoals=profile.justifiedWarGoals.filter(([id])=>!opponents.has(id));
      if(profile.warGoalJustifications)profile.warGoalJustifications=profile.warGoalJustifications.filter(([id])=>!opponents.has(id));
    }
  }
  if(window.AI_MILITARY){
    war.attackers.forEach(attacker=>war.defenders.forEach(defender=>{
      window.AI_MILITARY.endWar(attacker,defender,true);
    }));
    refreshWarFrontlines();
  }
  return true;
}

function transferWarGoalRegions(winner,defender,goal){
  const claimed=goal
    ?(goal.annexFully?[...regionIdsByOwner.get(defender)]:[...goal.regionIds])
      .filter(id=>owner[id]===defender)
    :[];
  const transferredRegions=new Set(claimed);
  claimed.forEach(id=>setRegionOwner(id,winner,transferredRegions));
  window.POPULATION_DATA.updateControlledPopulations(owner);
  return claimed;
}

function getAIBorderWarGoal(attacker,defender){
  const borderRegions=new Set();
  for(const regionId of regionIdsByOwner.get(attacker)){
    for(const neighborId of neighborsByRegion.get(regionId)||[]){
      if(owner[neighborId]===defender)borderRegions.add(neighborId);
    }
  }
  return borderRegions;
}

function startAIWarJustification(attacker,defender,annexFully){
  if(attacker===me||window.LAN_HUMAN_NATIONS?.has(attacker)||attacker===defender||!regionIdsByOwner.get(attacker)?.size
    ||!regionIdsByOwner.get(defender)?.size||aiWarJustifications.has(attacker)
    ||nationHasWar(attacker)||nationHasWar(defender)||areAllied(attacker,defender)
    ||!nationsBorder(attacker,defender))return false;
  aiWarJustifications.set(attacker,{defender,annexFully,remainingDays:90});
  if(defender===me){
    showBattleMessage(sel,`${nationName(attacker)} is justifying a war goal against you.`);
  }
  return true;
}

function getWarTerritoryScore(war){
  let attackerLosses=0,defenderLosses=0;
  for(const regionId of war.attackerRegions){
    if(war.defenders.has(owner[regionId]))attackerLosses++;
  }
  for(const regionId of war.defenderRegions){
    if(war.attackers.has(owner[regionId]))defenderLosses++;
  }
  return {attackerLosses,defenderLosses};
}

function resetDiplomacy(){
  worldWars.clear();
  alliances.forEach(partners=>partners.clear());
  aiWarJustifications.clear();
  pendingAllianceProposal=null;
  showAllianceProposal();
}

function processWorldDiplomacy(date){
  let changed=false;
  const transferred=[];
  for(const war of [...worldWars]){
    war.days++;
    const playerInvolved=war.attackers.has(me)||war.defenders.has(me);
    const attackerExists=regionIdsByOwner.get(war.attacker).size>0;
    const defenderExists=regionIdsByOwner.get(war.defender).size>0;
    if(war.attacker!==me&&!window.LAN_HUMAN_NATIONS?.has(war.attacker)&&war.goal&&attackerExists
      &&(!defenderExists||calculateSurrenderProgress(war.defender,war.attackers)>=80)){
      endWorldWar(war);
      transferred.push(...transferWarGoalRegions(war.attacker,war.defender,war.goal));
      if(playerInvolved){
        peaceOptions.hidden=true;
        showBattleMessage(sel,`${nationName(war.attacker)} enforced its war demands.`);
      }
      changed=true;
      continue;
    }
    if(war.days>=365){
      const {attackerLosses,defenderLosses}=getWarTerritoryScore(war);
      if((war.attacker!==me&&!window.LAN_HUMAN_NATIONS?.has(war.attacker)&&defenderLosses>=attackerLosses)
        ||(war.defender!==me&&!window.LAN_HUMAN_NATIONS?.has(war.defender)&&attackerLosses>=defenderLosses)){
        endWorldWar(war);
        if(playerInvolved){
          peaceOptions.hidden=true;
          showBattleMessage(sel,`${nationName(war.attacker)} and ${nationName(war.defender)} made white peace.`);
        }
        changed=true;
      }
    }
  }
  for(const [attacker,justification] of aiWarJustifications){
    const defender=justification.defender;
    if(!regionIdsByOwner.get(attacker)?.size||!regionIdsByOwner.get(defender)?.size
      ||nationHasWar(attacker)||nationHasWar(defender)||areAllied(attacker,defender)
      ||!nationsBorder(attacker,defender)){
      aiWarJustifications.delete(attacker);
      continue;
    }
    justification.remainingDays--;
    if(justification.remainingDays>0)continue;
    aiWarJustifications.delete(attacker);
    const goal={regionIds:getAIBorderWarGoal(attacker,defender),annexFully:justification.annexFully};
    const result=startWorldWar(attacker,defender,goal);
    if(result.success){
      changed=true;
      if(result.war.defenders.has(me)){
        const message=defender===me
          ?`${nationName(attacker)} declared war on you. Your defensive allies joined the war.`
          :`${nationName(attacker)} declared war on ${nationName(defender)}. Your defensive alliance joins the war.`;
        showBattleMessage(sel,message);
      }
    }else{
      console.error(`AI war declaration failed: ${result.message}`);
    }
  }
  refreshWarFrontlines();
  if(date.getUTCDate()===1){
    const candidates=[];
    const allianceProposers=[];
    const livingNations=[...regionIdsByOwner].filter(([,regions])=>regions.size).map(([id])=>id);
    for(const [nationId,regionIds] of regionIdsByOwner){
      if(nationId===me||window.LAN_HUMAN_NATIONS?.has(nationId)||!regionIds.size||nationHasWar(nationId))continue;
      allianceProposers.push(nationId);
      const neighbours=new Set();
      for(const regionId of regionIds){
        for(const neighborId of neighborsByRegion.get(regionId)||[]){
          const other=owner[neighborId];
          if(other&&other!==nationId&&regionIdsByOwner.get(other)?.size)neighbours.add(other);
        }
      }
      for(const other of neighbours){
        if(!areAllied(nationId,other)&&!nationHasWar(other)){
          if(!aiWarJustifications.has(nationId))candidates.push([nationId,other]);
        }
      }
    }
    if(date.getUTCMonth()===0&&allianceProposers.length&&Math.random()<0.25){
      const first=allianceProposers[Math.floor(Math.random()*allianceProposers.length)];
      const targets=livingNations.filter(id=>validateAlliance(first,id).success
        &&(id!==me||pendingAllianceProposal===null));
      if(targets.length){
        const second=targets[Math.floor(Math.random()*targets.length)];
        if(offerAlliance(first,second).success)changed=true;
      }
    }
    if(candidates.length&&Math.random()<0.5){
      const [attacker,defender]=candidates[Math.floor(Math.random()*candidates.length)];
      if(startAIWarJustification(attacker,defender,Math.random()<0.5))changed=true;
    }
  }
  if(changed)render({regionIds:transferred,updateBorders:transferred.length>0,updateLabels:transferred.length>0});
}
