// Apple DOS 3.3 disk image reader (.do sector order).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SECTOR = 256;
const SECTORS_PER_TRACK = 16;
const BINARY = 4;

/** Why tests against the original must be skipped, or false when the disk images are here. */
export const withoutDisks = !readdirSync(ROOT).some((file) => file.endsWith('.do')) && 'needs the disk images, see README';

export function readSide(side) {
	const name = readdirSync(ROOT).find((file) => file.endsWith('.do') && file.includes(`(Side ${side})`));
	if (!name) {
		throw new Error(`Put the Fraktured Faebles "Side ${side}" .do image in ${ROOT}`);
	}
	return readFileSync(join(ROOT, name));
}

export function sector(disk, track, index) {
	const start = (track * SECTORS_PER_TRACK + index) * SECTOR;
	return disk.subarray(start, start + SECTOR);
}

/** Returns Map(name -> {address, data}) of the binary files in the catalog. */
export function binaryFiles(disk) {
	const files = new Map();
	let [, track, index] = sector(disk, 17, 0);
	while (track) {
		const catalog = sector(disk, track, index);
		for (let entry = 11; entry < SECTOR; entry += 35) {
			const [listTrack, listSector, type] = catalog.subarray(entry);
			if (listTrack === 0 || listTrack === 0xff || (type & 0x7f) !== BINARY) {
				continue;
			}
			const name = [...catalog.subarray(entry + 3, entry + 33)].map((c) => String.fromCharCode(c & 0x7f)).join('').trim();
			const raw = Buffer.concat(sectorList(disk, listTrack, listSector));
			const length = raw.readUInt16LE(2);
			files.set(name, { address: raw.readUInt16LE(0), data: raw.subarray(4, 4 + length) });
		}
		[, track, index] = catalog;
	}
	return files;
}

function sectorList(disk, track, index) {
	const sectors = [];
	while (track) {
		const list = sector(disk, track, index);
		for (let pair = 12; pair < SECTOR; pair += 2) {
			if (list[pair]) {
				sectors.push(sector(disk, list[pair], list[pair + 1]));
			}
		}
		[, track, index] = list;
	}
	return sectors;
}

/** 64K memory image of the game as MADLOADER leaves it, after the startup relocation of $2000 to $9800. */
export function gameMemory(sideA) {
	const files = binaryFiles(sideA);
	const memory = new Uint8Array(0x10000);
	for (const name of ['LO', 'HI']) {
		const { address, data } = files.get(name);
		memory.set(data, address);
	}
	memory.copyWithin(0x9800, 0x2000, 0x4000);
	memory.fill(0, 0x2000, 0x4000);
	return memory;
}
