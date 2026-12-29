/* Freehand Highlighter – Zotero 7+ bootstrap plugin */
/* global Zotero, Services */

var FreehandHighlighter;

function install() {}
function uninstall() {}

async function startup({ id, version, rootURI }) {
	if (Zotero.initializationPromise) {
		await Zotero.initializationPromise;
	}
	let scope = { Zotero };
	Services.scriptloader.loadSubScript(rootURI + 'content/geometry.js', scope);
	Services.scriptloader.loadSubScript(rootURI + 'content/freehand.js', scope);
	FreehandHighlighter = scope.FreehandHighlighter;
	FreehandHighlighter.init({ id, version, rootURI, geometry: scope.FHGeometry });
}

function shutdown() {
	if (FreehandHighlighter) {
		FreehandHighlighter.destroy();
		FreehandHighlighter = undefined;
	}
}

function onMainWindowLoad() {}
function onMainWindowUnload() {}
