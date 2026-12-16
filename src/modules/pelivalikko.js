// Pelivalikko käsittelee maan valinnan ja siirtymisen kartalle.
const gameMenu=$('game-menu');
const gameMenuCard=$('game-menu-card'),settingsCard=$('settings-card');
const saveManagerOverlay=$('save-manager-overlay');
const gameMenuButtons=[
  $('game-menu-resume'),$('game-menu-save'),$('game-menu-reset'),$('game-menu-main')
];
const settingsCategories=['audio','notifications','display'];
const settingsTabs=settingsCategories.map(category=>$(`settings-tab-${category}`));
const settingsPanels=settingsCategories.map(category=>$(`settings-panel-${category}`));
let activeSettingsTab=0;
let gameMenuPreviousFocus=null;

function closeGameMenu(){
  gameMenu.hidden=true;
  settingsCard.hidden=true;
  gameMenuCard.hidden=false;
  if(gameMenuPreviousFocus)gameMenuPreviousFocus.focus();
}

function openGameMenu(){
  gameMenuPreviousFocus=document.activeElement;
  gameMenu.hidden=false;
  gameMenuButtons[0].focus();
}

function openGameSettings(){
  gameMenuCard.hidden=true;
  settingsCard.hidden=false;
  settingsTabs[activeSettingsTab].focus();
}

function closeGameSettings(){
  settingsCard.hidden=true;
  gameMenuCard.hidden=false;
  $('game-menu-settings').focus();
}

function selectSettingsTab(index){
  activeSettingsTab=index;
  settingsTabs.forEach((tab,i)=>{
    tab.setAttribute('aria-selected',String(i===index));
    tab.tabIndex=i===index?0:-1;
    settingsPanels[i].hidden=i!==index;
  });
}
settingsTabs.forEach((tab,index)=>{
  tab.addEventListener('click',()=>selectSettingsTab(index));
  tab.addEventListener('keydown',event=>{
    let next;
    if(event.key==='ArrowRight')next=(index+1)%settingsTabs.length;
    else if(event.key==='ArrowLeft')next=(index+settingsTabs.length-1)%settingsTabs.length;
    else if(event.key==='Home')next=0;
    else if(event.key==='End')next=settingsTabs.length-1;
    else return;
    event.preventDefault();
    selectSettingsTab(next);
    settingsTabs[next].focus();
  });
});
$('game-menu-settings').addEventListener('click',openGameSettings);
$('settings-back').addEventListener('click',closeGameSettings);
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
    const first=settingsCard.hidden?gameMenuButtons[0]:settingsTabs[activeSettingsTab];
    const last=settingsCard.hidden?gameMenuButtons[gameMenuButtons.length-1]:$('settings-back');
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
    if(!settingsCard.hidden)closeGameSettings();
    else closeGameMenu();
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
