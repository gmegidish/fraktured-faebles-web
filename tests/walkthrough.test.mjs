import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withoutDisks } from '../tools/disk.mjs';
import { SideBySide } from './compare.mjs';
import { WALKTHROUGH } from './walkthrough.mjs';

const START = '';

test('the walkthrough wins, with every turn identical to the original', { skip: withoutDisks }, () => {
	const games = new SideBySide({ checksPictures: true });
	[START, ...WALKTHROUGH].forEach((command, turn) => games.type(command, (turn * 37) % 256));
	assert.match(games.rewrite.output, /Y O U {3}W I N!!/);
});
