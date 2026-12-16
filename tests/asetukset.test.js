const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','src','modules','asetukset.js'),'utf8');

function createPage(store=new Map(),failStorage=false){
  const elements={},classes=new Set(),errors=[];
  for(const id of ['settings-notifications','settings-country-labels','settings-error','event-notification','combat-toast']){
    elements[id]={hidden:false,checked:false,textContent:'',listeners:{},
      addEventListener(type,fn){this.listeners[type]=fn;},
      change(checked){this.checked=checked;this.listeners.change();}};
  }
  const document={getElementById:id=>elements[id],
    documentElement:{classList:{toggle:(name,on)=>on?classes.add(name):classes.delete(name)}}};
  const window={listeners:{},addEventListener(type,fn){this.listeners[type]=fn;}};
  const localStorage={
    getItem:key=>{if(failStorage)throw new Error('Storage unavailable');return store.get(key)||null;},
    setItem:(key,value)=>{if(failStorage)throw new Error('Storage unavailable');store.set(key,value);}
  };
  vm.runInNewContext(source,{window,document,localStorage,console:{error:(...args)=>errors.push(args)}});
  return {elements,classes,window,store,errors};
}

test('notification and map label preferences persist and update immediately',()=>{
  const page=createPage();
  assert.equal(page.window.WarfrontSettings.notificationsEnabled(),true);
  page.elements['settings-notifications'].change(false);
  assert.equal(page.window.WarfrontSettings.notificationsEnabled(),false);
  assert.equal(page.elements['event-notification'].hidden,true);
  assert.equal(page.elements['combat-toast'].hidden,true);
  page.elements['settings-country-labels'].change(false);
  assert.equal(page.classes.has('hide-country-labels'),true);
  const next=createPage(page.store);
  assert.equal(next.elements['settings-notifications'].checked,false);
  assert.equal(next.classes.has('hide-country-labels'),true);
  next.elements['settings-notifications'].change(true);
  next.elements['settings-country-labels'].change(true);
  assert.equal(next.window.WarfrontSettings.notificationsEnabled(),true);
  assert.equal(next.classes.has('hide-country-labels'),false);
  assert.equal(next.elements['event-notification'].hidden,true);
});

test('settings sync from another tab and report storage errors',()=>{
  const store=new Map(),page=createPage(store);
  store.set('warfront-game-settings',JSON.stringify({notifications:false,countryLabels:false}));
  page.window.listeners.storage({key:'warfront-game-settings'});
  assert.equal(page.window.WarfrontSettings.notificationsEnabled(),false);
  assert.equal(page.classes.has('hide-country-labels'),true);
  const unavailable=createPage(new Map(),true);
  assert.equal(unavailable.elements['settings-error'].hidden,false);
  unavailable.elements['settings-notifications'].change(false);
  assert.equal(unavailable.window.WarfrontSettings.notificationsEnabled(),false);
  assert.match(unavailable.elements['settings-error'].textContent,/could not be saved/i);
  assert.equal(unavailable.errors.length,2);
});
