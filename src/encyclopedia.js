// Lazily loaded encyclopedia data (items, monsters, sets) and the Almanax calendar.
import { useEffect, useState } from 'react';
import { pick } from './store.js';

const base = () => `${import.meta.env.BASE_URL}data/`;
const getJson = async (path) => {
  const res = await fetch(`${base()}${path}?v=${__DATA_VERSION__}`);
  if (!res.ok) throw new Error(`Cannot load ${path} (${res.status})`);
  return res.json();
};

function lazy(loader) {
  let promise = null;
  let value = null;
  let error = null;
  const load = () =>
    (promise ??= loader().then(
      (v) => (value = v),
      (e) => {
        error = e;
        promise = null; // allow a retry on next mount
        throw e;
      },
    ));
  function useLazy() {
    const [state, setState] = useState(() => ({ value, error: null }));
    useEffect(() => {
      if (value) return;
      load().then(
        (v) => setState({ value: v, error: null }),
        (e) => setState({ value: null, error: e }),
      );
    }, []);
    return state.value ? { data: state.value } : { data: null, error: state.error ?? error };
  }
  useLazy.load = load;
  return useLazy;
}

/**
 * DofusDB stores maluses as negative values of an effect that is itself a "minus" effect
 * (e.g. "-#1 Vitality" with -20). Keep the magnitude only, so the sign comes from the effect once.
 */
function normalizeEffects(list, meta) {
  for (const e of list ?? []) {
    if (meta.effects[e[0]]?.sign < 0) {
      e[1] = Math.abs(e[1]);
      if (e[2]) e[2] = Math.abs(e[2]);
    }
  }
}

/** Splits a criterion on its top-level "|" (alternatives). */
function topLevelOr(crit) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of crit) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === '|' && depth === 0) (out.push(cur), (cur = ''));
    else cur += ch;
  }
  out.push(cur);
  return out;
}
/**
 * Items players can't get: GM-only (every alternative of the criterion needs admin rights, PX),
 * made for one named player (PN~name), or marked as GM / test items in their name.
 */
export function isGmItem(i) {
  const crit = i.crit ?? '';
  if (crit && topLevelOr(crit).every((alt) => /PX[=<>!]/.test(alt))) return true;
  if (/PN~/.test(crit)) return true;
  return /\((GM|MJ)\)|\bGMs? Only\b|^\[!\]/i.test(i.n.en) || /\(MJ\)/.test(i.n.fr ?? '');
}

function buildEncyclopedia([items, monsters, sets, meta]) {
  for (const i of items) normalizeEffects(i.eff, meta);
  for (const s of sets) s.b.forEach((list) => normalizeEffects(list, meta));
  const item = new Map(items.map((i) => [i.id, i]));
  const monster = new Map(monsters.map((m) => [m.id, m]));
  const set = new Map(sets.map((s) => [s.id, s]));

  const dropsByItem = new Map(); // itemId -> [[monsterId, pctGrade1, pctGrade5]]
  for (const m of monsters)
    for (const [itemId, p1, p5] of m.d ?? []) {
      if (!dropsByItem.has(itemId)) dropsByItem.set(itemId, []);
      dropsByItem.get(itemId).push([m.id, p1, p5]);
    }
  for (const list of dropsByItem.values()) list.sort((a, b) => b[2] - a[2]);

  const usedIn = new Map(); // ingredientId -> result item ids
  for (const i of items)
    for (const [ing] of i.r?.i ?? []) {
      if (!usedIn.has(ing)) usedIn.set(ing, []);
      usedIn.get(ing).push(i.id);
    }

  // Per item: characteristic -> value at max roll (sign applied), for stat filters and sorting.
  const itemStats = new Map();
  const statChars = new Set();
  for (const i of items) {
    const m = new Map();
    for (const [effectId, from, to] of i.eff ?? []) {
      const e = meta.effects[effectId];
      if (!e?.c) continue;
      const v = to && to !== from ? Math.max(from, to) : from;
      m.set(e.c, (m.get(e.c) ?? 0) + e.sign * v);
      statChars.add(e.c);
    }
    if (m.size) itemStats.set(i.id, m);
  }
  const chars = meta.characteristics ?? {};
  const statList = [...statChars]
    .filter((c) => chars[c])
    .sort((a, b) => (chars[a].cat ?? 9) - (chars[b].cat ?? 9) || (chars[a].o ?? 0) - (chars[b].o ?? 0));

  const setLevel = new Map(sets.map((s) => [s.id, Math.max(0, ...s.items.map((id) => item.get(id)?.lvl ?? 0))]));
  const craftable = items.filter((i) => i.r?.i?.length);

  const gmItems = new Set(items.filter(isGmItem).map((i) => i.id));
  return { items, monsters, sets, meta, item, monster, set, dropsByItem, usedIn, setLevel, craftable, itemStats, statList, gmItems };
}

export const useEncyclopedia = lazy(() =>
  Promise.all(['enc/items.json', 'enc/monsters.json', 'enc/sets.json', 'enc/meta.json'].map(getJson)).then(
    buildEncyclopedia,
  ),
);

export const useAlmanax = lazy(() => getJson('almanax.json'));

export const itemIcon = (icon) => `https://api.dofusdb.fr/img/items/${icon}.png`;
export const monsterImg = (gfx) => `https://api.dofusdb.fr/img/monsters/${gfx}.png`;

/**
 * Renders an effect template such as "#1{{~1~2 to }}#2 Vitality{{~ps}}" for values from/to.
 * A "to" of 0 (or equal to "from") means a single value.
 */
export function formatEffect(meta, lang, [id, from, to]) {
  const tpl = pick(meta.effects[id], lang);
  if (!tpl) return null;
  const range = to != null && to !== 0 && to !== from;
  const plural = Math.abs(range ? to : from) > 1;
  return tpl
    .replace(/\{\{~1~2([^}]*)\}\}/g, (_, sep) => (range ? sep : ''))
    .replace(/\{\{~ps\}\}/g, plural ? 's' : '')
    .replace(/\{\{[^}]*\}\}/g, '')
    .replace('#1', String(from))
    .replace('#2', range ? String(to) : '')
    .replace(/#\d/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Today's date as YYYY-MM-DD in the game's time zone (Europe/Paris). */
export function gameToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}
