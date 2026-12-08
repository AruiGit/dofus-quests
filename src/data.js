import { createContext, useContext } from 'react';

const FILES = ['quests', 'dungeons', 'achievements', 'npcs', 'subareas', 'categories', 'meta'];

/** Loads the raw JSON files (index them per alignment with `dataFor`). */
export async function loadData() {
  const base = `${import.meta.env.BASE_URL}data/`;
  const entries = await Promise.all(
    FILES.map(async (f) => {
      const res = await fetch(`${base}${f}.json?v=${__DATA_VERSION__}`);
      if (!res.ok) throw new Error(`Cannot load ${f}.json (${res.status})`);
      return [f, await res.json()];
    }),
  );
  return Object.fromEntries(entries);
}

// ---------- alignment ----------
export const ALIGNMENTS = {
  neutral: { side: 0, label: 'Neutral' },
  bonta: { side: 1, label: 'Bonta' },
  brakmar: { side: 2, label: 'Brakmar' },
};
const ALIGN_CATEGORY = { 9: 1, 10: 2 }; // quest categories "Bonta Alignment" / "Brakmar Alignment"

/** Parses a DofusDB criterion string ("Qf=1&(Ps=1|Ps=2)") into a tree. */
function parseCriterion(s) {
  let i = 0;
  const expr = () => {
    const parts = [and()];
    while (s[i] === '|') {
      i++;
      parts.push(and());
    }
    return parts.length === 1 ? parts[0] : { or: parts };
  };
  const and = () => {
    const parts = [atom()];
    while (s[i] === '&') {
      i++;
      parts.push(atom());
    }
    return parts.length === 1 ? parts[0] : { and: parts };
  };
  const atom = () => {
    if (s[i] === '(') {
      i++;
      const e = expr();
      if (s[i] === ')') i++;
      return e;
    }
    const start = i;
    while (i < s.length && !'&|()'.includes(s[i])) i++;
    const m = s.slice(start, i).trim().match(/^([A-Za-z]{2})([=!<>~])(.*)$/);
    return m ? { key: m[1], op: m[2], val: m[3] } : { any: true };
  };
  return expr();
}

/**
 * Quest ids a character of the given side (0 neutral, 1 Bonta, 2 Brakmar) can never take.
 * The start criterion is evaluated with only the alignment (Ps) known; other conditions count as
 * satisfiable, and "Qf/Qa/Qc=X" inherits X's availability (so OR-alternatives work).
 */
function unavailableQuests(quests, side) {
  const byId = new Map(quests.map((q) => [q.id, q]));
  const memo = new Map();
  const evalNode = (n) => {
    if (n.or) return n.or.some(evalNode);
    if (n.and) return n.and.every(evalNode);
    if (n.key === 'Ps') {
      if (n.op === '=') return side === Number(n.val);
      if (n.op === '!') return side !== Number(n.val);
    }
    if (/^Q[fac]$/.test(n.key) && n.op === '=') return available(Number(n.val));
    return true;
  };
  const available = (id) => {
    const q = byId.get(id);
    if (!q) return true;
    if (memo.has(id)) return memo.get(id);
    memo.set(id, true); // cycle guard
    const catSide = ALIGN_CATEGORY[q.cat];
    const ok = (catSide == null || catSide === side) && (!q.crit || evalNode(parseCriterion(q.crit)));
    memo.set(id, ok);
    return ok;
  };
  return new Set(quests.filter((q) => !available(q.id)).map((q) => q.id));
}

/**
 * Builds the indexed data seen by a character. With an alignment set, quests the character can't
 * take are removed everywhere (chains, dungeons, achievements, search).
 */
export function dataFor(raw, alignment) {
  const side = ALIGNMENTS[alignment]?.side;
  if (side == null) return { ...buildIndex(raw), allQuest: new Map(raw.quests.map((q) => [q.id, q])), hiddenCount: 0 };
  const hidden = unavailableQuests(raw.quests, side);
  const keep = (id) => !hidden.has(id);
  const quests = raw.quests.filter((q) => keep(q.id)).map((q) => ({ ...q, req: q.req.filter(keep) }));
  // Achievements whose quests are all unavailable disappear; others lose the unavailable alternatives.
  let achievements = raw.achievements
    .filter((a) => !a.quests.length || a.quests.some(keep))
    .map((a) => ({ ...a, quests: a.quests.filter(keep) }));
  const achIds = new Set(achievements.map((a) => a.id));
  achievements = achievements.map((a) => ({ ...a, achs: a.achs.filter((x) => achIds.has(x)) }));
  const dungeons = raw.dungeons.map((d) => ({ ...d, quests: d.quests.filter(keep), ach: d.ach.filter((x) => achIds.has(x)) }));
  return {
    ...buildIndex({ ...raw, quests, achievements, dungeons }),
    allQuest: new Map(raw.quests.map((q) => [q.id, q])),
    hiddenCount: hidden.size,
  };
}

function buildIndex(raw) {
  const quest = new Map(raw.quests.map((q) => [q.id, q]));
  const dungeon = new Map(raw.dungeons.map((d) => [d.id, d]));
  const achievement = new Map(raw.achievements.map((a) => [a.id, a]));

  const unlocks = new Map(); // questId -> quests that require it
  for (const q of raw.quests)
    for (const r of q.req) {
      if (!unlocks.has(r)) unlocks.set(r, []);
      unlocks.get(r).push(q.id);
    }

  const achByQuest = new Map(); // questId -> achievements requiring it
  for (const a of raw.achievements)
    for (const q of a.quests) {
      if (!achByQuest.has(q)) achByQuest.set(q, []);
      achByQuest.get(q).push(a.id);
    }

  // In-game achievement category tree
  const cats = raw.categories.achievement;
  const byOrder = (a, b) => (cats[a].order ?? 0) - (cats[b].order ?? 0) || a - b;
  const catChildren = new Map();
  for (const [id, c] of Object.entries(cats))
    if (c.parent) {
      if (!catChildren.has(c.parent)) catChildren.set(c.parent, []);
      catChildren.get(c.parent).push(Number(id));
    }
  for (const list of catChildren.values()) list.sort(byOrder);
  const achByCat = new Map();
  for (const a of raw.achievements) {
    if (!achByCat.has(a.cat)) achByCat.set(a.cat, []);
    achByCat.get(a.cat).push(a.id);
  }
  for (const list of achByCat.values())
    list.sort((x, y) => achievement.get(x).ord - achievement.get(y).ord || x - y);
  const catTops = Object.entries(cats)
    .filter(([, c]) => !c.parent)
    .map(([id]) => Number(id))
    .sort(byOrder);

  const dungeons = [...raw.dungeons].sort((a, b) => a.lvl - b.lvl || a.id - b.id);
  return {
    ...raw,
    dungeons,
    quest,
    dungeon,
    achievement,
    unlocks,
    achByQuest,
    catChildren,
    achByCat,
    catTops,
    ancestorCache: new Map(),
  };
}

export const DataContext = createContext(null);
export const useData = () => useContext(DataContext);

/** All quests needed to reach the given targets (targets included). */
export function chainOf(data, targets) {
  const key = [...targets].sort((a, b) => a - b).join(',');
  const cached = data.ancestorCache.get(key);
  if (cached) return cached;
  const seen = new Set();
  const stack = [...targets];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id) || !data.quest.has(id)) continue;
    seen.add(id);
    stack.push(...data.quest.get(id).req);
  }
  data.ancestorCache.set(key, seen);
  return seen;
}

/** Orders a chain into tiers: tier = longest prerequisite path from a chain root. */
export function tiersOf(data, chain) {
  const depth = new Map();
  const visiting = new Set();
  const calc = (id) => {
    if (depth.has(id)) return depth.get(id);
    if (visiting.has(id)) return 0; // cycle guard
    visiting.add(id);
    let d = 0;
    for (const r of data.quest.get(id).req) if (chain.has(r)) d = Math.max(d, calc(r) + 1);
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  const tiers = [];
  for (const id of chain) {
    const d = calc(id);
    (tiers[d] ??= []).push(id);
  }
  const byLevel = (a, b) => data.quest.get(a).lvl - data.quest.get(b).lvl || a - b;
  return tiers.filter(Boolean).map((t) => t.sort(byLevel));
}

/** Quests available right now: not done, every known prerequisite done. */
export function nextQuests(data, chain, done) {
  const out = [];
  for (const id of chain) {
    if (done[id]) continue;
    if (data.quest.get(id).req.every((r) => done[r] || !data.quest.has(r))) out.push(id);
  }
  return out.sort((a, b) => data.quest.get(a).lvl - data.quest.get(b).lvl || a - b);
}

/** Achievement completion: manual flag, or derived from its quests / sub-achievements. */
export function achievementState(data, id, progress, seen = new Set()) {
  const a = data.achievement.get(id);
  if (!a) return { done: false, have: 0, total: 0 };
  const manual = !!progress.achs[id];
  const qDone = a.quests.filter((q) => progress.quests[q]).length;
  seen.add(id);
  const subDone = a.achs.filter((s) => !seen.has(s) && achievementState(data, s, progress, seen).done).length;
  const total = a.quests.length + a.achs.length;
  const have = qDone + subDone;
  const derived = total > 0 && have === total;
  return { done: manual || derived, manual, derived, have, total, trackable: total > 0 };
}

const norm = (s) =>
  (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Ranked substring search over items with several searchable strings. */
export function search(items, query, getTexts, limit = 30) {
  const q = norm(query).trim();
  if (!q) return [];
  const scored = [];
  for (const it of items) {
    let best = -1;
    for (const t of getTexts(it)) {
      const n = norm(t);
      const i = n.indexOf(q);
      if (i < 0) continue;
      const score = i === 0 ? 3 : n.includes(` ${q}`) ? 2 : 1;
      if (score > best) best = score;
    }
    if (best >= 0) scored.push([best, it]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, limit).map((s) => s[1]);
}
