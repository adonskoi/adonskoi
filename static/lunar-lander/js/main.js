'use strict';

// Connects the game to the page: keys, touch buttons, sound, saved values and the frame loop.
{
  const { physics, Game, Renderer, Sound } = Lander;

  const KEYS = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'more',
    KeyW: 'more',
    ArrowDown: 'less',
    KeyS: 'less',
    Space: 'full',
  };
  const MISSION_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];
  const CONTINUE_KEYS = new Set(['Space', 'Enter']);
  const MAX_FRAME = 0.1;

  const canvas = document.querySelector('#screen');
  const status = document.querySelector('#status');
  const lever = document.querySelector('.lever');
  const turnButtons = document.querySelectorAll('[data-control]');
  const touch = matchMedia('(any-pointer: coarse)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  // Storage can be blocked, for example in a private window. The game works without it.
  const store = {
    get(key) {
      try {
        return localStorage.getItem(`lunar-lander:${key}`);
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(`lunar-lander:${key}`, value);
      } catch {
        // Not saved.
      }
    },
  };

  const sound = new Sound(store.get('muted') === 'true');
  const renderer = new Renderer(canvas, { reducedMotion: reducedMotion.matches });
  const game = new Game({
    highScore: Number(store.get('high-score')) || 0,
    mission: Number(store.get('mission')) || 0,
    onEvent,
  });
  const held = new Set();
  // Keys pressed since the last physics step. Without this, a press shorter than one frame is lost.
  const tapped = new Set();
  // The level under the finger on the touch lever, or null without a finger.
  let pulled = null;
  let paused = false;

  function onEvent(name) {
    sound.play(name);
    if (name === 'start') {
      renderer.startMission();
      status.textContent = 'Mission started.';
    }
    if (name === 'mission') {
      const { mission } = game;
      status.textContent = `${mission.name} mission. ${mission.traits.join('. ')}.`;
      store.set('mission', game.missionIndex);
      return;
    }
    if (name === 'crash') renderer.explode(game.lander);
    if (game.result) {
      const { headline, detail, points } = game.result;
      const end = game.phase === 'gameover' ? ` Game over. Final score ${game.score}.` : '';
      status.textContent = `${headline}. ${detail}. ${points} points.${end}`;
      store.set('high-score', game.highScore);
    }
  }

  function setPaused(value) {
    if (value && game.phase !== 'flying') return;
    if (value === paused) return;
    paused = value;
    held.clear();
    tapped.clear();
    pulled = null;
    status.textContent = paused ? 'Paused.' : 'Continued.';
  }

  function toggleMuted() {
    sound.setMuted(!sound.muted);
    store.set('muted', sound.muted);
  }

  function hold(key) {
    held.add(key);
    tapped.add(key);
  }

  // Start, next mission, or leave the pause. Returns false while the lander is in flight.
  function proceed() {
    sound.unlock();
    if (paused) {
      setPaused(false);
      return true;
    }
    if (game.phase === 'flying') return false;
    game.advance();
    return true;
  }

  // Between flights the turn controls select the mission. Returns false in flight.
  function browse(control) {
    if (paused || game.phase === 'flying') return false;
    if (control === 'left') game.browseMissions(-1);
    if (control === 'right') game.browseMissions(1);
    return true;
  }

  addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const control = KEYS[event.code];
    if (control || CONTINUE_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;

    if (event.code === 'KeyM') toggleMuted();
    else if (event.code === 'KeyP' || event.code === 'Escape') setPaused(!paused);
    else if (event.code === 'KeyX' && !paused) game.abort();
    else if (MISSION_KEYS.includes(event.code)) game.selectMission(MISSION_KEYS.indexOf(event.code));
    else if (CONTINUE_KEYS.has(event.code) && proceed()) return;
    else if (control && !paused && !browse(control)) hold(event.code);
  });
  addEventListener('keyup', (event) => held.delete(event.code));

  for (const button of turnButtons) {
    const { control } = button.dataset;
    const release = () => held.delete(control);
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId);
      if (!browse(control) && !proceed()) hold(control);
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  }

  document.querySelector('.abort').addEventListener('pointerdown', () => {
    if (!paused) game.abort();
  });

  function pull(event) {
    const { top, height } = lever.getBoundingClientRect();
    const margin = height * 0.12;
    const part = (top + height - margin - event.clientY) / (height - margin * 2);
    pulled = Math.round(Math.max(0, Math.min(1, part)) * physics.MAX_LEVEL);
  }
  const letGo = () => (pulled = null);
  lever.addEventListener('pointerdown', (event) => {
    lever.setPointerCapture(event.pointerId);
    if (!proceed()) pull(event);
  });
  lever.addEventListener('pointermove', (event) => {
    if (pulled !== null) pull(event);
  });
  lever.addEventListener('pointerup', letGo);
  lever.addEventListener('pointercancel', letGo);
  lever.addEventListener('lostpointercapture', letGo);

  document.querySelector('.controls').addEventListener('contextmenu', (event) => {
    event.preventDefault();
  });
  canvas.addEventListener('pointerdown', proceed);

  addEventListener('blur', () => setPaused(true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setPaused(true);
  });

  new ResizeObserver(([{ contentRect }]) => {
    renderer.resize(contentRect.width, contentRect.height, Math.min(devicePixelRatio, 3));
    draw();
  }).observe(canvas);

  function controls() {
    const active = new Set([...held, ...tapped].map((key) => KEYS[key] ?? key));
    return {
      left: active.has('left'),
      right: active.has('right'),
      more: active.has('more'),
      less: active.has('less'),
      full: active.has('full'),
      lever: pulled,
    };
  }

  function showControls(active) {
    for (const button of turnButtons) {
      button.classList.toggle('held', active[button.dataset.control]);
    }
    const level = String(game.lander.level);
    if (lever.ariaValueNow === level) return;
    lever.ariaValueNow = level;
    lever.style.setProperty('--level', level);
  }

  function draw() {
    renderer.draw(game, { paused, touch: touch.matches, muted: sound.muted });
  }

  let last = performance.now();
  let owed = 0;

  // The physics runs in equal steps, so the game plays the same at any screen refresh rate.
  function frame(now) {
    const dt = Math.min(MAX_FRAME, (now - last) / 1000);
    last = now;
    if (!paused) {
      const active = controls();
      owed += dt;
      if (owed >= physics.STEP) tapped.clear();
      for (; owed >= physics.STEP; owed -= physics.STEP) game.step(active, physics.STEP);
      showControls(active);
      renderer.update(game, dt);
    }
    sound.setThrust(paused ? 0 : game.lander.throttle);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
