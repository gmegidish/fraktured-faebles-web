# Fraktured Faebles

A native HTML + JavaScript rewrite of the 1985 Apple II adventure by Dale Johnson and Rick Incrocci.

**Play it in your browser:**
[menu edition](https://gmegidish.github.io/fraktured-faebles-web/snatcher/) ·
[text version](https://gmegidish.github.io/fraktured-faebles-web/web/)

- **Text version:** `web/index.html`, played by typing commands as in 1985. No server or build step.
- **Menu edition:** `snatcher/index.html`. Same engine, played with Snatcher-style menus.
  Its Apple II font is built by `python3 tools/font.py` (needs fontTools).
- **Extract:** `npm run extract` reads the two `.do` disk images (see below) and writes `web/data.js`
  (used by the game) and `extracted/` (PNG pictures, objects, animation frames and `texts.json`).
- **Test:** `npm test` plays the walkthrough and random games on both the original 6502 program and the
  rewrite, and checks that text, world state and picture pixels are identical after every turn.
  `FUZZ_GAMES=500 FUZZ_SEED=7 npm test` goes further. Without the disk images these comparisons are skipped.
- **Disk images:** not needed to play, so they are no longer kept here. To extract or compare again, get them back
  from git with `git restore --source=78cff0a -- '*.do'`.

| File | Contents |
|---|---|
| `web/rules.js` | Puzzles: what each verb does to each thing |
| `web/game.js` | Parser, clock, rooms, turn loop, saved games (no DOM) |
| `web/graphics.js` | Picture unpacking, item drawing, Apple II colours (no DOM) |
| `web/ui.js` | The page: canvas, transcript, sound, idle animations |
| `web/world.js` | Names for the original's numeric ids |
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

The game and its artwork are still under copyright; get permission before publishing them.
