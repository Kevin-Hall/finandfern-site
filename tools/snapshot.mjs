#!/usr/bin/env node
// Fin & Fern weekly show: take a snapshot of a finished week from the game's public leaderboard and write it into this site.
//
//   CK_API_TOKEN=... node tools/snapshot.mjs            last week
//   CK_API_TOKEN=... node tools/snapshot.mjs --week 2970   a given week
//   node tools/snapshot.mjs --fixture file.json           from a saved CloudKit answer: writes a sample week into shows/sample,
//                                                        which the pages only show with ?sample in the address
//
// It reads ContestEntry and ContestVote from the public CloudKit database (the same records the app reads), leaves out hidden
// entries, runs names through the game's word filter, and writes:
//   shows/data/w<week>.json   the top ten, People's Choice and the count
//   shows/img/w<week>-*.jpg   the tank pictures it needs
//   shows/data/index.json     the list of weeks the site has
// Keeper names: SHOW_NAMES=keeper (default) writes "Keeper 1234", the same stand-in the game uses. SHOW_NAMES=display writes the
// name the keeper shows in the game. Real names never reach this repository unless that is set.
// Needs Node 18 or newer. No packages.
import fs from 'node:fs/promises'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); let OUT = path.join(ROOT, 'shows'), REL = 'shows';
const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const TOKEN = process.env.CK_API_TOKEN || '', ENV = process.env.CK_ENV || 'production', CONTAINER = 'iCloud.com.kevzh.finandfern', NAMES = process.env.SHOW_NAMES === 'display' ? 'display' : 'keeper';
const weekNo = (t = Date.now()) => Math.floor((t / 864e5 + 3) / 7), day = n => new Date(n * 864e5).toISOString().slice(0, 10);
export const THEMES = [['iwagumi', 'Iwagumi'], ['jungle', 'Nature Jungle'], ['minimal', 'Less is More'], ['shrimp', 'Shrimp Paradise'], ['carpet', 'Perfect Lawn'], ['school', 'Little School'], ['island', 'Island'], ['red', 'Touch of Red']];
const BAD = /(fuck|shit|bitch|cunt|dick|cock|pussy|nigg|fag|slut|whore|rape|nazi|hitler|porn|sex|penis|vagina|anal|cum\b|kill|suicide|retard)/i;
const clean = (s, fb) => { s = String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24); return !s || BAD.test(s.replace(/[^a-z]/gi, '')) || BAD.test(s) ? fb : s; };
const keeper = p => { let h = 0; for (const ch of String(p || 'x')) h = (h * 31 + ch.charCodeAt(0)) | 0; return `Keeper ${1000 + Math.abs(h) % 9000}`; };
async function query(type, week){ const out = []; let marker;
  do { const body = {query: {recordType: type, filterBy: [{fieldName: 'week', comparator: 'EQUALS', fieldValue: {value: week, type: 'INT64'}}, {fieldName: 'league', comparator: 'EQUALS', fieldValue: {value: 'local', type: 'STRING'}}]}, resultsLimit: 200};
    if (type === 'ContestEntry') body.query.sortBy = [{fieldName: 'score', ascending: false}]; if (marker) body.continuationMarker = marker;
    const r = await fetch(`https://api.apple-cloudkit.com/database/1/${CONTAINER}/${ENV}/public/records/query?ckAPIToken=${encodeURIComponent(TOKEN)}`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
    const j = await r.json().catch(() => ({})); if (!r.ok || j.serverErrorCode) throw new Error(`CloudKit ${type}: ${r.status} ${j.serverErrorCode || ''} ${j.reason || ''}`);
    out.push(...(j.records || [])); marker = j.continuationMarker; } while (marker && out.length < 5000);
  return out; }
const val = (r, k, d) => r.fields && r.fields[k] && r.fields[k].value != null ? r.fields[k].value : d;
async function main(){ const fixture = arg('fixture'), dry = !!arg('dry'); let week = +arg('week') || weekNo() - 1, entries, votes, sample = false;
  if (fixture){ const F = JSON.parse(await fs.readFile(fixture, 'utf8')); week = +arg('week') || F.week; entries = F.entries.records; votes = F.votes.records; sample = true; OUT = path.join(ROOT, 'shows', 'sample'); REL = 'shows/sample'; }
  else { if (!TOKEN) throw new Error('Set CK_API_TOKEN (a CloudKit API token for the public database). See shows/README.md'); if (week >= weekNo()) throw new Error(`Week ${week} is not over yet`); entries = await query('ContestEntry', week); votes = await query('ContestVote', week); }
  const live = entries.filter(r => +val(r, 'hidden', 0) !== 1).map(r => ({rec: r.recordName, player: String(val(r, 'player', '')), name: String(val(r, 'name', '')), tank: clean(val(r, 'tankName', ''), 'Tank'), score: +val(r, 'score', 0), tier: +val(r, 'tier', 0), level: +val(r, 'level', 0), fish: +val(r, 'fish', 0), photo: (val(r, 'photo', {}) || {}).downloadURL || ''}))
    .sort((a, b) => b.score - a.score);
  const by = new Map(live.map(e => [e.rec, e])), seen = new Set(), hearts = {};
  for (const v of votes){ const rec = String(val(v, 'entry', '')), voter = String(val(v, 'voter', '')), e = by.get(rec); if (!e || !voter || voter === e.player || seen.has(voter + '|' + rec)) continue; seen.add(voter + '|' + rec); hearts[rec] = (hearts[rec] || 0) + 1; }
  const who = e => NAMES === 'display' ? (clean(e.name, '') || keeper(e.player)) : keeper(e.player);
  const top = live.slice(0, 10), people = live.filter(e => (hearts[e.rec] || 0) >= 2).sort((a, b) => hearts[b.rec] - hearts[a.rec] || b.score - a.score).slice(0, 3);
  const imgOf = {}; if (!dry) await fs.mkdir(path.join(OUT, 'img'), {recursive: true}), await fs.mkdir(path.join(OUT, 'data'), {recursive: true});
  for (const e of new Set([...top, ...people])){ if (!e.photo) continue; const name = `w${week}-${crypto.createHash('sha1').update(e.rec).digest('hex').slice(0, 8)}.jpg`;
    try { const r = await fetch(e.photo.replace('${f}', 'tank.jpg')); if (!r.ok) throw new Error(String(r.status)); const buf = Buffer.from(await r.arrayBuffer()); if (buf.length < 500 || buf.length > 2e6) throw new Error('size ' + buf.length); if (!dry) await fs.writeFile(path.join(OUT, 'img', name), buf); imgOf[e.rec] = REL + '/img/' + name; }
    catch (err){ console.warn('picture skipped for', e.rec, String(err.message || err)); } }
  const row = (e, place) => ({place, keeper: who(e), tank: e.tank, score: e.score, tier: e.tier, level: e.level, fish: e.fish, hearts: hearts[e.rec] || 0, img: imgOf[e.rec] || ''});
  const th = THEMES[((week % THEMES.length) + THEMES.length) % THEMES.length];
  const snap = {v: 1, week, theme: th[0], themeName: th[1], from: day(week * 7 - 3), to: day(week * 7 + 3), entries: live.length, names: NAMES, top: top.map((e, i) => row(e, i + 1)),
    people: people.map(e => row(e, 1 + people.filter(x => hearts[x.rec] > hearts[e.rec]).length)), made: new Date().toISOString()}; if (sample) snap.sample = true;
  console.log(`week ${week} (${th[1]}, ${snap.from} to ${snap.to}): ${live.length} tanks, ${votes.length} hearts, top ${snap.top.length}, people's choice ${snap.people.length}${sample ? ' [sample]' : ''}`);
  for (const r of snap.top.slice(0, 3)) console.log(`  ${r.place}. ${r.keeper} · ${r.tank} · ${r.score}`);
  if (dry) return; if (!live.length){ console.log('nothing entered, nothing written'); return; }
  await fs.writeFile(path.join(OUT, 'data', `w${week}.json`), JSON.stringify(snap, null, 1) + '\n');
  const files = (await fs.readdir(path.join(OUT, 'data'))).filter(f => /^w\d+\.json$/.test(f)), weeks = files.map(f => +f.slice(1, -5)).sort((a, b) => b - a);
  await fs.writeFile(path.join(OUT, 'data', 'index.json'), JSON.stringify({v: 1, latest: weeks[0], weeks, sample: sample || undefined}) + '\n'); console.log('wrote', `${REL}/data/w${week}.json`, 'weeks:', weeks.join(', ')); }
main().catch(e => { console.error(String(e.message || e)); process.exit(1); });
