// Random play on both versions. Each game follows the walkthrough to a random point, with random
// commands mixed in along the way, so that every part of the story gets explored off the rails.
// FUZZ_GAMES and FUZZ_SEED override the defaults.
import { test } from 'node:test';
import { withoutDisks } from '../tools/disk.mjs';
import { SideBySide } from './compare.mjs';
import { MAGIC, WALKTHROUGH } from './walkthrough.mjs';

const GAMES = Number(process.env.FUZZ_GAMES ?? 40);
const SEED = Number(process.env.FUZZ_SEED ?? 1);
const EXTRA_COMMANDS = 120;
const START = '';
// With the counter at exactly $80 the original prints garbage instead of "that's not possible":
// the BNE at $1413 tests a stale flag left by CPY #$80 at $1B56. The rewrite does not copy that bug.
const GLITCHED_LUCK = 0x80;
const { GameData, World } = globalThis;

function createRandom(seed) {
	let state = seed >>> 0;
	return (limit) => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return Math.floor((state / 2 ** 32) * limit);
	};
}

const ALL_WORDS = GameData.vocabulary.map(([word]) => word).filter((word) => word !== '');
const VERBS = GameData.vocabulary.filter(([, type]) => type === World.WORD.VERB).map(([word]) => word).filter((word) => word !== '');

function nearbyNouns(game) {
	return GameData.vocabulary
		.filter(([, type, id, room]) => (type === World.WORD.ITEM && game.isHere(id)) || (type === World.WORD.SCENERY && (room === 0 || room === game.room)))
		.map(([word]) => word);
}

function randomCommand(game, random) {
	const pick = (list) => list[random(list.length)] ?? 'XYZZY';
	switch (random(12)) {
		case 0: return pick(['N', 'S', 'E', 'W', 'U', 'D', 'BACK', 'GO', 'SWIM', 'VAULT', 'JUMP', 'CLIMB']);
		case 1: return pick(VERBS);
		case 2: return `${pick(ALL_WORDS)} ${pick(ALL_WORDS)}`;
		case 3: return pick(nearbyNouns(game));
		case 4: return `GET ${pick(nearbyNouns(game))}`;
		case 5: return pick(['', 'XYZZY', 'LOOK XYZZY', `  GET   ${pick(nearbyNouns(game))} NOW`, MAGIC, 'DROP ALL', 'MIXED', 'TEXT', 'PIC']);
		case 6: return `${pick(nearbyNouns(game))} ${pick(ALL_WORDS)}`;
		default: return `${pick(VERBS)} ${pick(nearbyNouns(game))}`;
	}
}

function randomLuck(random) {
	const luck = random(256);
	return luck === GLITCHED_LUCK ? 0 : luck;
}

/** Answers prompts sensibly; saves before restoring because the original disk holds old saves. */
function play(games, command, random) {
	const type = (line) => {
		if (!games.isFinished) {
			games.type(line, randomLuck(random));
		}
	};
	const isSaveCommand = /^(SAVE|RESTO) (GAME|BIRD|EAGLE|TAIL)/.test(command);
	if (isSaveCommand) {
		type('SAVE GAME');
		type('3');
		type('RESTORE GAME');
		type(random(4) === 0 ? 'X' : '3');
		return;
	}
	type(command);
	if (games.rewrite.output.includes('REALLY WISH TO QUIT')) {
		type(random(3) === 0 ? 'Y' : 'N');
	}
	if (games.rewrite.output.includes('PLAY AGAIN')) {
		type('Y');
	}
}

test(`${GAMES} random games stay identical to the original (seed ${SEED})`, { skip: withoutDisks }, () => {
	for (let index = 0; index < GAMES; index++) {
		const random = createRandom(SEED * 100003 + index);
		const games = new SideBySide({ checksPictures: random(10) === 0 });
		games.type(START, randomLuck(random));
		const storyLength = random(WALKTHROUGH.length + 1);
		const chanceOfDetour = random(3);
		for (const command of WALKTHROUGH.slice(0, storyLength)) {
			play(games, command, random);
			if (random(10) < chanceOfDetour) {
				play(games, randomCommand(games.rewrite, random), random);
			}
		}
		for (let i = 0; i < EXTRA_COMMANDS && !games.isFinished; i++) {
			play(games, randomCommand(games.rewrite, random), random);
		}
	}
});
