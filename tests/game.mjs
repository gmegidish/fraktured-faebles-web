// Loads the browser scripts into Node and creates a game with controllable luck and save slots.
import '../web/data.js';
import '../web/world.js';
import '../web/rules.js';
import '../web/game.js';

const { Game } = globalThis;

export function newGame() {
	const slots = new Map();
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
