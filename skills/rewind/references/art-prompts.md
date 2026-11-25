# Class portrait prompts

Prompts for the eight class portraits in `template/art/`. Generate all eight in one session, with the same tool and settings, so they read as one set. Faces stay hidden (helm, hood, mask, shadow), so anyone can see themselves in their class.

Save each as `template/art/<class>.png` (square, at least 1024 px). `build.mjs` embeds the primary class's portrait into the page and the video, and resizes it on macOS.

## Shared style

Append this to every prompt:

> Square 1:1 trading-card portrait, waist-up, centered, three-quarter view, face hidden. Dark fantasy digital painting, crisp detail, dramatic rim light in {ACCENT}, soft glow on the props, deep near-black background (#0b0b11) fading to pure black at the edges. Subtle tech details woven into the fantasy gear: faint circuit-trace engravings, glowing glyphs that look like code. No text, no letters, no logos, no border, no frame.

## Classes

| File | {ACCENT} | Prompt |
| --- | --- | --- |
| `barbarian.png` | crimson red (#ff2d55) | A towering barbarian in battered fur and iron, horned helm with the face in shadow, a huge two-handed axe resting on one shoulder, the blade notched and dripping with glowing red shards of shattered insect-like bugs. |
| `wizard.png` | violet (#8b5cf6) | A wizard in a deep violet robe and tall pointed hood hiding the face, one hand raised conjuring a floating cube of light made of interlocking glowing panels, a gnarled staff with a crystal in the other hand. |
| `monk.png` | saffron orange (#ff8a3d) | A serene monk in layered saffron robes, hood drawn so only a calm jawline shows, seated-standing pose holding a long quarterstaff, a ring of floating smooth stones orbiting slowly around them, perfectly ordered. |
| `paladin.png` | gold (#ffd23f) | A paladin in polished gold-and-steel plate, closed great helm with a glowing visor slit, a tall kite shield bearing an engraved keyhole sigil, a longsword held point-down in front. |
| `bard.png` | magenta pink (#ff4fd8) | A bard in a dashing magenta coat and wide feathered hat tilted to shadow the face, playing an ornate lute whose strings glow, ribbons of light and floating sheet-music glyphs drifting from it. |
| `ranger.png` | emerald green (#22c55e) | A ranger in a forest-green hooded cloak and leather armor, face hidden in the hood, drawing a longbow with a glowing arrow nocked, fine branching lines like pipeline diagrams glowing on the cloak. |
| `rogue.png` | electric cyan (#38bdf8) | A rogue in close-fitting dark leathers, hood and cloth mask covering the face, crouched slightly with twin daggers reversed in each hand, the blades leaving thin cyan light trails, moonlit and stealthy. |
| `necromancer.png` | acid lime (#c6ff3d) | A necromancer in tattered black robes with a deep hood showing only darkness and two faint lime eyes, holding a staff topped with a small skull, wisps of lime spirit-light rising from crumbling stone tablets. |
