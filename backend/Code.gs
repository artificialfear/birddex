/**
 * Birddex backend — Google Apps Script web app.
 *
 * Bound to the "Birddex Data" Google Sheet in Mat's personal Google account.
 * Stores sightings, photos (in a Drive folder), feeders and settings, and
 * proxies eBird + xeno-canto so the API keys never appear in the public app.
 *
 * Keys and the passcode live in Script Properties (set via the Birddex menu),
 * never in this file — this file is committed to a public GitHub repo.
 */

var TABLES = {
  Sightings: ['id', 'ts', 'species', 'count', 'feederId', 'notes', 'tempF', 'weather', 'createdAt', 'updatedAt', 'sex', 'heard'],
  Photos: ['id', 'species', 'fileId', 'takenAt', 'sightingId', 'caption', 'createdAt', 'sex'],
  Feeders: ['id', 'name', 'type', 'active', 'createdAt'],
  FeederLog: ['id', 'date', 'feederId', 'food', 'notes', 'createdAt'],
  Settings: ['key', 'value']
};
var CACHE_TABLES = {
  Taxonomy: ['comName', 'sciName', 'code'],
  CallsCache: ['key', 'json', 'fetchedAt'],
  Diagnostics: ['at', 'version', 'browser', 'note', 'summary', 'details']
};
var CALLS_MAX_AGE_DAYS = 30;
var EBIRD = 'https://api.ebird.org/v2';
var XC = 'https://xeno-canto.org/api/3/recordings';

/* ---------------- Menu & setup ---------------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Birddex')
    .addItem('1. Set up sheets & photo folder', 'setup')
    .addItem('2. Set API keys & passcode', 'setKeys')
    .addItem('3. Test connections', 'testConnections')
    .addToUi();
}

function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var all = merge_(TABLES, CACHE_TABLES);
  Object.keys(all).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    var headers = all[name];
    sh.getRange(1, 1, sh.getMaxRows(), Math.max(headers.length, sh.getMaxColumns())).setNumberFormat('@');
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1 && blank.getLastRow() === 0) ss.deleteSheet(blank);
  getPhotoFolder_();
  SpreadsheetApp.getUi().alert('Birddex sheets and the "Birddex Photos" Drive folder are ready.\n\nNext: Birddex > 2. Set API keys & passcode.');
}

function setKeys() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getScriptProperties();
  var asks = [
    ['EBIRD_KEY', 'eBird API key'],
    ['XC_KEY', 'xeno-canto API key'],
    ['PASSCODE', 'App passcode (Chris types this once on each device)']
  ];
  for (var i = 0; i < asks.length; i++) {
    var current = props.getProperty(asks[i][0]);
    var r = ui.prompt(asks[i][1], current ? 'Already set. Leave blank to keep it.' : 'Paste it here:', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return;
    var v = r.getResponseText().trim();
    if (v) props.setProperty(asks[i][0], v);
  }
  ui.alert('Saved. Run Birddex > 3. Test connections to check them.');
}

function testConnections() {
  var lines = [];
  try {
    var t = fetchJson_(EBIRD + '/ref/taxonomy/ebird?fmt=json&species=norcar', true);
    lines.push('eBird: OK (' + t[0].comName + ' = ' + t[0].sciName + ')');
  } catch (e) { lines.push('eBird: FAILED — ' + e.message); }
  try {
    var x = xcQuery_('sp:"Cardinalis cardinalis" q:A');
    lines.push('xeno-canto: OK (' + (x.recordings || []).length + ' cardinal recordings)');
  } catch (e) { lines.push('xeno-canto: FAILED — ' + e.message); }
  lines.push('Passcode: ' + (prop_('PASSCODE') ? 'set' : 'NOT SET'));
  lines.push('Photo folder: ' + getPhotoFolder_().getName());
  SpreadsheetApp.getUi().alert(lines.join('\n'));
}

/* ---------------- Web app entry points ---------------- */

function doGet() {
  return json_({ ok: true, app: 'birddex', message: 'Birddex backend is running.' });
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'Bad request' });
  }
  var pass = prop_('PASSCODE');
  if (!pass || String(req.pass || '') !== pass) return json_({ ok: false, error: 'auth' });
  try {
    var result = route_(req.action, req.payload || {});
    return json_({ ok: true, data: result });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function route_(action, p) {
  switch (action) {
    case 'ping': return { now: new Date().toISOString() };
    case 'getData': return getData_();
    case 'save': return withLock_(function () { return save_(p.table, p.record); });
    case 'saveMany': return withLock_(function () { return p.items.map(function (it) { return save_(it.table, it.record); }); });
    case 'delete': return withLock_(function () { return delete_(p.table, p.id); });
    case 'setSetting': return withLock_(function () { return setSetting_(p.key, p.value); });
    case 'uploadPhoto': return withLock_(function () { return uploadPhoto_(p); });
    case 'deletePhoto': return withLock_(function () { return deletePhoto_(p.id); });
    case 'photoData': return photoData_(p.id);
    case 'taxonomy': return taxonomy_(p.names || []);
    case 'calls': return calls_(p.name, p.sci);
    case 'nearby': return nearby_(p);
    case 'report': return withLock_(function () { return report_(p); });
    default: throw new Error('Unknown action: ' + action);
  }
}

/* ---------------- Data ---------------- */

function getData_() {
  var out = {};
  Object.keys(TABLES).forEach(function (t) { if (t !== 'Settings') out[t] = readTable_(t); });
  var settings = {};
  readTable_('Settings').forEach(function (r) { settings[r.key] = r.value; });
  out.Settings = settings;
  return out;
}

function readTable_(name) {
  var sh = sheet_(name);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
  var vals = sh.getRange(2, 1, last - 1, headers.length).getDisplayValues();
  return vals.filter(function (r) { return r[0] !== ''; }).map(function (r) {
    var o = {};
    headers.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}

function save_(table, record) {
  if (!TABLES[table] || table === 'Settings') throw new Error('Bad table');
  if (!record || !record.id) throw new Error('Record needs an id');
  var sh = sheet_(table);
  var headers = TABLES[table];
  var row = headers.map(function (h) { return record[h] == null ? '' : String(record[h]); });
  var idx = findRow_(sh, record.id);
  if (idx) sh.getRange(idx, 1, 1, headers.length).setValues([row]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, headers.length).setNumberFormat('@').setValues([row]);
  return record;
}

function delete_(table, id) {
  if (!TABLES[table] || table === 'Settings') throw new Error('Bad table');
  var sh = sheet_(table);
  var idx = findRow_(sh, id);
  if (idx) sh.deleteRow(idx);
  return { deleted: !!idx };
}

function setSetting_(key, value) {
  var sh = sheet_('Settings');
  var idx = findRow_(sh, key);
  var row = [String(key), typeof value === 'string' ? value : JSON.stringify(value)];
  if (idx) sh.getRange(idx, 1, 1, 2).setValues([row]);
  else sh.getRange(sh.getLastRow() + 1, 1, 1, 2).setNumberFormat('@').setValues([row]);
  return { key: key };
}

function findRow_(sh, id) {
  var last = sh.getLastRow();
  if (last < 2) return 0;
  var ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) if (ids[i][0] === String(id)) return i + 2;
  return 0;
}

/* ---------------- Photos ---------------- */

function uploadPhoto_(p) {
  var m = /^data:(image\/[a-z+]+);base64,(.+)$/.exec(p.dataUrl || '');
  if (!m) throw new Error('Photo must be a base64 image');
  if (!p.id || !p.species) throw new Error('Photo needs id and species');
  var existing = findRow_(sheet_('Photos'), p.id);
  if (existing) return readTable_('Photos').filter(function (r) { return r.id === p.id; })[0];
  var stamp = (p.takenAt || new Date().toISOString()).slice(0, 10);
  var blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], p.species + ' ' + stamp + '.jpg');
  var file = getPhotoFolder_().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  var rec = {
    id: p.id, species: p.species, fileId: file.getId(), takenAt: p.takenAt || '',
    sightingId: p.sightingId || '', caption: p.caption || '', createdAt: new Date().toISOString(), sex: p.sex || ''
  };
  save_('Photos', rec);
  return rec;
}

function deletePhoto_(id) {
  var rows = readTable_('Photos').filter(function (r) { return r.id === id; });
  if (rows.length && rows[0].fileId) {
    try { DriveApp.getFileById(rows[0].fileId).setTrashed(true); } catch (e) { /* already gone */ }
  }
  return delete_('Photos', id);
}

/** Returns a photo as a data URL so the app can draw it on a card canvas and export it (Drive images can't be exported directly). */
function photoData_(id) {
  var rows = readTable_('Photos').filter(function (r) { return r.id === id; });
  if (!rows.length || !rows[0].fileId) throw new Error('Photo not found');
  var blob = DriveApp.getFileById(rows[0].fileId).getBlob();
  return { id: id, dataUrl: 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes()) };
}

function getPhotoFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PHOTO_FOLDER_ID');
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* recreate below */ }
  }
  var folder = DriveApp.createFolder('Birddex Photos');
  props.setProperty('PHOTO_FOLDER_ID', folder.getId());
  return folder;
}

/* ---------------- eBird ---------------- */

function taxonomy_(names) {
  var sh = sheet_('Taxonomy');
  var cached = readTable_('Taxonomy');
  var map = {};
  cached.forEach(function (r) { map[r.comName] = { sci: r.sciName, code: r.code }; });
  // Names eBird doesn't know are cached with blank values so we never refetch for them.
  var missing = names.filter(function (n) { return !map[n]; });
  if (missing.length) {
    var all = fetchJson_(EBIRD + '/ref/taxonomy/ebird?fmt=json&cat=species', true);
    var byName = {};
    all.forEach(function (t) { byName[t.comName] = t; });
    var rows = missing.map(function (n) {
      var t = byName[n];
      map[n] = { sci: t ? t.sciName : '', code: t ? t.speciesCode : '' };
      return [n, map[n].sci, map[n].code];
    });
    withLock_(function () {
      sh.getRange(sh.getLastRow() + 1, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
    });
  }
  var out = {};
  Object.keys(map).forEach(function (n) { if (map[n].sci) out[n] = map[n]; });
  return out;
}

function nearby_(p) {
  var lat = Number(p.lat), lng = Number(p.lng);
  if (!isFinite(lat) || !isFinite(lng)) throw new Error('Need lat/lng');
  var dist = Math.min(Math.max(Number(p.dist) || 15, 1), 50);
  var back = Math.min(Math.max(Number(p.back) || 7, 1), 30);
  var key = ['nearby', lat.toFixed(2), lng.toFixed(2), dist, back].join(':');
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var q = '?lat=' + lat + '&lng=' + lng + '&dist=' + dist + '&back=' + back;
  var recent = fetchJson_(EBIRD + '/data/obs/geo/recent' + q + '&maxResults=300', true);
  var notable = fetchJson_(EBIRD + '/data/obs/geo/recent/notable' + q + '&detail=simple&maxResults=100', true);
  var slim = function (o) {
    return { code: o.speciesCode, name: o.comName, sci: o.sciName, loc: o.locName, date: o.obsDt, count: o.howMany || null, lat: o.lat, lng: o.lng, valid: o.obsValid };
  };
  var out = { recent: recent.map(slim), notable: notable.map(slim), fetchedAt: new Date().toISOString() };
  try { cache.put(key, JSON.stringify(out), 1800); } catch (e) { /* too big to cache; fine */ }
  return out;
}

/* ---------------- xeno-canto ---------------- */

function calls_(name, sci) {
  if (!name) throw new Error('Need a bird name');
  var sh = sheet_('CallsCache');
  var idx = findRow_(sh, name);
  if (idx) {
    var row = sh.getRange(idx, 1, 1, 3).getDisplayValues()[0];
    var age = (Date.now() - new Date(row[2]).getTime()) / 86400000;
    if (age < CALLS_MAX_AGE_DAYS) return JSON.parse(row[1]);
  }
  var base = sci ? 'sp:"' + sci + '"' : 'en:"' + name + '"';
  var queries = [base + ' cnt:"United States" q:A', base + ' q:A', base + ' q:B', base];
  var recs = [];
  var seen = {};
  for (var i = 0; i < queries.length && recs.length < 12; i++) {
    var res = xcQuery_(queries[i]);
    (res.recordings || []).forEach(function (r) {
      if (!seen[r.id]) { seen[r.id] = true; recs.push(r); }
    });
  }
  var pick = function (re, n) {
    return recs.filter(function (r) { return re.test(String(r.type || '')); }).slice(0, n);
  };
  var songs = pick(/song/i, 3);
  var callsOnly = pick(/call/i, 6).filter(function (r) { return songs.indexOf(r) < 0; }).slice(0, 3);
  var chosen = songs.concat(callsOnly);
  if (chosen.length < 2) chosen = recs.slice(0, 4);
  var out = chosen.map(function (r) {
    return {
      id: r.id, type: r.type, file: r.file, recordist: r.rec, license: r.lic,
      loc: r.loc, cnt: r.cnt, length: r.length, q: r.q, url: 'https://xeno-canto.org/' + r.id
    };
  });
  withLock_(function () {
    var row = [name, JSON.stringify(out), new Date().toISOString()];
    var j = findRow_(sh, name);
    if (j) sh.getRange(j, 1, 1, 3).setValues([row]);
    else sh.getRange(sh.getLastRow() + 1, 1, 1, 3).setNumberFormat('@').setValues([row]);
  });
  return out;
}

function xcQuery_(query) {
  var key = prop_('XC_KEY');
  if (!key) throw new Error('xeno-canto key not set');
  var url = XC + '?query=' + encodeURIComponent(query) + '&per_page=50&key=' + encodeURIComponent(key);
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('xeno-canto HTTP ' + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

/* ---------------- Helpers ---------------- */

function fetchJson_(url, ebird) {
  var opts = { muteHttpExceptions: true, headers: {} };
  if (ebird) {
    var key = prop_('EBIRD_KEY');
    if (!key) throw new Error('eBird key not set');
    opts.headers['X-eBirdApiToken'] = key;
  }
  var res = UrlFetchApp.fetch(url, opts);
  if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode() + ' from ' + url.split('?')[0]);
  return JSON.parse(res.getContentText());
}

var headersChecked_ = {};
function sheet_(name) {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!sh) throw new Error('Missing tab "' + name + '" — run Birddex > 1. Set up');
  if (!headersChecked_[name]) { ensureHeaders_(sh, name); headersChecked_[name] = true; }
  return sh;
}

/** "Report a problem" from the app: one row per report in the Diagnostics tab (created on first use), newest at the bottom. */
function report_(p) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('Diagnostics');
  if (!sh) {
    sh = ss.insertSheet('Diagnostics');
    sh.getRange(1, 1, 1, CACHE_TABLES.Diagnostics.length).setValues([CACHE_TABLES.Diagnostics]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  var cut = function (v, n) { v = v == null ? '' : (typeof v === 'string' ? v : JSON.stringify(v)); return v.length > n ? v.slice(0, n - 1) + '…' : v; };
  var row = [new Date().toISOString(), cut(p.version, 20), cut(p.browser, 200), cut(p.note, 2000), cut(p.summary, 2000), cut(p.details, 45000)];
  sh.getRange(sh.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
  return { saved: true };
}

/** New columns are added to the end of a table; write any missing header names so older sheets keep working. */
function ensureHeaders_(sh, name) {
  var want = TABLES[name] || CACHE_TABLES[name];
  if (!want) return;
  var have = sh.getLastColumn() ? sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getDisplayValues()[0] : [];
  if (have.length >= want.length && want.every(function (h, i) { return have[i] === h; })) return;
  sh.getRange(1, 1, 1, want.length).setValues([want]).setFontWeight('bold');
  if (sh.getMaxColumns() >= want.length) sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), want.length).setNumberFormat('@');
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function merge_(a, b) {
  var o = {};
  Object.keys(a).forEach(function (k) { o[k] = a[k]; });
  Object.keys(b).forEach(function (k) { o[k] = b[k]; });
  return o;
}
