#!/usr/bin/env node
// Downloads Dofus 3 quest / dungeon / achievement data from DofusDB
// and writes compact JSON files to public/data.
//
// Usage: node scripts/fetch-data.mjs
// Env:   DELAY_MS (default 700) – pause between requests

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://api.dofusdb.fr';
const PAGE = 50; // DofusDB caps $limit at 50
const DELAY_MS = Number(process.env.DELAY_MS ?? 700);
const LANGS = ['en', 'fr'];
const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let requestCount = 0;

async function getJson(path, params = []) {
  const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const url = `${API}/${path}${qs ? `?${qs}` : ''}`;
  for (let attempt = 1; ; attempt++) {
    await sleep(DELAY_MS);
    requestCount++;
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'dofus-quests-static-site (weekly data refresh)' },
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} (not retried): ${url}`);
      return await res.json();
    } catch (err) {
      if (attempt >= 5 || String(err.message).includes('not retried')) throw err;
      const wait = 2000 * 2 ** (attempt - 1);
      console.warn(`  ! ${err.message} – retry ${attempt} in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}

async function fetchAll(path, extra = [], label = path) {
  const out = [];
  let total = Infinity;
  for (let skip = 0; skip < total; skip += PAGE) {
    const page = await getJson(path, [...extra, ['$limit', PAGE], ['$skip', skip]]);
    total = page.total;
    out.push(...page.data);
    process.stdout.write(`\r  ${label}: ${out.length}/${total}   `);
    if (page.data.length === 0) break;
  }
  process.stdout.write('\n');
  return out;
}

async function fetchByIds(path, ids, extra = [], label = path) {
  const unique = [...new Set(ids)].filter((x) => x != null);
  const out = [];
  for (let i = 0; i < unique.length; i += PAGE) {
    const chunk = unique.slice(i, i + PAGE);
    const page = await getJson(path, [...extra, ['$limit', PAGE], ...chunk.map((id) => ['id[$in][]', id])]);
    out.push(...page.data);
    process.stdout.write(`\r  ${label}: ${out.length}/${unique.length}   `);
  }
  process.stdout.write('\n');
  return out;
}

const select = (...fields) => fields.map((f) => ['$select[]', f]);
const tr = (obj) => {
  const o = {};
  for (const l of LANGS) if (obj?.[l]) o[l] = obj[l];
  return o;
};
const uniq = (arr) => [...new Set(arr)];

async function main() {
  console.log(`Fetching from ${API} (delay ${DELAY_MS} ms)…`);

  const version = await fetch('https://api.dofusdu.de/dofus3/v1/meta/version')
    .then((r) => r.json())
    .then((j) => j.version)
    .catch(() => null);

  // --- Quests (steps/objectives come embedded; used only to find dungeon requirements)
  const rawQuests = await fetchAll('quests', [], 'quests');
  const questCats = await fetchAll('quest-categories', select('id', 'name', 'order'), 'quest categories');

  const questIds = new Set(rawQuests.map((q) => q.id));
  const quests = rawQuests.map((q) => {
    const objectives = (q.steps ?? []).flatMap((s) => s?.objectives ?? []).filter(Boolean);
    const dungeons = uniq(objectives.flatMap((o) => o?.need?.generated?.dungeons ?? []));
    const sp = (q.startPosition ?? []).find((p) => p.npcId || p.mapId) ?? null;
    return {
      id: q.id,
      n: tr(q.name),
      lvl: q.levelMin ?? 0,
      cat: q.categoryId,
      req: uniq(q.need?.quests ?? []).filter((id) => id !== q.id && questIds.has(id)),
      crit: q.startCriterion || undefined,
      dng: dungeons.length ? dungeons : undefined,
      start: sp ? { npc: sp.npcId || undefined, map: sp.mapId || undefined } : undefined,
      ev: q.isEvent || undefined,
      rep: q.repeatType > 0 || undefined,
      party: q.isPartyQuest || undefined,
    };
  });

  // --- Dungeons + bosses
  const rawDungeons = await fetchAll('dungeons', [], 'dungeons');
  const bosses = await fetchByIds(
    'monsters',
    rawDungeons.flatMap((d) => d.bosses ?? []),
    select('id', 'name', 'grades'),
    'bosses',
  );
  const bossById = new Map(bosses.map((m) => [m.id, m]));

  const questsByDungeon = new Map();
  for (const q of quests) for (const d of q.dng ?? []) {
    if (!questsByDungeon.has(d)) questsByDungeon.set(d, []);
    questsByDungeon.get(d).push(q.id);
  }

  const dungeons = rawDungeons.map((d) => ({
    id: d.id,
    n: tr(d.name),
    lvl: d.optimalPlayerLevel ?? d.minLevel ?? 0,
    minLvl: d.minLevel ?? 0,
    sub: d.subarea,
    bosses: (d.bosses ?? []).map((id) => {
      const m = bossById.get(id);
      return { id, n: tr(m?.name), lvl: m?.grades?.[0]?.level };
    }),
    ach: d.achievements ?? [],
    quests: questsByDungeon.get(d.id) ?? [],
  }));

  // --- Achievements: keep those linked to quests or dungeons (plus meta-achievements built on them)
  const rawAchs = await fetchAll(
    'achievements',
    select('id', 'categoryId', 'iconId', 'points', 'level', 'name', 'description', 'need'),
    'achievements',
  );
  const achCats = await fetchAll('achievement-categories', select('id', 'parentId', 'name'), 'achievement categories');

  const dungeonAch = new Map();
  for (const d of dungeons) for (const a of d.ach) {
    if (!dungeonAch.has(a)) dungeonAch.set(a, []);
    dungeonAch.get(a).push(d.id);
  }
  const keep = new Set(
    rawAchs.filter((a) => (a.need?.quests ?? []).some((id) => questIds.has(id)) || dungeonAch.has(a.id)).map((a) => a.id),
  );
  for (let changed = true; changed; ) {
    changed = false;
    for (const a of rawAchs)
      if (!keep.has(a.id) && (a.need?.achievements ?? []).some((id) => keep.has(id))) {
        keep.add(a.id);
        changed = true;
      }
  }
  const achievements = rawAchs
    .filter((a) => keep.has(a.id))
    .map((a) => ({
      id: a.id,
      n: tr(a.name),
      d: tr(a.description),
      pts: a.points,
      lvl: a.level,
      cat: a.categoryId,
      icon: a.iconId,
      quests: (a.need?.quests ?? []).filter((id) => questIds.has(id)),
      achs: (a.need?.achievements ?? []).filter((id) => keep.has(id)),
      dng: dungeonAch.get(a.id),
    }));

  // --- Quest start positions: NPC names, map coordinates, sub-area names
  const npcs = await fetchByIds('npcs', quests.map((q) => q.start?.npc), select('id', 'name'), 'npcs');
  const maps = await fetchByIds(
    'map-positions',
    quests.map((q) => q.start?.map),
    select('id', 'posX', 'posY', 'subAreaId'),
    'maps',
  );
  const mapById = new Map(maps.map((m) => [m.id, m]));
  for (const q of quests) {
    const m = q.start?.map && mapById.get(q.start.map);
    if (m) Object.assign(q.start, { x: m.posX, y: m.posY, sub: m.subAreaId });
    if (q.start) delete q.start.map;
  }
  const subareas = await fetchAll('subareas', select('id', 'name'), 'subareas');

  const lookup = (rows) => Object.fromEntries(rows.map((r) => [r.id, tr(r.name)]));

  await mkdir(OUT_DIR, { recursive: true });
  const files = {
    'quests.json': quests,
    'dungeons.json': dungeons,
    'achievements.json': achievements,
    'npcs.json': lookup(npcs),
    'subareas.json': lookup(subareas),
    'categories.json': {
      quest: Object.fromEntries(questCats.map((c) => [c.id, tr(c.name)])),
      achievement: Object.fromEntries(achCats.map((c) => [c.id, { ...tr(c.name), parent: c.parentId }])),
    },
    'meta.json': {
      source: API,
      gameVersion: version,
      fetchedAt: new Date().toISOString(),
      counts: { quests: quests.length, dungeons: dungeons.length, achievements: achievements.length },
    },
  };
  for (const [name, data] of Object.entries(files)) {
    await writeFile(join(OUT_DIR, name), JSON.stringify(data));
    console.log(`  wrote ${name}`);
  }
  console.log(`Done: ${requestCount} requests.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
