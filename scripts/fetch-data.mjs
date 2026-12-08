#!/usr/bin/env node
// Downloads Dofus 3 quest / dungeon / achievement data from DofusDB
// and writes compact JSON files to public/data.
//
// Usage: node scripts/fetch-data.mjs
// Env:   DELAY_MS (default 700) – pause between requests

import { API, DELAY_MS, fetchAll, fetchByIds, select, stats, tr, uniq, writeJson } from './lib.mjs';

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
  const dungeonMonsters = await fetchByIds(
    'monsters',
    rawDungeons.flatMap((d) => [...(d.bosses ?? []), ...(d.monsters ?? [])]),
    select('id', 'name', 'grades', 'gfxId', 'isBoss', 'isMiniBoss'),
    'dungeon monsters',
  );
  const bossById = new Map(dungeonMonsters.map((m) => [m.id, m]));
  const levels = (m) => {
    const l = (m?.grades ?? []).map((g) => g.level);
    return l.length ? [Math.min(...l), Math.max(...l)] : undefined;
  };
  const keys = await fetchByIds(
    'items',
    rawDungeons.flatMap((d) => (d.requiredObjects ?? []).map((o) => o.id)),
    select('id', 'name', 'iconId'),
    'dungeon keys',
  );
  const keyById = new Map(keys.map((k) => [k.id, k]));
  const entrances = await fetchByIds(
    'map-positions',
    rawDungeons.map((d) => d.entranceMapId),
    select('id', 'posX', 'posY', 'subAreaId'),
    'dungeon entrances',
  );
  const entranceById = new Map(entrances.map((m) => [m.id, m]));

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
      return { id, n: tr(m?.name), lvl: m?.grades?.[0]?.level, gfx: m?.gfxId };
    }),
    ach: d.achievements ?? [],
    quests: questsByDungeon.get(d.id) ?? [],
    monsters: uniq(d.monsters ?? [])
      .filter((id) => !(d.bosses ?? []).includes(id))
      .map((id) => {
        const m = bossById.get(id);
        return { id, n: tr(m?.name), lv: levels(m), gfx: m?.gfxId, mini: m?.isMiniBoss || undefined };
      }),
    keys: (d.requiredObjects ?? []).map((o) => {
      const k = keyById.get(o.id);
      return { id: o.id, n: tr(k?.name), icon: k?.iconId, qty: o.quantity };
    }),
    entrance: (() => {
      const m = entranceById.get(d.entranceMapId);
      return m ? { x: m.posX, y: m.posY, sub: m.subAreaId } : undefined;
    })(),
    rooms: d.mapIds?.length,
  }));

  // --- Achievements (all of them, with the in-game category tree)
  const rawAchs = await fetchAll(
    'achievements',
    select('id', 'categoryId', 'iconId', 'points', 'level', 'order', 'name', 'description', 'need'),
    'achievements',
  );
  const achCats = await fetchAll(
    'achievement-categories',
    select('id', 'parentId', 'name', 'order', 'visibilityCriterion'),
    'achievement categories',
  );

  const dungeonAch = new Map();
  for (const d of dungeons) for (const a of d.ach) {
    if (!dungeonAch.has(a)) dungeonAch.set(a, []);
    dungeonAch.get(a).push(d.id);
  }
  const achIds = new Set(rawAchs.map((a) => a.id));
  const achievements = rawAchs.map((a) => ({
    id: a.id,
    n: tr(a.name),
    d: tr(a.description),
    pts: a.points,
    lvl: a.level,
    cat: a.categoryId,
    ord: a.order ?? 0,
    icon: a.iconId,
    quests: (a.need?.quests ?? []).filter((id) => questIds.has(id)),
    achs: (a.need?.achievements ?? []).filter((id) => id !== a.id && achIds.has(id)),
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

  const files = {
    'quests.json': quests,
    'dungeons.json': dungeons,
    'achievements.json': achievements,
    'npcs.json': lookup(npcs),
    'subareas.json': lookup(subareas),
    'categories.json': {
      quest: Object.fromEntries(questCats.map((c) => [c.id, tr(c.name)])),
      achievement: Object.fromEntries(
        achCats.map((c) => [
          c.id,
          { ...tr(c.name), parent: c.parentId, order: c.order ?? 0, ...(c.visibilityCriterion ? { hidden: true } : {}) },
        ]),
      ),
    },
    'meta.json': {
      source: API,
      gameVersion: version,
      fetchedAt: new Date().toISOString(),
      counts: { quests: quests.length, dungeons: dungeons.length, achievements: achievements.length },
    },
  };
  for (const [name, data] of Object.entries(files)) await writeJson(name, data);
  console.log(`Done: ${stats.requests} requests.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
