(function(){
  'use strict';
  const key='warfront-game-settings';
  const defaults={notifications:true,countryLabels:true};
  const notifications=document.getElementById('settings-notifications');
  const countryLabels=document.getElementById('settings-country-labels');
  const error=document.getElementById('settings-error');

  function showError(message,reason){
    console.error(message,reason);
    error.textContent=message;
    error.hidden=false;
  }
  function clearError(){
    error.hidden=true;
    error.textContent='';
  }
  function readSettings(){
    try{
      const saved=localStorage.getItem(key);
      if(!saved)return {...defaults};
      const data=JSON.parse(saved);
      if(!data||typeof data!=='object'
        ||typeof data.notifications!=='boolean'||typeof data.countryLabels!=='boolean'){
        throw new Error('Invalid settings data.');
      }
      return {notifications:data.notifications,countryLabels:data.countryLabels};
    }catch(reason){
      showError('Settings could not be loaded; defaults are in use.',reason);
      return {...defaults};
    }
  }
  let settings=readSettings();
  function applySettings(){
    notifications.checked=settings.notifications;
    countryLabels.checked=settings.countryLabels;
    document.documentElement.classList.toggle('hide-country-labels',!settings.countryLabels);
    if(!settings.notifications){
      document.getElementById('event-notification').hidden=true;
      document.getElementById('combat-toast').hidden=true;
    }
  }
  function saveSettings(){
    applySettings();
    try{
      localStorage.setItem(key,JSON.stringify(settings));
      clearError();
    }catch(reason){
      showError('Settings could not be saved in this browser.',reason);
    }
  }
  notifications.addEventListener('change',()=>{
    settings.notifications=notifications.checked;
    saveSettings();
  });
  countryLabels.addEventListener('change',()=>{
    settings.countryLabels=countryLabels.checked;
    saveSettings();
  });
  window.addEventListener('storage',event=>{
    if(event.key!==key&&event.key!==null)return;
    clearError();
    settings=readSettings();
    applySettings();
  });
  window.WarfrontSettings={notificationsEnabled:()=>settings.notifications};
  applySettings();
})();
