const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'pelivalikko.js'), 'utf8');

function createGameMenu() {
  const ctx = vm.createContext({ URL });
  vm.runInContext(`
    class Element {
      constructor() { this.hidden = true; this.listeners = {}; this.attributes = {}; }
      addEventListener(type, fn) { this.listeners[type] = fn; }
      setAttribute(name, value) { this.attributes[name] = value; }
      focus() { document.activeElement = this; }
      click() { this.listeners.click({target: this}); }
    }
    class KeyboardEvent {
      constructor(type, options) { this.type = type; Object.assign(this, options); }
      preventDefault() { this.defaultPrevented = true; }
      stopPropagation() { this.stopped = true; }
    }
    class Document {
      constructor() { this.listeners = {}; this.frames = []; }
      addEventListener(type, fn) { this.listeners[type] = fn; }
      querySelectorAll() { return this.frames; }
      dispatchEvent(event) { event.currentTarget = this; this.listeners[event.type](event); }
    }
    const document = new Document(), child = new Document();
    document.frames.push({contentDocument: child});
    const ids = [
      'game-menu', 'game-menu-resume', 'game-menu-save', 'game-menu-reset',
      'game-menu-main', 'save-manager-overlay', 'alliance-overlay', 'game-menu-card', 'settings-card',
      'game-menu-settings', 'settings-back', 'settings-tab-audio', 'settings-tab-notifications',
      'settings-tab-display', 'settings-panel-audio', 'settings-panel-notifications', 'settings-panel-display'
    ];
    const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
    elements['save-manager-overlay'].hidden = true;
    elements['game-menu-card'].hidden = false;
    elements['settings-panel-audio'].hidden = false;
    const $ = id => elements[id];
    const window = {location: {href: 'http://localhost/map/kartta.html?country=de'}, top: {location: {}}};
    let isMapPreview = false, pendingConstructionPlacement = null, supportOrdersActive = false;
    const constructionOverlay = new Element(), managementPanel = new Element();
    const troopInterfaceOverlay = new Element();
    const lawsOverlay = new Element(), rankingsOverlay = new Element(), economyOverlay = new Element();
    const peaceOptions = new Element();
    document.activeElement = new Element();
    const originalFocus = document.activeElement;
    ${source}
    function key(target, key, extra = {}) {
      const event = new KeyboardEvent('keydown', {key, ...extra});
      target.dispatchEvent(event);
      return event;
    }
  `, ctx);
  return ctx;
}

test('Escape toggles the menu and restores focus; Tab stays inside', () => {
  const ctx = createGameMenu();
  vm.runInContext("key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), false);
  assert.equal(vm.runInContext('document.activeElement === gameMenuButtons[0]', ctx), true);
  vm.runInContext("key(document, 'Tab', {shiftKey:true})", ctx);
  assert.equal(vm.runInContext('document.activeElement === gameMenuButtons[3]', ctx), true);
  vm.runInContext("key(document, 'Tab')", ctx);
  assert.equal(vm.runInContext('document.activeElement === gameMenuButtons[0]', ctx), true);
  vm.runInContext("key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), true);
  assert.equal(vm.runInContext('document.activeElement === originalFocus', ctx), true);
});

test('settings opens from the game menu, traps focus and returns with Escape', () => {
  const ctx = createGameMenu();
  vm.runInContext("key(document,'Escape'); elements['game-menu-settings'].click()",ctx);
  assert.equal(vm.runInContext('gameMenu.hidden',ctx),false);
  assert.equal(vm.runInContext('gameMenuCard.hidden && !settingsCard.hidden',ctx),true);
  assert.equal(vm.runInContext("document.activeElement===elements['settings-tab-audio']",ctx),true);
  vm.runInContext("key(document,'Tab',{shiftKey:true})",ctx);
  assert.equal(vm.runInContext("document.activeElement===elements['settings-back']",ctx),true);
  vm.runInContext("key(document,'Tab'); key(document,'Escape')",ctx);
  assert.equal(vm.runInContext('!gameMenuCard.hidden && settingsCard.hidden',ctx),true);
  assert.equal(vm.runInContext("document.activeElement===elements['game-menu-settings']",ctx),true);
  vm.runInContext("elements['game-menu-settings'].click(); elements['settings-back'].click(); key(document,'Escape')",ctx);
  assert.equal(vm.runInContext('gameMenu.hidden',ctx),true);
  assert.equal(vm.runInContext('document.activeElement===originalFocus',ctx),true);
});

test('settings category buttons switch panels and support keyboard navigation', () => {
  const ctx=createGameMenu();
  vm.runInContext("key(document,'Escape'); elements['game-menu-settings'].click(); elements['settings-tab-notifications'].click()",ctx);
  assert.equal(vm.runInContext("settingsPanels[0].hidden && !settingsPanels[1].hidden && settingsPanels[2].hidden",ctx),true);
  assert.equal(vm.runInContext("settingsTabs[1].attributes['aria-selected']",ctx),'true');
  assert.equal(vm.runInContext('settingsTabs[1].tabIndex',ctx),0);
  vm.runInContext("settingsTabs[1].listeners.keydown(new KeyboardEvent('keydown',{key:'ArrowRight'}))",ctx);
  assert.equal(vm.runInContext("document.activeElement===settingsTabs[2] && !settingsPanels[2].hidden",ctx),true);
  vm.runInContext("key(document,'Tab',{shiftKey:true})",ctx);
  assert.equal(vm.runInContext("document.activeElement===elements['settings-back']",ctx),true);
  vm.runInContext("key(document,'Tab')",ctx);
  assert.equal(vm.runInContext('document.activeElement===settingsTabs[2]',ctx),true);
  vm.runInContext("settingsTabs[2].listeners.keydown(new KeyboardEvent('keydown',{key:'Home'}))",ctx);
  assert.equal(vm.runInContext("document.activeElement===settingsTabs[0] && !settingsPanels[0].hidden",ctx),true);
});

test('Escape closes save management before closing the game menu', () => {
  const ctx = createGameMenu();
  vm.runInContext("key(document, 'Escape'); saveManagerOverlay.hidden=false; key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('saveManagerOverlay.hidden', ctx), true);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), false);
  assert.equal(vm.runInContext('document.activeElement === gameMenuButtons[1]', ctx), true);
});

test('Escape works from a game iframe but leaves existing panels to their handlers', () => {
  const ctx = createGameMenu();
  vm.runInContext("managementPanel.hidden=false; key(child, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), true);
  vm.runInContext("managementPanel.hidden=true; key(child, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), false);
  vm.runInContext("key(child, 'Escape'); peaceOptions.hidden=false; key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('peaceOptions.hidden && gameMenu.hidden', ctx), true);
  vm.runInContext("isMapPreview=true; key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), true);
});

test('Escape leaves the country rankings to their close handler', () => {
  const ctx = createGameMenu();
  vm.runInContext("rankingsOverlay.hidden=false; key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), true);
});

test('Escape leaves the economy screen to its close handler', () => {
  const ctx = createGameMenu();
  vm.runInContext("economyOverlay.hidden=false; key(document, 'Escape')", ctx);
  assert.equal(vm.runInContext('gameMenu.hidden', ctx), true);
});

test('reset and main menu navigate the whole campaign to their respective screens', () => {
  const ctx = createGameMenu();
  vm.runInContext('gameMenuButtons[2].click()', ctx);
  assert.equal(vm.runInContext('window.top.location.href', ctx), 'http://localhost/valikko.html');
  vm.runInContext('gameMenuButtons[3].click()', ctx);
  assert.equal(vm.runInContext('window.top.location.href', ctx), 'http://localhost/paa_valikko.html');
});

test('opening the menu blocks game time and missile updates without changing the pause state', () => {
  const events = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'tapahtumat.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = events.indexOf('setInterval(()=>{\n  const menuOpen=');
  const end = events.indexOf('},100);', start);
  assert.ok(start >= 0 && end > start);
  const ctx = vm.createContext({window:{}});
  vm.runInContext(`
    const menu={hidden:false}, alliance={hidden:true}, calls=[], document={hidden:false};
    const $=id=>id==='alliance-overlay'?alliance:menu;
    const GameTime={state:{paused:false},tick:blocked=>{calls.push(['tick',blocked]);return false;}};
    function updateSupportMissilePositions(){calls.push(['missiles']);}
    function postTimeState(){}
    let runInterval;
    function setInterval(fn){runInterval=fn;}
    ${events.slice(start,end+7)}
    runInterval();
  `, ctx);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(calls)', ctx)), [['tick', true]]);
  assert.equal(vm.runInContext('GameTime.state.paused', ctx), false);
  vm.runInContext('menu.hidden=true; runInterval()', ctx);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(calls.slice(1))', ctx)),
    [['tick', false], ['missiles']]);
  vm.runInContext('alliance.hidden=false; runInterval()', ctx);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(calls.slice(3))', ctx)), [['tick', true]]);
});

test('LAN time runs only during the automatic round advance', () => {
  const events = fs.readFileSync(path.join(__dirname, '..', 'src', 'modules', 'tapahtumat.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = events.indexOf('setInterval(()=>{\n  const menuOpen=');
  const end = events.indexOf('},100);', start);
  assert.ok(start >= 0 && end > start);
  const ctx = vm.createContext({});
  vm.runInContext(`
    const calls=[],document={hidden:true};
    const window={LAN_MODE:true,LAN_ROUND_TARGET:null,LAN_AFTER_CLOCK_TICK:()=>calls.push(['finish'])};
    const $=()=>({hidden:false});
    const GameTime={state:{timestamp:0},tick:(blocked,limit)=>{calls.push(['tick',blocked,limit]);return false;}};
    function updateSupportMissilePositions(){calls.push(['missiles']);}
    function postTimeState(){}
    let runInterval;
    function setInterval(fn){runInterval=fn;}
    ${events.slice(start,end+7)}
    runInterval();
    window.LAN_ROUND_TARGET=86400000;
    runInterval();
  `, ctx);
  assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(calls)', ctx)), [
    ['tick', true, null], ['tick', false, 1], ['finish'], ['missiles']
  ]);
});
