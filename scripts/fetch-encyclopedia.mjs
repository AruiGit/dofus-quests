#!/usr/bin/env node
// Downloads the encyclopedia (items, recipes, sets, monsters with drops) from DofusDB and the
// Almanax calendar from dofusdude, and writes compact JSON files:
//   public/data/enc/{items,monsters,sets,meta}.json   – loaded lazily by the site
//   public/data/almanax.json
//
// Usage: node scripts/fetch-encyclopedia.mjs     (~700 requests, ~9 minutes)

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { API, DELAY_MS, fetchAll, getUrl, select, stats, tr, uniq, writeJson } from './lib.mjs';

const round = (x) => Math.round(x * 100) / 100;

/** Effect text template plus, for stat effects (category 0 stats, 1 resistances), the characteristic it changes and its sign. */
export const effectMeta = (e) => [
  e.id,
  {
    ...tr(e.description),
    ...(e.characteristic > 0 && (e.category === 0 || e.category === 1) && /^[+-]$/.test(e.characteristicOperator)
      ? { c: e.characteristic, sign: e.characteristicOperator === '-' ? -1 : 1 }
      : {}),
  },
];

/** Visible characteristics: name, category (2 main, 3 secondary, 4 damage, 5 resistances) and order. */
export const characteristicMeta = (list) =>
  Object.fromEntries(
    list
      .filter((c) => c.visible && c.id > 0 && c.name?.en)
      .map((c) => [c.id, { ...tr(c.name), cat: c.categoryId, o: c.order, k: c.keyword, ...(c.asset ? { a: c.asset } : {}) }]),
  );

const ICON_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'img', 'characteristics');
/** Downloads the in-game characteristic icons (public/img/characteristics/<asset>.png) that are missing. */
export async function downloadCharacteristicIcons(meta) {
  await mkdir(ICON_DIR, { recursive: true });
  let added = 0;
  for (const c of Object.values(meta)) {
    if (!c.a) continue;
    // Resistance icons aren't published: use the element's icon (tx_strengthRes -> tx_strength).
    if (c.a.endsWith('Res')) c.a = c.a.slice(0, -3);
    const file = join(ICON_DIR, `${c.a}.png`);
    if (existsSync(file)) continue;
    await new Promise((r) => setTimeout(r, DELAY_MS));
    const res = await fetch(`https://dofusdb.fr/icons/characteristics/${c.a}.png`);
    if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) {
      delete c.a; // no icon for this one
      continue;
    }
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    added++;
  }
  console.log(`  characteristic icons: ${added} downloaded`);
}

async function fetchAlmanax() {
  const from = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const byLang = {};
  for (const lang of ['en', 'fr']) {
    byLang[lang] = await getUrl(
      `https://api.dofusdu.de/dofus3/v1/${lang}/almanax?range[from]=${from}&range[size]=365`,
    );
    console.log(`  almanax ${lang}: ${byLang[lang].length} days`);
  }
  const fr = new Map(byLang.fr.map((d) => [d.date, d]));
  return byLang.en.map((en) => {
    const f = fr.get(en.date);
    return {
      d: en.date,
      b: { en: en.bonus?.description, fr: f?.bonus?.description },
      bt: { en: en.bonus?.type?.name, fr: f?.bonus?.type?.name },
      item: en.tribute?.item?.ankama_id,
      n: { en: en.tribute?.item?.name, fr: f?.tribute?.item?.name },
      img: en.tribute?.item?.image_urls?.icon,
      q: en.tribute?.quantity,
      k: en.reward_kamas,
    };
  });
}

async function main() {
  console.log(`Fetching encyclopedia from ${API} (delay ${DELAY_MS} ms)…`);

  const almanax = await fetchAlmanax();

  const types = await fetchAll('item-types', select('id', 'name', 'superTypeId', 'isInEncyclopedia'), 'item types');
  const superTypes = await fetchAll('item-super-types', select('id', 'name'), 'item super types');
  const effects = await fetchAll(
    'effects',
    select('id', 'description', 'characteristic', 'characteristicOperator', 'category'),
    'effects',
  );
  const characteristics = await fetchAll(
    'characteristics',
    select('id', 'keyword', 'name', 'categoryId', 'order', 'visible', 'asset'),
    'characteristics',
  );
  const races = await fetchAll('monster-races', select('id', 'name'), 'monster races');
  const jobs = await fetchAll('jobs', select('id', 'name'), 'jobs');
  const recipes = await fetchAll('recipes', select('resultId', 'ingredientIds', 'quantities', 'jobId'), 'recipes');
  const sets = await fetchAll('item-sets', select('id', 'name', 'effects', 'items'), 'item sets');
  const monsters = await fetchAll(
    'monsters',
    select('id', 'name', 'race', 'gfxId', 'grades.level', 'drops', 'subareas', 'isBoss', 'isMiniBoss', 'hideInBestiary'),
    'monsters',
  );
  const items = await fetchAll(
    'items',
    select('id', 'typeId', 'iconId', 'level', 'itemSetId', 'name', 'effects', 'criterions'),
    'items',
  );

  // Keep encyclopedia items plus anything referenced by recipes, drops, sets or the Almanax.
  const typeById = new Map(types.map((t) => [t.id, t]));
  const visibleMonsters = monsters.filter((m) => !m.hideInBestiary && m.name?.en);
  const referenced = new Set([
    ...recipes.flatMap((r) => [r.resultId, ...r.ingredientIds]),
    ...visibleMonsters.flatMap((m) => (m.drops ?? []).map((d) => d.objectId)),
    ...sets.flatMap((s) => (s.items ?? []).map((i) => i.id)),
    ...almanax.map((a) => a.item),
  ]);
  const keptItems = items.filter((i) => i.name?.en && (typeById.get(i.typeId)?.isInEncyclopedia || referenced.has(i.id)));
  const itemIds = new Set(keptItems.map((i) => i.id));

  const recipeByResult = new Map(recipes.map((r) => [r.resultId, r]));
  const effectIds = new Set();
  const effList = (list) =>
    (list ?? [])
      .filter((e) => e && e.effectId)
      .map((e) => {
        effectIds.add(e.effectId);
        return [e.effectId, e.from, e.to];
      });

  const outItems = keptItems.map((i) => {
    const r = recipeByResult.get(i.id);
    const eff = effList(i.effects);
    return {
      id: i.id,
      n: tr(i.name),
      t: i.typeId,
      lvl: i.level,
      icon: i.iconId,
      set: i.itemSetId > 0 ? i.itemSetId : undefined,
      eff: eff.length ? eff : undefined,
      crit: i.criterions || undefined,
      r: r
        ? { j: r.jobId, i: r.ingredientIds.map((id, k) => [id, r.quantities[k]]).filter(([id]) => itemIds.has(id)) }
        : undefined,
    };
  });

  const outMonsters = visibleMonsters.map((m) => {
    const lv = (m.grades ?? []).map((g) => g.level).filter((x) => x != null);
    const drops = (m.drops ?? [])
      .filter((d) => itemIds.has(d.objectId))
      .map((d) => [d.objectId, round(d.percentDropForGrade1), round(d.percentDropForGrade5)]);
    return {
      id: m.id,
      n: tr(m.name),
      race: m.race,
      gfx: m.gfxId,
      lv: lv.length ? [Math.min(...lv), Math.max(...lv)] : undefined,
      d: drops.length ? drops : undefined,
      sub: m.subareas?.length ? m.subareas : undefined,
      boss: m.isBoss || undefined,
      mini: m.isMiniBoss || undefined,
    };
  });

  const outSets = sets
    .filter((s) => s.name?.en)
    .map((s) => ({
      id: s.id,
      n: tr(s.name),
      items: (s.items ?? []).map((i) => i.id).filter((id) => itemIds.has(id)),
      b: (s.effects ?? []).map(effList),
    }));

  const charMeta = characteristicMeta(characteristics);
  await downloadCharacteristicIcons(charMeta);
  const meta = {
    types: Object.fromEntries(types.map((t) => [t.id, { ...tr(t.name), st: t.superTypeId }])),
    superTypes: Object.fromEntries(superTypes.map((t) => [t.id, tr(t.name)])),
    effects: Object.fromEntries(effects.filter((e) => effectIds.has(e.id)).map(effectMeta)),
    characteristics: charMeta,
    races: Object.fromEntries(races.map((r) => [r.id, tr(r.name)])),
    jobs: Object.fromEntries(jobs.map((j) => [j.id, tr(j.name)])),
    fetchedAt: new Date().toISOString(),
  };

  await writeJson('enc/items.json', outItems);
  await writeJson('enc/monsters.json', outMonsters);
  await writeJson('enc/sets.json', outSets);
  await writeJson('enc/meta.json', meta);
  await writeJson('almanax.json', almanax);
  console.log(
    `Done: ${outItems.length} items, ${outMonsters.length} monsters, ${outSets.length} sets, ` +
      `${uniq(almanax.map((a) => a.d)).length} almanax days, ${stats.requests} requests.`,
  );
}

if (process.argv[1]?.endsWith('fetch-encyclopedia.mjs')) main().catch((err) => {
  console.error(err);
  process.exit(1);
});
