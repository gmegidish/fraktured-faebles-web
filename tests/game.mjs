// Loads the browser scripts into Node and creates a game with controllable luck and save slots.
import '../text/data.js';
import '../text/world.js';
import '../text/rules.js';
import '../text/game.js';

const { Game } = globalThis;

export function newGame(slots = new Map()) {
	const luck = { value: 0 };
	const storage = {
		read: (slot) => slots.get(slot) ?? null,
		write: (slot, text) => {
			slots.set(slot, text);
			return true;
		},
	};
	const game = new Game(storage, () => luck.value);
	return { game, luck };
}

export function saveGame(game) {
	game.type('SAVE GAME');
	return game.type('1');
}

export function restoreGame(game) {
	game.type('RESTORE GAME');
	return game.type('1');
}
