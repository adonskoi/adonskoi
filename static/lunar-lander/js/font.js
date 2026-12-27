'use strict';

// A line font for the vector-screen look. Each glyph is a set of strokes on a 4 by 6 grid.
// "00 46" is a line from the bottom left corner to the top right corner.
globalThis.Lander ??= {};
{
  const HEIGHT = 6;
  const ADVANCE = 6;

  const GLYPHS = {
    A: '00 04 26 44 40;02 42',
    B: '00 06 36 45 44 33 03;33 42 41 30 00',
    C: '46 06 00 40',
    D: '00 06 26 44 42 20 00',
    E: '46 06 00 40;03 33',
    F: '46 06 00;03 33',
    G: '44 46 06 00 40 42 22',
    H: '00 06;40 46;03 43',
    I: '00 40;06 46;20 26',
    J: '46 40 20 02',
    K: '00 06;46 03 40',
    L: '06 00 40',
    M: '00 06 24 46 40',
    N: '00 06 40 46',
    O: '00 06 46 40 00',
    P: '00 06 46 43 03',
    Q: '00 06 46 42 20 00;22 40',
    R: '00 06 46 43 03;13 40',
    S: '46 06 03 43 40 00',
    T: '06 46;26 20',
    U: '06 00 40 46',
    V: '06 20 46',
    W: '06 00 22 40 46',
    X: '00 46;06 40',
    Y: '06 24 46;24 20',
    Z: '06 46 00 40',
    0: '00 06 46 40 00',
    1: '20 26',
    2: '06 46 43 03 00 40',
    3: '06 46 40 00;03 43',
    4: '06 03 43;46 40',
    5: '46 06 03 43 40 00',
    6: '46 06 00 40 43 03',
    7: '06 46 40',
    8: '00 06 46 40 00;03 43',
    9: '43 03 06 46 40',
    '.': '20 21',
    ',': '21 10',
    ':': '21 22;24 25',
    '-': '13 33',
    '+': '03 43;21 25',
    '/': '00 46',
    '←': '03 43;25 03 21',
    '→': '03 43;25 43 21',
    '↑': '20 26;04 26 44',
    '↓': '20 26;02 20 42',
  };

  const STROKES = Object.fromEntries(
    Object.entries(GLYPHS).map(([char, strokes]) => [
      char,
      strokes.split(';').map((stroke) => stroke.split(' ').map(([x, y]) => [Number(x), Number(y)])),
    ]),
  );

  function textWidth(text, size) {
    return (text.length * ADVANCE - (ADVANCE - 4)) * size;
  }

  // Adds the text to the current path. The point (x, y) is the top of the text.
  function addText(ctx, text, x, y, size, align = 'left') {
    const width = textWidth(text, size);
    let left = x;
    if (align === 'right') left -= width;
    if (align === 'center') left -= width / 2;

    for (const char of text) {
      for (const stroke of STROKES[char] ?? []) {
        stroke.forEach(([gx, gy], i) => {
          const px = left + gx * size;
          const py = y + (HEIGHT - gy) * size;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
      }
      left += ADVANCE * size;
    }
  }

  Lander.font = { HEIGHT, GLYPHS, textWidth, addText };
}
