/* Builds dist/freehand-highlighter-<version>.xpi and dist/updates.json.
 * Usage: node scripts/build.mjs [tag]   A tag must match the manifest version. */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const STAGE = join(DIST, 'stage');
const REPO = 'https://github.com/bloboss/zotero-freehand-highlighter';
const MTIME = new Date('2020-01-01T00:00:00Z'); // fixed, so equal sources give equal bytes

const { version, applications: { zotero } } = JSON.parse(readFileSync(join(ROOT, 'src/manifest.json'), 'utf8'));
const tag = process.argv[2];
if (tag && tag !== `v${version}`) {
	throw new Error(`Tag ${tag} does not match manifest version ${version}`);
}

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST);
cpSync(join(ROOT, 'src'), STAGE, { recursive: true });

const files = readdirSync(STAGE, { recursive: true, withFileTypes: true })
	.filter(entry => entry.isFile())
	.map(entry => join(entry.parentPath, entry.name).slice(STAGE.length + 1))
	.sort();
for (const file of files) utimesSync(join(STAGE, file), MTIME, MTIME);

const xpiName = `freehand-highlighter-${version}.xpi`;
const xpiPath = join(DIST, xpiName);
execFileSync('zip', ['-X', '-q', xpiPath, ...files], {
	cwd: STAGE, stdio: 'inherit', env: { ...process.env, TZ: 'UTC' }
});
rmSync(STAGE, { recursive: true });

const sha256 = createHash('sha256').update(readFileSync(xpiPath)).digest('hex');
const { strict_min_version, strict_max_version } = zotero;
const updates = {
	addons: {
		[zotero.id]: {
			updates: [{
				version,
				update_link: `${REPO}/releases/download/v${version}/${xpiName}`,
				update_hash: `sha256:${sha256}`,
				applications: { zotero: { strict_min_version, strict_max_version } }
			}]
		}
	}
};
writeFileSync(join(DIST, 'updates.json'), JSON.stringify(updates, null, 2) + '\n');
console.log(`${sha256}  ${xpiName}`);
