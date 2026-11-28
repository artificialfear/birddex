// Tests for backend/Code.gs using in-memory mocks of the Apps Script services.
// Run: node tests/backend.test.js
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const assert = require('assert');

function makeSheet(name) {
  const data = []; // 2D array of strings
  const sh = {
    name,
    _data: data,
    getLastRow: () => { for (let i = data.length - 1; i >= 0; i--) if (data[i] && data[i].some(v => v !== '')) return i + 1; return 0; },
    getLastColumn: () => Math.max(0, ...data.map(r => (r || []).length)),
    getMaxRows: () => 1000,
    getMaxColumns: () => 26,
    setFrozenRows: () => sh,
    deleteRow: (r) => { data.splice(r - 1, 1); },
    getRange: (r, c, nr = 1, nc = 1) => {
      const rng = {
        setValues: (vals) => {
          assert.strictEqual(vals.length, nr, 'row count mismatch');
          vals.forEach((row, i) => {
            assert.strictEqual(row.length, nc, 'col count mismatch');
            data[r - 1 + i] = data[r - 1 + i] || [];
            row.forEach((v, j) => { data[r - 1 + i][c - 1 + j] = String(v); });
          });
          return rng;
        },
        getDisplayValues: () => {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) row.push(((data[r - 1 + i] || [])[c - 1 + j]) ?? '');
            out.push(row);
          }
          return out;
        },
        setNumberFormat: () => rng, // real method returns the Range
        setFontWeight: () => rng
      };
      return rng;
    }
  };
  return sh;
}

function makeEnv() {
  const sheets = {};
  const props = { PASSCODE: 'robin', EBIRD_KEY: 'ek', XC_KEY: 'xk' };
  const files = {};
  const fetchLog = [];
  const cache = {};
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet(n)),
    getSheets: () => Object.values(sheets),
    deleteSheet: (s) => { delete sheets[s.name]; }
  };
  const xcRecs = [
    { id: '1', type: 'song', file: 'https://xeno-canto.org/1/download', rec: 'A', lic: '//cc/by-nc', loc: 'GA', cnt: 'United States', length: '0:30', q: 'A' },
    { id: '2', type: 'call', file: 'https://xeno-canto.org/2/download', rec: 'B', lic: '//cc/by', loc: 'NC', cnt: 'United States', length: '0:10', q: 'A' },
    { id: '3', type: 'song, call', file: 'https://xeno-canto.org/3/download', rec: 'C', lic: '//cc/by', loc: 'SC', cnt: 'United States', length: '0:20', q: 'A' }
  ];
  const UrlFetchApp = {
    fetch: (url, opts) => {
      fetchLog.push(url);
      let body;
      if (url.includes('xeno-canto')) body = { recordings: xcRecs };
      else if (url.includes('/ref/taxonomy')) body = [
        { comName: 'Northern Cardinal', sciName: 'Cardinalis cardinalis', speciesCode: 'norcar' },
        { comName: 'Carolina Wren', sciName: 'Thryothorus ludovicianus', speciesCode: 'carwre' }
      ];
      else if (url.includes('/notable')) body = [{ speciesCode: 'paibun', comName: 'Painted Bunting', sciName: 'Passerina ciris', locName: 'Park', obsDt: '2026-11-27 08:00', howMany: 1, lat: 34, lng: -84, obsValid: true }];
      else if (url.includes('/data/obs/geo/recent')) body = [{ speciesCode: 'norcar', comName: 'Northern Cardinal', sciName: 'Cardinalis cardinalis', locName: 'Yard', obsDt: '2026-11-27 08:00', howMany: 2, lat: 34, lng: -84, obsValid: true }];
      else body = {};
      if (url.includes('api.ebird.org')) assert.strictEqual(opts.headers['X-eBirdApiToken'], 'ek');
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify(body) };
    }
  };
  let fileN = 0;
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, getUi: () => ({ alert: () => {}, createMenu: () => ({ addItem() { return this; }, addToUi() {} }) }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ _s: s, setMimeType() { return this; } }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    UrlFetchApp,
    Utilities: { base64Decode: (s) => Buffer.from(s, 'base64'), base64Encode: (b) => Buffer.from(b).toString('base64'), newBlob: (bytes, type, name) => ({ bytes, type, name }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'awl' }, Permission: { VIEW: 'view' },
      createFolder: (name) => ({ getId: () => 'folder1', getName: () => name, createFile: (blob) => { const id = 'file' + (++fileN); files[id] = { blob, trashed: false, sharing: null }; return { getId: () => id, setSharing: (a, p) => { files[id].sharing = [a, p]; } }; } }),
      getFolderById: (id) => ctx.DriveApp.createFolder('Birddex Photos'),
      getFileById: (id) => ({ setTrashed: (t) => { files[id].trashed = t; }, getBlob: () => ({ getContentType: () => files[id].blob.type, getBytes: () => files[id].blob.bytes }) })
    },
    console
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../backend/Code.gs'), 'utf8'), ctx);
  ctx.setup();
  const call = (action, payload, pass = 'robin') => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ pass, action, payload }) } })._s);
  return { ctx, sheets, files, fetchLog, call, props };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('setup creates all tabs with headers', () => {
  const { sheets } = makeEnv();
  for (const t of ['Sightings', 'Photos', 'Feeders', 'FeederLog', 'Settings', 'Taxonomy', 'CallsCache']) {
    assert.ok(sheets[t], t);
    assert.ok(sheets[t]._data[0].length > 1);
  }
});

test('rejects wrong passcode', () => {
  const { call } = makeEnv();
  const r = call('getData', {}, 'nope');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.error, 'auth');
});

test('save, upsert, read and delete a sighting', () => {
  const { call } = makeEnv();
  const rec = { id: 's1', ts: '2026-11-28T09:00', species: 'Northern Cardinal', count: 2, notes: 'pair at feeder' };
  assert.ok(call('save', { table: 'Sightings', record: rec }).ok);
  call('save', { table: 'Sightings', record: { ...rec, count: 3 } });
  let d = call('getData').data;
  assert.strictEqual(d.Sightings.length, 1);
  assert.strictEqual(d.Sightings[0].count, '3');
  assert.strictEqual(d.Sightings[0].ts, '2026-11-28T09:00');
  call('delete', { table: 'Sightings', id: 's1' });
  d = call('getData').data;
  assert.strictEqual(d.Sightings.length, 0);
});

test('saveMany writes several records', () => {
  const { call } = makeEnv();
  const r = call('saveMany', { items: [
    { table: 'Feeders', record: { id: 'f1', name: 'Tube', type: 'tube', active: 'true' } },
    { table: 'FeederLog', record: { id: 'l1', date: '2026-11-28', feederId: 'f1', food: 'Black oil sunflower' } }
  ] });
  assert.ok(r.ok);
  const d = call('getData').data;
  assert.strictEqual(d.Feeders.length, 1);
  assert.strictEqual(d.FeederLog[0].food, 'Black oil sunflower');
});

test('refuses unknown tables and records without id', () => {
  const { call } = makeEnv();
  assert.strictEqual(call('save', { table: 'Hacks', record: { id: 'x' } }).ok, false);
  assert.strictEqual(call('save', { table: 'Sightings', record: { species: 'x' } }).ok, false);
  assert.strictEqual(call('nope').ok, false);
});

test('settings store JSON values', () => {
  const { call } = makeEnv();
  call('setSetting', { key: 'favorites', value: { 'Northern Cardinal': 'p1' } });
  call('setSetting', { key: 'favorites', value: { 'Northern Cardinal': 'p2' } });
  const s = call('getData').data.Settings;
  assert.deepStrictEqual(JSON.parse(s.favorites), { 'Northern Cardinal': 'p2' });
});

test('photo upload stores a public Drive file and a row; duplicate id is ignored; delete trashes', () => {
  const { call, files } = makeEnv();
  const dataUrl = 'data:image/jpeg;base64,' + Buffer.from('fakejpeg').toString('base64');
  const r = call('uploadPhoto', { id: 'p1', species: 'Northern Cardinal', takenAt: '2026-11-28T09:00', dataUrl });
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.data.fileId, 'file1');
  assert.deepStrictEqual(files.file1.sharing, ['awl', 'view']);
  const again = call('uploadPhoto', { id: 'p1', species: 'Northern Cardinal', dataUrl });
  assert.strictEqual(again.data.fileId, 'file1');
  assert.strictEqual(Object.keys(files).length, 1);
  call('deletePhoto', { id: 'p1' });
  assert.strictEqual(files.file1.trashed, true);
  assert.strictEqual(call('getData').data.Photos.length, 0);
});

test('photoData returns the stored photo as a data URL, only for known photo ids', () => {
  const { call } = makeEnv();
  const dataUrl = 'data:image/jpeg;base64,' + Buffer.from('fakejpeg').toString('base64');
  call('uploadPhoto', { id: 'p9', species: 'Barred Owl', dataUrl });
  const r = call('photoData', { id: 'p9' });
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.data.dataUrl, dataUrl);
  assert.strictEqual(call('photoData', { id: 'nope' }).ok, false);
});

test('old sheets without the sex column are migrated and sex is stored', () => {
  const { call, sheets, ctx } = makeEnv();
  // Simulate a v1.0 sheet: header row without "sex"
  const sh = sheets.Sightings;
  sh._data[0] = ['id', 'ts', 'species', 'count', 'feederId', 'notes', 'tempF', 'weather', 'createdAt', 'updatedAt'];
  sh._data[1] = ['old1', '2026-11-01T08:00', 'Northern Cardinal', '1', '', '', '', '', '', ''];
  ctx.headersChecked_ = {};
  vm.runInContext('headersChecked_ = {}', ctx);
  call('save', { table: 'Sightings', record: { id: 's2', ts: '2026-11-28T09:00', species: 'Northern Cardinal', count: 1, sex: 'F' } });
  const d = call('getData').data;
  assert.strictEqual(sh._data[0][10], 'sex');
  assert.strictEqual(d.Sightings.find(r => r.id === 'old1').sex, '');
  assert.strictEqual(d.Sightings.find(r => r.id === 's2').sex, 'F');
  const up = call('uploadPhoto', { id: 'px', species: 'Northern Cardinal', sex: 'M', dataUrl: 'data:image/jpeg;base64,' + Buffer.from('x').toString('base64') });
  assert.strictEqual(up.data.sex, 'M');
});

test('heard flag is stored on sightings', () => {
  const { call } = makeEnv();
  call('save', { table: 'Sightings', record: { id: 'h1', ts: '2026-11-28T08:00', species: 'Barred Owl', heard: '1' } });
  assert.strictEqual(call('getData').data.Sightings[0].heard, '1');
});

test('report writes a Diagnostics row, creating the tab on older sheets, and trims huge details', () => {
  const { call, sheets } = makeEnv();
  delete sheets.Diagnostics; // sheets set up before v1.8 don't have it
  const r = call('report', { version: '1.8.0', browser: 'Brave', note: 'mic blocked', summary: 'mic=denied', details: 'x'.repeat(60000) });
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  const rows = sheets.Diagnostics._data.filter(x => x && x.some(v => v));
  assert.strictEqual(rows[0][0], 'at');
  assert.strictEqual(rows[1][1], '1.8.0');
  assert.strictEqual(rows[1][3], 'mic blocked');
  assert.ok(rows[1][5].length <= 45000);
  assert.ok(!('Diagnostics' in call('getData').data), 'reports are not sent back to the app');
});

test('rejects non-image uploads', () => {
  const { call } = makeEnv();
  assert.strictEqual(call('uploadPhoto', { id: 'p', species: 'x', dataUrl: 'hello' }).ok, false);
});

test('taxonomy fetched once and cached, including misses', () => {
  const { call, fetchLog } = makeEnv();
  const names = ['Northern Cardinal', 'Carolina Wren', 'Made-up Bird'];
  const a = call('taxonomy', { names }).data;
  assert.strictEqual(a['Northern Cardinal'].code, 'norcar');
  assert.ok(!a['Made-up Bird']);
  const before = fetchLog.length;
  const b = call('taxonomy', { names }).data;
  assert.strictEqual(fetchLog.length, before, 'should not refetch');
  assert.strictEqual(b['Carolina Wren'].sci, 'Thryothorus ludovicianus');
});

test('calls returns songs then calls, cached in sheet', () => {
  const { call, fetchLog } = makeEnv();
  const r = call('calls', { name: 'Northern Cardinal', sci: 'Cardinalis cardinalis' }).data;
  assert.ok(r.length >= 2);
  assert.ok(/song/.test(r[0].type));
  assert.ok(r[0].file.startsWith('https://'));
  assert.ok(fetchLog[0].includes('key=xk'));
  assert.ok(decodeURIComponent(fetchLog[0]).includes('sp:"Cardinalis cardinalis"'));
  const n = fetchLog.length;
  call('calls', { name: 'Northern Cardinal', sci: 'Cardinalis cardinalis' });
  assert.strictEqual(fetchLog.length, n, 'cached');
});

test('nearby returns slim recent + notable', () => {
  const { call } = makeEnv();
  const r = call('nearby', { lat: 34.0, lng: -84.14, dist: 15, back: 7 });
  assert.ok(r.ok, r.error);
  assert.strictEqual(r.data.recent[0].name, 'Northern Cardinal');
  assert.strictEqual(r.data.notable[0].code, 'paibun');
});

test('doGet reports status', () => {
  const { ctx } = makeEnv();
  assert.ok(JSON.parse(ctx.doGet()._s).ok);
});

let fails = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('✓', name); } catch (e) { fails++; console.log('✗', name, '\n   ', e.message); }
}
console.log(`\n${tests.length - fails}/${tests.length} passed`);
process.exit(fails ? 1 : 0);
