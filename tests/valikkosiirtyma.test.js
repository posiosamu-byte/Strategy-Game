const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'menu.html'), 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf("    startButton.addEventListener('click', () => {");
const end = source.indexOf('\n\n    selectCountry(selectedCountry);', start);
assert.ok(start >= 0 && end > start);

function createMenu(mapReady = true) {
  const context = vm.createContext({ mapReady });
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
    const messages = [];
    game.focus = () => { game.focused = true; };
    game.contentWindow = {postMessage: (message, origin) => messages.push({message, origin})};
    game.contentDocument = {getElementById: () => mapReady ? {} : null};
    const selectedCountry = 'fi', window = {location: {origin: 'http://localhost'}};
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
  assert.equal(vm.runInContext('game.src', ctx), 'map/Map.html?country=fi&v=military-ui&panel=decisions&cursor=crosshair&troops=expanded&popups=map&hud=manpower&income=balanced&prices=discount');
  assert.equal(vm.runInContext('messages.length', ctx), 0);

  vm.runInContext("game.dispatch('load')", ctx);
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
  const ctx = createMenu(false);
  vm.runInContext(`
    startButton.dispatch('click');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
    game.dispatch('load');
  `, ctx);
  assert.equal(vm.runInContext('startButton.disabled', ctx), false);
  assert.match(vm.runInContext('status.textContent', ctx), /could not be loaded/);
  assert.equal(vm.runInContext('messages.length', ctx), 0);
  vm.runInContext(`
    mapReady = true;
    startButton.dispatch('click');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
    game.dispatch('load');
    transitionScreen.dispatch('transitionend', {propertyName:'opacity'});
  `, ctx);
  assert.equal(vm.runInContext('messages.length', ctx), 1);
});

test('country overview updates from starting game data when the selection changes', () => {
  const ctx = vm.createContext({ window: {}, console });
  for (const file of [path.join('map', 'country.js'), path.join('map', 'cities.js'),
    path.join('Populaatio', 'population.js')]) {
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
