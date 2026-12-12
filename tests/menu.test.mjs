// The Snatcher-style menus must offer everything needed to win, starting from a fresh game.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame } from './game.mjs';
import '../snatcher/menu.js';

const PASSWORD = '<password>';

// Each line is a path through the menus.
const SOLUTION = `
MOVE > SOUTH | MOVE > WEST | SEARCH > RIP VAN WINKLE | TAKE > KEY | INVENTORY > KEY > TURN
INVENTORY > KEY > EXAMINE | SAY > "WENDI" | MOVE > EAST | MOVE > NORTH | MOVE > EAST | MOVE > EAST
INVENTORY > KEY > GIVE > BLIND BEGGAR | MOVE > EAST | TAKE > NO-DOZ | MOVE > WEST | MOVE > WEST | MOVE > WEST | MOVE > SOUTH
MOVE > WEST | WAKE > RIP VAN WINKLE | INVENTORY > NO-DOZ > GIVE > RIP VAN WINKLE | TAKE > COMB | MOVE > EAST | MOVE > NORTH
MOVE > WEST | INVENTORY > COMB > GIVE > GOLDILOCKS | EXAMINE > NOTE | TAKE > PACKET | MOVE > EAST | MOVE > UP THE TREE | MOVE > UP
INVENTORY > PACKET > OPEN | INVENTORY > SALT > USE > BIRD | MOVE > DOWN | TAKE > EGG | SAY > "ARACADARA" | TAKE > BEEHIVE | MOVE > DOWN
MOVE > NORTH | INVENTORY > EGG > GIVE > PIG | TAKE > SIGN | MOVE > NORTH | TAKE > POLE | INVENTORY > WATCH > GIVE > WHITE RABBIT
TAKE > STRING | TAKE > LETTER | MOVE > SOUTH | MOVE > SOUTH | INVENTORY > DROP EVERYTHING | TAKE > BEEHIVE | MOVE > WEST
MOVE > NORTH | MOVE > NORTH | INVENTORY > BEEHIVE > GIVE > BABY BEAR | TAKE > HONEY | PUSH > SLEEPING BABY BEAR | TAKE > PIN
MOVE > SOUTH | MOVE > SOUTH | MOVE > EAST | TAKE > LETTER | TAKE > SIGN | INVENTORY > HONEY > USE > LETTER | INVENTORY > LETTER > USE > SIGN
MOVE > EAST | INVENTORY > SIGN > USE > WOLF | SEARCH > BASKET | TAKE > APPLE | MOVE > EAST | MOVE > EAST
INVENTORY > APPLE > GIVE > GRAMMA | TAKE > WORM | TAKE > APPLE | MOVE > WEST | MOVE > WEST | MOVE > WEST | INVENTORY > SIGN > DROP
TAKE > POLE | TAKE > STRING | INVENTORY > STRING > USE > POLE | INVENTORY > PIN > USE > STRING ON POLE | INVENTORY > WORM > USE > PIN ON STRING
MOVE > SOUTH | INVENTORY > POLE > USE > POND | TAKE > FISH | MOVE > NORTH | MOVE > WEST | MOVE > NORTH | INVENTORY > FISH > GIVE > PAPA BEAR
MOVE > SOUTH | MOVE > EAST | INVENTORY > DROP EVERYTHING | TAKE > APPLE | TAKE > POLE | TAKE > CARD | MOVE > UP THE TREE
MOVE > OUT ON THE BRANCH | INVENTORY > DROP EVERYTHING | TAKE > BUG | MOVE > WEST | MOVE > DOWN | MOVE > SOUTH
INVENTORY > BUG > GIVE > FROG | KISS > FROG | MOVE > NORTH | MOVE > NORTH | MOVE > NORTH | MOVE > INTO THE HOLE
EXAMINE > ETCHINGS ON WALL | MOVE > UP | MOVE > SOUTH | MOVE > SOUTH | MOVE > SOUTH | MOVE > INTO THE POND | MOVE > EAST
TALK > PRINCE | SAY > ${PASSWORD} | MOVE > NORTH | MOVE > WEST | TAKE > POLE | TAKE > APPLE | TAKE > CARD
MOVE > EAST | MOVE > EAST | INVENTORY > CARD > GIVE > MAD HATTER | INVENTORY > APPLE > DROP | BLOW OUT > CANDLE | MOVE > WEST
SEARCH > BRAMBLE BUSH | TAKE > MINT | INVENTORY > MINT > EAT | INVENTORY > POLE > USE > BRAMBLE BUSH | KISS > SLEEPING BEAUTY
`.trim().split(/\s*[|\n]\s*/);

function choosePath(menu, path) {
	let options = menu.build();
	let choice;
	for (const step of path.split(' > ')) {
		const wanted = step === PASSWORD ? `"${menu.game.password.join('')}"` : step;
		// Directions show where they lead once the player has been there.
		choice = options.find(({ label }) => label === wanted || label.startsWith(`${wanted}: `));
		assert.ok(choice, `no "${wanted}" for "${path}" in: ${options.map(({ label }) => label).join(', ')}`);
		options = choice.children;
	}
	return menu.choose(choice);
}

function startMenu() {
	const { game } = newGame();
	game.type('');
	return new globalThis.Menu(game);
}

test('the game can be won using only the menus', () => {
	const menu = startMenu();
	const replies = SOLUTION.map((path) => choosePath(menu, path));
	assert.match(replies.at(-1), /Y O U {3}W I N!!/);
});

test('magic words are only offered once the player has read about them', () => {
	const menu = startMenu();
	const sayings = () => menu.build().find(({ label }) => label === 'SAY').children.map(({ label }) => label);
	assert.deepEqual(sayings(), ['SOMETHING RUDE']);
	SOLUTION.slice(0, SOLUTION.indexOf('SAY > "WENDI"')).forEach((path) => choosePath(menu, path));
	assert.deepEqual(sayings(), ['"WENDI"', 'SOMETHING RUDE']);
});

test('every menu choice in every room is understood by the game', () => {
	const menu = startMenu();
	const leaves = (options) => options.flatMap((option) => (option.children ? leaves(option.children) : [option]));
	for (const path of SOLUTION) {
		for (const { label, commands, refusal } of leaves(menu.build())) {
			assert.ok(refusal !== undefined || commands.length > 0, label);
			assert.ok(!commands.some((command) => command.includes('undefined')), `${label}: ${commands}`);
		}
		choosePath(menu, path);
	}
});

test('the inventory offers only what suits the item right now', () => {
	const menu = startMenu();
	const watchActions = () => menu.build()
		.find(({ label }) => label === 'INVENTORY').children
		.find(({ label }) => label === 'WATCH').children.map(({ label }) => label);
	assert.deepEqual(watchActions(), ['EXAMINE', 'USE', 'DROP']); // the game starts with the watch on
	choosePath(menu, 'INVENTORY > WATCH > DROP');
	choosePath(menu, 'TAKE > WATCH');
	assert.deepEqual(watchActions(), ['EXAMINE', 'WEAR', 'USE', 'DROP']);
	choosePath(menu, 'MOVE > NORTH');
	assert.deepEqual(watchActions(), ['EXAMINE', 'WEAR', 'GIVE', 'USE', 'DROP']); // the pig is here
});
