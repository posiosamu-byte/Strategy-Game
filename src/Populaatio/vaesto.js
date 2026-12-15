// Väestön lähtötiedot sekä päivittäiset muutokset pelin aikana.
(() => {
  const YEAR = 2022;
  // Maailmanpankin SP.POP.TOTL (2022); erillisalueissa käytetään lähimpiä julkaistuja arvioita.
  const POPULATION_BY_NATION = Object.freeze({
    af: 40578842,
    al: 2451636,
    dz: 45477389,
    ad: 79705,
    am: 2969200,
    at: 9041851,
    az: 10141756,
    bh: 1524693,
    by: 9228071,
    be: 11680210,
    ba: 3204802,
    bg: 6465097,
    hr: 3855641,
    cy: 948534, // Kyproksen saaren väkiluku miinus alla oleva Pohjois-Kyproksen arvio.
    cz: 10672118,
    dk: 5903037,
    eg: 112618250,
    ee: 1348840,
    fi: 5556106,
    fr: 68184457,
    ge: 3712502,
    de: 83177813,
    gr: 10437805,
    hu: 9605074,
    is: 382003,
    iq: 44070551,
    ie: 5212836,
    il: 9557500,
    it: 59013667,
    jo: 11256263,
    kz: 20034609,
    xk: 1768096,
    kw: 4589643,
    kg: 6975220,
    lv: 1879383,
    lb: 5744489,
    ly: 7223805,
    li: 39493,
    lt: 2831639,
    lu: 653103,
    mt: 531113,
    md: 2528654,
    mc: 38931,
    me: 623591,
    ma: 37329064,
    nl: 17700982,
    mk: 1831712,
    nc: 382836, // Pohjois-Kyproksen vuoden 2021 lopun ennuste.
    no: 5457127,
    om: 4730226,
    ps: 5043612,
    ir: 89524246,
    pl: 36821749,
    pt: 10434332,
    qa: 2657333,
    ro: 19048502,
    ru: 144236933,
    sm: 33755,
    sa: 32175224,
    rs: 6664449,
    sk: 5431752,
    si: 2112076,
    es: 47786102,
    se: 10486941,
    ch: 8777088,
    sy: 22462173,
    tj: 10182222,
    tn: 12119334,
    tm: 7230193,
    tr: 84979913,
    ua: 41048766,
    ae: 10074977,
    gb: 67636000,
    uz: 34938955,
    va: 1000, // CIA World Factbookin vuoden 2022 arvio.
    eh: 568738, // YK:n maailman väestöennusteiden vuoden 2022 arvio.
    ye: 38222876
  });
  // Maailmanpankin SP.POP.GROW (2022); erillisalueiden kasvuluvut ovat likimääräisiä.
  const ANNUAL_GROWTH_PERCENT = Object.freeze({
    af: 1.4357, al: -1.5432, dz: 1.5876, ad: 1.6968, am: 0.2327,
    at: 0.9563, az: 0.0395, bh: 1.3422, by: -0.8042, be: 0.8082,
    ba: -1.2436, bg: -0.6507, hr: -0.6035, cy: 1.0617, cz: 1.5710,
    dk: 0.7875, eg: 1.4861, ee: 1.3366, fi: 0.2719, fr: 0.5023,
    ge: 0.1049, de: -0.0220, gr: -1.2598, hu: -0.2689, is: 2.5138,
    iq: 2.2937, ie: 1.9810, il: 1.9664, it: -0.2023, jo: 1.7015,
    kz: 1.4632, xk: -1.0119, kw: 5.1132, kg: 1.7937, lv: -0.2714,
    lb: 0.4601, ly: 1.2345, li: 0.7906, lt: 0.8248, lu: 2.0167,
    mt: 2.4710, md: -2.6211, mc: 1.0432, me: -0.2342, ma: 1.0086,
    nl: 0.9533, mk: -0.2945, nc: 1.0617, no: 0.8984, om: 4.9801,
    ps: 2.4255, ir: 1.2010, pl: -0.4331, pt: 0.6973, qa: 5.9070,
    ro: -0.3854, ru: -0.3528, sm: -1.4616, sa: 4.4189, rs: -2.5171,
    sk: -0.2849, si: 0.1894, es: 0.7189, se: 0.6806, ch: 0.8299,
    sy: 3.7805, tj: 2.1373, tn: 0.5852, tm: 1.9292, tr: 0.9846,
    ua: -7.6193, ae: 5.0883, gb: 0.9776, uz: 2.0100, va: 0,
    eh: 2.0, ye: 2.8733
  });
  // Maailmanpankin syntyvyys- ja kuolleisuusluvut (2022), tuhatta asukasta kohti; erillisalueiden luvut ovat arvioita.
  const BIRTHS_PER_1000 = Object.freeze({
    af: 36.045, al: 10.305, dz: 20.491, ad: 6.85, am: 12.3, at: 9.1,
    az: 12.1, bh: 13.282, by: 8.062, be: 9.8, ba: 7.748, bg: 8.8,
    hr: 8.8, cy: 11.048, cz: 9.5, dk: 9.9, eg: 21.091, ee: 8.6,
    fi: 8.1, fr: 10.7, ge: 11.612, de: 8.9, gr: 7.3, hu: 9.3,
    is: 11.5, iq: 26.004, ie: 10.4, il: 19, it: 6.7, jo: 20.922,
    kz: 20.819, xk: 12.275, kw: 10.849, kg: 21.5, lv: 8.5,
    lb: 16.372, ly: 17.537, li: 9.2, lt: 7.8, lu: 9.9, mt: 8.1,
    md: 10.545, mc: 8.687, me: 11.3, ma: 17.035, nl: 9.5,
    mk: 9.9, nc: 11.048, no: 9.4, om: 16.353, ps: 27.575,
    ir: 13.314, pl: 8.3, pt: 8, qa: 10.099, ro: 9.4, ru: 8.9,
    sm: 6.1, sa: 15.217, rs: 9.3, sk: 9.7, si: 8.3, es: 6.9,
    se: 10, ch: 9.4, sy: 21.234, tj: 27.043, tn: 14.124,
    tm: 22.635, tr: 12.2, ua: 5.679, ae: 9.295, gb: 10.1,
    uz: 26.524, va: 7.5, eh: 35.407, ye: 35.407
  });
  const DEATHS_PER_1000 = Object.freeze({
    af: 5.993, al: 8.709, dz: 4.602, ad: 5.948, am: 9, at: 10.3,
    az: 6, bh: 2.094, by: 13.246, be: 10, ba: 14.05, bg: 18.4,
    hr: 14.8, cy: 7.693, cz: 11.3, dk: 10.1, eg: 5.675, ee: 12.8,
    fi: 11.4, fr: 9.9, ge: 12.211, de: 12.8, gr: 13.4, hu: 14.2,
    is: 7, iq: 4.164, ie: 6.7, il: 5.4, it: 12.1, jo: 3.163,
    kz: 6.992, xk: 5.885, kw: 1.752, kg: 4.5, lv: 16.4,
    lb: 5.769, ly: 4.808, li: 7.1, lt: 15.1, lu: 6.8, mt: 8,
    md: 13.07, mc: 23.496, me: 11.3, ma: 5.572, nl: 9.6,
    mk: 12.3, nc: 7.693, no: 8.4, om: 2.13, ps: 2.992,
    ir: 4.897, pl: 12.2, pt: 11.9, qa: 0.932, ro: 14.3,
    ru: 12.9, sm: 7.8, sa: 2.57, rs: 16.3, sk: 11, si: 10.6,
    es: 9.7, se: 9, ch: 8.5, sy: 4.773, tj: 4.618, tn: 6.159,
    tm: 5.787, tr: 5.9, ua: 14.188, ae: 1.18, gb: 9.512,
    uz: 6.048, va: 10.5, eh: 7, ye: 5.232
  });

  const normalize = name => name.trim().toLocaleLowerCase('en');
  const nationIdByName = new Map(
    Object.entries(window.NATIONS).map(([id, nation]) => [normalize(nation.name), id])
  );
  const aliases = new Map([
    ['czech republic', 'cz'],
    ['turkey', 'tr'],
    ['united kindom', 'gb']
  ]);
  const citiesByNation = new Map(
    Object.keys(POPULATION_BY_NATION).map(id => [id, []])
  );
  const populationBaselineByNation = new Map();

  function distributePopulation(total, cities, getWeight) {
    const weightedCities = cities.map(city => ({ city, weight: getWeight(city) }));
    const totalWeight = weightedCities.reduce((sum, item) => sum + item.weight, 0);
    if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
      throw new Error('Cannot distribute population without positive city weights.');
    }

    const allocations = weightedCities.map(item => {
      const exactShare = total * item.weight / totalWeight;
      return {
        city: item.city,
        population: Math.floor(exactShare),
        remainder: exactShare - Math.floor(exactShare)
      };
    });
    const remaining = total - allocations.reduce((sum, item) => sum + item.population, 0);
    allocations
      .slice()
      .sort((a, b) => b.remainder - a.remainder || a.city.city.localeCompare(b.city.city))
      .slice(0, remaining)
      .forEach(item => { item.population += 1; });

    allocations.forEach(({ city, population }) => { city.population = population; });
  }

  function samplePoisson(mean) {
    if (mean <= 0) return 0;
    if (mean < 30) {
      const threshold = Math.exp(-mean);
      let product = 1;
      let count = 0;
      do {
        count += 1;
        product *= Math.random();
      } while (product > threshold);
      return count - 1;
    }

    // Normaalijakauma-arvio välttää suuren päivittäisen lukumäärän mukaisen silmukan.
    const firstRandom = Math.max(Math.random(), Number.EPSILON);
    const secondRandom = Math.random();
    const normal = Math.sqrt(-2 * Math.log(firstRandom))
      * Math.cos(2 * Math.PI * secondRandom);
    return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal));
  }

  function roundRandomly(value) {
    const sign = Math.sign(value);
    const magnitude = Math.abs(value);
    return sign * (Math.floor(magnitude) + (Math.random() < magnitude % 1 ? 1 : 0));
  }

  function updateControlledPopulations(regionOwners, resetChange = false) {
    if (!regionOwners || typeof regionOwners !== 'object') {
      throw new Error('Population totals require region ownership data.');
    }

    const totals = new Map(Object.keys(window.NATIONS).map(nationId => [nationId, 0]));
    CITIES.forEach(city => {
      if (!Object.prototype.hasOwnProperty.call(regionOwners, city.regionId)) {
        throw new Error(`City "${city.city}" has no mapped region owner.`);
      }
      const ownerId = regionOwners[city.regionId];
      if (!totals.has(ownerId)) {
        throw new Error(`City "${city.city}" has an unknown population owner "${ownerId}".`);
      }
      totals.set(ownerId, totals.get(ownerId) + city.population);
    });

    Object.entries(window.NATIONS).forEach(([nationId, nation]) => {
      const nextPopulation = totals.get(nationId);
      if (resetChange) populationBaselineByNation.set(nationId, nextPopulation);
      const baselinePopulation = populationBaselineByNation.get(nationId) || 0;
      nation.population = nextPopulation;
      nation.populationChangePercent = baselinePopulation
        ? (nextPopulation - baselinePopulation) / baselinePopulation * 100
        : 0;
    });
  }

  CITIES.forEach(city => {
    const name = normalize(city.country);
    const nationId = aliases.get(name) || nationIdByName.get(name);
    if (!nationId || !citiesByNation.has(nationId)) {
      throw new Error(`City "${city.city}" has no population data for country "${city.country}".`);
    }
    if (!Number.isInteger(city.popWeight) || city.popWeight < 1 || city.popWeight > 10) {
      console.warn(`City "${city.city}" has an invalid population weight; using 5.`);
      city.popWeight = 5;
    }
    city.countryId = nationId;
    citiesByNation.get(nationId).push(city);
  });

  Object.entries(POPULATION_BY_NATION).forEach(([nationId, total]) => {
    const cities = citiesByNation.get(nationId);
    if (!cities.length) {
      throw new Error(`Country "${nationId}" has no city for population distribution.`);
    }

    distributePopulation(total, cities, city => city.popWeight * (city.capital ? 1.1 : 1));
    cities.forEach(city => {
      city.populationYear = YEAR;
    });
    window.NATIONS[nationId].population = total;
    window.NATIONS[nationId].populationYear = YEAR;
    window.NATIONS[nationId].populationChangePercent = 0;
  });

  window.POPULATION_DATA = Object.freeze({
    year: YEAR,
    byCountry: POPULATION_BY_NATION,
    annualGrowthPercent: ANNUAL_GROWTH_PERCENT,
    birthsPer1000: BIRTHS_PER_1000,
    deathsPer1000: DEATHS_PER_1000,
    getSaveState() {
      return [...populationBaselineByNation.entries()];
    },
    restoreSaveState(entries) {
      if (!Array.isArray(entries) || entries.some(([id, value]) =>
        !Object.prototype.hasOwnProperty.call(POPULATION_BY_NATION, id)
        || !Number.isSafeInteger(value) || value < 0)) {
        throw new Error('Invalid saved population baseline.');
      }
      populationBaselineByNation.clear();
      entries.forEach(([id, value]) => populationBaselineByNation.set(id, value));
    },
    updateControlledPopulations,
    updateDaily(date, regionOwners, regionalGrowthBonusPercent = {}, cityDeathReductionPercent = {}) {
      if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
        throw new Error('Daily population updates require a valid game date.');
      }
      const year = date.getUTCFullYear();
      const daysInYear = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / 86400000;

      CITIES.forEach(city => {
        const nationId = city.countryId;
        const previousPopulation = city.population;
        const births = samplePoisson(
          previousPopulation * BIRTHS_PER_1000[nationId] / 1000 / daysInYear
        );
        const deaths = samplePoisson(
          previousPopulation * DEATHS_PER_1000[nationId] / 1000 / daysInYear
            * (1 - (cityDeathReductionPercent[city.id] || 0) / 100)
        );
        const naturalGrowthPercent = (BIRTHS_PER_1000[nationId] - DEATHS_PER_1000[nationId]) / 10;
        const migrationPercent = ANNUAL_GROWTH_PERCENT[nationId]
          - naturalGrowthPercent
          + (regionalGrowthBonusPercent[city.regionId] || 0);
        const migration = roundRandomly(
          previousPopulation * migrationPercent / 100 / daysInYear
        );
        city.population = Math.max(0, previousPopulation + births - deaths + migration);
      });
      updateControlledPopulations(regionOwners);
    }
  });
})();
