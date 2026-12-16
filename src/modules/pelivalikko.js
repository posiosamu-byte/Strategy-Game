// Pelivalikko käsittelee maan valinnan ja siirtymisen kartalle.
const gameMenu=$('game-menu');
const saveManagerOverlay=$('save-manager-overlay');
const gameMenuButtons=[
  $('game-menu-resume'),$('game-menu-save'),$('game-menu-reset'),$('game-menu-main')
];
let gameMenuPreviousFocus=null;

function showEndScreen(result){
  if(result==='lost'){
    $('end-screen').hidden=false;
    $('end-screen-title').focus();
    return;
  }
  window.top.location.href=new URL(`../loppunaytto.html?result=${encodeURIComponent(result)}`,window.location.href).href;
}

function closeGameMenu(){
  gameMenu.hidden=true;
  if(gameMenuPreviousFocus)gameMenuPreviousFocus.focus();
}

function openGameMenu(){
  gameMenuPreviousFocus=document.activeElement;
  gameMenu.hidden=false;
  gameMenuButtons[0].focus();
}

gameMenuButtons[0].addEventListener('click',closeGameMenu);
gameMenuButtons[2].addEventListener('click',()=>{
  window.top.location.href=new URL('../valikko.html',window.location.href).href;
});
gameMenuButtons[3].addEventListener('click',()=>{
  window.top.location.href=new URL('../paa_valikko.html',window.location.href).href;
});
gameMenu.addEventListener('click',event=>{
  if(event.target===gameMenu)closeGameMenu();
});

function handleGameMenuKey(event){
  if(isMapPreview)return;
  if(event.key==='Tab'&&!gameMenu.hidden){
    const first=gameMenuButtons[0],last=gameMenuButtons[gameMenuButtons.length-1];
    if(event.shiftKey&&document.activeElement===first){
      event.preventDefault();
      last.focus();
    }else if(!event.shiftKey&&document.activeElement===last){
      event.preventDefault();
      first.focus();
    }
    return;
  }
  if(event.key!=='Escape'||event.repeat)return;
  if(event.currentTarget!==document){
    event.preventDefault();
    event.stopPropagation();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    return;
  }
  if(!saveManagerOverlay.hidden){
    event.preventDefault();
    saveManagerOverlay.hidden=true;
    $('game-menu-save').focus();
    return;
  }
  if(!gameMenu.hidden){
    event.preventDefault();
    closeGameMenu();
    return;
  }
  if(!$('alliance-overlay').hidden){
    event.preventDefault();
    return;
  }
  if(pendingConstructionPlacement||!constructionOverlay.hidden||!managementPanel.hidden
    ||!troopInterfaceOverlay.hidden||!lawsOverlay.hidden||!rankingsOverlay.hidden||!economyOverlay.hidden
    ||supportOrdersActive)return;
  if(!peaceOptions.hidden){
    event.preventDefault();
    peaceOptions.hidden=true;
    return;
  }
  event.preventDefault();
  openGameMenu();
}

const gameMenuDocuments=new WeakSet();
function listenForGameMenuKeys(doc){
  if(gameMenuDocuments.has(doc))return;
  gameMenuDocuments.add(doc);
  doc.addEventListener('keydown',handleGameMenuKey,true);
  doc.addEventListener('load',event=>{
    if(event.target.tagName==='IFRAME'&&event.target.contentDocument){
      listenForGameMenuKeys(event.target.contentDocument);
    }
  },true);
  doc.querySelectorAll('iframe').forEach(frame=>{
    if(frame.contentDocument)listenForGameMenuKeys(frame.contentDocument);
  });
}
listenForGameMenuKeys(document);
