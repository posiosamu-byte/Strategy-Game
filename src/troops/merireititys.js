// Merireitityksen haku ja veden päällä pysyvät kulkureitit.
(() => {
  function waterSegment(a, b, isWater) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      if (!isWater({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })) return false;
    }
    return true;
  }

  function findWaterRoute(start, destination, isWater, width, height, spacing = 12, maxExpanded = Infinity) {
    if (!isWater(start) || !isWater(destination)) return null;
    if (waterSegment(start, destination, isWater)) return [destination];

    const columns = Math.floor(width / spacing) + 1;
    const rows = Math.floor(height / spacing) + 1;
    const point = index => ({ x: (index % columns) * spacing, y: Math.floor(index / columns) * spacing });
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const cache = new Map();
    const gridWater = index => {
      if (!cache.has(index)) cache.set(index, isWater(point(index)));
      return cache.get(index);
    };
    function nearby(target) {
      const result = [];
      const cx = Math.round(target.x / spacing), cy = Math.round(target.y / spacing);
      for (let radius = 1; radius <= 3 && !result.length; radius++) {
        for (let y = Math.max(0, cy - radius); y <= Math.min(rows - 1, cy + radius); y++) {
          for (let x = Math.max(0, cx - radius); x <= Math.min(columns - 1, cx + radius); x++) {
            const index = y * columns + x;
            if (gridWater(index) && waterSegment(target, point(index), isWater)) result.push(index);
          }
        }
      }
      return result;
    }
    const starts = nearby(start), goals = nearby(destination);
    if (!starts.length || !goals.length) return null;
    const goalSet = new Set(goals), scores = new Map(), previous = new Map(), queue = [];
    function push(node) {
      queue.push(node);
      let i = queue.length - 1;
      while (i > 0) {
        const parent = Math.floor((i - 1) / 2);
        if (queue[parent].priority <= node.priority) break;
        queue[i] = queue[parent]; i = parent;
      }
      queue[i] = node;
    }
    function pop() {
      const first = queue[0], last = queue.pop();
      if (queue.length) {
        let i = 0;
        while (i * 2 + 1 < queue.length) {
          let child = i * 2 + 1;
          if (child + 1 < queue.length && queue[child + 1].priority < queue[child].priority) child++;
          if (queue[child].priority >= last.priority) break;
          queue[i] = queue[child]; i = child;
        }
        queue[i] = last;
      }
      return first;
    }
    starts.forEach(index => {
      const score = distance(start, point(index));
      scores.set(index, score);
      push({ index, score, priority: score + distance(point(index), destination) });
    });
    let expanded = 0;
    while (queue.length && expanded < maxExpanded) {
      const current = pop();
      if (current.score !== scores.get(current.index)) continue;
      expanded++;
      if (goalSet.has(current.index)) {
        const route = [destination];
        let index = current.index;
        while (index !== undefined) {
          route.push(point(index));
          index = previous.get(index);
        }
        return route.reverse();
      }
      const x = current.index % columns, y = Math.floor(current.index / columns);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= columns || ny < 0 || ny >= rows) continue;
        const next = ny * columns + nx;
        if (!gridWater(next) || !waterSegment(point(current.index), point(next), isWater)) continue;
        const score = current.score + Math.hypot(dx, dy) * spacing;
        if (scores.has(next) && scores.get(next) <= score) continue;
        scores.set(next, score);
        previous.set(next, current.index);
        push({ index: next, score, priority: score + distance(point(next), destination) });
      }
    }
    return null;
  }

  window.NAVAL_NAVIGATION = Object.freeze({ findWaterRoute });
})();
