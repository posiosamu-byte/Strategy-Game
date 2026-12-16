// Pelikello: yksi pelipäivä kuluu reaalimaailmassa ajassa DAY_MS / speed.
const GameTime = (() => {
  const DAY_MS = 1000, DAY = 86400000, MAX_DAYS_PER_TICK = 3, MAX_SPEED = 5;
  const MAX_DT_MS = DAY_MS * MAX_DAYS_PER_TICK / MAX_SPEED;
  const state = { timestamp: Date.UTC(2022, 1), speed: 1, paused: false };
  const listeners = [];
  let last = performance.now(), carry = 0;
  return {
    state,
    onDay(fn) { listeners.push(fn); },
    getDayProgress() { return carry / DAY_MS; },
    restore(saved) {
      if (!saved || !Number.isSafeInteger(saved.timestamp)
        || ![1, 2, 5].includes(saved.speed) || typeof saved.paused !== 'boolean'
        || !Number.isFinite(saved.dayProgress) || saved.dayProgress < 0 || saved.dayProgress >= 1) {
        throw new Error('Invalid saved game time.');
      }
      state.timestamp = saved.timestamp;
      state.speed = saved.speed;
      state.paused = saved.paused;
      carry = saved.dayProgress * DAY_MS;
      last = performance.now();
    },
    // Ajan pysäyttäminen jäädyttää kellon muuttamatta pelaajan taukoasetusta.
    tick(blocked = false, maxDays = MAX_DAYS_PER_TICK) {
      const now = performance.now(), dt = now - last;
      last = now;
      if (state.paused || blocked) return false;
      carry += Math.min(Math.max(0,dt),MAX_DT_MS) * state.speed;
      const days = Math.min(Math.floor(carry / DAY_MS),MAX_DAYS_PER_TICK,maxDays);
      if (days <= 0) return false;
      carry -= days * DAY_MS;
      for(let index=0;index<days;index++){
        state.timestamp+=DAY;
        listeners.forEach(fn=>fn(new Date(state.timestamp)));
      }
      return true;
    },
    toggle() { state.paused = !state.paused; },
    setSpeed(speed) { if ([1, 2, 5].includes(speed)) { state.speed = speed; state.paused = false; } }
  };
})();
