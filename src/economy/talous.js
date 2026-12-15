// Talousmoduulin yhteiset laskutoimitukset ja rahojen tasajako.
(() => {
  function requireAmount(value) {
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid economy amount: ${value}`);
    }
  }

  function requireBalance(value) {
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Invalid economy balance: ${value}`);
    }
  }

  function allocate(amount, weights) {
    requireAmount(amount);
    weights.forEach(requireAmount);
    const total = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
    if (!total) {
      if (amount) throw new Error('Cannot allocate money without positive weights.');
      return weights.map(() => 0);
    }
    const shares = weights.map((weight, index) => {
      const product = BigInt(amount) * BigInt(weight);
      return { index, value: Number(product / total), remainder: product % total };
    });
    const remaining = amount - shares.reduce((sum, share) => sum + share.value, 0);
    shares.slice().sort((a, b) => a.remainder === b.remainder
      ? a.index - b.index : a.remainder > b.remainder ? -1 : 1)
      .slice(0, remaining).forEach(share => { share.value += 1; });
    return shares.map(share => share.value);
  }

  function formatMoney(value) {
    if (!Number.isSafeInteger(value)) throw new Error(`Invalid money value: ${value}`);
    const sign = value < 0 ? '-' : '';
    const magnitude = Math.abs(value);
    const units = [[1e12, 't'], [1e9, 'b'], [1e6, 'm'], [1e3, 'k']];
    for (const [index, [size, suffix]] of units.entries()) {
      if (magnitude >= size) {
        const rounded = Math.round(magnitude / size * 100) / 100;
        if (rounded >= 1000 && index > 0) return `${sign}1${units[index - 1][1]}`;
        return `${sign}${Number(rounded.toFixed(2))}${suffix}`;
      }
    }
    return `${value}`;
  }

  function createLedger(cities, regionIds, owners) {
    const accounts = new Map();
    const byRegion = new Map(regionIds.map(id => [id, []]));
    regionIds.forEach(id => {
      const account = { id: `region:${id}`, regionId: id, balance: 0 };
      accounts.set(account.id, account);
      byRegion.get(id).push(account);
    });
    cities.forEach(city => {
      if (!byRegion.has(city.regionId) || !city.id || accounts.has(city.id)) {
        throw new Error(`Invalid economy city: ${city.id}`);
      }
      const account = { id: city.id, regionId: city.regionId, balance: 0 };
      accounts.set(account.id, account);
      byRegion.get(city.regionId).push(account);
    });
    const citiesByOwner = new Map();
    cities.forEach(city => {
      requireAmount(city.population);
      const owner = owners[city.regionId];
      if (!owner) throw new Error(`City "${city.id}" has no initial owner.`);
      if (!citiesByOwner.has(owner)) citiesByOwner.set(owner, []);
      citiesByOwner.get(owner).push(city);
    });
    const initialBalances = new Map();
    citiesByOwner.forEach(ownedCities => {
      const shares = allocate(1500000, ownedCities.map(city => Math.max(1, city.population)));
      ownedCities.forEach((city, index) => initialBalances.set(city.id, shares[index]));
    });
    function reset() {
      accounts.forEach(account => { account.balance = 0; });
      cities.forEach(city => {
        accounts.get(city.id).balance = initialBalances.get(city.id);
      });
    }
    function owned(nationId) {
      return [...accounts.values()].filter(account => owners[account.regionId] === nationId);
    }
    function total(nationId) {
      const value = owned(nationId).reduce((sum, account) => sum + account.balance, 0);
      requireBalance(value);
      return value;
    }
    function spend(nationId, amount, allowOverdraft = false) {
      requireAmount(amount);
      const selected = owned(nationId);
      if (total(nationId) < amount && !allowOverdraft) return false;
      const positiveBalances = selected.map(account => Math.max(0, account.balance));
      const available = positiveBalances.reduce((sum, balance) => sum + balance, 0);
      requireAmount(available);
      const paidFromBalances = Math.min(amount, available);
      const shares = allocate(paidFromBalances, positiveBalances);
      selected.forEach((account, index) => {
        account.balance -= shares[index];
        requireBalance(account.balance);
      });
      const deficit = amount - paidFromBalances;
      if (deficit) {
        if (!selected.length) throw new Error(`Nation "${nationId}" has no economy accounts.`);
        requireBalance(selected[0].balance - deficit);
        selected[0].balance -= deficit;
      }
      return true;
    }
    function credit(credits) {
      credits.forEach((amount, id) => {
        const account = accounts.get(id);
        if (!account) throw new Error(`Unknown economy account: ${id}`);
        requireAmount(amount);
        requireBalance(account.balance + amount);
      });
      credits.forEach((amount, id) => { accounts.get(id).balance += amount; });
    }
    reset();
    return { accounts, byRegion, total, spend, credit, reset };
  }

  window.ECONOMY = Object.freeze({ allocate, formatMoney, createLedger });
})();
