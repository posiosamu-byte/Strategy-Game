// Game clock. One in-game day passes every DAY_MS / speed real milliseconds.
const GameTime = (() => {
  const DAY_MS = 1000, DAY = 86400000;
  const state = { timestamp: Date.UTC(2022, 1), speed: 1, paused: false };
  const listeners = [];
  let last = performance.now(), carry = 0;
  return {
    state,
    onDay(fn) { listeners.push(fn); },
    getDayProgress() { return carry / DAY_MS; },
    // `blocked()` lets the game freeze time (e.g. during a super-event overlay).
    tick(blocked = false) {
      const now = performance.now(), dt = now - last;
      last = now;
      if (state.paused || blocked) return false;
      carry += dt * state.speed;
      let days = Math.floor(carry / DAY_MS);
      if (days <= 0) return false;
      carry -= days * DAY_MS;
      while (days-- > 0) { state.timestamp += DAY; listeners.forEach(fn => fn(new Date(state.timestamp))); }
      return true;
    },
    toggle() { state.paused = !state.paused; },
    setSpeed(speed) { if ([1, 2, 5].includes(speed)) { state.speed = speed; state.paused = false; } }
  };
})();
