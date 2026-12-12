// Extracts every resource from the two disk images:
//   web/data.js   - what the web game needs
//   extracted/    - PNG pictures, texts and vocabulary for humans
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync, crc32 } from 'node:zlib';
import '../web/graphics.js';
import { binaryFiles, gameMemory, readSide, sector } from './disk.mjs';

const { Graphics } = globalThis;
const path = (relative) => fileURLToPath(new URL(`../${relative}`, import.meta.url));

const TEXT_KEY = 0x55;
const ROOM_TABLE_SIZE = 65;
const MESSAGE_COUNT = 250;
const MESSAGE_BANKS = [0x7400, 0x7b80, 0x8400, 0x8b00, 0x9150];
const MESSAGES_PER_BANK = 50;
const INTRO_TEXT = 0x4e02;
const ROOM_TEXTS = 0x4000;
const ROOM_PANELS = 0x6ad0;
const OBJECT_NAMES = 0x6f00;
const UNNAMED_OBJECT = 0x2e;
const VOCABULARY = 0x6170;
const OBJECTS = 0x1e00;
const SCENERY = 0x1f00;
const FIRST_SCENERY = 0x31;
const LAST_OBJECT = 0x63;
const SHAPE_SCRIPTS = 0x9f40;
const PICTURE_SECTORS = 0x4863;
const PICTURE_COUNT = 64;
const UNKNOWN_WORD_TYPE = 6;
const BLOCKED = 0xff;
const ANIMATION_TRACK = 21;
// Picture id -> sector of track 21 holding its two idle-animation frames.
const ANIMATION_SECTORS = { 30: 0, 10: 1, 8: 2, 3: 3, 6: 4, 4: 5, 45: 7, 9: 8, 12: 9, 11: 10 };

const sideA = readSide('A');
const sideB = readSide('B');
const memory = gameMemory(sideA);

const word = (address) => memory[address] | (memory[address + 1] << 8);
const base64 = (bytes) => Buffer.from(bytes).toString('base64');

function obscuredText(address) {
	let text = '';
	for (let at = address; memory[at] !== 0; at++) {
		const code = (memory[at] ^ TEXT_KEY) & 0x7f;
		text += code === 13 ? '\n' : String.fromCharCode(code);
	}
	return text;
}

function plainText(address, length) {
	return [...memory.subarray(address, address + length)].map((c) => String.fromCharCode(c & 0x7f)).join('');
}

/**
 * A message may start with a marker, told apart from text by its clear high bit:
 * '/' continues on the same line, '?' and 'O' also play a chime.
 */
function extractMessages() {
	const messages = [];
	for (let id = 0; id < MESSAGE_COUNT; id++) {
		const bank = MESSAGE_BANKS[Math.floor(id / MESSAGES_PER_BANK)];
		const address = id === 0 ? INTRO_TEXT : word(bank + (id % MESSAGES_PER_BANK) * 2);
		const marker = String.fromCharCode(memory[address] ^ TEXT_KEY);
		if ('/?O'.includes(marker)) {
			messages.push({ text: obscuredText(address + 1), chime: marker !== '/' });
		} else {
			messages.push({ text: `\n${obscuredText(address)}`, chime: false });
		}
	}
	return messages;
}

function extractRooms() {
	const rooms = [];
	for (let id = 0; id < ROOM_TABLE_SIZE; id++) {
		const panel = word(ROOM_PANELS + id * 2);
		const exits = [...memory.subarray(panel, panel + 6)].map((value) => {
			const room = value ^ TEXT_KEY;
			return room === BLOCKED ? null : room;
		});
		rooms.push({
			description: obscuredText(word(ROOM_TEXTS + id * 2)),
			title: obscuredText(panel + 15).trim(),
			exitNames: obscuredText(panel + 6).trim(),
			exits,
		});
	}
	return rooms;
}

function extractVocabulary() {
	const words = [];
	for (let at = VOCABULARY; memory[at + 5] !== UNKNOWN_WORD_TYPE; at += 8) {
		const [type, id, room] = memory.subarray(at + 5, at + 8);
		words.push([plainText(at, 5).trim(), type, id, room]);
	}
	return words;
}

/** An object has one name per state; null means that state is not listed to the player. */
function extractNames(object) {
	const names = [];
	let at = word(OBJECT_NAMES + object * 2);
	if (at === word(OBJECT_NAMES + UNNAMED_OBJECT * 2)) {
		return names;
	}
	while (memory[at] !== 0) {
		const length = memory[at] ^ TEXT_KEY;
		names.push(length < 2 ? null : obscuredText(at + 1));
		at = memory.indexOf(0, at) + 1;
	}
	return names;
}

/** Initial [room, state, isKnown, points] of every object. */
function extractObjects() {
	const objects = [];
	for (let id = 0; id <= LAST_OBJECT; id++) {
		const at = id < FIRST_SCENERY ? OBJECTS + id * 4 : SCENERY + (id - FIRST_SCENERY) * 4;
		objects.push([...memory.subarray(at, at + 4)]);
	}
	return objects;
}

/** Interprets a drawing script into a list of shapes. */
function extractShapes(script) {
	const END = 0xff;
	const LIMITS = 0xfa;
	const PALETTES = { 0xfe: 0, 0xfb: 1 };
	const shapes = [];
	const limits = new Array(40).fill(END);
	let at = script;
	while (memory[at] !== END) {
		if (memory[at] === LIMITS) {
			for (let i = 0; memory[++at] !== END; i++) {
				limits[i] = memory[at];
			}
			at++;
			continue;
		}
		const [kind, x, y] = memory.subarray(at, at + 3);
		const bitmap = word(at + 3);
		const [width, height] = memory.subarray(bitmap, bitmap + 2);
		shapes.push({
			x, y, width, height,
			palette: PALETTES[kind] ?? null,
			limits: limits.slice(0, height),
			bits: base64(memory.subarray(bitmap + 2, bitmap + 2 + Math.ceil(width / 8) * height)),
		});
		at += 5;
	}
	return shapes;
}

/** One script per object state. The list has no length: it ends where its first script begins. */
function extractObjectShapes(object) {
	const states = [];
	let end = Infinity;
	for (let at = word(SHAPE_SCRIPTS + object * 2); at < end; at += 2) {
		const script = word(at);
		end = Math.min(end, script);
		states.push(extractShapes(script));
	}
	return states;
}

function extractPictures() {
	const pictures = {};
	for (let id = 0; id < PICTURE_COUNT; id++) {
		let [track, index] = memory.subarray(PICTURE_SECTORS + id * 2);
		if (track >= 0xfe) {
			continue;
		}
		const count = sector(sideB, track, index)[2];
		const chunks = [];
		for (let i = 0; i < count; i++) {
			chunks.push(sector(sideB, track, index));
			if (--index < 0) {
				index = 15;
				track++;
			}
		}
		const data = Buffer.concat(chunks).subarray(5);
		pictures[id] = data.subarray(0, Graphics.unpack(data, Graphics.createScreen()));
	}
	return pictures;
}

function extractAnimations() {
	const animations = {};
	for (const [picture, index] of Object.entries(ANIMATION_SECTORS)) {
		const data = sector(sideB, ANIMATION_TRACK, index);
		animations[picture] = [data.subarray(5, 0x85), data.subarray(0x85)].map((frame) => (
			frame.subarray(0, Graphics.unpack(frame, Graphics.createScreen()))
		));
	}
	return animations;
}

/** Converts an 8K hi-res page in Apple II memory order to a linear screen. */
function fromHiresPage(page) {
	const screen = Graphics.createScreen();
	for (let row = 0; row < Graphics.HEIGHT; row++) {
		const offset = ((row & 7) << 10) | (((row >> 3) & 7) << 7);
		const start = offset + (row >> 6) * Graphics.COLUMNS;
		screen.set(page.subarray(start, start + Graphics.COLUMNS), row * Graphics.COLUMNS);
	}
	return screen;
}

/** PI.FRAK and PI.RETIRE: run-length packed, column by column (decoder was FAEBLES.BOOT). */
function unpackColumns(packed) {
	const screen = Graphics.createScreen();
	const marker = packed[0];
	const bytes = [];
	for (let at = 1; bytes.length < screen.length && at < packed.length; at++) {
		if (packed[at] === marker) {
			bytes.push(...new Array(packed[at + 1] || 256).fill(packed[at + 2]));
			at += 2;
		} else {
			bytes.push(packed[at]);
		}
	}
	bytes.slice(0, screen.length).forEach((value, i) => {
		screen[(i % Graphics.HEIGHT) * Graphics.COLUMNS + Math.floor(i / Graphics.HEIGHT)] = value;
	});
	return screen;
}

function extractStills() {
	const files = binaryFiles(sideA);
	const page = (name) => fromHiresPage(Buffer.concat([files.get(name).data, Buffer.alloc(8)]));
	return {
		title: page('PI.TITLE'),
		pressReturn: page('PI.RETURN'),
		credits: page('PI.CREDITS'),
		programmer: page('PI.DALE'),
		artist: page('PI.RICKY'),
		frak: unpackColumns(files.get('PI.FRAK').data),
		retire: unpackColumns(files.get('PI.RETIRE').data),
	};
}

function pngChunk(type, data) {
	const body = Buffer.concat([Buffer.from(type), data]);
	const chunk = Buffer.alloc(body.length + 8);
	chunk.writeUInt32BE(data.length, 0);
	body.copy(chunk, 4);
	chunk.writeUInt32BE(crc32(body), body.length + 4);
	return chunk;
}

function writePng(file, screen) {
	const { WIDTH, HEIGHT } = Graphics;
	const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
	Graphics.render(screen, rgba);
	const rows = [];
	for (let y = 0; y < HEIGHT; y++) {
		rows.push(Buffer.from([0]), rgba.subarray(y * WIDTH * 4, (y + 1) * WIDTH * 4));
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(WIDTH, 0);
	header.writeUInt32BE(HEIGHT, 4);
	header.set([8, 6], 8);
	writeFileSync(path(file), Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		pngChunk('IHDR', header),
		pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
		pngChunk('IEND', Buffer.alloc(0)),
	]));
}

function writeImages(pictures, animations, stills, shapes, names) {
	for (const [id, packed] of Object.entries(pictures)) {
		const screen = Graphics.createScreen();
		Graphics.unpack(packed, screen);
		writePng(`extracted/rooms/${id.padStart(2, '0')}.png`, screen);
		(animations[id] ?? []).forEach((frame, i) => {
			Graphics.unpack(frame, screen);
			writePng(`extracted/rooms/${id.padStart(2, '0')}-frame${i + 1}.png`, screen);
		});
	}
	for (const [name, screen] of Object.entries(stills)) {
		writePng(`extracted/stills/${name}.png`, screen);
	}
	for (const [id, states] of Object.entries(shapes)) {
		states.forEach((list, state) => {
			if (list.length > 0) {
				const screen = Graphics.createScreen().fill(0x55 | 0x80);
				screen.forEach((_, i) => {
					screen[i] = i % 2 ? 0xaa : 0xd5;
				});
				list.forEach((shape) => Graphics.drawShape(shape, screen));
				const name = (names[id][state] ?? 'unnamed').replace(/[^A-Z0-9]+/g, '-').replace(/-$/, '').toLowerCase();
				writePng(`extracted/objects/${id.padStart(2, '0')}-${state}-${name}.png`, screen);
			}
		});
	}
}

for (const folder of ['rooms', 'stills', 'objects']) {
	mkdirSync(path(`extracted/${folder}`), { recursive: true });
}

const names = [];
for (let id = 0; id <= LAST_OBJECT; id++) {
	names.push(extractNames(id));
}
const shapes = {};
for (let id = 1; id < FIRST_SCENERY; id++) {
	const states = extractObjectShapes(id);
	if (states.some((list) => list.length > 0)) {
		shapes[id] = states;
	}
}
const pictures = extractPictures();
const animations = extractAnimations();
const stills = extractStills();
// The other two stills are the pirate group's screens, not part of the game.
const { frak, retire, ...gameStills } = stills;
const texts = {
	messages: extractMessages(),
	rooms: extractRooms(),
	vocabulary: extractVocabulary(),
	names,
	objects: extractObjects(),
};
const encode = (table) => Object.fromEntries(Object.entries(table).map(([key, bytes]) => [key, base64(bytes)]));
const data = {
	...texts,
	shapes,
	pictures: encode(pictures),
	animations: Object.fromEntries(Object.entries(animations).map(([id, frames]) => [id, frames.map(base64)])),
	stills: encode(gameStills),
};
writeFileSync(path('web/data.js'), `// Generated by tools/extract.mjs from the original disks. Do not edit.\nglobalThis.GameData = ${JSON.stringify(data)};\n`);
writeFileSync(path('extracted/texts.json'), JSON.stringify(texts, null, '\t'));
writeImages(pictures, animations, stills, shapes, names);
console.log(`${Object.keys(pictures).length} pictures, ${Object.keys(shapes).length} object shapes, ${texts.messages.length} messages, ${texts.vocabulary.length} words`);
