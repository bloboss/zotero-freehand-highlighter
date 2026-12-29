const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');

const SRC = join(__dirname, '../src');
const PREFIX = 'freehand-highlighter-';

function load(locale) {
	let text = readFileSync(join(SRC, 'locale', locale, 'freehand-highlighter.ftl'), 'utf8');
	return new Map(text.trim().split('\n').map((line) => {
		let [, id, value] = /^([\w-]+) = (.+)$/.exec(line);
		return [id, value];
	}));
}

const english = load('en-US');

for (let locale of readdirSync(join(SRC, 'locale'))) {
	test(`${locale} has every message with the same variables`, () => {
		let messages = load(locale);
		assert.deepEqual([...messages.keys()], [...english.keys()]);
		for (let [id, value] of messages) {
			assert.deepEqual(value.match(/\{.*?\}/g), english.get(id).match(/\{.*?\}/g), id);
		}
	});
}

test('every message used in the code exists', () => {
	let code = readFileSync(join(SRC, 'content/freehand.js'), 'utf8');
	let ids = [...code.matchAll(/\bt\('([\w-]+)'(?! \+)/g)].map(match => match[1]);
	assert.ok(ids.length > 15);
	for (let id of ids) assert.ok(english.has(PREFIX + id), id);
});
