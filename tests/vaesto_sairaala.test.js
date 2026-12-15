const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function simulateDay(hospitalReductions, farmBonuses = {}) {
  const context = vm.createContext({ window: {} });
  for (const file of [
    ['src', 'map', 'maatiedot.js'],
    ['src', 'map', 'kaupungit.js'],
    ['src', 'Populaatio', 'vaesto.js']
  ]) {
    const source = fs.readFileSync(path.join(__dirname, '..', ...file), 'utf8');
    vm.runInContext(source, context);
  }
  context.hospitalReductions = hospitalReductions;
  context.farmBonuses = farmBonuses;
  return vm.runInContext(`
    Math.random = () => 0.5;
    const owners = {};
    CITIES.forEach(city => {
      city.regionId = city.countryId;
      city.id = city.city;
      owners[city.regionId] = city.countryId;
    });
    const berlin = CITIES.find(city => city.city === 'Berlin');
    const munich = CITIES.find(city => city.city === 'Munich');
    const initialBerlin = berlin.population;
    window.POPULATION_DATA.updateControlledPopulations(owners, true);
    window.POPULATION_DATA.updateDaily(new Date(Date.UTC(2022, 1, 2)), owners, farmBonuses, hospitalReductions);
    ({
      initialBerlin,
      berlin: berlin.population,
      munich: munich.population,
      germany: window.NATIONS.de.population
    });
  `, context);
}

test('a hospital reduces deaths only in its city and updates the country total', () => {
  const baseline = simulateDay({});
  const withHospital = simulateDay({ Berlin: 25 });
  const annualDeaths = 12.8;
  const mean = baseline.initialBerlin * annualDeaths / 1000 / 365;
  const normal = Math.sqrt(-2 * Math.log(0.5)) * Math.cos(Math.PI);
  const sampledDeaths = value => Math.max(0, Math.round(value + Math.sqrt(value) * normal));
  const expectedDifference = sampledDeaths(mean) - sampledDeaths(mean * 0.75);

  assert.ok(expectedDifference > 0);
  assert.equal(withHospital.berlin - baseline.berlin, expectedDifference);
  assert.equal(withHospital.munich, baseline.munich);
  assert.equal(withHospital.germany - baseline.germany, expectedDifference);
});

test('hospital effects combine with regional farm bonuses', () => {
  const farmOnly = simulateDay({}, { de: 0.05 });
  const withHospital = simulateDay({ Berlin: 25 }, { de: 0.05 });
  const withoutFarm = simulateDay({ Berlin: 25 });

  assert.ok(withHospital.berlin > farmOnly.berlin);
  assert.ok(withHospital.berlin > withoutFarm.berlin);
  assert.equal(withHospital.munich, farmOnly.munich);
});
