'use strict';

if (window.LAN_MODE) {
  const session=window.LAN_SESSION;
  $('game-menu-save').hidden=true;
  const overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;z-index:100000;display:grid;place-items:center;background:#10171eea;color:#eef1f3;font:18px Georgia,serif;text-align:center;padding:24px';
  const message=document.createElement('p');
  const retry=document.createElement('button');
  retry.textContent='Retry turn handoff';
  retry.dataset.lanRetry='';
  retry.hidden=true;
  const leaveGame=document.createElement('button');
  leaveGame.textContent='Leave game';
  leaveGame.dataset.lanRetry='';
  leaveGame.style.cssText='display:block;margin:18px auto 0;padding:8px 16px;font:bold 15px Georgia,serif;cursor:pointer';
  const content=document.createElement('div');
  content.append(message,retry,leaveGame);
  overlay.append(content);
  document.body.append(overlay);
  const endTurn=document.createElement('button');
  endTurn.textContent='End turn';
  endTurn.style.cssText='position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;padding:10px 20px;font:bold 16px Georgia,serif;background:#c7d0d6;color:#1a1f23;border:1px solid #7e8992;border-radius:4px;cursor:pointer';
  endTurn.hidden=true;
  document.body.append(endTurn);

  const ROUND_DAYS=14,DAY_MS=86400000;
  let revision=null,localTurn=false,pending=null,polling=false,turnEnding=false,lastPlayer=false;
  const disabledElements=new Set();
  function waiting(text){
    window.LAN_TURN_ACTIVE=false;
    for(const element of document.body.children){
      if(element!==overlay&&!element.inert){
        element.inert=true;
        disabledElements.add(element);
      }
    }
    if(document.activeElement instanceof HTMLElement&&!overlay.contains(document.activeElement)){
      document.activeElement.blur();
    }
    overlay.style.display='grid';
    message.textContent=text;
    endTurn.hidden=true;
    leaveDuringTurn.hidden=true;
  }
  function showTurnControls(){
    for(const element of disabledElements)element.inert=false;
    disabledElements.clear();
    window.LAN_TURN_ACTIVE=true;
    overlay.style.display='none';
    endTurn.hidden=false;
    leaveDuringTurn.hidden=false;
  }
  async function lanRequest(path,options={}){
    const response=await fetch(`/api/lan/rooms/${session.code}${path}`,{
      ...options,
      headers:{...options.headers,Authorization:`Bearer ${session.token}`}
    });
    const text=await response.text();
    let data={};
    try{data=text?JSON.parse(text):{};}catch(error){data={};}
    if(!response.ok)throw new Error(data.error||`Server returned ${response.status}.`);
    return data;
  }
  let leavingGame=false;
  async function leaveRoom(){
    if(leavingGame)return;
    if(!confirm('Leave the LAN game? You will be removed from the room.'))return;
    leavingGame=true;
    leaveGame.disabled=true;
    try{await lanRequest('/leave',{method:'POST',keepalive:true});}
    catch(error){console.error('Could not tell the server about leaving:',error);}
    sessionStorage.removeItem('warfront-lan-room');
    window.location.href='../lan.html';
  }
  leaveGame.addEventListener('click',leaveRoom);
  const leaveDuringTurn=document.createElement('button');
  leaveDuringTurn.textContent='Leave game';
  leaveDuringTurn.style.cssText='position:fixed;top:12px;left:calc(50% + 100px);z-index:99999;padding:10px 14px;font:bold 14px Georgia,serif;background:#3a2a2a;color:#eef1f3;border:1px solid #7e8992;border-radius:4px;cursor:pointer';
  leaveDuringTurn.hidden=true;
  document.body.append(leaveDuringTurn);
  leaveDuringTurn.addEventListener('click',leaveRoom);
  function saveLanSnapshot(){
    const snapshot=gameSaveState();
    snapshot.data.lanProposals=structuredClone(window.LAN_PROPOSALS);
    snapshot.data.lanProfiles=structuredClone(window.LAN_PROFILES);
    return snapshot;
  }
  function newRequestId(){
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
  function activate(world){
    if(world.snapshot.playerId!==session.nationId)throw new Error('The server returned another player’s state.');
    const proposals=world.snapshot.data.lanProposals;
    if(proposals!==undefined&&!Array.isArray(proposals))throw new Error('The saved alliance proposals are invalid.');
    window.LAN_PROPOSALS=structuredClone(proposals||[]);
    window.LAN_PROFILES=structuredClone(world.profiles);
    restoreGameSave(world.snapshot);
    if(!pendingAllianceProposal){
      const index=window.LAN_PROPOSALS.findIndex(proposal=>proposal.to===me);
      if(index>=0){
        pendingAllianceProposal=window.LAN_PROPOSALS.splice(index,1)[0].from;
        showAllianceProposal();
      }
    }
    revision=world.revision;
    localTurn=true;
    lastPlayer=world.players[world.players.length-1].nationId===session.nationId;
    showTurnControls();
  }
  async function refresh(){
    if(polling||pending||turnEnding||!session)return;
    polling=true;
    try{
      const room=(await lanRequest('')).room;
      if(!room.started){
        if(!session.host){waiting('Waiting for the host to start the game.');return;}
        for(const player of session.players){
          if(player.nationId===me)continue;
          window.LAN_PROFILES[player.nationId]={
            laws:{conscription:3,taxation:20,corporateTax:0},manpowerSpent:0,
            randomEvents:{version:2,daysUntil:randomEventDelay(),pending:null,active:[],lastEvent:null}
          };
        }
        GameTime.restore({timestamp:GameTime.state.timestamp,speed:2,paused:true,dayProgress:0});
        await lanRequest('/start',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({snapshot:saveLanSnapshot()})
        });
      }
      const world=await lanRequest('/world');
      if(world.turnNation===session.nationId){
        if(!localTurn)activate(world);
        else if(world.revision!==revision)waiting('The game changed unexpectedly. Return to the room and reload.');
        else {
          showTurnControls();
        }
      }else{
        if(localTurn)throw new Error('Your turn changed before your state was submitted.');
        revision=world.revision;
        const player=world.players.find(item=>item.nationId===world.turnNation);
        waiting(`Waiting for ${player?player.name:world.turnNation} to finish their turn.`);
      }
    }catch(error){
      console.error('LAN synchronization failed:',error);
      waiting(`Connection problem: ${error.message}`);
    }finally{
      polling=false;
    }
  }
  async function submitTurn(){
    if(!pending)return;
    retry.hidden=true;
    try{
      await lanRequest('/turn',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(pending)
      });
      pending=null;
      localTurn=false;
      turnEnding=false;
      await refresh();
    }catch(error){
      console.error('LAN turn handoff failed:',error);
      waiting(`Turn was not confirmed: ${error.message}`);
      retry.hidden=false;
    }
  }
  function prepareHandoff(){
    try{
      pending={requestId:newRequestId(),revision,snapshot:saveLanSnapshot()};
    }catch(error){
      console.error('Could not prepare LAN turn:',error);
      waiting(`Could not prepare the turn: ${error.message}`);
      retry.hidden=false;
      return;
    }
    waiting('Sending your turn...');
    submitTurn();
  }
  window.LAN_AFTER_CLOCK_TICK=()=>{
    const remaining=(window.LAN_ROUND_TARGET-GameTime.state.timestamp)/DAY_MS;
    if(remaining>0){
      message.textContent=`Advancing the round at 2× speed: ${remaining} days remaining.`;
      return;
    }
    if(remaining!==0){
      window.LAN_ROUND_TARGET=null;
      GameTime.state.paused=true;
      waiting('The round clock advanced incorrectly. Reload to restore the last submitted turn.');
      console.error('LAN round clock advanced beyond its target.');
      return;
    }
    window.LAN_ROUND_TARGET=null;
    GameTime.restore({timestamp:GameTime.state.timestamp,speed:2,paused:true,dayProgress:0});
    prepareHandoff();
  };
  endTurn.addEventListener('click',()=>{
    if(!localTurn||pending||turnEnding)return;
    if(pendingAllianceProposal!==null){
      showBattleMessage(null,'Respond to the alliance proposal before ending your turn.');
      return;
    }
    turnEnding=true;
    if(lastPlayer){
      waiting(`Advancing the round at 2× speed: ${ROUND_DAYS} days remaining.`);
      window.LAN_ROUND_TARGET=GameTime.state.timestamp+ROUND_DAYS*DAY_MS;
      GameTime.restore({timestamp:GameTime.state.timestamp,speed:2,paused:false,dayProgress:0});
    }else prepareHandoff();
  });
  retry.addEventListener('click',()=>pending?submitTurn():prepareHandoff());
  function advanceOtherPlayersWarGoals(){
    for(const [nationId,profile] of Object.entries(window.LAN_PROFILES)){
      if(nationId===me)continue;
      for(const [target,justification] of profile.warGoalJustifications||[]){
        if(justification.complete)continue;
        justification.elapsedDays++;
        justification.remainingDays=Math.max(0,justification.totalDays-justification.elapsedDays);
        if(justification.remainingDays===0){
          justification.complete=true;
          profile.justifiedWarGoals=profile.justifiedWarGoals||[];
          const goal={regionIds:justification.regionIds,annexFully:justification.annexFully};
          const index=profile.justifiedWarGoals.findIndex(([id])=>id===target);
          if(index<0)profile.justifiedWarGoals.push([target,goal]);
          else profile.justifiedWarGoals[index]=[target,goal];
        }
      }
    }
  }
  GameTime.onDay(advanceOtherPlayersWarGoals);
  waiting('Connecting to the LAN game...');
  if(session)refresh();
  else waiting('LAN session is missing. Return to the room.');
  setInterval(refresh,2000);
}
