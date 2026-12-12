// Plays the same commands on the original binary and on the rewrite, and checks that text,
// status panel and the complete world state stay identical after every turn.
import assert from 'node:assert/strict';
import '../text/graphics.js';
import { Original } from './original.mjs';
import { newGame } from './game.mjs';
import { MAGIC } from './walkthrough.mjs';

const ITEMS = 0x1e00;
const SCENERY = 0x1f00;
const FIRST_SCENERY = 0x31;
const LAST_ITEM = 0x2d;

const HIRES_PAGE = 0x2000;
const PICTURE_ROWS = 158;
const TEXT_MODE = 0x8f;
const { Graphics, GameData } = globalThis;

// A blown-out candle has no name, so the original runs on into the next one and lists "\x06MINTS.".
const BLOWN_OUT_CANDLE = /\x06MINTS\./g;

const words = (text) => text.replace(BLOWN_OUT_CANDLE, '').replace(/=>/g, ' ').replace(/[\s=]+/g, ' ').trim();

export class SideBySide {
	constructor({ checksPictures = false } = {}) {
		this.checksPictures = checksPictures;
		this.original = new Original();
		const { game, luck } = newGame();
		this.rewrite = game;
		this.luck = luck;
		this.history = [];
		this.compareText(this.original.text);
	}

	get isFinished() {
		return this.original.finished || this.rewrite.finished;
	}

	type(command, random) {
		const line = command === MAGIC ? `SAY ${this.rewrite.password.join('')}` : command;
		this.history.push(line);
		this.luck.value = random;
		const expected = this.original.type(line, random);
		this.rewrite.type(line);
		this.compareText(expected);
		assert.equal(this.rewrite.finished, this.original.finished, this.context('finished'));
		this.compareWorld();
		this.compareStatus();
		if (this.checksPictures) {
			this.comparePicture();
		}
	}

	compareText(expected) {
		assert.equal(words(this.rewrite.output), words(expected), this.context('text'));
	}

	compareWorld() {
		const { memory } = this.original;
		const { rewrite } = this;
		const hours = [rewrite.hour, rewrite.minute];
		assert.deepEqual(hours, [memory[0x93], memory[0x94]], this.context('clock'));
		assert.equal(rewrite.room, memory[0x90], this.context('room'));
		assert.equal(rewrite.form, memory[0x9c], this.context('form'));
		const password = [...memory.subarray(0x99, 0x9c)].map((c) => String.fromCharCode(c & 0x7f));
		assert.deepEqual(rewrite.password, password, this.context('password'));
		rewrite.things.forEach((thing, id) => {
			if (id === 0 || (id > LAST_ITEM && id < FIRST_SCENERY)) {
				return;
			}
			const address = id < FIRST_SCENERY ? ITEMS + id * 4 : SCENERY + (id - FIRST_SCENERY) * 4;
			const [room, state, known] = memory.subarray(address, address + 3);
			assert.deepEqual([thing.room, thing.state, thing.known], [room, state, known !== 0], this.context(`thing 0x${id.toString(16)}`));
		});
	}

	compareStatus() {
		if (this.rewrite.isBetweenTurns) {
			return;
		}
		const { title, exitNames, things } = this.rewrite.status();
		const objects = things.length > 0 ? `OBJECTS: ${things.join(' ')}` : '';
		assert.equal(words(`${title} EXITS: ${exitNames} ${objects}`), words(this.original.panel), this.context('status panel'));
	}

	comparePicture() {
		const { memory } = this.original;
		if (this.rewrite.isBetweenTurns || memory[TEXT_MODE] !== 0) {
			return;
		}
		const screen = Graphics.createScreen();
		Graphics.unpack(Graphics.fromBase64(GameData.pictures[this.rewrite.picture()]), screen);
		for (const [id, state] of this.rewrite.visibleItems()) {
			(GameData.shapes[id]?.[state] ?? []).forEach((shape) => Graphics.drawShape(shape, screen));
		}
		for (let row = 0; row < Graphics.HEIGHT; row++) {
			const address = HIRES_PAGE + ((row & 7) << 10) + (((row >> 3) & 7) << 7) + (row >> 6) * Graphics.COLUMNS;
			const expected = memory.subarray(address, address + Graphics.COLUMNS);
			const actual = screen.subarray(row * Graphics.COLUMNS, (row + 1) * Graphics.COLUMNS);
			// Text mode covers rows below the picture, where the original leaves stale bytes.
			if (row < PICTURE_ROWS) {
				assert.deepEqual([...actual], [...expected], this.context(`picture row ${row}`));
			}
		}
	}

	context(what) {
		return `${what} differs after: ${this.history.slice(-12).join(' / ') || '(start)'}`;
	}
}
