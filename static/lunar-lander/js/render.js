'use strict';

// Draws the game on a canvas with thin glowing lines, like a vector monitor.
globalThis.Lander ??= {};
{
  const { physics, terrain: land, font } = Lander;

  const SPACE = '#05070c';
  const BEAM = '#dfe9ff';

  // The far view shows this much of the world. The near view is NEAR_ZOOM times closer.
  const VIEW_HEIGHT = 1000;
  const MIN_VIEW_WIDTH = 700;
  const NEAR_ZOOM = 3;
  const ZOOM_IN_BELOW = 140;
  const ZOOM_OUT_ABOVE = 190;
  const ZOOM_RATE = 5;

  const STAR_COUNT = 140;
  const COMPACT_WIDTH = 720;
  const SHORT_HEIGHT = 480;
  const READOUT_WIDTH = 180;

  // The lander, as lines in its own coordinates.
  const PARTS = [
    [[-4, 11], [4, 11], [8, 7], [8, 2], [4, -1], [-4, -1], [-8, 2], [-8, 7], [-4, 11]],
    [[-9, -1], [9, -1], [9, -6], [-9, -6], [-9, -1]],
    [[-9, -4], [-12, -12]],
    [[9, -4], [12, -12]],
    [[-14, -12], [-10, -12]],
    [[14, -12], [10, -12]],
    [[-3, -6], [-4, -9], [4, -9], [3, -6]],
  ];

  function pad(value, length) {
    return String(value).padStart(length, '0');
  }

  class Renderer {
    constructor(canvas, { reducedMotion }) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.reducedMotion = reducedMotion;
      this.width = 1;
      this.height = 1;
      this.ratio = 1;
      this.clock = 0;
      this.near = false;
      this.zoom = 0;
      this.titlePan = 0;
      this.debris = [];
      const random = land.createRandom(7);
      this.stars = Array.from({ length: STAR_COUNT }, () => ({
        x: random(),
        y: random(),
        light: 0.2 + random() * 0.6,
      }));
    }

    resize(width, height, ratio) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      this.ratio = ratio;
      this.canvas.width = Math.round(this.width * ratio);
      this.canvas.height = Math.round(this.height * ratio);
    }

    startMission() {
      this.debris = [];
      this.near = false;
      this.zoom = 0;
    }

    explode(lander) {
      const { x, y } = lander;
      const lines = PARTS.flatMap((part) =>
        part.slice(1).map((to, i) => {
          const a = physics.toWorld(lander, { x: part[i][0], y: part[i][1] });
          const b = physics.toWorld(lander, { x: to[0], y: to[1] });
          return { a, b };
        }),
      );
      this.debris = lines.map(({ a, b }) => {
        const centre = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        return {
          ...centre,
          half: { x: (b.x - a.x) / 2, y: (b.y - a.y) / 2 },
          vx: (centre.x - x) * 2.2 + (Math.random() - 0.5) * 26,
          vy: (centre.y - y) * 1.2 + 14 + Math.random() * 26,
          angle: 0,
          spin: (Math.random() - 0.5) * 7,
        };
      });
    }

    update(game, dt) {
      this.clock += dt;
      if (game.phase === 'title') {
        if (!this.reducedMotion) this.titlePan += dt * 18;
        return;
      }

      if (game.altitude < ZOOM_IN_BELOW) this.near = true;
      if (game.altitude > ZOOM_OUT_ABOVE) this.near = false;
      const target = this.near ? 1 : 0;
      this.zoom += (target - this.zoom) * (this.reducedMotion ? 1 : 1 - Math.exp(-ZOOM_RATE * dt));

      for (const piece of this.debris) {
        const ground = land.heightAt(game.terrain, piece.x);
        if (piece.y <= ground && piece.vy < 0) continue;
        piece.vy -= game.mission.gravity * 3 * dt;
        piece.x += piece.vx * dt;
        piece.y = Math.max(ground, piece.y + piece.vy * dt);
        piece.angle += piece.spin * dt;
      }
    }

    camera(game) {
      const { lander } = game;
      const farScale = Math.min(this.height / VIEW_HEIGHT, this.width / MIN_VIEW_WIDTH);
      const scale = farScale * NEAR_ZOOM ** this.zoom;
      const farBottom = Math.max(0, lander.y + 120 - this.height / farScale);
      // On a small upright phone the lander sits lower, so the message has room above it.
      const part = this.short && !this.sideways ? 0.4 : 0.5;
      const nearBottom = lander.y - (this.height / scale) * part;
      const x = game.phase === 'title' ? this.titlePan : lander.x;
      return {
        scale,
        left: x - this.width / scale / 2,
        bottom: farBottom + (nearBottom - farBottom) * this.zoom,
      };
    }

    get compact() {
      return this.width < COMPACT_WIDTH || this.short;
    }

    get short() {
      return this.height < SHORT_HEIGHT;
    }

    // A phone on its side has room for a message between the two groups of readouts.
    get sideways() {
      return this.short && this.width > this.height;
    }

    // Blinks two times per second, which is below the limit for flashing content.
    get blink() {
      return this.clock % 0.5 < 0.32;
    }

    // Two strokes, wide and faint then thin and bright, look like light on glass.
    glow(path, unit = 1, light = 1) {
      const { ctx } = this;
      const stroke = () => (path ? ctx.stroke(path) : ctx.stroke());
      ctx.strokeStyle = BEAM;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.13 * light;
      ctx.lineWidth = 5 * unit;
      stroke();
      ctx.globalAlpha = light;
      ctx.lineWidth = 1.5 * unit;
      stroke();
      ctx.globalAlpha = 1;
    }

    text(text, x, y, size, align, light) {
      this.ctx.beginPath();
      font.addText(this.ctx, text, x, y, size, align);
      this.glow(null, 1, light);
    }

    draw(game, { paused, touch, muted }) {
      const { ctx, ratio } = this;
      const camera = this.camera(game);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = SPACE;
      ctx.fillRect(0, 0, this.width, this.height);
      this.drawStars(camera);

      const zoom = ratio * camera.scale;
      ctx.setTransform(
        zoom,
        0,
        0,
        -zoom,
        -camera.left * zoom,
        this.height * ratio + camera.bottom * zoom,
      );
      this.drawTerrain(game, camera);
      if (game.phase !== 'title') this.drawLander(game, camera);

      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      this.drawPadLabels(game, camera);
      if (game.phase !== 'title') this.drawReadouts(game);
      this.drawMessage(game, { paused, touch });
      if (muted) this.text('MUTED', this.width / 2, this.height - 26, 1.6, 'center', 0.6);
    }

    drawStars(camera) {
      const { ctx } = this;
      // One lap of the moon moves the stars by one screen, so the join does not show.
      const shift = camera.left / land.WIDTH;
      ctx.fillStyle = BEAM;
      for (const star of this.stars) {
        const x = (((star.x - shift) % 1) + 1) % 1;
        ctx.globalAlpha = star.light;
        ctx.fillRect(x * this.width, star.y * this.height, 1.4, 1.4);
      }
      ctx.globalAlpha = 1;
    }

    terrainPaths(terrain) {
      if (this.paths?.terrain !== terrain) {
        const ground = new Path2D();
        terrain.points.forEach(({ x, y }, i) => (i ? ground.lineTo(x, y) : ground.moveTo(x, y)));
        const body = new Path2D(ground);
        body.lineTo(land.WIDTH, -VIEW_HEIGHT);
        body.lineTo(0, -VIEW_HEIGHT);
        body.closePath();
        const pads = new Path2D();
        for (const { left, right, y } of terrain.pads) {
          pads.moveTo(left, y);
          pads.lineTo(right, y);
        }
        this.paths = { terrain, ground, body, pads };
      }
      return this.paths;
    }

    laps(camera) {
      const first = Math.floor(camera.left / land.WIDTH);
      const last = Math.floor((camera.left + this.width / camera.scale) / land.WIDTH);
      return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * land.WIDTH);
    }

    drawTerrain(game, camera) {
      const { ctx } = this;
      const { ground, body, pads } = this.terrainPaths(game.terrain);
      const unit = 1 / camera.scale;
      for (const offset of this.laps(camera)) {
        ctx.save();
        ctx.translate(offset, 0);
        ctx.fillStyle = SPACE;
        ctx.fill(body);
        this.glow(ground, unit, 0.8);
        this.glow(pads, unit * 2.4);
        ctx.restore();
      }
    }

    drawLander(game, camera) {
      const { ctx } = this;
      const { lander } = game;
      const unit = 1 / camera.scale;

      if (this.debris.length > 0) {
        ctx.beginPath();
        for (const { x, y, half, angle } of this.debris) {
          const dx = half.x * Math.cos(angle) - half.y * Math.sin(angle);
          const dy = half.x * Math.sin(angle) + half.y * Math.cos(angle);
          ctx.moveTo(x - dx, y - dy);
          ctx.lineTo(x + dx, y + dy);
        }
        this.glow(null, unit);
        return;
      }

      ctx.save();
      ctx.translate(lander.x, lander.y);
      ctx.rotate(-physics.angleOf(lander));
      ctx.beginPath();
      for (const part of PARTS) {
        part.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      }
      ctx.fillStyle = SPACE;
      ctx.fill();
      this.glow(null, unit);

      if (lander.throttle > 0.05) {
        const flicker = this.reducedMotion ? 1 : 0.8 + Math.random() * 0.4;
        const length = 26 * lander.throttle * flicker;
        ctx.beginPath();
        ctx.moveTo(-3.5, -9.5);
        ctx.lineTo(0, -9.5 - length);
        ctx.lineTo(3.5, -9.5);
        this.glow(null, unit);
      }
      ctx.restore();
    }

    drawPadLabels(game, camera) {
      if (game.phase === 'flying' && !this.blink) return;
      const size = 1.6 + this.zoom * 0.8;
      for (const offset of this.laps(camera)) {
        for (const { left, right, y, multiplier } of game.terrain.pads) {
          const x = (offset + (left + right) / 2 - camera.left) * camera.scale;
          const top = this.height - (y - camera.bottom) * camera.scale + 9;
          this.text(`${multiplier}X`, x, top, size, 'center');
        }
      }
    }

    drawReadouts(game) {
      const { lander } = game;
      const { compact } = this;
      const size = compact ? Math.min(2, this.width / 195) : 2.3;
      const margin = compact ? 14 : 28;
      const line = size * 10;
      const flying = game.phase === 'flying';
      const aborting = lander.abort > 0;
      const { vertical, horizontal } = physics.LIMITS.good;

      const seconds = Math.floor(game.time);
      const clock = `${Math.floor(seconds / 60)}:${pad(seconds % 60, 2)}`;
      const left = [
        ['SCORE', pad(game.score, 4)],
        ['TIME', clock],
        ['FUEL', pad(Math.ceil(lander.fuel), 4), flying && game.lowFuel],
        ['THRUST', aborting ? 'ABORT' : '', aborting],
      ];

      const vx = physics.readout(lander.vx);
      const vy = physics.readout(lander.vy);
      const sideways = vx === 0 ? ' ' : lander.vx > 0 ? '→' : '←';
      const upDown = vy === 0 ? ' ' : lander.vy > 0 ? '↑' : '↓';
      const closeBy = flying && this.near;
      const right = [
        [compact ? 'ALT' : 'ALTITUDE', `${Math.round(game.altitude)}  `],
        [compact ? 'H SPEED' : 'HORIZONTAL SPEED', `${vx} ${sideways}`, closeBy && vx > horizontal],
        [compact ? 'V SPEED' : 'VERTICAL SPEED', `${vy} ${upDown}`, closeBy && vy > vertical],
      ];

      // A value blinks when it needs attention: low fuel, or too fast for a good landing.
      const valueLeft = margin + font.textWidth('SCORE  ', size) + size * 2;
      const light = (warn) => (warn && !this.blink ? 0.3 : 1);
      left.forEach(([label, value, warn], i) => {
        const y = margin + i * line;
        this.text(label, margin, y, size, 'left', 0.75);
        this.text(value, valueLeft, y, size, 'left', light(warn));
      });
      if (!aborting) this.drawLevel(lander.level, valueLeft, margin + 3 * line, size);

      const edge = this.width - margin;
      const labelLeft = edge - font.textWidth(right[1][0] + '       ', size);
      right.forEach(([label, value, warn], i) => {
        const y = margin + i * line;
        this.text(label, labelLeft, y, size, 'left', 0.75);
        this.text(value, edge, y, size, 'right', light(warn));
      });
      this.text(game.mission.name, edge, margin + right.length * line, size, 'right', 0.75);
    }

    // The thrust lever as ten marks. The bright marks show the level.
    drawLevel(level, x, y, size) {
      const marks = (from, to, light) => {
        this.ctx.beginPath();
        for (let i = from; i < to; i++) {
          const markX = x + i * size * 2.6;
          this.ctx.moveTo(markX, y);
          this.ctx.lineTo(markX, y + font.HEIGHT * size);
        }
        this.glow(null, 1, light);
      };
      marks(level, physics.MAX_LEVEL, 0.25);
      marks(0, level, 1);
    }

    // Draws centred lines. A line that is wider than the space gets a smaller size.
    drawLines(lines, top, space = this.width * 0.92) {
      const { ctx } = this;
      let y = top;
      const placed = lines.map(({ text, size, gap = 0, light = 1 }) => {
        const used = Math.min(size, space / font.textWidth(text, 1));
        y += this.short ? gap / 2 : gap;
        const line = { text, y, size: used, light };
        y += used * font.HEIGHT;
        return line;
      });

      // Dark plates keep the text readable when it covers the terrain. They come first, so a
      // plate never covers part of the line above it.
      ctx.fillStyle = SPACE;
      ctx.globalAlpha = 0.8;
      for (const line of placed) {
        const width = font.textWidth(line.text, line.size) + 16;
        const height = line.size * font.HEIGHT + 10;
        ctx.fillRect((this.width - width) / 2, line.y - 5, width, height);
      }
      for (const line of placed) {
        this.text(line.text, this.width / 2, line.y, line.size, 'center', line.light);
      }
    }

    drawMessage(game, { paused, touch }) {
      const big = this.compact ? 3.4 : 4.4;
      const action = touch ? 'TAP' : 'PRESS SPACE';

      if (game.phase === 'title') {
        const help = touch
          ? ['TURN WITH THE ARROWS ON THE LEFT', 'PULL THE LEVER UP FOR THRUST']
          : ['← → TURN     ↑ ↓ THRUST LEVEL     SPACE FULL THRUST', 'X ABORT     P PAUSE     M SOUND'];
        const { name, traits } = game.mission;
        const lines = [
          { text: 'LUNAR LANDER', size: big * 2.2 },
          { text: 'LAND UPRIGHT AND SLOW ON A MARKED PAD', size: 2, gap: 30, light: 0.75 },
          ...help.map((text, i) => ({ text, size: 2, gap: i ? 14 : 30, light: 0.75 })),
          { text: `← ${name} MISSION →`, size: 2.6, gap: 40 },
          { text: `${traits[0]} - ${traits[1]}`, size: 2, gap: 14, light: 0.75 },
          { text: traits[2], size: 2, gap: 10, light: 0.75 },
        ];
        if (game.highScore > 0) {
          lines.push({ text: `HIGH SCORE ${pad(game.highScore, 4)}`, size: 2, gap: 36 });
        }
        lines.push({ text: `${action} TO START`, size: 2.6, gap: 34 });
        this.drawLines(lines, this.height * (this.short ? 0.07 : 0.12));
        return;
      }

      const top = this.sideways ? 16 : Math.max(this.height * 0.2, 96);
      const space = this.sideways ? this.width - READOUT_WIDTH * 2 : undefined;
      if (paused) {
        this.drawLines(
          [
            { text: 'PAUSED', size: big },
            { text: `${action} TO CONTINUE`, size: 2, gap: 16, light: 0.75 },
          ],
          top,
          space,
        );
        return;
      }
      if (!game.result) return;

      const { headline, detail, points } = game.result;
      const lines = [
        { text: headline, size: big },
        { text: `+${points} POINTS`, size: 2.4, gap: 16 },
        { text: detail, size: 2, gap: 12, light: 0.75 },
      ];
      if (game.phase === 'gameover') {
        const record = game.newRecord ? 'NEW HIGH SCORE' : 'FINAL SCORE';
        lines.push({ text: `OUT OF FUEL - ${record} ${pad(game.score, 4)}`, size: 2.4, gap: 16 });
      }
      const next = game.phase === 'gameover' ? 'PLAY AGAIN' : 'CONTINUE';
      lines.push({ text: `← ${game.mission.name} MISSION →`, size: 2, gap: 20, light: 0.75 });
      lines.push({ text: `${action} TO ${next}`, size: 2, gap: 14, light: 0.75 });
      this.drawLines(lines, top, space);
    }
  }

  Lander.Renderer = Renderer;
}
