const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'valikko.html'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf("    startButton.addEventListener('click', () => {");
const end = source.indexOf('\n\n    selectCountry(selectedCountry);', start);
assert.ok(start >= 0 && end > start);

test('the published site root opens the main menu under a repository subdirectory', () => {
  const index = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.html'), 'utf8');
  const target = index.match(/<a href="([^"]+)"/);
  assert.ok(target);
  assert.equal(new URL(target[1], 'https://example.test/Strategy-Game/').pathname, '/Strategy-Game/paa_valikko.html');
  assert.match(index, /content="0; url=paa_valikko\.html"/);
  assert.match(index, /window\.location\.replace\('paa_valikko\.html'\)/);
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'src', target[1])));
});

test('local and repository root entries open the main menu', () => {
  const root = path.join(__dirname, '..');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const nginx = fs.readFileSync(path.join(root, 'nginx.conf'), 'utf8');
  assert.match(index, /content="0; url=src\/paa_valikko\.html"/);
  assert.match(index, /window\.location\.replace\('src\/paa_valikko\.html'\)/);
  assert.match(index, /href="src\/paa_valikko\.html"/);
  assert.match(nginx, /^\s*index paa_valikko\.html;/m);
});

function createMenu(origin = 'http://localhost') {
  const context = vm.createContext({});
  vm.runInContext(`
    class Element {
      constructor() {
        this.listeners = new Map();
        this.classes = new Set();
        this.classList = {
          add: name => this.classes.add(name),
          remove: name => this.classes.delete(name),
          contains: name => this.classes.has(name)
        };
      }
      addEventListener(type, callback, options) {
        const listeners = this.listeners.get(type) || [];
        listeners.push({callback, once: options && options.once});
        this.listeners.set(type, listeners);
      }
      removeEventListener(type, callback) {
        this.listeners.set(type, (this.listeners.get(type) || []).filter(item => item.callback !== callback));
      }
      dispatch(type, properties = {}) {
        for (const item of [...(this.listeners.get(type) || [])]) {
          if (item.once) this.removeEventListener(type, item.callback);
          item.callback({target: this, ...properties});
        }
      }
    }
    const startButton = new Element(), transitionScreen = new Element(), game = new Element();
    const label = {textContent: 'Start campaign'}, status = {}, menu = {};
    startButton.querySelector = () => label;
    const messages = [], windowListeners = new Map(), timeouts = new Map();
    let nextTimeoutId = 1;
    const window = {
      location: {origin: ${JSON.stringify(origin)}},
      addEventListener(type, callback) {
        const listeners = windowListeners.get(type) || [];
        listeners.push(callback);
        windowListeners.set(type, listeners);
      },
      removeEventListener(type, callback) {
        windowListeners.set(type, (windowListeners.get(type) || []).filter(item => item !== callback));
      },
      dispatch(type, properties = {}) {
        (windowListeners.get(type) || []).forEach(callback => callback(properties));
      },
      setTimeout(callback) {
        const id = nextTimeoutId++;
        timeouts.set(id, callback);
        return id;
      },
      clearTimeout(id) { timeouts.delete(id); },
      runTimeout() {
        const [id, callback] = timeouts.entries().next().value;
        timeouts.delete(id);
        callback();
      }
    };
    game.focus = () => { game.focused = true; };
    game.contentWindow = {postMessage: (message, origin) => messages.push({message, origin})};
    const selectedCountry = 'fi';
    let pendingSaveState = null;
    ${source.slice(start, end)}
  `, context);
  return context;
}

test('campaign loads after fading to black and zooms only after fading out', () => {
  const ctx = createMenu();
  vm.runInContext("startButton.dispatch('click')", ctx);
  assert.equal(vm.runInContext('game.src', ctx), undefined);
  assert.equal(vm.runInContext("transitionScreen.classList.contains('active')", ctx), true);

  vm.runInContext("transitionScreen.dispatch('transitionend', {propertyName:'opacity'})", ctx);
  assert.equal(vm.runInContext('game.src', ctx), 'map/kartta.html?country=fi&v=military-ui&panel=decisions&cursor=crosshair&troops=expanded&popups=map&hud=manpower&income=balanced&prices=discount&rankings=1&ai-war-goals=1');
  assert.equal(vm.runInContext('messages.length', ctx), 0);

  vm.runInContext(`
    window.dispatch('message', {source:{},data:{type:'campaign-map-ready'}});
  `, ctx);
  assert.equal(vm.runInContext('menu.hidden', ctx), undefined);
  vm.runInContext(`
    window.dispatch('message', {source:game.contentWindow,data:{type:'campaign-map-ready'}});
  `, ctx);
  assert.equal(vm.runInContext('menu.hidden', ctx), true);
  assert.equal(vm.runInContext("game.classList.contains('visible')", ctx), true);
  assert.equal(vm.runInContext('game.focused', ctx), true);
  assert.equal(vm.runInContext("transitionScreen.classList.contains('active')", ctx), false);
  assert.equal(vm.runInContext('messages.length', ctx), 0);

  vm.runInContext("transitionScreen.dispatch('transitionend', {propertyName:'opacity'})", ctx);
  assert.equal(vm.runInContext('messages.length', ctx), 1);
  assert.equal(vm.runInContext('messages[0].message.type', ctx), 'start-campaign-zoom');
  assert.equal(vm.runInContext('messages[0].origin', ctx), 'http://localhost');
});

test('map load failure returns to the menu and allows a retry', () => {
  const ctx = createMenu();
  vm.runInContext(`
    startButton.dispatch('click');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
    window.runTimeout();
  `, ctx);
  assert.equal(vm.runInContext('startButton.disabled', ctx), false);
  assert.match(vm.runInContext('status.textContent', ctx), /could not be loaded/);
  assert.equal(vm.runInContext('messages.length', ctx), 0);
  vm.runInContext(`
    startButton.dispatch('click');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
    window.dispatch('message', {source:game.contentWindow,data:{type:'campaign-map-ready'}});
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
  `, ctx);
  assert.equal(vm.runInContext('messages.length', ctx), 1);
});

test('campaign startup supports file URLs with an opaque origin', () => {
  const ctx = createMenu('null');
  vm.runInContext(`
    startButton.dispatch('click');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
    window.dispatch('message', {source:game.contentWindow,data:{type:'campaign-map-ready'}});
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
  `, ctx);
  assert.equal(vm.runInContext('menu.hidden', ctx), true);
  assert.equal(vm.runInContext('messages[0].origin', ctx), '*');
});

test('a saved campaign is restored before the map is shown', () => {
  const ctx = createMenu();
  vm.runInContext(`
    pendingSaveState = {version:1, playerId:'fi', savedAt:1, data:{version:1}};
    startButton.dispatch('click');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
    window.dispatch('message', {source:game.contentWindow,data:{type:'campaign-map-ready'}});
  `, ctx);
  assert.equal(vm.runInContext('messages.length', ctx), 1);
  assert.equal(vm.runInContext('messages[0].message.type', ctx), 'restore-game');
  assert.equal(vm.runInContext('menu.hidden', ctx), undefined);
  vm.runInContext(`
    window.dispatch('message', {source:game.contentWindow,data:{type:'game-state-restored'}});
  `, ctx);
  assert.equal(vm.runInContext('menu.hidden', ctx), true);
  assert.equal(vm.runInContext('messages.length', ctx), 1);
});

test('country overview updates from starting game data when the selection changes', () => {
  const ctx = vm.createContext({ window: {}, console });
  for (const file of [path.join('map', 'maatiedot.js'), path.join('map', 'kaupungit.js'),
    path.join('Populaatio', 'vaesto.js')]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8'), ctx);
  }
  const selectStart = source.indexOf('    function selectCountry(id) {');
  const selectEnd = source.indexOf("\n\n    countryGrid.addEventListener('click'", selectStart);
  assert.ok(selectStart >= 0 && selectEnd > selectStart);
  vm.runInContext(`
    const countries = window.NATIONS;
    const startingStates = Object.values(window.REGIONS).reduce((counts, region) => {
      counts[region.owner] = (counts[region.owner] || 0) + 1;
      return counts;
    }, {});
    const numberFormatter = new Intl.NumberFormat('en-US');
    let selectedCountry;
    const selectedName = {replaceChildren() {}}, selectedCode = {}, selectedColor = {style: {}};
    const countryPopulation = {}, countryCapital = {}, countryStates = {}, countryNeighbours = {};
    const status = {}, document = {createTextNode: value => value};
    function createCountryFlag() { return {}; }
    function renderCountries() {}
    ${source.slice(selectStart, selectEnd)}
  `, ctx);
  vm.runInContext("selectCountry('de')", ctx);
  assert.equal(vm.runInContext('countryPopulation.textContent', ctx), '83,177,813');
  assert.equal(vm.runInContext('countryCapital.textContent', ctx), 'Berlin');
  assert.equal(vm.runInContext('countryStates.textContent', ctx), '16');
  vm.runInContext("selectCountry('gb')", ctx);
  assert.equal(vm.runInContext('countryPopulation.textContent', ctx), '67,636,000');
  assert.equal(vm.runInContext('countryCapital.textContent', ctx), 'London');
  vm.runInContext("selectCountry('nc')", ctx);
  assert.equal(vm.runInContext('countryNeighbours.textContent', ctx), '1');
  for (const id of Object.keys(ctx.window.NATIONS)) {
    vm.runInContext(`selectCountry(${JSON.stringify(id)})`, ctx);
    assert.notEqual(vm.runInContext('countryCapital.textContent', ctx), 'Unavailable', id);
    assert.notEqual(vm.runInContext('countryPopulation.textContent', ctx), 'Unavailable', id);
    assert.notEqual(vm.runInContext('countryStates.textContent', ctx), 'Unavailable', id);
  }
});
