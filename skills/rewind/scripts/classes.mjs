// The class roster. One source for score.mjs weights (see there), the page theme and the video theme.
// `blob` tunes the hero shader: spike = surface noise amplitude, freq = noise frequency, speed = animation speed.
export const CLASSES = {
  barbarian:   { name: "Barbarian",   accent: "#ff2d55", glyph: "⚔", tagline: "Kills bugs with bare hands.",                 blob: { spike: 0.42, freq: 3.2, speed: 1.3 } },
  wizard:      { name: "Wizard",      accent: "#8b5cf6", glyph: "✦", tagline: "Summons features out of thin air.",           blob: { spike: 0.22, freq: 1.6, speed: 0.8 } },
  monk:        { name: "Monk",        accent: "#ff8a3d", glyph: "☯", tagline: "Refactors until the code is quiet.",          blob: { spike: 0.08, freq: 1.0, speed: 0.4 } },
  paladin:     { name: "Paladin",     accent: "#ffd23f", glyph: "⛨", tagline: "Guards the gates. Checks every permission.",  blob: { spike: 0.14, freq: 2.2, speed: 0.6 } },
  bard:        { name: "Bard",        accent: "#ff4fd8", glyph: "♪", tagline: "Writes the docs, reviews the PRs, tells the story.", blob: { spike: 0.18, freq: 1.4, speed: 1.0 } },
  ranger:      { name: "Ranger",      accent: "#22c55e", glyph: "➶", tagline: "Lives in CI. Tames the pipelines.",           blob: { spike: 0.26, freq: 2.6, speed: 0.9 } },
  rogue:       { name: "Rogue",       accent: "#38bdf8", glyph: "✧", tagline: "Ships hotfixes after midnight. Leaves no trace.", blob: { spike: 0.32, freq: 4.0, speed: 1.6 } },
  necromancer: { name: "Necromancer", accent: "#c6ff3d", glyph: "☠", tagline: "Raises reverts, buries dead code.",           blob: { spike: 0.3, freq: 1.9, speed: 0.5 } },
};
