// Runs the original 6502 game headlessly: keyboard, text output, delays and disk reads are hooked.
import { Cpu } from './cpu6502.mjs';
import { gameMemory, readSide, sector } from '../tools/disk.mjs';

const MAIN = 0x16b0;
const READ_LINE = 0x0b1f;
const STATUS_PANEL = 0x0e40;
const RETURNS_IMMEDIATELY = new Set([
	0xfe84, 0xfb2f, 0xfe93, 0xfe89, // monitor setup
	0xfc22, 0xfc9c, // cursor, clear to end of line
	0xfbdd, 0xfbe4, // bells
	0x08d2, // splash sound
]);
const WAIT = 0xfca8;
const HOME = 0xfc58;
const COUT = 0xfded;
const RWTS = 0xbd00;
const CURSOR_X = 0x24;
const RANDOM = 0x4e;
const GAME_ENDED = 0x1839;
const STEP_LIMIT = 5_000_000;

export class Original {
	constructor() {
		this.pictures = readSide('B');
		this.memory = gameMemory(readSide('A'));
		this.cpu = new Cpu(this.memory);
		this.cpu.pc = MAIN;
		this.memory[0x23] = 24;
		this.text = '';
		this.panel = '';
		this.finished = false;
		this.resume();
	}

	/** Types one line. `random` is the value of the free-running keyboard counter at that moment. */
	type(line, random = 0) {
		this.text = '';
		this.panel = '';
		this.memory[RANDOM] = random;
		[...line.toUpperCase(), '\r'].forEach((c, i) => {
			this.memory[0x300 + i] = c.charCodeAt(0);
		});
		this.memory[CURSOR_X] = 0;
		this.cpu.rts();
		this.resume();
		return this.text;
	}

	resume() {
		const { cpu } = this;
		let panelDepth = -1;
		for (let steps = 0; steps < STEP_LIMIT; steps++) {
			if (cpu.pc === READ_LINE) {
				return;
			}
			if (cpu.pc === STATUS_PANEL) {
				panelDepth = cpu.s;
			} else if (panelDepth >= 0 && cpu.s > panelDepth) {
				panelDepth = -1;
			}
			if (RETURNS_IMMEDIATELY.has(cpu.pc)) {
				cpu.rts();
			} else if (cpu.pc === WAIT) {
				cpu.a = 0;
				cpu.rts();
			} else if (cpu.pc === HOME) {
				this.memory[CURSOR_X] = 0;
				cpu.rts();
			} else if (cpu.pc === COUT) {
				this.print(cpu.a & 0x7f, panelDepth >= 0);
				cpu.rts();
			} else if (cpu.pc === RWTS) {
				this.disk((cpu.a << 8) | cpu.y);
				cpu.rts();
			} else {
				cpu.step();
			}
			if (cpu.pc === GAME_ENDED) {
				// "Hit reset to boot next disk": the original loops forever from here.
				this.finished = true;
				return;
			}
		}
		throw new Error(`original hung near ${cpu.pc.toString(16)}`);
	}

	print(code, inPanel) {
		const character = code === 13 ? '\n' : String.fromCharCode(code);
		if (inPanel) {
			this.panel += character;
		} else {
			this.text += character;
		}
		const x = this.memory[CURSOR_X] + 1;
		this.memory[CURSOR_X] = code === 13 || x >= 40 ? 0 : x;
	}

	disk(block) {
		const m = this.memory;
		const track = m[block + 4];
		const index = m[block + 5];
		const buffer = m[block + 8] | (m[block + 9] << 8);
		const isRead = m[block + 12] === 1;
		if (isRead) {
			m.set(sector(this.pictures, track, index), buffer);
		} else {
			this.pictures.set(m.subarray(buffer, buffer + 256), (track * 16 + index) * 256);
		}
		this.cpu.flag(1, false);
	}
}
