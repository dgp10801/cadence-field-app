import Dexie from 'dexie';

// Everything lives on the device first (IndexedDB), so walkthroughs work with no signal.
// Photos are stored as Blobs. Cloud sync comes in a later version; until then use Export.
export const db = new Dexie('cadence-field');

db.version(1).stores({
  jobs: 'id, updatedAt, status',
  photos: 'id, jobId, roomId, createdAt',
  catalog: 'id, category, name',
  settings: 'key'
});

// v2: sync. dirty = 1 means the device has changes the cloud hasn't seen.
// Photos: synced = 1 once uploaded, deleted = 1 while a delete waits to reach the cloud.
db.version(2).stores({
  jobs: 'id, updatedAt, status, dirty',
  photos: 'id, jobId, roomId, createdAt, synced',
  catalog: 'id, category, name',
  settings: 'key',
  meta: 'key'
}).upgrade(async (tx) => {
  await tx.table('jobs').toCollection().modify((j) => { j.dirty = 1; });
  await tx.table('photos').toCollection().modify((p) => { p.synced = 0; p.deleted = 0; });
});

export async function getMeta(key, fallback = null) {
  const r = await db.meta.get(key);
  return r ? r.value : fallback;
}
export const setMeta = (key, value) => db.meta.put({ key, value });

// Catalog and settings sync as whole documents; call this after any local change.
export async function markConfigDirty(name) {
  await db.meta.bulkPut([{ key: `${name}Dirty`, value: 1 }, { key: `${name}UpdatedAt`, value: Date.now() }]);
}

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const PACKAGES = [
  'Connected Home Foundation',
  'Whole-Home Audio',
  'Media Room',
  'Dedicated Theater',
  'Outdoor Living',
  'Pre-Drywall Design'
];

export const ROOM_PRESETS = [
  'Network closet', 'Living room', 'Kitchen', 'Dining', 'Game room', 'Media room',
  'Office', 'Primary bedroom', 'Primary bath', 'Covered patio', 'Garage', 'Attic access'
];

export const DEFAULT_SETTINGS = {
  laborRate: null,        // effective $/hour you price labor at
  designFee: null,        // design fee for theaters, media rooms and pre-wire; credited to the job
  taxRate: 8.25,          // % on equipment; confirm per job address
  helperRate: null,      // amount billed per helper hour
  minimumJob: null,      // minimum before equipment tax
  carePlanAnnual: null,
  hardwareMarkupPct: null // used only when an item has a cost but no price
};

export function newJob() {
  const now = Date.now();
  return {
    id: uid(),
    createdAt: now,
    updatedAt: now,
    status: 'walkthrough',
    client: { name: '', email: '', phone: '', address: '', neighborhood: '', source: '' },
    discovery: {
      homeType: 'Existing home',
      packages: [],
      goals: '',
      budget: '',
      isp: '',
      existing: '',
      people: '',
      timing: ''
    },
    pricing: {},
    rooms: [],
    proposal: null,
    dirty: 1
  };
}

export async function getSettings() {
  const rows = await db.settings.toArray();
  const s = { ...DEFAULT_SETTINGS };
  for (const r of rows) s[r.key] = r.value;
  return s;
}

// Starter catalog: the kinds of products from the reference install, with prices left blank.
// Fill in your real cost and price in the Catalog screen; the AI only proposes items from here.
const SEED = [
  ['Network', 'UniFi Dream Machine Pro', 'Gateway/router, rack mount, 8-port switch built in'],
  ['Network', 'UniFi PoE switch (16-port)', '16 x PoE+ ports for access points and cameras'],
  ['Network', 'UniFi U7 Pro access point', 'Wi-Fi 7 ceiling AP, PoE powered, ~1,750 sq ft per floor typical'],
  ['Network', 'UniFi outdoor access point', 'Weather-rated AP for patios and yards, PoE powered'],
  ['Network', 'Rack-mount UPS (1500VA)', 'Battery backup for network core'],
  ['Audio', 'Sonos Amp', '2-channel amp, 125W/ch at 8 ohms, drives up to 2 pairs of speakers'],
  ['Audio', 'In-ceiling speaker pair (6.5")', 'Paintable, for kitchens, baths, dining'],
  ['Audio', 'Outdoor speaker pair', 'Weather-rated for covered patios'],
  ['Audio', 'Sonos Arc Ultra', 'Dolby Atmos soundbar'],
  ['Audio', 'Sonos Beam', 'Compact soundbar for bedrooms'],
  ['Theater', 'AV receiver (9.2-channel)', 'Dolby Atmos, up to 7.2.2 or 5.2.4'],
  ['Theater', 'Acoustically transparent screen', 'Speakers mount behind the screen'],
  ['Wiring', 'Cat6 drop', 'Per run, terminated both ends, labeled'],
  ['Wiring', 'Speaker wire run', 'Per run, in-wall rated'],
  ['Labor', 'TV mount and concealment', 'Mount, in-wall power/data kit, concealed wiring']
];

export async function seedIfEmpty() {
  if ((await db.catalog.count()) > 0) return;
  await db.catalog.bulkAdd(
    SEED.map(([category, name, specs]) => ({ id: uid(), category, name, specs, cost: null, price: null }))
  );
}
