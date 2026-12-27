'use strict';

// Random terrain that joins at both ends, so the lander can fly around the moon.
globalThis.Lander ??= {};
{
  const WIDTH = 4000;
  const SEGMENTS = 128;
  const LOWEST = 60;
  const HIGHEST = 430;

  // A narrow pad pays more.
  const PAD_WIDTHS = { 2: 96, 3: 72, 4: 54, 5: 40 };
  const PADS = [2, 2, 3, 4, 5, 5];

  // Mulberry32: a small random generator with a seed, so tests can repeat a mission.
  function createRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function wrap(x) {
    return ((x % WIDTH) + WIDTH) % WIDTH;
  }

  // The shortest signed distance between two positions, across the join if that is closer.
  function distance(from, to) {
    return wrap(to - from + WIDTH / 2) - WIDTH / 2;
  }

  function createHeights(random) {
    const heights = new Array(SEGMENTS + 1).fill(0);
    let spread = 1;
    for (let size = SEGMENTS; size > 1; size /= 2) {
      for (let i = size / 2; i < SEGMENTS; i += size) {
        const middle = (heights[i - size / 2] + heights[i + size / 2]) / 2;
        heights[i] = middle + (random() * 2 - 1) * spread;
      }
      spread *= 0.62;
    }
    const low = Math.min(...heights);
    const high = Math.max(...heights);
    return heights.map((h) => LOWEST + ((h - low) / (high - low)) * (HIGHEST - LOWEST));
  }

  function shuffle(items, random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function heightOn(points, x) {
    let low = 0;
    let high = points.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (points[middle].x <= x) low = middle;
      else high = middle;
    }
    const a = points[low];
    const b = points[high];
    return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }

  function createTerrain(random) {
    let points = createHeights(random).map((y, i) => ({ x: (i / SEGMENTS) * WIDTH, y }));

    // One pad in each slot. The margin keeps a pad away from the next pad and from the join.
    const slot = WIDTH / PADS.length;
    const margin = 80;
    const pads = shuffle(PADS, random).map((multiplier, i) => {
      const width = PAD_WIDTHS[multiplier];
      const left = slot * i + margin + random() * (slot - margin * 2 - width);
      const right = left + width;
      return { left, right, y: heightOn(points, left + width / 2), multiplier };
    });

    for (const pad of pads) {
      points = [
        ...points.filter((p) => p.x < pad.left - 1),
        { x: pad.left, y: pad.y },
        { x: pad.right, y: pad.y },
        ...points.filter((p) => p.x > pad.right + 1),
      ];
    }
    return { points, pads };
  }

  function heightAt(terrain, x) {
    return heightOn(terrain.points, wrap(x));
  }

  function padUnder(terrain, left, right) {
    const a = wrap(left);
    const b = wrap(right);
    return terrain.pads.find((pad) => a >= pad.left && b <= pad.right && a <= b) ?? null;
  }

  Lander.terrain = { WIDTH, HIGHEST, createRandom, createTerrain, wrap, distance, heightAt, padUnder };
}
