// The original's two ways of replacing one screen with another, one byte per step. No DOM.
(() => {
	const { HEIGHT, COLUMNS } = globalThis.Graphics;

	const PAGE = 0x2000;
	const BLOCK = 0x80; // holds three rows of 40 bytes and 8 unused ones
	const DOT_MASKS = [0x04, 0x10, 0x02, 0x88, 0x40, 0x20, 0x01];

	/** The DISSOLVE program: seven passes through memory, each replacing one dot in seven. */
	const dissolve = {
		steps: PAGE * DOT_MASKS.length,
		ms: 3100,
		copy(step, shown, next) {
			const pass = Math.floor(step / PAGE);
			const address = step % PAGE;
			const third = Math.floor((address % BLOCK) / COLUMNS);
			if (third === 3) {
				return;
			}
			const row = third * 64 + (Math.floor(address / BLOCK) % 8) * 8 + (address >> 10);
			const index = row * COLUMNS + (address % BLOCK) % COLUMNS;
			const mask = DOT_MASKS[(pass + address) % DOT_MASKS.length];
			shown[index] ^= (shown[index] ^ next[index]) & mask;
		},
	};

	/** How rooms are drawn: the odd rows from left to right, then the even ones. */
	const sweep = {
		steps: COLUMNS * HEIGHT,
		ms: 700,
		copy(step, shown, next) {
			const rows = HEIGHT / 2;
			const column = Math.floor(step / rows) % COLUMNS;
			const isOddHalf = step < COLUMNS * rows;
			const index = ((step % rows) * 2 + (isOddHalf ? 1 : 0)) * COLUMNS + column;
			shown[index] = next[index];
		},
	};

	globalThis.Transitions = { dissolve, sweep };
})();
