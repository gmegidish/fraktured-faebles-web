import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../text/graphics.js';
import '../revised/transitions.js';
import { binaryFiles, readSide, withoutDisks } from '../tools/disk.mjs';
import { Cpu } from './cpu6502.mjs';

const { Graphics, Transitions } = globalThis;
const SHOWN_PAGE = 0x2000;
const NEXT_PAGE = 0x4000;
const END_OF_PASS = 0x0338;
const PASSES = 7;

const addressOf = (row) => ((row & 7) << 10) + (((row >> 3) & 7) << 7) + (row >> 6) * Graphics.COLUMNS;

function noise(seed) {
	let value = seed;
	return Graphics.createScreen().map(() => {
		value = (value * 1103515245 + 12345) % 0x80000000;
		return value >> 16;
	});
}

function putOnPage(memory, page, screen) {
	for (let row = 0; row < Graphics.HEIGHT; row++) {
		memory.set(screen.subarray(row * Graphics.COLUMNS, (row + 1) * Graphics.COLUMNS), page + addressOf(row));
	}
}

function readPage(memory, page) {
	const screen = Graphics.createScreen();
	for (let row = 0; row < Graphics.HEIGHT; row++) {
		const start = page + addressOf(row);
		screen.set(memory.subarray(start, start + Graphics.COLUMNS), row * Graphics.COLUMNS);
	}
	return screen;
}

function runOnePass(cpu) {
	do {
		cpu.step();
	} while (cpu.pc !== END_OF_PASS);
}

test('the dissolve matches the original program after every pass', { skip: withoutDisks }, () => {
	const { address, data } = binaryFiles(readSide('A')).get('DISSOLVE');
	const memory = new Uint8Array(0x10000);
	const [shown, next] = [noise(1), noise(2)];
	memory.set(data, address);
	putOnPage(memory, SHOWN_PAGE, shown);
	putOnPage(memory, NEXT_PAGE, next);
	const cpu = new Cpu(memory);
	cpu.pc = address;

	const { steps, copy } = Transitions.dissolve;
	for (let step = 0; step < steps; step++) {
		copy(step, shown, next);
		if ((step + 1) % (steps / PASSES) === 0) {
			runOnePass(cpu);
			assert.deepEqual(shown, readPage(memory, SHOWN_PAGE));
		}
	}
	assert.deepEqual(shown, next);
});

test('the sweep replaces the whole screen, odd rows first', () => {
	const [shown, next] = [noise(1), noise(2)];
	const before = shown.slice();
	const { steps, copy } = Transitions.sweep;
	const row = (screen, index) => screen.subarray(index * Graphics.COLUMNS, (index + 1) * Graphics.COLUMNS);
	for (let step = 0; step < steps; step++) {
		if (step === steps / 2) {
			for (let even = 0; even < Graphics.HEIGHT; even += 2) {
				assert.deepEqual(row(shown, even), row(before, even));
				assert.deepEqual(row(shown, even + 1), row(next, even + 1));
			}
		}
		copy(step, shown, next);
	}
	assert.deepEqual(shown, next);
});
