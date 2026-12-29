const test = require('node:test');
const assert = require('node:assert/strict');
const geometry = require('../src/content/geometry.js');

const area = rects => rects.reduce((sum, r) => sum + (r[2] - r[0]) * (r[3] - r[1]), 0);

test('a horizontal ruler line is a single rect', () => {
	assert.deepEqual(geometry.strokeToRects([[10, 50], [110, 50]], 12, { roundCaps: false }), [[10, 44, 110, 56]]);
});

test('a vertical ruler line is a single rect', () => {
	assert.deepEqual(geometry.strokeToRects([[50, 110], [50, 10]], 12, { roundCaps: false }), [[44, 10, 56, 110]]);
});

test('a diagonal ruler line covers the area of the stroke', () => {
	let rects = geometry.strokeToRects([[0, 0], [100, 100]], 10, { roundCaps: false });
	assert.ok(Math.abs(area(rects) - Math.hypot(100, 100) * 10) < 15);
});

test('a self-crossing stroke has no overlapping rects', () => {
	let rects = geometry.strokeToRects([[0, 0], [60, 60], [60, 0], [0, 60]], 8);
	for (let i = 0; i < rects.length; i++) {
		for (let j = i + 1; j < rects.length; j++) {
			let [a, b] = [rects[i], rects[j]];
			let w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
			let h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
			assert.ok(w <= 0.011 || h <= 0.011, `${a} overlaps ${b}`);
		}
	}
});

test('maxRects is respected for long strokes', () => {
	let points = Array.from({ length: 2000 }, (_, i) => [300 + 250 * Math.sin(i / 5), i * 0.4]);
	let rects = geometry.strokeToRects(points, 6, { maxRects: 200 });
	assert.ok(rects.length > 0 && rects.length <= 200);
});

test('non-finite points are dropped', () => {
	assert.deepEqual(geometry.strokeToRects([[NaN, 1], [1, Infinity]], 10), []);
});

test('snapEnd snaps only near an axis', () => {
	assert.deepEqual(geometry.snapEnd([0, 0], [100, 5], 7), [100, 0]);
	assert.deepEqual(geometry.snapEnd([0, 0], [-5, 100], 7), [0, 100]);
	assert.deepEqual(geometry.snapEnd([0, 0], [100, 50], 7), [100, 50]);
});

test('hexToRgb accepts only six-digit colours', () => {
	assert.deepEqual(geometry.hexToRgb('#FFd400'), [255, 212, 0]);
	for (let bad of ['', '#fff', 'red', '#ffd4000', 'url(x)', null, undefined, {}]) {
		assert.equal(geometry.hexToRgb(bad), null);
	}
});

test('colours survive an HSV round trip', () => {
	for (let hex of ['#ffd400', '#2ea8e5', '#000000', '#ffffff', '#a28ae5']) {
		let hsv = geometry.rgbToHsv(geometry.hexToRgb(hex));
		assert.equal(geometry.rgbToHex(geometry.hsvToRgb(...hsv)), hex);
	}
});

test('40 % opacity stores the chosen colour unchanged', () => {
	assert.deepEqual(geometry.highlightStyle('#ffd400', 0.4), { color: '#ffd400', layers: 1 });
	assert.equal(geometry.highlightStyle('#ffd400', 1).layers, 3);
});
