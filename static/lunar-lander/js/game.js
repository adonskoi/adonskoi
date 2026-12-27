'use strict';

// Game rules: missions, fuel, score and messages. This file does not touch the page.
globalThis.Lander ??= {};
{
  const { physics, terrain: land } = Lander;

  const START_FUEL = 750;
  const START_HEIGHT = 880;
  const START_SPEED = 50;
  // The lander cannot climb above this height, so the ground always stays in view.
  const CEILING = 1000;
  const LOW_FUEL = 150;
  const POINTS = { good: 50, hard: 15, crash: 5 };
  const FUEL_CHANGE = { good: 50, hard: 0, crash: -100 };
  const HEADLINES = {
    good: ['THE EAGLE HAS LANDED', 'PERFECT TOUCHDOWN', 'TEXTBOOK LANDING'],
    hard: ['HARD LANDING', 'ROUGH TOUCHDOWN'],
    crash: ['LANDER DESTROYED', 'CONTACT LOST'],
  };

  // A short lock after a landing, so a key that is still in use does not skip the message.
  const MESSAGE_LOCK = 0.8;

  class Game {
    constructor({ seed = Date.now(), highScore = 0, mission = 0, onEvent = () => {} } = {}) {
      this.random = land.createRandom(seed);
      this.highScore = highScore;
      this.previousBest = highScore;
      this.newRecord = false;
      this.onEvent = onEvent;
      this.missionIndex = physics.MISSIONS[mission] ? mission : 0;
      this.phase = 'title';
      this.phaseTime = 0;
      this.score = 0;
      this.time = 0;
      this.result = null;
      this.prepareMission(START_FUEL);
    }

    prepareMission(fuel) {
      const direction = this.random() < 0.5 ? -1 : 1;
      this.terrain = land.createTerrain(this.random);
      this.lander = physics.createLander({
        x: this.random() * land.WIDTH,
        y: START_HEIGHT,
        vx: START_SPEED * direction,
        heading: -6 * direction,
        fuel,
      });
      this.result = null;
    }

    setPhase(phase) {
      this.phase = phase;
      this.phaseTime = 0;
    }

    get mission() {
      return physics.MISSIONS[this.missionIndex];
    }

    // A message is on the screen and its lock is over, so the player can continue.
    get ready() {
      if (this.phase === 'flying') return false;
      return this.phase === 'title' || this.phaseTime >= MESSAGE_LOCK;
    }

    // The player can select a mission at any time, also in flight, as in the arcade game.
    selectMission(index) {
      const count = physics.MISSIONS.length;
      this.missionIndex = (index + count) % count;
      physics.settle(this.lander, this.mission);
      this.onEvent('mission');
    }

    browseMissions(direction) {
      if (this.ready) this.selectMission(this.missionIndex + direction);
    }

    abort() {
      if (this.phase === 'flying') physics.startAbort(this.lander);
    }

    // The "continue" button: start, next mission or new game.
    advance() {
      if (!this.ready) return;

      if (this.phase === 'title' || this.phase === 'gameover') {
        this.score = 0;
        this.time = 0;
        this.previousBest = this.highScore;
        this.prepareMission(START_FUEL);
      } else {
        this.prepareMission(this.lander.fuel);
      }
      this.setPhase('flying');
      this.onEvent('start');
    }

    step(controls, dt) {
      this.phaseTime += dt;
      if (this.phase !== 'flying') return;

      const { lander } = this;
      const fuelBefore = lander.fuel;
      this.time += dt;
      physics.step(lander, controls, dt, this.mission);
      lander.x = land.wrap(lander.x);
      if (lander.y > CEILING) {
        lander.y = CEILING;
        lander.vy = Math.min(0, lander.vy);
      }
      if (fuelBefore > LOW_FUEL && lander.fuel <= LOW_FUEL) this.onEvent('lowfuel');
      if (fuelBefore > 0 && lander.fuel === 0) this.onEvent('nofuel');
      this.checkContact();
    }

    get altitude() {
      const { lander } = this;
      const feet = lander.y + physics.FEET[0].y;
      return Math.max(0, feet - land.heightAt(this.terrain, lander.x));
    }

    get lowFuel() {
      return this.lander.fuel <= LOW_FUEL;
    }

    checkContact() {
      const { lander, terrain } = this;
      const touches = physics.HULL.some((point) => {
        const { x, y } = physics.toWorld(lander, point);
        return y <= land.heightAt(terrain, x);
      });
      if (!touches) return;

      const [left, right] = physics.FEET.map((foot) => physics.toWorld(lander, foot).x);
      const pad = land.padUnder(terrain, left, right);
      this.finish(pad ? physics.judge(lander) : 'crash', pad);
    }

    crashReason(pad) {
      const { lander } = this;
      const { vertical, horizontal } = physics.LIMITS.hard;
      if (!pad) return 'YOU MISSED THE LANDING PAD';
      if (physics.readout(lander.vy) > vertical) {
        return `VERTICAL SPEED ${physics.readout(lander.vy)} - LIMIT ${vertical}`;
      }
      if (physics.readout(lander.vx) > horizontal) {
        return `HORIZONTAL SPEED ${physics.readout(lander.vx)} - LIMIT ${horizontal}`;
      }
      return 'THE LANDER WAS NOT UPRIGHT';
    }

    finish(outcome, pad) {
      const { lander } = this;
      const headlines = HEADLINES[outcome];
      const points = POINTS[outcome] * (outcome === 'crash' ? 1 : pad.multiplier);
      const details = {
        good: 'BONUS FUEL +50',
        hard: 'A SOFTER LANDING PAYS MORE',
        crash: this.crashReason(pad),
      };
      this.result = {
        outcome,
        points,
        headline: headlines[Math.floor(this.random() * headlines.length)],
        detail: details[outcome],
      };

      if (outcome !== 'crash') {
        lander.heading = 0;
        lander.y = pad.y - physics.FEET[0].y;
      }
      lander.vx = 0;
      lander.vy = 0;
      lander.throttle = 0;
      lander.level = 0;
      lander.spin = 0;
      lander.abort = 0;
      lander.fuel = Math.max(0, lander.fuel + FUEL_CHANGE[outcome]);

      this.score += points;
      this.newRecord = this.score > this.previousBest;
      this.highScore = Math.max(this.highScore, this.score);
      this.setPhase(lander.fuel > 0 ? 'result' : 'gameover');
      this.onEvent(outcome);
    }
  }

  Lander.Game = Game;
}
