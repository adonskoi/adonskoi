'use strict';

// Lander movement and landing rules. World units: y points up, a heading of 0 is upright,
// and a positive heading leans to the right.
globalThis.Lander ??= {};
{
  const STEP = 1 / 120;

  // The four missions of the 1979 game. The words come from its mission panel.
  // The numbers are our own, because we found no source for the original values.
  const MISSIONS = [
    {
      name: 'TRAINING',
      traits: ['LIGHT GRAVITY', 'FRICTION FROM ATMOSPHERE', 'CONTROLLED ROTATION'],
      gravity: 3,
      friction: 0.05,
      momentum: false,
    },
    {
      name: 'CADET',
      traits: ['MODERATE GRAVITY', 'NO FRICTION', 'CONTROLLED ROTATION'],
      gravity: 5,
      friction: 0,
      momentum: false,
    },
    {
      name: 'PRIME',
      traits: ['STRONG GRAVITY', 'NO FRICTION', 'CONTROLLED ROTATION'],
      gravity: 8,
      friction: 0,
      momentum: false,
    },
    {
      name: 'COMMAND',
      traits: ['MODERATE GRAVITY', 'NO FRICTION', 'ROTATIONAL MOMENTUM'],
      gravity: 5,
      friction: 0,
      momentum: true,
    },
  ];

  // The thrust lever has ten levels. THRUST and BURN_RATE are the values at the top level.
  const MAX_LEVEL = 10;
  const THRUST = 14;
  const BURN_RATE = 10;
  const THROTTLE_RATE = 5;
  const TURN_BURN = 3;

  // Controlled rotation moves the heading in fixed steps, so upright is easy to hit.
  const HEADING_STEP = Math.PI / 24;
  const MAX_HEADING = 12;
  const HALF_TURN = 24;

  // Rotational momentum: a held key adds spin, and only the other key removes it.
  // A spin below SPIN_STOP is too slow to see, so it counts as stopped.
  const SPIN_RATE = 20;
  const MAX_SPIN = 24;
  const SPIN_STOP = 0.4;

  // An abort turns the lander upright, then fires the engine at double power. It costs
  // 120 fuel units from upright and 180 from upside down, the range in the arcade manual.
  const ABORT = { power: 2, seconds: 3, burnRate: 40, turnRate: 25, burnPerStep: 2.5 };

  const FIRST_REPEAT = 0.16;
  const NEXT_REPEAT = 0.07;

  const LIMITS = {
    good: { vertical: 15, horizontal: 10, heading: 1 },
    hard: { vertical: 30, horizontal: 20, heading: 2 },
  };

  const FEET = [
    { x: -12, y: -12 },
    { x: 12, y: -12 },
  ];
  const HULL = [
    ...FEET,
    { x: 0, y: -8 },
    { x: -8, y: -1 },
    { x: 8, y: -1 },
    { x: -8, y: 7 },
    { x: 8, y: 7 },
    { x: -4, y: 11 },
    { x: 4, y: 11 },
  ];

  function createLander({ x, y, vx = 0, vy = 0, heading = 0, fuel }) {
    return {
      x,
      y,
      vx,
      vy,
      heading,
      fuel,
      spin: 0,
      level: 0,
      throttle: 0,
      abort: 0,
      sprung: false,
      turnKey: { direction: 0, timer: 0 },
      leverKey: { direction: 0, timer: 0 },
    };
  }

  function limit(value, size) {
    return Math.max(-size, Math.min(size, value));
  }

  function angleOf(lander) {
    return lander.heading * HEADING_STEP;
  }

  function toWorld(lander, point) {
    const sin = Math.sin(angleOf(lander));
    const cos = Math.cos(angleOf(lander));
    return {
      x: lander.x + point.x * cos + point.y * sin,
      y: lander.y - point.x * sin + point.y * cos,
    };
  }

  // A key press gives one step at once. A held key repeats after a short wait.
  function repeat(key, direction, dt) {
    if (direction !== key.direction) {
      key.direction = direction;
      key.timer = FIRST_REPEAT;
      return direction;
    }
    if (direction === 0) return 0;
    key.timer -= dt;
    if (key.timer > 0) return 0;
    key.timer += NEXT_REPEAT;
    return direction;
  }

  function burn(lander, amount) {
    lander.fuel = Math.max(0, lander.fuel - amount);
  }

  function rotate(lander, controls, dt, mission) {
    const wanted = (controls.right ? 1 : 0) - (controls.left ? 1 : 0);
    const turn = lander.fuel > 0 ? wanted : 0;
    const steps = repeat(lander.turnKey, turn, dt);
    burn(lander, Math.abs(turn) * TURN_BURN * dt);

    if (!mission.momentum) {
      lander.heading = limit(lander.heading + steps, MAX_HEADING);
      return;
    }
    lander.spin = limit(lander.spin + turn * SPIN_RATE * dt, MAX_SPIN);
    if (turn === 0 && Math.abs(lander.spin) < SPIN_STOP) lander.spin = 0;
    lander.heading += lander.spin * dt;
    if (lander.heading > HALF_TURN) lander.heading -= HALF_TURN * 2;
    if (lander.heading < -HALF_TURN) lander.heading += HALF_TURN * 2;
  }

  // "more" and "less" move the lever by one level and it stays there. "full" and the touch
  // lever ("lever") act like the arcade lever: it springs back to zero on release.
  function moveLever(lander, controls, dt) {
    const steps = repeat(lander.leverKey, (controls.more ? 1 : 0) - (controls.less ? 1 : 0), dt);
    const pulled = controls.full ? MAX_LEVEL : (controls.lever ?? null);
    if (pulled !== null) lander.level = pulled;
    else if (lander.sprung) lander.level = 0;
    else lander.level = Math.max(0, Math.min(MAX_LEVEL, lander.level + steps));
    lander.sprung = pulled !== null;
  }

  function fire(lander, dt) {
    const target = lander.fuel > 0 ? lander.level / MAX_LEVEL : 0;
    lander.throttle += limit(target - lander.throttle, THROTTLE_RATE * dt);
    if (lander.fuel <= 0) lander.throttle = 0;
    burn(lander, lander.throttle * BURN_RATE * dt);
  }

  function startAbort(lander) {
    if (lander.fuel <= 0 || lander.abort > 0) return;
    lander.abort = ABORT.seconds;
    lander.level = 0;
    lander.spin = 0;
  }

  function runAbort(lander, dt) {
    if (lander.heading !== 0) {
      const steps = Math.min(Math.abs(lander.heading), ABORT.turnRate * dt);
      lander.heading -= Math.sign(lander.heading) * steps;
      lander.throttle = 0;
      burn(lander, steps * ABORT.burnPerStep);
    } else {
      lander.throttle = ABORT.power;
      lander.abort -= dt;
      burn(lander, ABORT.burnRate * dt);
    }
    if (lander.abort <= 0 || lander.fuel <= 0) {
      lander.abort = 0;
      lander.throttle = 0;
    }
  }

  function step(lander, controls, dt, mission) {
    if (lander.abort > 0) {
      runAbort(lander, dt);
    } else {
      rotate(lander, controls, dt, mission);
      moveLever(lander, controls, dt);
      fire(lander, dt);
    }

    const push = lander.throttle * THRUST;
    lander.vx += (Math.sin(angleOf(lander)) * push - mission.friction * lander.vx) * dt;
    lander.vy +=
      (Math.cos(angleOf(lander)) * push - mission.gravity - mission.friction * lander.vy) * dt;
    lander.x += lander.vx * dt;
    lander.y += lander.vy * dt;
  }

  // The player can change the mission in flight. Without momentum the lander stops its spin
  // and goes to the nearest heading step.
  function settle(lander, mission) {
    if (mission.momentum) return;
    lander.spin = 0;
    lander.heading = limit(Math.round(lander.heading), MAX_HEADING);
  }

  // The number on the screen is the number that the landing rules use.
  function readout(speed) {
    return Math.round(Math.abs(speed));
  }

  function within(lander, limits) {
    return (
      readout(lander.vy) <= limits.vertical &&
      readout(lander.vx) <= limits.horizontal &&
      Math.abs(lander.heading) <= limits.heading
    );
  }

  function judge(lander) {
    if (within(lander, LIMITS.good)) return 'good';
    if (within(lander, LIMITS.hard)) return 'hard';
    return 'crash';
  }

  Lander.physics = {
    STEP,
    MISSIONS,
    MAX_LEVEL,
    THRUST,
    HEADING_STEP,
    MAX_HEADING,
    LIMITS,
    FEET,
    HULL,
    createLander,
    angleOf,
    toWorld,
    startAbort,
    step,
    settle,
    readout,
    judge,
  };
}
