// Pixel-art class characters. Shared by template/rewind.html (inlined by build.mjs) and the Remotion video.
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const INK = [7, 7, 10], BASE = [16, 16, 24];

// Sprites: 20x24. o outline, k skin, 1-4 class ramp, s secondary accent, m metal, w wood, . empty.
const BODY = [
  "....................", "....................", "....................", "....................",
  ".......oooooo.......", "......okkkkkko......", "......okokkoko......", "......okkkkkko......",
  "......okk44kko......", ".......okkkko.......", "......oo3333oo......", ".....o33333333o.....",
  "....o3o333333o3o....", "....o3o222222o3o....", "....oko222222oko....", ".....oo3ssss3oo.....",
  "......o222222o......", "......o22oo22o......", "......o22oo22o......", "......o11oo11o......",
  ".....o111oo111o.....", ".....oooo..oooo.....", "....................", "....................",
];
const HOOD = (c) => ({ x: 5, y: 3, rows: ["..oooooo..", ".o" + c.repeat(6) + "o.", "o" + c + "......" + c + "o", "o" + c + "......" + c + "o", "o" + c + "......" + c + "o", ".o" + c + "...." + c + "o."] });
const GEAR = {
  barbarian: [{ x: 5, y: 2, rows: ["o........o", "mo......om", ".mmmmmmmm."] }, { x: 15, y: 8, rows: [".ooo", "womm", "wmmm", "wmmm", "womm", "w...", "w...", "w...", "w...", "w...", "w...", "w..."] }],
  wizard: [{ x: 5, y: 0, rows: ["....oo....", "...o33o...", "..o3s33o..", ".o333333o.", "oooooooooo"] }, { x: 3, y: 6, rows: ["4", "s", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w"] }],
  monk: [{ x: 7, y: 5, rows: ["ssssss"] }, { x: 15, y: 4, rows: ["m", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "w", "m"] }],
  paladin: [{ x: 6, y: 3, rows: ["oooooooo", "ommmmmmo", "om....mo"] }, { x: 1, y: 11, rows: ["ooooo", "o4s4o", "ossso", "o4s4o", ".o4o.", "..o.."] }, { x: 14, y: 6, rows: [".m.", ".m.", ".m.", ".m.", ".m.", ".m.", "sss", ".w."] }],
  bard: [{ x: 5, y: 1, rows: ["........4.", ".......4..", "..oooooo..", ".o333333o."] }, { x: 14, y: 9, rows: ["..ow", ".ow.", "oww.", "owsw", "owwo", ".oo."] }],
  ranger: [HOOD("2"), { x: 1, y: 6, rows: ["..o", ".ow", "ow.", "w..", "w..", "w..", "w..", "w..", "w..", "ow.", ".ow", "..o"] }],
  rogue: [HOOD("1"), { x: 7, y: 6, rows: ["1o11o1"] }, { x: 15, y: 11, rows: ["m", "m", "s", "w"] }],
  necromancer: [HOOD("1"), { x: 2, y: 4, rows: [".ooo.", "o444o", "o4o4o", ".o4o.", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w..", "..w.."] }],
};
/** The character as a 20x24 grid of "r,g,b" strings (null = transparent). */
export function spriteGrid(key, accent, accent2) {
  const A = hex(accent), RAMP = [INK, mix(BASE, A, .28), mix(BASE, A, .6), A, mix(A, [255, 255, 255], .45)];
  const C = { o: INK, k: [233, 180, 141], 1: RAMP[1], 2: RAMP[2], 3: RAMP[3], 4: RAMP[4], s: hex(accent2), m: [201, 205, 216], w: [138, 90, 53] };
  const grid = BODY.map((r) => r.split(""));
  for (const g of GEAR[key] ?? []) g.rows.forEach((row, dy) => [...row].forEach((ch, dx) => { if (ch !== "." && grid[g.y + dy]?.[g.x + dx] !== undefined) grid[g.y + dy][g.x + dx] = ch; }));
  return grid.map((row) => row.map((ch) => (C[ch] ? C[ch].join(",") : null)));
}

/** Draws the character centered on a square canvas. */
export function drawSprite(ctx, key, accent, accent2) {
  const W = ctx.canvas.width, s = Math.floor(W / 24), ox = Math.floor((W - 20 * s) / 2), oy = Math.floor((W - 24 * s) / 2) + s;
  spriteGrid(key, accent, accent2).forEach((row, y) => row.forEach((c, x) => { if (c) { ctx.fillStyle = `rgb(${c})`; ctx.fillRect(ox + x * s, oy + y * s, s, s); } }));
}
