// Updates the site's copy of the campus map from the data the apps share.
//
//   node scripts/sync-campus-map.mjs [base URL]
//
// NIU-Life/data publishes the maps at api.niu-life.app (map data ©
// OpenStreetMap contributors, ODbL; floor plans drawn from each building's
// evacuation signs). index.json names every file and its SHA-256; nothing is
// written unless all changed files arrive intact. The "Sync campus map"
// workflow runs this on a schedule and commits what changed.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = process.argv[2] ?? 'https://api.niu-life.app/v1/campus-map/';
const to = join(dirname(fileURLToPath(import.meta.url)), '../src/data/campus-map');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function get(name) {
  const response = await fetch(new URL(name, base), { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const index = JSON.parse((await get('index.json')).toString('utf8'));
if (index.schemaVersion !== 1) throw new Error(`Unknown schemaVersion ${index.schemaVersion}`);
const names = index.buildings.map((b) => b.path);
if (!names.includes('campus.json') || names.some((n) => !/^[a-z0-9_-]+\.json$/.test(n))) {
  throw new Error('index.json lists unexpected files');
}

const here = readdirSync(to).filter((n) => n.endsWith('.json'));
const changed = index.buildings.filter(
  (b) => !here.includes(b.path) || sha256(readFileSync(join(to, b.path))) !== b.sha256,
);
const files = await Promise.all(
  changed.map(async (b) => {
    const bytes = await get(b.path);
    if (sha256(bytes) !== b.sha256) throw new Error(`${b.path}: SHA-256 does not match index.json`);
    JSON.parse(bytes.toString('utf8'));
    return [b.path, bytes];
  }),
);

for (const [name, bytes] of files) {
  writeFileSync(join(to, name), bytes);
  console.log(`updated ${name}`);
}
for (const name of here.filter((n) => !names.includes(n))) {
  rmSync(join(to, name));
  console.log(`removed ${name}`);
}
console.log(`${names.length} maps, ${files.length} updated`);
