// Apple II hi-res graphics: picture unpacking, object drawing and colour rendering.
// Shared by the web page and by tools/extract.mjs, so it must not touch the DOM.
(() => {
	const WIDTH = 280;
	const HEIGHT = 192;
	const COLUMNS = 40;
	const PALETTE_BIT = 0x80;

	const BLACK = [0, 0, 0];
	const WHITE = [255, 255, 255];
	const VIOLET = [255, 68, 253];
	const GREEN = [20, 245, 60];
	const BLUE = [20, 207, 253];
	const ORANGE = [255, 106, 60];

	/** A screen is 40 bytes x 192 rows, stored linearly (not in Apple II memory order). */
	const createScreen = () => new Uint8Array(COLUMNS * HEIGHT);

	function fromBase64(text) {
		return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
	}

	/**
	 * Unpacks a picture onto the screen. Format: left, top, right, bottom, then run-length data
	 * (0, count, value) or literal bytes. Odd rows come first, then even rows, each left to right.
	 */
	function unpack(packed, screen) {
		const [left, top, right, bottom] = packed;
		let position = 4;
		let run = 0;
		let value = 0;
		for (const firstRow of [top | 1, (top | 1) - 1]) {
			for (let column = left; column < right; column++) {
				for (let row = firstRow; row === firstRow || row < bottom; row += 2) {
					if (run === 0) {
						value = packed[position++];
						run = 1;
						if (value === 0) {
							run = packed[position++] || 256;
							value = packed[position++];
						}
					}
					run--;
					screen[row * COLUMNS + column] = value;
				}
			}
		}
		return position;
	}

	/**
	 * Draws one object shape; its y counts up from the bottom of the screen. Set bits are black outline; clear bits after the
	 * first outline pixel are filled white. `limits` crops each row so objects can sit behind scenery.
	 */
	function drawShape(shape, screen) {
		const { x, y, width, height, palette, limits } = shape;
		const bits = fromBase64(shape.bits);
		const bytesPerRow = Math.ceil(width / 8);
		for (let line = 0; line < height; line++) {
			const row = Math.min(HEIGHT - 1 - y + line, HEIGHT - 1);
			const limit = limits[line] ?? 255;
			let insideOutline = false;
			for (let dot = 0; dot < Math.min(width, limit); dot++) {
				const isOutline = (bits[line * bytesPerRow + (dot >> 3)] & (0x80 >> (dot & 7))) !== 0;
				insideOutline ||= isOutline;
				if (!insideOutline) {
					continue;
				}
				const column = Math.min(x + dot, WIDTH - 1);
				const address = row * COLUMNS + Math.floor(column / 7);
				const mask = 1 << (column % 7);
				let value = isOutline ? screen[address] & ~mask : screen[address] | mask;
				if (palette !== null) {
					value = (value & ~PALETTE_BIT) | (palette ? PALETTE_BIT : 0);
				}
				screen[address] = value;
			}
		}
	}

	/** Converts a screen to RGBA using the Apple II NTSC artifact colours (or plain white on black). */
	function render(screen, rgba, monochrome = false) {
		for (let y = 0; y < HEIGHT; y++) {
			const row = y * COLUMNS;
			const isLit = (x) => x >= 0 && x < WIDTH && ((screen[row + Math.floor(x / 7)] >> (x % 7)) & 1) === 1;
			for (let x = 0; x < WIDTH; x++) {
				const lit = isLit(x);
				let color = lit ? WHITE : BLACK;
				if (!monochrome) {
					const left = isLit(x - 1);
					const right = isLit(x + 1);
					const shifted = (screen[row + Math.floor(x / 7)] & PALETTE_BIT) !== 0;
					const isIsolatedDot = lit && !left && !right;
					const isGapBetweenDots = !lit && left && right;
					if (isIsolatedDot || isGapBetweenDots) {
						const isOddPhase = (x % 2 === 1) === lit;
						if (isOddPhase) {
							color = shifted ? ORANGE : GREEN;
						} else {
							color = shifted ? BLUE : VIOLET;
						}
					}
				}
				const offset = (y * WIDTH + x) * 4;
				[rgba[offset], rgba[offset + 1], rgba[offset + 2]] = color;
				rgba[offset + 3] = 255;
			}
		}
	}

	globalThis.Graphics = { WIDTH, HEIGHT, COLUMNS, createScreen, fromBase64, unpack, drawShape, render };
})();
