/* Freehand Highlighter – reader integration */
/* global Zotero, Components, Localization, FHGeometry */

var FreehandHighlighter = (function () {
	const Cu = Components.utils;
	const PREF = 'extensions.freehand-highlighter.';
	const SVG_NS = 'http://www.w3.org/2000/svg';
	const COLORS = ['#ffd400', '#ff6666', '#5fb236', '#2ea8e5', '#a28ae5', '#e56eee', '#f19837', '#aaaaaa'];
	const COLOR_NAMES = ['yellow', 'red', 'green', 'blue', 'purple', 'magenta', 'orange', 'gray'];
	const DEFAULTS = { color: COLORS[0], width: 12, ruler: false, snap: true, opacity: 40, customColors: '[]', favouriteColors: '[]' };
	const MAX_CUSTOM_COLORS = 24;
	const MAX_FAVOURITES = 6;
	const WHEEL_SIZE = 130;
	const MAX_LAYERS = 3;
	const SNAP_DEGREES = 7;
	const MAX_POSITION_LENGTH = 60000;
	const ZOOM_STEP_PIXELS = 30; // Ctrl+scroll distance per zoom step

	const CSS = `
.fhh-section { display: flex; align-items: center; gap: 2px; }
.fhh-section .toolbar-button svg { pointer-events: none; }
.fhh-section .toolbar-button.active { background-color: var(--fill-quarternary, rgba(128,128,128,.25)); color: var(--fill-primary, inherit); }
.fhh-section .fhh-more { width: 16px; }
.fhh-section .fhh-favourites { display: flex; align-items: center; gap: 5px; }
.fhh-section .fhh-favourites:not(:empty) { margin: 0 5px; }
.fhh-section .fhh-fav { width: 16px; height: 16px; flex: none; border-radius: 50%; padding: 0; box-sizing: border-box; cursor: pointer;
	border: 1px solid rgba(0,0,0,.25); }
.fhh-section .fhh-fav.selected { box-shadow: 0 0 0 2px var(--material-toolbar, #f2f2f2), 0 0 0 3.5px var(--fill-primary, #222); }
.fhh-section .fhh-fav:disabled { opacity: .4; cursor: default; }
.fhh-overlay { position: fixed; z-index: 1; cursor: crosshair; touch-action: none; outline: none; user-select: none; -moz-user-select: none; }
.fhh-overlay canvas { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; }
.fhh-panel { position: fixed; z-index: 1000; padding: 10px 12px; border-radius: 8px; font: menu; font-size: 12px;
	background: var(--material-toolbar, #f2f2f2); color: var(--fill-primary, #222);
	border: 1px solid var(--fill-quarternary, rgba(128,128,128,.4)); box-shadow: 0 4px 16px rgba(0,0,0,.25);
	display: flex; flex-direction: column; gap: 10px; width: 290px; box-sizing: border-box; max-height: calc(100vh - 60px); overflow-y: auto; }
.fhh-panel .fhh-row { display: flex; align-items: center; gap: 6px; }
.fhh-panel .fhh-swatch { width: 20px; height: 20px; border-radius: 50%; border: 2px solid transparent; padding: 0; cursor: pointer; box-sizing: border-box; }
.fhh-panel .fhh-swatch.selected { border-color: var(--fill-primary, #222); }
.fhh-panel input[type=range] { flex: 1; min-width: 0; }
.fhh-panel .fhh-hint { opacity: .7; line-height: 1.4; }
.fhh-panel .fhh-swatches { flex-wrap: wrap; }
.fhh-panel .fhh-picker { align-items: flex-start; gap: 12px; }
.fhh-panel .fhh-wheel { width: 130px; height: 130px; flex: none; cursor: crosshair; touch-action: none; }
.fhh-panel .fhh-column { display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0; }
.fhh-panel .fhh-column input[type=range] { flex: none; width: 100%; margin: 0; }
.fhh-panel .fhh-hex { width: 100%; box-sizing: border-box; font-family: monospace; }
.fhh-panel .fhh-label { min-width: 58px; }
.fhh-panel .fhh-value { min-width: 38px; text-align: end; }
/* The reader resets button styles, so these would otherwise look like plain text */
.fhh-panel .fhh-text-button { cursor: pointer; font: inherit; color: inherit; padding: 3px 8px; border-radius: 5px; text-align: center;
	border: 1px solid var(--fill-quarternary, rgba(128,128,128,.4)); background: var(--material-button, rgba(128,128,128,.12)); }
.fhh-panel .fhh-text-button:hover:not(:disabled) { background: var(--fill-quinary, rgba(128,128,128,.25)); }
.fhh-panel .fhh-text-button:disabled { opacity: .5; cursor: default; }
.fhh-panel .fhh-sample { position: relative; background: #fff; color: #000; padding: 4px 6px; border-radius: 3px; text-align: center; overflow: hidden; }
.fhh-panel .fhh-sample-ink { position: absolute; left: 0; top: 0; right: 0; bottom: 0; mix-blend-mode: multiply; }
`;

	let geometry;
	let l10n;
	let pluginID;
	let states = new Set();
	let stateByReader = new WeakMap();

	// ---------------------------------------------------------------- helpers

	function log(msg) {
		Zotero.debug('Freehand Highlighter: ' + msg);
	}

	function unwaive(obj) {
		try {
			return Cu.unwaiveXrays(obj);
		}
		catch (e) {
			return obj;
		}
	}

	// Text from locale/<locale>/freehand-highlighter.ftl, which Zotero registers for us
	function t(id, args) {
		return l10n.formatValueSync('freehand-highlighter-' + id, args) || id;
	}

	function getPref(name) {
		let value;
		try {
			value = Zotero.Prefs.get(PREF + name, true);
		}
		catch (e) {}
		return value === undefined || value === null ? DEFAULTS[name] : value;
	}

	function setPref(name, value) {
		try {
			Zotero.Prefs.set(PREF + name, value, true);
		}
		catch (e) {
			log(e);
		}
	}

	function el(doc, tag, props = {}, children = []) {
		let node = doc.createElement(tag);
		for (let [key, value] of Object.entries(props)) {
			if (key === 'class') node.className = value;
			else if (key === 'text') node.textContent = value;
			else node.setAttribute(key, value);
		}
		node.append(...children);
		return node;
	}

	function svg(doc, paths) {
		let root = doc.createElementNS(SVG_NS, 'svg');
		root.setAttribute('width', '20');
		root.setAttribute('height', '20');
		root.setAttribute('viewBox', '0 0 20 20');
		root.setAttribute('aria-hidden', 'true');
		for (let attrs of paths) {
			let path = doc.createElementNS(SVG_NS, attrs.tag || 'path');
			for (let [key, value] of Object.entries(attrs)) {
				if (key !== 'tag') path.setAttribute(key, value);
			}
			root.append(path);
		}
		return root;
	}

	// '#rrggbb', or null if it isn't a colour
	function normalizeHex(value) {
		let rgb = geometry.hexToRgb(value);
		return rgb && geometry.rgbToHex(rgb);
	}

	function clamp(value, min, max) {
		return Math.max(min, Math.min(max, value));
	}

	function colorName(color) {
		let name = COLOR_NAMES[COLORS.indexOf(color)];
		return name ? t('color-' + name) : t('other-color', { color });
	}

	function loadColorList(name, max) {
		try {
			let list = JSON.parse(getPref(name));
			return [...new Set(list.map(normalizeHex).filter(Boolean))].slice(0, max);
		}
		catch (e) {
			return [];
		}
	}

	function loadCustomColors() {
		return loadColorList('customColors', MAX_CUSTOM_COLORS);
	}

	// Colours shown as one-click buttons in the reader toolbar
	function loadFavourites() {
		return loadColorList('favouriteColors', MAX_FAVOURITES);
	}

	// Adds or removes a favourite and updates the toolbar of every open reader.
	// Always starts from the stored list, which another reader may have changed.
	function toggleFavourite(color) {
		color = normalizeHex(color);
		if (!color) return;
		let list = loadFavourites();
		if (list.includes(color)) list = list.filter(c => c !== color);
		else if (list.length < MAX_FAVOURITES) list.push(color);
		else return;
		setPref('favouriteColors', JSON.stringify(list));
		for (let state of states) renderFavourites(state);
	}

	function getState(reader) {
		let state = stateByReader.get(reader);
		if (!state) {
			state = {
				reader,
				active: false,
				ruler: !!getPref('ruler'),
				snap: !!getPref('snap'),
				width: clamp(Number(getPref('width')) || DEFAULTS.width, 3, 36),
				color: normalizeHex(getPref('color')) || DEFAULTS.color,
				opacity: clamp(Number(getPref('opacity')) || DEFAULTS.opacity, 5, 100),
				customColors: loadCustomColors(),
				overlays: [], // { view, node, canvas, origin }
				created: [], // IDs/keys of annotations created in this session (for undo)
				ui: null,
				panel: null,
				timer: null,
				stroke: null
			};
			stateByReader.set(reader, state);
			states.add(state);
			// Without this, `states` would keep every closed reader alive
			state.win = reader._iframeWindow;
			state.onUnload = () => disposeState(state);
			state.win.addEventListener('unload', state.onUnload, { once: true });
		}
		return state;
	}

	function disposeState(state) {
		states.delete(state);
		stateByReader.delete(state.reader);
		let steps = [
			() => state.win.removeEventListener('unload', state.onUnload),
			() => setActive(state, false),
			() => closePanel(state)
		];
		for (let step of steps) {
			try {
				step();
			}
			catch (e) {
				// Reader already closed (dead window)
			}
		}
	}

	// False for read-only group libraries and trashed items, same as the reader's own tools
	function canAnnotate(reader) {
		let item = Zotero.Items.get(reader.itemID);
		return !!item && item.isEditable() && !item.deleted
			&& !(item.parentItem && item.parentItem.deleted);
	}

	function isPDFReader(reader) {
		return reader && (reader.type === 'pdf' || reader._type === 'pdf'
			|| (!reader.type && !reader._type));
	}

	function getViews(reader) {
		let ir = reader._internalReader;
		if (!ir) return [];
		return [ir._primaryView, ir._secondaryView].filter((view) => {
			try {
				return view && view._iframe && view._iframeWindow
					&& view._iframeWindow.PDFViewerApplication
					&& view._iframeWindow.PDFViewerApplication.pdfViewer;
			}
			catch (e) {
				return false;
			}
		});
	}

	// ---------------------------------------------------------------- toolbar

	function ensureStyles(doc) {
		if (doc.getElementById('fhh-styles')) return;
		let style = el(doc, 'style', { id: 'fhh-styles', text: CSS });
		(doc.head || doc.documentElement).append(style);
	}

	function buildToolbarSection(reader) {
		let doc = reader._iframeWindow.document;
		let state = getState(reader);
		ensureStyles(doc);

		let highlightBtn = el(doc, 'button', {
			class: 'toolbar-button fhh-highlight',
			tabindex: '-1',
			'aria-label': t('name'),
			title: t('toggle')
		}, [svg(doc, [
			{ class: 'fhh-ink', d: 'M3 13.5c1.6-6.5 3.8-7 5-2.6s2.8 4 4.4-2.6 2.6-3.6 4.1-1.8', fill: 'none', 'stroke-width': '5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'stroke-opacity': '.8' },
			{ d: 'M3 13.5c1.6-6.5 3.8-7 5-2.6s2.8 4 4.4-2.6 2.6-3.6 4.1-1.8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linecap': 'round' }
		])]);

		let rulerBtn = el(doc, 'button', {
			class: 'toolbar-button fhh-ruler',
			tabindex: '-1',
			'aria-label': t('ruler'),
			title: t('ruler-hint')
		}, [svg(doc, [
			{ tag: 'rect', x: '1.5', y: '6.5', width: '17', height: '7', rx: '1', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.2', transform: 'rotate(-30 10 10)' },
			{ d: 'M5 6.5v3M8 6.5v2M11 6.5v3M14 6.5v2', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.1', transform: 'rotate(-30 10 10)' }
		])]);

		let moreBtn = el(doc, 'button', {
			class: 'toolbar-button fhh-more',
			tabindex: '-1',
			'aria-label': t('options'),
			'aria-haspopup': 'dialog',
			'aria-expanded': 'false',
			title: t('options')
		}, [svg(doc, [{ d: 'M6.5 8.5l3.5 3.5 3.5-3.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3' }])]);
		moreBtn.firstChild.setAttribute('width', '12');

		highlightBtn.addEventListener('click', () => setActive(state, !state.active));
		rulerBtn.addEventListener('click', () => {
			state.ruler = !state.ruler;
			setPref('ruler', state.ruler);
			if (state.ruler && !state.active) setActive(state, true);
			updateUI(state);
		});
		moreBtn.addEventListener('click', (event) => {
			event.stopPropagation();
			togglePanel(state, moreBtn);
		});

		let favourites = el(doc, 'div', { class: 'fhh-favourites', role: 'group', 'aria-label': t('favourites') });
		let section = el(doc, 'div', { class: 'fhh-section', role: 'group', 'aria-label': t('name') }, [highlightBtn, rulerBtn, favourites, moreBtn]);
		for (let button of [highlightBtn, rulerBtn, moreBtn]) button.disabled = !canAnnotate(reader);
		state.ui = { section, highlightBtn, rulerBtn, favourites, moreBtn };
		renderFavourites(state);
		return section;
	}

	// One round button per favourite colour, between the ruler and the options arrow
	function renderFavourites(state) {
		let ui = state.ui;
		if (!ui) return;
		try {
			let doc = ui.favourites.ownerDocument;
			let enabled = canAnnotate(state.reader);
			ui.favourites.replaceChildren(...loadFavourites().map((color) => {
				let button = el(doc, 'button', {
					class: 'fhh-fav',
					tabindex: '-1',
					'data-color': color,
					'aria-label': colorName(color),
					title: t('favourite-hint', { color })
				});
				button.style.backgroundColor = color;
				button.disabled = !enabled;
				button.addEventListener('click', () => {
					// The panel shows the current colour, so don't leave a stale one open
					closePanel(state);
					state.color = color;
					setPref('color', color);
					setActive(state, true);
					updateUI(state);
				});
				button.addEventListener('contextmenu', (event) => {
					event.preventDefault();
					closePanel(state);
					toggleFavourite(color);
				});
				return button;
			}));
		}
		catch (e) {
			// Toolbar was re-rendered or the reader closed; the next renderToolbar event rebuilds it
		}
		updateUI(state);
	}

	function updateUI(state) {
		let ui = state.ui;
		if (!ui) return;
		try {
			ui.highlightBtn.classList.toggle('active', state.active);
			ui.rulerBtn.classList.toggle('active', state.ruler);
			ui.highlightBtn.setAttribute('aria-pressed', String(state.active));
			ui.rulerBtn.setAttribute('aria-pressed', String(state.ruler));
			ui.moreBtn.setAttribute('aria-expanded', String(!!state.panel));
			let ink = ui.highlightBtn.querySelector('.fhh-ink');
			if (ink) ink.setAttribute('stroke', state.color);
			for (let button of ui.favourites.children) {
				let selected = button.getAttribute('data-color') === state.color;
				button.classList.toggle('selected', selected);
				button.setAttribute('aria-pressed', String(selected));
			}
		}
		catch (e) {
			// Toolbar was re-rendered; the next renderToolbar event rebuilds it
		}
	}

	function onRenderToolbar(event) {
		let { reader, append } = event;
		try {
			if (!isPDFReader(reader)) return;
			append(buildToolbarSection(reader));
		}
		catch (e) {
			Zotero.logError(e);
		}
	}

	// Readers that were already open when the plugin got enabled
	function injectIntoOpenReader(reader) {
		try {
			if (!isPDFReader(reader) || !reader._iframeWindow) return;
			let doc = reader._iframeWindow.document;
			if (doc.querySelector('.fhh-section')) return;
			let container = doc.querySelector('.toolbar .custom-sections') || doc.querySelector('.toolbar .end');
			if (!container) return;
			let wrapper = el(doc, 'div', { class: 'section' }, [buildToolbarSection(reader)]);
			container.prepend(wrapper);
		}
		catch (e) {
			Zotero.logError(e);
		}
	}

	// ---------------------------------------------------------------- options panel

	function closePanel(state) {
		if (state.panel) {
			state.panel.node.remove();
			state.panel.doc.removeEventListener('pointerdown', state.panel.onOutside, true);
			state.panel = null;
			updateUI(state);
		}
	}

	function togglePanel(state, anchor) {
		if (state.panel) {
			closePanel(state);
			return;
		}
		let doc = state.reader._iframeWindow.document;
		let win = state.reader._iframeWindow;
		// Another reader may have changed the saved colours since this one was opened
		state.customColors = loadCustomColors();

		let currentHex = () => state.color.toLowerCase();
		let hsv = geometry.rgbToHsv(geometry.hexToRgb(state.color) || [255, 212, 0]);

		let presetRow = el(doc, 'div', { class: 'fhh-row fhh-swatches' });
		let savedRow = el(doc, 'div', { class: 'fhh-row fhh-swatches' });
		let wheel = el(doc, 'canvas', { class: 'fhh-wheel', width: String(WHEEL_SIZE * 2), height: String(WHEEL_SIZE * 2), role: 'img', 'aria-label': t('wheel'), title: t('wheel-hint') });
		let valueRange = el(doc, 'input', { type: 'range', min: '0', max: '100', step: '1', 'aria-label': t('brightness'), title: t('brightness') });
		let hexInput = el(doc, 'input', { type: 'text', class: 'fhh-hex', maxlength: '7', spellcheck: 'false', 'aria-label': t('hex'), title: t('hex-hint') });
		let saveBtn = el(doc, 'button', { class: 'fhh-text-button', text: t('save'), title: t('save-hint') });
		let favRow = el(doc, 'div', { class: 'fhh-row fhh-swatches' });
		let favBtn = el(doc, 'button', { class: 'fhh-text-button' });
		let sampleInk = el(doc, 'div', { class: 'fhh-sample-ink' });
		let sample = el(doc, 'div', { class: 'fhh-sample' }, [el(doc, 'span', { text: t('sample') }), sampleInk]);

		// onRemove: called on right-click, for the lists the user can edit
		let makeSwatch = (color, onRemove) => {
			let selected = color.toLowerCase() === currentHex();
			let swatch = el(doc, 'button', {
				class: 'fhh-swatch' + (selected ? ' selected' : ''),
				'aria-label': colorName(color),
				'aria-pressed': String(selected),
				title: onRemove ? t('saved-color-hint', { color }) : colorName(color) + ' (' + color + ')'
			});
			swatch.style.backgroundColor = color;
			swatch.addEventListener('click', () => setColor(color));
			if (onRemove) {
				swatch.addEventListener('contextmenu', (event) => {
					event.preventDefault();
					onRemove(color);
					refresh();
				});
			}
			return swatch;
		};
		let removeSaved = (color) => {
			state.customColors = loadCustomColors().filter(c => c !== color);
			setPref('customColors', JSON.stringify(state.customColors));
		};

		let drawWheel = () => {
			let ctx = wheel.getContext('2d');
			let size = wheel.width;
			let c = size / 2;
			let r = c - 4;
			ctx.clearRect(0, 0, size, size);
			ctx.save();
			ctx.beginPath();
			ctx.arc(c, c, r, 0, Math.PI * 2);
			ctx.clip();
			// Hue wedges, then white towards the centre (saturation), then black (brightness)
			for (let deg = 0; deg < 360; deg++) {
				ctx.fillStyle = geometry.rgbToHex(geometry.hsvToRgb(deg, 1, 1));
				ctx.beginPath();
				ctx.moveTo(c, c);
				ctx.arc(c, c, r + 2, (deg - 0.75) * Math.PI / 180, (deg + 0.75) * Math.PI / 180);
				ctx.closePath();
				ctx.fill();
			}
			let white = ctx.createRadialGradient(c, c, 0, c, c, r);
			white.addColorStop(0, 'rgba(255,255,255,1)');
			white.addColorStop(1, 'rgba(255,255,255,0)');
			ctx.fillStyle = white;
			ctx.fillRect(0, 0, size, size);
			ctx.fillStyle = 'rgba(0,0,0,' + (1 - hsv[2]) + ')';
			ctx.fillRect(0, 0, size, size);
			ctx.restore();
			// Marker
			let mx = c + Math.cos(hsv[0] * Math.PI / 180) * hsv[1] * r;
			let my = c + Math.sin(hsv[0] * Math.PI / 180) * hsv[1] * r;
			ctx.lineWidth = 6;
			ctx.strokeStyle = '#000';
			ctx.beginPath();
			ctx.arc(mx, my, 10, 0, Math.PI * 2);
			ctx.stroke();
			ctx.lineWidth = 3;
			ctx.strokeStyle = '#fff';
			ctx.stroke();
		};

		let refresh = () => {
			presetRow.replaceChildren(...COLORS.map(color => makeSwatch(color)));
			savedRow.replaceChildren(
				...(state.customColors.length
					? state.customColors.map(color => makeSwatch(color, removeSaved))
					: [el(doc, 'span', { class: 'fhh-hint', text: t('no-saved-colors') })])
			);
			let favourites = loadFavourites();
			let isFavourite = favourites.includes(currentHex());
			favRow.replaceChildren(
				...(favourites.length
					? favourites.map(color => makeSwatch(color, toggleFavourite))
					: [el(doc, 'span', { class: 'fhh-hint', text: t('no-favourites') })])
			);
			favBtn.textContent = isFavourite ? t('favourite-added') : t('favourite-add');
			favBtn.title = isFavourite
				? t('favourite-remove-hint')
				: t('favourite-add-hint', { max: MAX_FAVOURITES });
			favBtn.disabled = !isFavourite && favourites.length >= MAX_FAVOURITES;
			drawWheel();
			valueRange.value = String(Math.round(hsv[2] * 100));
			if (doc.activeElement !== hexInput) hexInput.value = currentHex();
			let known = COLORS.concat(state.customColors).some(c => c.toLowerCase() === currentHex());
			saveBtn.disabled = known || state.customColors.length >= MAX_CUSTOM_COLORS;
			sampleInk.style.backgroundColor = state.color;
			sampleInk.style.opacity = String(state.opacity / 100);
			updateUI(state);
		};

		// keepHSV: the colour comes from the wheel, so don't lose hue/saturation at low brightness
		let setColor = (hex, keepHSV) => {
			let rgb = geometry.hexToRgb(hex);
			if (!rgb) return;
			state.color = geometry.rgbToHex(rgb);
			setPref('color', state.color);
			if (!keepHSV) hsv = geometry.rgbToHsv(rgb);
			refresh();
		};

		let pickFromWheel = (event) => {
			let rect = wheel.getBoundingClientRect();
			let radius = rect.width / 2 - 2;
			let dx = event.clientX - (rect.left + rect.width / 2);
			let dy = event.clientY - (rect.top + rect.height / 2);
			hsv[0] = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
			hsv[1] = Math.min(1, Math.hypot(dx, dy) / radius);
			// A black wheel can't show a choice; brighten it on first use
			if (hsv[2] < 0.15) hsv[2] = 1;
			setColor(geometry.rgbToHex(geometry.hsvToRgb(hsv[0], hsv[1], hsv[2])), true);
		};
		let picking = false;
		wheel.addEventListener('pointerdown', (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			picking = true;
			try {
				wheel.setPointerCapture(event.pointerId);
			}
			catch (e) {}
			pickFromWheel(event);
		});
		wheel.addEventListener('pointermove', (event) => {
			if (picking) pickFromWheel(event);
		});
		let stopPicking = () => {
			picking = false;
		};
		wheel.addEventListener('pointerup', stopPicking);
		wheel.addEventListener('pointercancel', stopPicking);

		valueRange.addEventListener('input', () => {
			hsv[2] = Number(valueRange.value) / 100;
			setColor(geometry.rgbToHex(geometry.hsvToRgb(hsv[0], hsv[1], hsv[2])), true);
		});

		let applyHex = () => {
			let value = hexInput.value.trim();
			if (/^[0-9a-f]{6}$/i.test(value)) value = '#' + value;
			if (geometry.hexToRgb(value)) setColor(value);
		};
		hexInput.addEventListener('input', applyHex);
		hexInput.addEventListener('blur', () => {
			hexInput.value = currentHex();
		});
		hexInput.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape') event.stopPropagation();
			if (event.key === 'Enter') hexInput.blur();
		});

		saveBtn.addEventListener('click', () => {
			state.customColors = loadCustomColors();
			if (!state.customColors.includes(currentHex()) && state.customColors.length < MAX_CUSTOM_COLORS) {
				state.customColors.push(currentHex());
				setPref('customColors', JSON.stringify(state.customColors));
			}
			refresh();
		});

		favBtn.addEventListener('click', () => {
			toggleFavourite(currentHex());
			refresh();
		});

		let opacityLabel = el(doc, 'span', { class: 'fhh-value', text: state.opacity + ' %' });
		let opacityRange = el(doc, 'input', { type: 'range', min: '5', max: '100', step: '5', 'aria-label': t('opacity') });
		opacityRange.value = String(state.opacity);
		opacityRange.addEventListener('input', () => {
			state.opacity = Number(opacityRange.value);
			opacityLabel.textContent = state.opacity + ' %';
			setPref('opacity', state.opacity);
			sampleInk.style.opacity = String(state.opacity / 100);
		});

		let widthLabel = el(doc, 'span', { class: 'fhh-value', text: state.width + ' pt' });
		let range = el(doc, 'input', { type: 'range', min: '3', max: '36', step: '1', 'aria-label': t('thickness') });
		range.value = String(state.width);
		range.addEventListener('input', () => {
			state.width = Number(range.value);
			widthLabel.textContent = state.width + ' pt';
			setPref('width', state.width);
		});

		let snapBox = el(doc, 'input', { type: 'checkbox', id: 'fhh-snap' });
		snapBox.checked = state.snap;
		snapBox.addEventListener('change', () => {
			state.snap = snapBox.checked;
			setPref('snap', state.snap);
		});

		let label = text => el(doc, 'span', { class: 'fhh-label', text });
		let node = el(doc, 'div', { class: 'fhh-panel', role: 'dialog', 'aria-label': t('options') }, [
			presetRow,
			el(doc, 'div', { class: 'fhh-row fhh-picker' }, [
				wheel,
				el(doc, 'div', { class: 'fhh-column' }, [
					label(t('brightness')), valueRange,
					hexInput,
					saveBtn,
					favBtn,
					sample
				])
			]),
			label(t('favourites')),
			favRow,
			label(t('saved-colors')),
			savedRow,
			el(doc, 'div', { class: 'fhh-row' }, [label(t('opacity')), opacityRange, opacityLabel]),
			el(doc, 'div', { class: 'fhh-row' }, [label(t('thickness')), range, widthLabel]),
			el(doc, 'label', { class: 'fhh-row', for: 'fhh-snap' }, [snapBox, el(doc, 'span', { text: t('snap') })]),
			el(doc, 'div', { class: 'fhh-hint', text: t('keys') })
		]);
		node.addEventListener('keydown', (event) => {
			if (event.key !== 'Escape') return;
			event.preventDefault();
			event.stopPropagation();
			closePanel(state);
		});
		doc.body.append(node);
		refresh();

		let rect = anchor.getBoundingClientRect();
		let panelWidth = node.getBoundingClientRect().width;
		node.style.top = Math.round(rect.bottom + 6) + 'px';
		node.style.left = Math.round(Math.max(8, Math.min(rect.right - panelWidth, win.innerWidth - panelWidth - 8))) + 'px';

		let onOutside = (event) => {
			if (!node.contains(event.target) && !anchor.contains(event.target)) closePanel(state);
		};
		doc.addEventListener('pointerdown', onOutside, true);
		state.panel = { node, doc, onOutside };
		updateUI(state);
	}

	// ---------------------------------------------------------------- activation

	function setActive(state, active) {
		if (state.active === active || (active && !canAnnotate(state.reader))) return;
		state.active = active;
		let win = state.reader._iframeWindow;
		if (active) {
			// Put the reader into its neutral tool so nothing else is armed underneath
			try {
				let ir = state.reader._internalReader;
				ir.setTool(Cu.cloneInto({ type: 'pointer' }, win));
			}
			catch (e) {}
			syncOverlays(state);
			// So that Esc and Ctrl/Cmd+Z work before the first stroke
			if (state.overlays.length) state.overlays[0].node.focus({ preventScroll: true });
			state.timer = win.setInterval(() => syncOverlays(state), 300);
			state.onToolbarClick = (event) => {
				// Selecting one of Zotero's own annotation tools turns the highlighter off
				let button = event.target.closest && event.target.closest('.toolbar .tools .toolbar-button');
				if (button) setActive(state, false);
			};
			win.document.addEventListener('click', state.onToolbarClick, true);
		}
		else {
			if (state.timer) win.clearInterval(state.timer);
			state.timer = null;
			if (state.onToolbarClick) win.document.removeEventListener('click', state.onToolbarClick, true);
			state.onToolbarClick = null;
			state.stroke = null;
			for (let overlay of state.overlays) overlay.node.remove();
			state.overlays = [];
		}
		updateUI(state);
	}

	// Keep one transparent capture layer exactly on top of every PDF view
	function syncOverlays(state) {
		if (!state.active) return;
		let reader = state.reader;
		let doc, views;
		try {
			doc = reader._iframeWindow.document;
			views = getViews(reader);
		}
		catch (e) {
			// Reader was closed
			setActive(state, false);
			return;
		}

		state.overlays = state.overlays.filter((overlay) => {
			if (views.includes(overlay.view) && overlay.node.isConnected) return true;
			overlay.node.remove();
			return false;
		});

		for (let view of views) {
			let overlay = state.overlays.find(o => o.view === view);
			if (!overlay) {
				overlay = createOverlay(state, view, doc);
				state.overlays.push(overlay);
			}
			positionOverlay(overlay);
		}
	}

	function positionOverlay(overlay) {
		try {
			let iframe = unwaive(overlay.view._iframe);
			let frameRect = iframe.getBoundingClientRect();
			let container = overlay.view._iframeWindow.document.getElementById('viewerContainer');
			let cRect = container.getBoundingClientRect();
			// clientWidth/Height leave the scrollbars reachable
			let left = frameRect.left + cRect.left + container.clientLeft;
			let top = frameRect.top + cRect.top + container.clientTop;
			let width = container.clientWidth;
			let height = container.clientHeight;
			overlay.origin = { x: frameRect.left, y: frameRect.top };
			overlay.offset = { x: left, y: top };
			let style = overlay.node.style;
			style.left = left + 'px';
			style.top = top + 'px';
			style.width = width + 'px';
			style.height = height + 'px';
			style.display = width > 0 && height > 0 ? '' : 'none';
			let ratio = overlay.node.ownerDocument.defaultView.devicePixelRatio || 1;
			let cw = Math.round(width * ratio);
			let ch = Math.round(height * ratio);
			if (overlay.canvas.width !== cw || overlay.canvas.height !== ch) {
				overlay.canvas.width = cw;
				overlay.canvas.height = ch;
				drawPreview(overlay);
			}
		}
		catch (e) {
			overlay.node.style.display = 'none';
		}
	}

	function createOverlay(state, view, doc) {
		let canvas = el(doc, 'canvas');
		let node = el(doc, 'div', { class: 'fhh-overlay', tabindex: '-1' }, [canvas]);
		let overlay = { state, view, node, canvas, origin: { x: 0, y: 0 }, offset: { x: 0, y: 0 }, zoomDelta: 0 };

		node.addEventListener('pointerdown', event => onPointerDown(overlay, event));
		node.addEventListener('pointermove', event => onPointerMove(overlay, event));
		node.addEventListener('pointerup', event => onPointerUp(overlay, event));
		node.addEventListener('pointercancel', () => cancelStroke(overlay));
		node.addEventListener('wheel', event => onWheel(overlay, event), { passive: false });
		node.addEventListener('keydown', event => onKeyDown(overlay, event));
		node.addEventListener('contextmenu', event => event.preventDefault());

		let parent = unwaive(view._iframe).parentNode || doc.body;
		parent.append(node);
		return overlay;
	}

	// ---------------------------------------------------------------- coordinates

	// Client coordinates inside the PDF view iframe
	function innerPoint(overlay, event) {
		return [event.clientX - overlay.origin.x, event.clientY - overlay.origin.y];
	}

	function getPage(overlay, pageIndex) {
		return overlay.view._iframeWindow.PDFViewerApplication.pdfViewer._pages[pageIndex];
	}

	function findPageIndex(overlay, x, y) {
		let innerDoc = overlay.view._iframeWindow.document;
		for (let target of innerDoc.elementsFromPoint(x, y)) {
			let div = target.closest && target.closest('.page');
			if (div) {
				let number = parseInt(div.getAttribute('data-page-number'));
				if (number > 0) return number - 1;
			}
		}
		return -1;
	}

	// Same mapping the reader uses for its own tools
	function innerToPDF(overlay, pageIndex, [x, y], clamp = true) {
		let page = getPage(overlay, pageIndex);
		let rect = page.div.getBoundingClientRect();
		let point = page.viewport.convertToPdfPoint(x - rect.left, y - rect.top);
		let px = point[0];
		let py = point[1];
		if (clamp) {
			let box = page.viewport.viewBox;
			px = Math.max(Math.min(box[0], box[2]), Math.min(Math.max(box[0], box[2]), px));
			py = Math.max(Math.min(box[1], box[3]), Math.min(Math.max(box[1], box[3]), py));
		}
		return [px, py];
	}

	// Returns a mapper, so that converting many points measures the page only once
	function pdfToInner(overlay, pageIndex) {
		let page = getPage(overlay, pageIndex);
		let rect = page.div.getBoundingClientRect();
		return ([px, py]) => {
			let point = page.viewport.convertToViewportPoint(px, py);
			return [point[0] + rect.left, point[1] + rect.top];
		};
	}

	// ---------------------------------------------------------------- drawing

	function onPointerDown(overlay, event) {
		let state = overlay.state;
		if (event.button !== 0 || state.stroke) return;
		event.preventDefault();
		closePanel(state);
		positionOverlay(overlay);
		overlay.node.focus({ preventScroll: true });

		let inner = innerPoint(overlay, event);
		let pageIndex;
		try {
			pageIndex = findPageIndex(overlay, inner[0], inner[1]);
		}
		catch (e) {
			Zotero.logError(e);
			return;
		}
		if (pageIndex < 0) return;

		try {
			overlay.node.setPointerCapture(event.pointerId);
		}
		catch (e) {}

		let start = innerToPDF(overlay, pageIndex, inner);
		state.stroke = {
			overlay,
			pointerId: event.pointerId,
			pageIndex,
			startInner: inner,
			points: [start], // PDF coordinates
			straight: state.ruler !== event.shiftKey,
			moved: false,
			color: state.color,
			opacity: state.opacity,
			width: state.width
		};
		drawPreview(overlay);
	}

	function onPointerMove(overlay, event) {
		let stroke = overlay.state.stroke;
		if (!stroke || stroke.overlay !== overlay || event.pointerId !== stroke.pointerId) return;
		event.preventDefault();
		try {
			let events = [event];
			if (!stroke.straight && event.getCoalescedEvents) {
				let coalesced = event.getCoalescedEvents();
				if (coalesced.length) events = coalesced;
			}
			for (let ev of events) addPoint(overlay, stroke, ev, event);
			drawPreview(overlay);
		}
		catch (e) {
			Zotero.logError(e);
			cancelStroke(overlay);
		}
	}

	function addPoint(overlay, stroke, ev, modifiers) {
		let state = overlay.state;
		let inner = innerPoint(overlay, ev);
		if (Math.hypot(inner[0] - stroke.startInner[0], inner[1] - stroke.startInner[1]) > 2) {
			stroke.moved = true;
		}
		if (stroke.straight) {
			// The start may have scrolled since pointerdown, so derive it from the PDF point
			let startInner = pdfToInner(overlay, stroke.pageIndex)(stroke.points[0]);
			if (state.snap && !modifiers.altKey) {
				inner = geometry.snapEnd(startInner, inner, SNAP_DEGREES);
			}
			stroke.points = [stroke.points[0], innerToPDF(overlay, stroke.pageIndex, inner)];
		}
		else {
			stroke.points.push(innerToPDF(overlay, stroke.pageIndex, inner));
		}
	}

	function onPointerUp(overlay, event) {
		let state = overlay.state;
		let stroke = state.stroke;
		if (!stroke || stroke.overlay !== overlay || event.pointerId !== stroke.pointerId) return;
		event.preventDefault();
		try {
			overlay.node.releasePointerCapture(event.pointerId);
		}
		catch (e) {}
		state.stroke = null;
		drawPreview(overlay);
		if (!stroke.moved || stroke.points.length < 2) return;
		commitStroke(overlay, stroke).catch(e => Zotero.logError(e));
	}

	function cancelStroke(overlay) {
		overlay.state.stroke = null;
		drawPreview(overlay);
	}

	function drawPreview(overlay) {
		let canvas = overlay.canvas;
		let ctx = canvas.getContext('2d');
		let ratio = overlay.node.ownerDocument.defaultView.devicePixelRatio || 1;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		let stroke = overlay.state.stroke;
		if (!stroke || stroke.overlay !== overlay) return;
		try {
			let page = getPage(overlay, stroke.pageIndex);
			let scale = page.viewport.scale;
			// Canvas origin = overlay origin, which may be shifted from the iframe origin
			let dx = overlay.origin.x - overlay.offset.x;
			let dy = overlay.origin.y - overlay.offset.y;
			ctx.setTransform(ratio, 0, 0, ratio, dx * ratio, dy * ratio);
			ctx.globalAlpha = stroke.opacity / 100;
			ctx.strokeStyle = stroke.color;
			ctx.fillStyle = stroke.color;
			ctx.lineWidth = stroke.width * scale;
			ctx.lineJoin = 'round';
			ctx.lineCap = stroke.straight ? 'butt' : 'round';
			ctx.beginPath();
			let points = stroke.points.map(pdfToInner(overlay, stroke.pageIndex));
			ctx.moveTo(points[0][0], points[0][1]);
			if (points.length === 1) ctx.lineTo(points[0][0] + 0.01, points[0][1]);
			for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
			ctx.stroke();
		}
		catch (e) {
			log(e);
		}
	}

	function onWheel(overlay, event) {
		event.preventDefault();
		try {
			let ir = overlay.state.reader._internalReader;
			if (event.ctrlKey || event.metaKey) {
				// A mouse wheel notch is one step; trackpads send many small pixel deltas, so add those up
				if (event.deltaMode !== 0) overlay.zoomDelta = Math.sign(event.deltaY) * ZOOM_STEP_PIXELS;
				else if (event.deltaY * overlay.zoomDelta < 0) overlay.zoomDelta = event.deltaY;
				else overlay.zoomDelta += event.deltaY;
				if (Math.abs(overlay.zoomDelta) < ZOOM_STEP_PIXELS) return;
				if (overlay.zoomDelta < 0) ir.zoomIn();
				else ir.zoomOut();
				overlay.zoomDelta = 0;
			}
			else {
				let container = overlay.view._iframeWindow.document.getElementById('viewerContainer');
				let unit = event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? container.clientHeight : 1;
				let dx = event.deltaX * unit;
				let dy = event.deltaY * unit;
				if (event.shiftKey && !dx) [dx, dy] = [dy, 0];
				container.scrollBy(dx, dy);
			}
			drawPreview(overlay);
		}
		catch (e) {
			log(e);
		}
	}

	function onKeyDown(overlay, event) {
		let state = overlay.state;
		let key = (event.key || '').toLowerCase();
		if (key === 'escape') {
			event.preventDefault();
			if (state.stroke) cancelStroke(overlay);
			else setActive(state, false);
		}
		else if (key === 'z' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
			event.preventDefault();
			event.stopPropagation();
			undoLast(state).catch(e => Zotero.logError(e));
		}
	}

	// ---------------------------------------------------------------- annotations

	function getPageInfo(overlay, pageIndex, rects) {
		let info = { pageLabel: '', text: '', offset: 0, top: 0 };
		let view = overlay.view;
		let topRect = rects[0];
		try {
			let box = getPage(overlay, pageIndex).viewport.viewBox;
			info.top = Math.max(0, Math.abs(box[3] - box[1]) - topRect[3]);
		}
		catch (e) {}
		try {
			info.pageLabel = String(view._getPageLabel(pageIndex, true) || '');
		}
		catch (e) {}
		// Text under the highlight + position in the text flow (for sorting in the sidebar)
		try {
			let chars = view._pdfPages[pageIndex].chars;
			let bounds = geometry.boundingRect(rects);
			let cx = (topRect[0] + topRect[2]) / 2;
			let cy = (topRect[1] + topRect[3]) / 2;
			let best = Infinity;
			let text = '';
			let pendingSpace = false;
			for (let i = 0; i < chars.length; i++) {
				let char = chars[i];
				let r = char.rect;
				let x = (r[0] + r[2]) / 2;
				let y = (r[1] + r[3]) / 2;
				let dist = Math.hypot(x - cx, y - cy);
				if (dist < best) {
					best = dist;
					info.offset = i;
				}
				let inside = x >= bounds[0] && x <= bounds[2] && y >= bounds[1] && y <= bounds[3]
					&& rects.some(q => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]);
				if (inside && !char.ignorable) {
					if (pendingSpace && text) text += ' ';
					pendingSpace = false;
					text += char.c;
				}
				if (text && (char.spaceAfter || char.lineBreakAfter || char.paragraphBreakAfter)) {
					pendingSpace = true;
				}
			}
			info.text = text.trim();
		}
		catch (e) {}
		return info;
	}

	function formatSortIndex(pageIndex, offset, top) {
		return [
			String(pageIndex).slice(0, 5).padStart(5, '0'),
			String(offset).slice(0, 6).padStart(6, '0'),
			String(Math.floor(top)).slice(0, 5).padStart(5, '0')
		].join('|');
	}

	async function commitStroke(overlay, stroke) {
		let state = overlay.state;
		let reader = state.reader;
		if (!canAnnotate(reader)) return;
		// Zotero's highlight opacity is fixed, so the chosen opacity is baked into the stored
		// colour, plus repeated rects when it has to be stronger than a single highlight
		let style = geometry.highlightStyle(stroke.color, stroke.opacity / 100, MAX_LAYERS);
		let maxRects = 1200;
		let rects;
		for (;;) {
			rects = geometry.strokeToRects(stroke.points, stroke.width, { roundCaps: !stroke.straight, maxRects });
			if (JSON.stringify(rects).length * style.layers <= MAX_POSITION_LENGTH || maxRects <= 100) break;
			maxRects = Math.floor(maxRects * 0.7);
		}
		if (!rects.length) return;

		let layered = [];
		for (let i = 0; i < style.layers; i++) layered.push(...rects.map(r => r.slice()));
		let info = getPageInfo(overlay, stroke.pageIndex, rects);
		let annotation = {
			type: 'highlight',
			color: style.color,
			pageLabel: info.pageLabel,
			sortIndex: formatSortIndex(stroke.pageIndex, info.offset, info.top),
			position: { pageIndex: stroke.pageIndex, rects: layered },
			text: info.text,
			comment: '',
			tags: []
		};

		// Preferred: the reader's own annotation manager (instant rendering, saved by Zotero as usual)
		let manager;
		try {
			manager = reader._internalReader._annotationManager;
		}
		catch (e) {}
		if (manager && typeof manager.addAnnotation === 'function') {
			let created = manager.addAnnotation(Cu.cloneInto(annotation, reader._iframeWindow));
			if (created && created.id) state.created.push(String(created.id));
			return;
		}

		// Fallback: write the annotation item directly; the reader picks it up via the notifier
		let attachment = Zotero.Items.get(reader.itemID);
		annotation.key = Zotero.DataObjectUtilities.generateKey();
		await Zotero.Annotations.saveFromJSON(attachment, annotation);
		state.created.push(annotation.key);
	}

	function annotationExists(reader, id) {
		try {
			let manager = reader._internalReader._annotationManager;
			// Not Zotero.Items, because a new stroke may not have been saved yet
			if (manager) return manager._annotations.some(annotation => annotation.id === id);
		}
		catch (e) {
			log(e);
		}
		return true;
	}

	async function undoLast(state) {
		// Skip strokes that were already deleted some other way
		let id;
		do {
			id = state.created.pop();
		} while (id && !annotationExists(state.reader, id));
		if (!id) return;
		let reader = state.reader;
		try {
			let manager = reader._internalReader._annotationManager;
			if (manager && typeof manager.deleteAnnotations === 'function') {
				manager.deleteAnnotations(Cu.cloneInto([id], reader._iframeWindow));
				return;
			}
		}
		catch (e) {
			log(e);
		}
		let attachment = Zotero.Items.get(reader.itemID);
		let item = Zotero.Items.getByLibraryAndKey(attachment.libraryID, id);
		if (item) await item.eraseTx();
	}

	// ---------------------------------------------------------------- lifecycle

	function init({ id, geometry: geometryModule }) {
		pluginID = id;
		geometry = geometryModule || FHGeometry;
		l10n = new Localization(['freehand-highlighter.ftl'], true);
		Zotero.Reader.registerEventListener('renderToolbar', onRenderToolbar, pluginID);
		for (let reader of Zotero.Reader._readers || []) {
			injectIntoOpenReader(reader);
		}
	}

	function destroy() {
		// Zotero drops our listener itself, by plugin ID. Don't call unregisterEventListener():
		// in Zotero 7.0 its filter is inverted and removes every *other* plugin's listeners.
		for (let state of [...states]) {
			disposeState(state);
			try {
				let doc = state.win.document;
				for (let node of doc.querySelectorAll('.fhh-section, .fhh-overlay, .fhh-panel, #fhh-styles')) {
					let wrapper = node.classList.contains('fhh-section') && node.parentNode
						&& node.parentNode.classList.contains('section') ? node.parentNode : node;
					wrapper.remove();
				}
			}
			catch (e) {
				// Reader already closed (dead window)
			}
		}
	}

	return { init, destroy };
})();
