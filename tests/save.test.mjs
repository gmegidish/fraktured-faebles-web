// Saved games of the text version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, restoreGame, saveGame } from './game.mjs';
import { WALKTHROUGH } from './walkthrough.mjs';

const MOVES_BEFORE_SAVING = 30;
const MOVES_AFTER_SAVING = 30;

const snapshot = ({ things, room, carriedCount, hour, minute, password, visited }) => (
	structuredClone({ things, room, carriedCount, hour, minute, password, visited })
);

function play(game, commands) {
	commands.forEach((command) => game.type(command));
}

test('restoring brings back rooms, items and clock after playing on', () => {
	const { game } = newGame();
	play(game, ['', ...WALKTHROUGH.slice(0, MOVES_BEFORE_SAVING)]);
	assert.match(saveGame(game), /OK!/);
	const saved = snapshot(game);
	play(game, WALKTHROUGH.slice(MOVES_BEFORE_SAVING, MOVES_BEFORE_SAVING + MOVES_AFTER_SAVING));
	const later = snapshot(game);
	assert.notDeepEqual(later.things, saved.things);
	assert.notDeepEqual(later.visited, saved.visited);
	assert.match(restoreGame(game), /OK!/);
	assert.deepEqual(snapshot(game), saved);
});

test('a damaged save is refused and the game goes on', () => {
	for (const damaged of ['{broken', 'null', '[]', '{"version":1}', '{"version":1,"visited":[],"state":{"room":1}}']) {
		const { game } = newGame(new Map([['1', damaged]]));
		play(game, ['']);
		const { things, room, visited } = snapshot(game);
		assert.match(restoreGame(game), /NOT/, damaged);
		assert.deepEqual([game.things, game.room, game.visited], [things, room, visited]); // only the clock moves on
		assert.notEqual(game.type('LOOK'), '');
	}
});
