// The class roster. One source for score.mjs weights (see there), the page theme and the video theme.
// `aura.speed` sets how fast the hero background drifts. Each class also has a pixel-art character in
// template/sprites.js, shown on the hero card until template/art/<class>.png exists (prompts: references/art-prompts.md).
export const CLASSES = {
  barbarian:   { name: "Barbarian",   accent: "#ff2d55", glyph: "⚔", tagline: "Kills bugs with bare hands.",                 aura: { speed: 1.3 } },
  wizard:      { name: "Wizard",      accent: "#8b5cf6", glyph: "✦", tagline: "Summons features out of thin air.",           aura: { speed: 0.8 } },
  monk:        { name: "Monk",        accent: "#ff8a3d", glyph: "☯", tagline: "Refactors until the code is quiet.",          aura: { speed: 0.4 } },
  paladin:     { name: "Paladin",     accent: "#ffd23f", glyph: "⛨", tagline: "Guards the gates. Checks every permission.",  aura: { speed: 0.6 } },
  bard:        { name: "Bard",        accent: "#ff4fd8", glyph: "♪", tagline: "Writes the docs, reviews the PRs, tells the story.", aura: { speed: 1.0 } },
  ranger:      { name: "Ranger",      accent: "#22c55e", glyph: "➶", tagline: "Lives in CI. Tames the pipelines.",           aura: { speed: 0.9 } },
  rogue:       { name: "Rogue",       accent: "#38bdf8", glyph: "✧", tagline: "Ships hotfixes after midnight. Leaves no trace.", aura: { speed: 1.6 } },
  necromancer: { name: "Necromancer", accent: "#c6ff3d", glyph: "☠", tagline: "Raises reverts, buries dead code.",           aura: { speed: 0.5 } },
};
