/* Pure geometry helpers: turn a thick stroke into non-overlapping, axis-aligned
 * rectangles (PDF user space). No Zotero/DOM dependencies, so it can be unit-tested. */

var FHGeometry = (function () {
	const EPS = 1e-6;

	function round2(n) {
		return Math.round(n * 100) / 100;
	}

	// Drop points that are closer than `minDist` to the previously kept point
	function simplify(points, minDist) {
		if (points.length < 3) return points.slice();
		let out = [points[0]];
		for (let i = 1; i < points.length - 1; i++) {
			let p = points[i];
			let q = out[out.length - 1];
			if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= minDist) out.push(p);
		}
		out.push(points[points.length - 1]);
		return out;
	}

	// X-extent of a disc (center c, radius r) on the horizontal line `y`
	function discSpan(c, r, y) {
		let dy = y - c[1];
		if (Math.abs(dy) > r) return null;
		let half = Math.sqrt(r * r - dy * dy);
		return [c[0] - half, c[0] + half];
	}

	// X-extent of the rectangular body of a thick segment p→q on the line `y`
	function bodySpan(p, q, r, y) {
		let dx = q[0] - p[0];
		let dy = q[1] - p[1];
		let len = Math.hypot(dx, dy);
		if (len < EPS) return null;
		let nx = -dy / len * r;
		let ny = dx / len * r;
		let quad = [
			[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny],
			[q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]
		];
		let min = Infinity;
		let max = -Infinity;
		for (let i = 0; i < 4; i++) {
			let a = quad[i];
			let b = quad[(i + 1) % 4];
			let lo = Math.min(a[1], b[1]);
			let hi = Math.max(a[1], b[1]);
			if (y < lo || y > hi) continue;
			if (hi - lo < EPS) {
				min = Math.min(min, a[0], b[0]);
				max = Math.max(max, a[0], b[0]);
			}
			else {
				let x = a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
				min = Math.min(min, x);
				max = Math.max(max, x);
			}
		}
		return min <= max ? [min, max] : null;
	}

	function mergeSpans(spans) {
		spans.sort((a, b) => a[0] - b[0]);
		let out = [];
		for (let s of spans) {
			let last = out[out.length - 1];
			if (last && s[0] <= last[1] + 0.01) {
				if (s[1] > last[1]) last[1] = s[1];
			}
			else {
				out.push([s[0], s[1]]);
			}
		}
		return out;
	}

	function rasterize(points, r, band, roundCaps) {
		let yMin = Infinity;
		let yMax = -Infinity;
		for (let p of points) {
			if (p[1] < yMin) yMin = p[1];
			if (p[1] > yMax) yMax = p[1];
		}
		yMin -= r;
		yMax += r;
		let rows = Math.max(1, Math.ceil((yMax - yMin - EPS) / band));
		let rects = [];
		let open = []; // rects from the previous row that may be extended upwards
		for (let i = 0; i < rows; i++) {
			let y0 = yMin + i * band;
			let y1 = Math.min(yMax, y0 + band);
			let yc = (y0 + y1) / 2;
			let spans = [];
			let add = (s) => {
				if (s && s[1] - s[0] > 0.01) spans.push(s);
			};
			if (points.length === 1) {
				add(discSpan(points[0], r, yc));
			}
			for (let j = 0; j < points.length - 1; j++) {
				let p = points[j];
				let q = points[j + 1];
				if (yc < Math.min(p[1], q[1]) - r || yc > Math.max(p[1], q[1]) + r) continue;
				add(bodySpan(p, q, r, yc));
				// Round joins everywhere, round caps only when requested
				if (roundCaps || j > 0) add(discSpan(p, r, yc));
				if (roundCaps || j < points.length - 2) add(discSpan(q, r, yc));
			}
			let nextOpen = [];
			for (let s of mergeSpans(spans)) {
				let prev = open.find(o => Math.abs(o[0] - s[0]) < 0.02 && Math.abs(o[2] - s[1]) < 0.02);
				if (prev) {
					prev[3] = y1;
					nextOpen.push(prev);
				}
				else {
					let rect = [s[0], y0, s[1], y1];
					rects.push(rect);
					nextOpen.push(rect);
				}
			}
			open = nextOpen;
		}
		return rects;
	}

	/**
	 * @param {number[][]} points  Stroke center line [[x, y], …] in PDF points
	 * @param {number} width       Stroke thickness in PDF points
	 * @param {Object} [options]
	 * @param {boolean} [options.roundCaps=true]  Round (freehand) or flat (ruler) stroke ends
	 * @param {number} [options.maxRects=1200]    Upper bound for the number of rects
	 * @returns {number[][]} Non-overlapping rects [x1, y1, x2, y2], top of the page first
	 */
	function strokeToRects(points, width, options = {}) {
		let { roundCaps = true, maxRects = 1200 } = options;
		let r = width / 2;
		points = simplify(points.filter(p => isFinite(p[0]) && isFinite(p[1])), 0.3);
		if (!points.length) return [];

		let rects;
		// A straight, axis-aligned, flat-capped line is exactly one rectangle
		if (points.length === 2 && !roundCaps) {
			let [p, q] = points;
			if (Math.abs(p[1] - q[1]) < 0.01) {
				rects = [[Math.min(p[0], q[0]), p[1] - r, Math.max(p[0], q[0]), p[1] + r]];
			}
			else if (Math.abs(p[0] - q[0]) < 0.01) {
				rects = [[p[0] - r, Math.min(p[1], q[1]), p[0] + r, Math.max(p[1], q[1])]];
			}
		}
		if (!rects) {
			let band = 0.6;
			for (let i = 0; i < 12; i++) {
				rects = rasterize(points, r, band, roundCaps);
				if (rects.length <= maxRects) break;
				band *= 1.4;
			}
			if (rects.length > maxRects) rects = rects.slice(0, maxRects);
		}
		rects = rects
			.map(rect => rect.map(round2))
			.filter(rect => rect[2] - rect[0] > 0 && rect[3] - rect[1] > 0);
		// PDF y axis points up: highest y first = reading order
		rects.sort((a, b) => (b[3] - a[3]) || (a[0] - b[0]));
		return rects;
	}

	/**
	 * Snap the end point of a straight line to horizontal/vertical when it is
	 * within `tolerance` degrees of an axis.
	 */
	function snapEnd(start, end, tolerance) {
		let dx = end[0] - start[0];
		let dy = end[1] - start[1];
		if (!dx && !dy) return end;
		let angle = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI); // 0…180
		if (angle <= tolerance || angle >= 180 - tolerance) return [end[0], start[1]];
		if (Math.abs(angle - 90) <= tolerance) return [start[0], end[1]];
		return end;
	}

	function boundingRect(rects) {
		return [
			Math.min(...rects.map(r => r[0])), Math.min(...rects.map(r => r[1])),
			Math.max(...rects.map(r => r[2])), Math.max(...rects.map(r => r[3]))
		];
	}

	// ---- colour helpers

	function hexToRgb(hex) {
		let m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
		if (!m) return null;
		let n = parseInt(m[1], 16);
		return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
	}

	function rgbToHex(rgb) {
		return '#' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
	}

	// h: 0…360, s/v: 0…1
	function hsvToRgb(h, s, v) {
		h = ((h % 360) + 360) % 360 / 60;
		let c = v * s;
		let x = c * (1 - Math.abs(h % 2 - 1));
		let m = v - c;
		let [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x]
			: h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
		return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
	}

	function rgbToHsv([r, g, b]) {
		r /= 255; g /= 255; b /= 255;
		let max = Math.max(r, g, b);
		let d = max - Math.min(r, g, b);
		let h = 0;
		if (d) {
			if (max === r) h = ((g - b) / d) % 6;
			else if (max === g) h = (b - r) / d + 2;
			else h = (r - g) / d + 4;
			h = (h * 60 + 360) % 360;
		}
		return [h, max ? d / max : 0, max];
	}

	/**
	 * Zotero always paints a highlight rect at a fixed 40 % opacity, multiplied onto the page.
	 * To get another opacity, store an adjusted colour and, for strong highlights, repeat
	 * the rects (`layers`), so that the fixed rendering gives the same result as painting
	 * `hex` at `opacity` (0…1). Exact on Zotero's light theme while layers < maxLayers.
	 */
	function highlightStyle(hex, opacity, maxLayers = 3, base = 0.4) {
		let rgb = hexToRgb(hex) || [255, 212, 0];
		let a = Math.max(0, Math.min(1, opacity));
		let targets = rgb.map(v => 1 - a + a * v / 255); // wanted multiplier per channel
		let floor = 1 - base; // darkest multiplier one layer can give
		let layers = 1;
		while (layers < maxLayers && Math.min(...targets) < Math.pow(floor, layers) - 1e-9) layers++;
		let color = rgbToHex(targets.map(t => (Math.pow(t, 1 / layers) - floor) / base * 255));
		return { color, layers };
	}

	return {
		strokeToRects, snapEnd, boundingRect, simplify,
		hexToRgb, rgbToHex, hsvToRgb, rgbToHsv, highlightStyle
	};
})();

if (typeof module !== 'undefined') {
	module.exports = FHGeometry;
}
