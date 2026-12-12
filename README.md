# Fraktured Faebles

A native HTML + JavaScript rewrite of the 1985 Apple II adventure by Dale Johnson and Rick Incrocci.

**Play it in your browser:**
[menu edition](https://gmegidish.github.io/fraktured-faebles-web/revised/) ·
[text version](https://gmegidish.github.io/fraktured-faebles-web/text/)

Or download the repository and open `revised/index.html` or `text/index.html`; there is no server or build step.

- **Menu edition** (`revised/`): played with menus, in the style of Snatcher. Reloading the page starts over.
- **Text version** (`text/`): played by typing commands as in 1985, with saved games. Also holds the game engine
  that both versions share.

Stuck? [WALKTHROUGH.md](WALKTHROUGH.md) has the whole solution (**spoilers**).

## Development

- **Test:** `npm test` checks that the menus alone can win the game, that every command they offer along the way is
  known to the game, that saved games come back intact, and how the screen transitions work.
- **Compare with the original:** with the disk images in place, `npm test` also runs the original 6502 program next
  to the rewrite. It plays the walkthrough and 40 random games, and compares the text (ignoring spacing), the state
  of the world and the status panel after every turn. Room pictures are compared dot by dot in the walkthrough and
  in about one random game in ten. `FUZZ_GAMES=500 FUZZ_SEED=7 npm test` goes further.
- **Extract:** `npm run extract` reads the disk images and writes `text/data.js` (used by the game) and `extracted/`
  (PNG pictures, objects, animation frames and `texts.json`). Needs Node 22.2 or newer.
- **Disk images:** not needed to play, so they are no longer kept here. To compare or extract again, get them back
  from git with `git restore --source=78cff0a -- '*.do'`.
- **Font:** `python3 tools/font.py` rebuilds `revised/font.css` after editing a letter. Needs fontTools.

| File | Contents |
|---|---|
| `text/rules.js` | Puzzles: what each verb does to each thing |
| `text/game.js` | Parser, clock, rooms, turn loop, saved games (no DOM) |
| `text/graphics.js` | Picture unpacking, item drawing, Apple II colours (no DOM) |
| `text/ui.js` | The page: canvas, transcript, sound, idle animations |
| `text/world.js` | Names for the original's numeric ids |
| `revised/menu.js` | Turns the state of the game into menus (no DOM) |
| `revised/transitions.js` | The original's dissolve and room drawing (no DOM) |
| `revised/ui.js` | The page of the menu edition |
| `tools/` | Disk image reader and resource extractor |
| `tests/` | 6502 interpreter and side-by-side comparison |

## Graphics

Every picture on the two floppies: title screens (with the pirate group's), rooms, animation frames and objects.
**Spoilers:** this shows every room, the ending included.

![All graphics from both floppies](extracted/all-graphics.png)

## Differences from the original

- Saved games live in the browser, not on the disk. The menu edition has none.
- When its free-running counter was exactly `$80` the original printed garbage instead of a refusal. Fixed.
- A blown-out candle was listed as a garbled second "MINTS". It is no longer listed.
- A disabled debug command (`L?` / `O?`) that could not be typed, and unused darkness and death code, are left out.
- The dissolve between title screens and the way rooms are drawn are reproduced only in the menu edition.
- The pirate group's screens and the title's scrolling entrance are not reproduced.

The original game, its text and its artwork belong to their copyright holders. This is an unofficial fan project.
