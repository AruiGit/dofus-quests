import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { search } from "./data.js";
import { navigate, useLang, useRoute } from "./store.js";
import { Link, useT } from "./components/common.jsx";
import { formatEffect, itemIcon, useEncyclopedia } from "./encyclopedia.js";
import {
  applyStatFilters,
  CharIcon,
  StatBadges,
  StatFilters,
} from "./statFilters.jsx";

// ---------- slots ----------
// [key, label, allowed item super types]
export const SLOTS = [
  ["amulet", "Amulet", [1]],
  ["hat", "Hat", [10]],
  ["cloak", "Cloak", [11]],
  ["belt", "Belt", [4]],
  ["boots", "Boots", [5]],
  ["ring1", "Ring", [3]],
  ["ring2", "Ring", [3]],
  ["weapon", "Weapon", [2]],
  ["shield", "Shield", [7]],
  ["pet", "Pet / Mount", [12]],
  ["dofus1", "Dofus / Trophy", [13]],
  ["dofus2", "Dofus / Trophy", [13]],
  ["dofus3", "Dofus / Trophy", [13]],
  ["dofus4", "Dofus / Trophy", [13]],
  ["dofus5", "Dofus / Trophy", [13]],
  ["dofus6", "Dofus / Trophy", [13]],
];
const SLOT_TYPES = Object.fromEntries(SLOTS.map(([k, , st]) => [k, st]));
const superTypeOf = (enc, item) => enc.meta.types[item.t]?.st;

// ---------- character rules (unified since update 2.30) ----------
// [characteristic id, label]
export const CHAR_STATS = [
  [11, "Vitality"],
  [12, "Wisdom"],
  [10, "Strength"],
  [15, "Intelligence"],
  [13, "Chance"],
  [14, "Agility"],
];
export const MAX_LEVEL = 200;
export const MAX_SCROLL = 100;
const clampLevel = (l) =>
  Math.min(MAX_LEVEL, Math.max(1, Math.round(Number(l) || 1)));
/** Characteristic points earned up to a level: 5 per level gained. */
export const pointsForLevel = (level) => (clampLevel(level) - 1) * 5;
/** Cost of the next point of a characteristic whose base (invested) value is `current`. */
export function nextPointCost(id, current) {
  if (id === 11) return 1; // Vitality 1:1
  if (id === 12) return 3; // Wisdom 3:1
  return current < 100 ? 1 : current < 200 ? 2 : current < 300 ? 3 : 4; // elements: 1/2/3/4 per 100
}
/** Points spent to reach `amount` invested in a characteristic. */
export function statCost(id, amount) {
  let cost = 0;
  for (let i = 0; i < amount; i++) cost += nextPointCost(id, i);
  return cost;
}
export const defaultChar = () => ({ level: MAX_LEVEL, base: {}, scroll: {} });
export const charOf = (build) => build?.char ?? defaultChar();
export const pointsSpent = (ch) =>
  CHAR_STATS.reduce((sum, [id]) => sum + statCost(id, ch.base[id] ?? 0), 0);

// ---------- store (localStorage) ----------
const KEY = "dofus-quests:builds:v1";
const clone = (x) => JSON.parse(JSON.stringify(x ?? {}));
const newBuild = (name, data = {}) => ({
  id: Math.random().toString(36).slice(2, 10),
  name,
  slots: clone(data.slots),
  char: data.char ? clone(data.char) : defaultChar(),
  mods: clone(data.mods),
});
let state = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.builds) && s.builds.length) return s;
  } catch {
    /* ignore */
  }
  const b = newBuild("Build 1");
  return { builds: [b], a: b.id, b: null };
})();
const listeners = new Set();
function set(next) {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}
const useBuilds = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
const updateBuild = (id, fn) =>
  set({ ...state, builds: state.builds.map((b) => (b.id === id ? fn(b) : b)) });

export const builderActions = {
  equip(buildId, slot, itemId) {
    updateBuild(buildId, (b) => {
      const slots = { ...b.slots };
      const mods = { ...(b.mods ?? {}) };
      if (slots[slot] !== itemId) delete mods[slot]; // edited stats belong to the previous item
      if (itemId == null) delete slots[slot];
      else slots[slot] = itemId;
      return { ...b, slots, mods };
    });
  },
  /** Puts an item into build A: the first empty matching slot, else the first matching slot. */
  equipAuto(enc, itemId) {
    const item = enc.item.get(itemId);
    const st = item && superTypeOf(enc, item);
    const build = state.builds.find((b) => b.id === state.a);
    const fitting = SLOTS.filter(([, , types]) => types.includes(st)).map(
      ([k]) => k,
    );
    if (!build || !fitting.length) return null;
    const slot = fitting.find((k) => !build.slots[k]) ?? fitting[0];
    builderActions.equip(build.id, slot, itemId);
    return build.name;
  },
  /** mod = { itemId, eff: {effectIndex: value}, extra: [[effectId, value]] } or null to reset. */
  setMod(buildId, slot, mod) {
    updateBuild(buildId, (b) => {
      const mods = { ...(b.mods ?? {}) };
      if (mod) mods[slot] = mod;
      else delete mods[slot];
      return { ...b, mods };
    });
  },
  setChar(buildId, fn) {
    updateBuild(buildId, (b) => ({ ...b, char: fn(clone(charOf(b))) }));
  },
  select(side, id) {
    set({ ...state, [side]: id || null });
  },
  /** data: optional { slots, char, mods } to copy. */
  create(side, name, data) {
    const b = newBuild(name, data);
    set({ ...state, builds: [...state.builds, b], [side]: b.id });
  },
  rename(id, name) {
    updateBuild(id, (b) => ({ ...b, name }));
  },
  remove(id) {
    let builds = state.builds.filter((b) => b.id !== id);
    if (!builds.length) builds = [newBuild("Build 1")];
    const a = builds.some((b) => b.id === state.a) ? state.a : builds[0].id;
    const b = builds.some((x) => x.id === state.b) ? state.b : null;
    set({ ...state, builds, a, b });
  },
  exportJson() {
    return JSON.stringify(
      {
        app: "dofus-quests-builds",
        exportedAt: new Date().toISOString(),
        builds: state.builds,
      },
      null,
      2,
    );
  },
  /** Adds the builds from an export file (always as new builds). Returns how many were added. */
  importJson(text) {
    const o = JSON.parse(text);
    const list = Array.isArray(o?.builds) ? o.builds : [];
    const clean = list.map(sanitizeBuild).filter(Boolean);
    if (!clean.length) throw new Error("No builds found in this file.");
    const added = clean.map((b) => newBuild(b.name, b));
    set({ ...state, builds: [...state.builds, ...added] });
    return added.length;
  },
};
export const isEquippable = (enc, item) =>
  SLOTS.some(([, , types]) => types.includes(superTypeOf(enc, item)));

/** Validates a build coming from a file or a share link. */
function sanitizeBuild(o) {
  if (
    !o ||
    typeof o.name !== "string" ||
    !o.slots ||
    typeof o.slots !== "object"
  )
    return null;
  const num = (v, max) =>
    Math.min(max, Math.max(0, Math.round(Number(v) || 0)));
  const slots = Object.fromEntries(
    Object.entries(o.slots).filter(
      ([k, v]) => SLOT_TYPES[k] && Number.isInteger(v),
    ),
  );
  const c = o.char && typeof o.char === "object" ? o.char : {};
  const char = {
    level: clampLevel(c.level ?? MAX_LEVEL),
    base: Object.fromEntries(
      CHAR_STATS.map(([id]) => [id, num(c.base?.[id], 10000)]).filter(
        ([, v]) => v,
      ),
    ),
    scroll: Object.fromEntries(
      CHAR_STATS.map(([id]) => [id, num(c.scroll?.[id], MAX_SCROLL)]).filter(
        ([, v]) => v,
      ),
    ),
  };
  const mods = {};
  for (const [slot, m] of Object.entries(
    o.mods && typeof o.mods === "object" ? o.mods : {},
  )) {
    if (!SLOT_TYPES[slot] || !m || m.itemId !== slots[slot]) continue;
    mods[slot] = {
      itemId: m.itemId,
      eff: Object.fromEntries(
        Object.entries(m.eff ?? {}).filter(
          ([k, v]) => /^\d+$/.test(k) && Number.isFinite(v),
        ),
      ),
      extra: (Array.isArray(m.extra) ? m.extra : []).filter(
        (x) =>
          Array.isArray(x) && Number.isInteger(x[0]) && Number.isFinite(x[1]),
      ),
    };
  }
  return { name: o.name.slice(0, 60), slots, char, mods };
}

// ---------- stats ----------
// Items are counted with their max rolls; values can be edited per item.
const ROLL = "max";
export function rollValue(from, to, roll) {
  const hasRange = to != null && to !== 0 && to !== from;
  if (!hasRange) return from;
  return roll === "min" ? Math.min(from, to) : Math.max(from, to);
}
/** The edits for the item currently in a slot (edits for a previous item are ignored). */
export const modFor = (build, slot) => {
  const m = build?.mods?.[slot];
  return m && m.itemId === build.slots[slot] ? m : null;
};
export const isModded = (m) =>
  !!m && (Object.keys(m.eff ?? {}).length > 0 || (m.extra ?? []).length > 0);
export const HP_ID = 0; // pseudo characteristic for total health points

/** Totals per characteristic: character base + scrolls + items (rolled or edited) + set bonuses. */
function buildStats(enc, build, roll) {
  const totals = new Map();
  const addValue = (c, v) => totals.set(c, (totals.get(c) ?? 0) + v);
  const addEffect = ([effectId, from, to]) => {
    const m = enc.meta.effects[effectId];
    if (m?.c) addValue(m.c, m.sign * rollValue(from, to, roll));
  };

  const ch = charOf(build);
  const level = clampLevel(ch.level);
  for (const [id] of CHAR_STATS) {
    const v = (ch.base[id] ?? 0) + (ch.scroll[id] ?? 0);
    if (v) addValue(id, v);
  }
  addValue(1, level >= 100 ? 7 : 6); // AP
  addValue(23, 3); // MP
  addValue(26, 1); // Summons

  const setItems = new Map(); // setId -> distinct item ids
  let gearLevel = 0;
  for (const [slot, id] of Object.entries(build?.slots ?? {})) {
    const it = enc.item.get(id);
    if (!it) continue;
    gearLevel = Math.max(gearLevel, it.lvl);
    const mod = modFor(build, slot);
    (it.eff ?? []).forEach((e, i) => {
      const m = enc.meta.effects[e[0]];
      if (!m?.c) return;
      const edited = mod?.eff?.[i];
      addValue(
        m.c,
        m.sign * (edited != null ? edited : rollValue(e[1], e[2], roll)),
      );
    });
    for (const [effectId, v] of mod?.extra ?? []) {
      const m = enc.meta.effects[effectId];
      if (m?.c) addValue(m.c, m.sign * v);
    }
    if (it.set) {
      if (!setItems.has(it.set)) setItems.set(it.set, new Set());
      setItems.get(it.set).add(id);
    }
  }
  const sets = [];
  for (const [setId, ids] of setItems) {
    const s = enc.set.get(setId);
    if (!s) continue;
    // s.b[i] is the bonus for i + 1 items worn
    const bonus = s.b[ids.size - 1] ?? [];
    bonus.forEach(addEffect);
    sets.push({
      id: setId,
      count: ids.size,
      total: s.items.length,
      bonus,
      next: s.b[ids.size] ?? null,
    });
  }
  // Health: 55 at level 1, +5 per level, + Vitality.
  totals.set(HP_ID, 50 + 5 * level + (totals.get(11) ?? 0));
  // Values the game derives from the characteristics (totals, items included).
  const tot = (id) => totals.get(id) ?? 0;
  const tenth = (v) => Math.floor(v / 10);
  const derived = [
    [44, tot(10) + tot(15) + tot(13) + tot(14)], // Initiative: Strength + Intelligence + Chance + Agility
    [48, 100 + tenth(tot(13))], // Prospecting: 100 + Chance / 10
    [78, tenth(tot(14))], // Dodge: Agility / 10
    [79, tenth(tot(14))], // Lock: Agility / 10
    [27, tenth(tot(12))], // AP Parry: Wisdom / 10
    [28, tenth(tot(12))], // MP Parry: Wisdom / 10
    [82, tenth(tot(12))], // AP Reduction: Wisdom / 10
    [83, tenth(tot(12))], // MP Reduction: Wisdom / 10
  ];
  for (const [id, v] of derived) if (v) addValue(id, v);
  return { totals, sets, level: gearLevel, charLevel: level };
}

function warnings(enc, build, t) {
  const out = [];
  const seen = new Map();
  for (const [slot, id] of Object.entries(build?.slots ?? {})) {
    const it = enc.item.get(id);
    if (!it) continue;
    const st = superTypeOf(enc, it);
    if ((st === 13 || (st === 3 && it.set)) && seen.has(id))
      out.push(`${t(it.n)} is equipped twice`);
    seen.set(id, slot);
  }
  const ch = charOf(build);
  const spent = pointsSpent(ch);
  const total = pointsForLevel(ch.level);
  if (spent > total)
    out.push(
      `${spent - total} characteristic points over the level ${ch.level} limit`,
    );
  if (gearOver(enc, build, ch.level))
    out.push(`some items need a higher level than ${ch.level}`);
  return out;
}
const gearOver = (enc, build, level) =>
  Object.values(build?.slots ?? {}).some(
    (id) => (enc.item.get(id)?.lvl ?? 0) > clampLevel(level),
  );

// ---------- share links ----------
const encodeShare = (b) =>
  btoa(
    unescape(
      encodeURIComponent(
        JSON.stringify({
          name: b.name,
          slots: b.slots,
          char: b.char,
          mods: b.mods,
        }),
      ),
    ),
  );
function decodeShare(str) {
  try {
    const o = JSON.parse(decodeURIComponent(escape(atob(str))));
    // Links made before character/item editing used {n, s}.
    return sanitizeBuild(o?.s ? { name: o.n, slots: o.s } : o);
  } catch {
    return null;
  }
}

// ---------- UI ----------

/**
 * An item's stats as in the game's tooltip. With a build/slot it shows the values used in the build
 * (roll or edits, plus extra effects); without, the roll ranges. Uses spans so it can sit in a button.
 */
function ItemTip({ enc, item, build, slot, roll }) {
  const t = useT();
  const lang = useLang();
  const mod = build ? modFor(build, slot) : null;
  const lines = (item.eff ?? []).map((e, i) => {
    const m = enc.meta.effects[e[0]];
    if (!build || !m?.c)
      return {
        text: formatEffect(enc.meta, lang, e),
        neg: m?.sign < 0,
        c: m?.c,
      };
    const edited = mod?.eff?.[i];
    const v = edited != null ? edited : rollValue(e[1], e[2], roll);
    return {
      text: formatEffect(enc.meta, lang, [e[0], v, 0]),
      neg: m.sign < 0,
      edited: edited != null,
      c: m.c,
    };
  });
  for (const [effectId, v] of mod?.extra ?? [])
    lines.push({
      text: formatEffect(enc.meta, lang, [effectId, v, 0]),
      extra: true,
      c: enc.meta.effects[effectId]?.c,
    });
  const set = item.set && enc.set.get(item.set);
  return (
    <span className="item-tip-body">
      <span className="item-tip-head">
        <img src={itemIcon(item.icon)} alt="" width="36" height="36" />
        <span>
          <span className="item-tip-name">{t(item.n)}</span>
          <span className="muted small">
            {t(enc.meta.types[item.t])} · Lvl {item.lvl}
          </span>
        </span>
      </span>
      {set && <span className="item-tip-set">{t(set.n)}</span>}
      <span className="item-tip-effects">
        {lines
          .filter((l) => l.text)
          .map((l, i) => (
            <span
              key={i}
              className={`${l.neg ? "neg" : ""} ${l.edited ? "edited" : ""} ${l.extra ? "extra" : ""}`}
            >
              {l.c != null ? (
                <CharIcon enc={enc} c={l.c} size={14} />
              ) : (
                <span className="char-icon" style={{ width: 14 }} />
              )}
              {l.extra ? "✨ " : ""}
              {l.text}
              {l.edited ? " ✎" : ""}
            </span>
          ))}
      </span>
    </span>
  );
}

function SlotPicker({ enc, slot, onPick, onClose }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState([]);
  const [sort, setSort] = useState("");
  const [hover, setHover] = useState(null);
  const types = SLOT_TYPES[slot];
  const pool = useMemo(
    () =>
      enc.items.filter(
        (i) =>
          types.includes(superTypeOf(enc, i)) &&
          i.eff?.length &&
          !enc.gmItems.has(i.id),
      ),
    [enc, slot],
  );
  const browsing = filters.some((f) => f.c) || sort;
  const results = useMemo(() => {
    if (q.trim())
      return applyStatFilters(
        enc,
        search(pool, q, (i) => [i.n.en, i.n.fr ?? ""], 100000),
        filters,
        sort,
      ).slice(0, 60);
    if (browsing)
      return applyStatFilters(enc, pool, filters, sort || "lvl-desc").slice(
        0,
        60,
      );
    return [];
  }, [enc, pool, q, filters, sort]);
  const preview = hover && enc.item.get(hover);
  return (
    <div className="slot-picker">
      <input
        type="search"
        autoFocus
        placeholder="Search item…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onClose();
          if (e.key === "Enter" && results[0]) onPick(results[0].id);
        }}
      />
      <StatFilters
        enc={enc}
        filters={filters}
        onFilters={setFilters}
        sort={sort}
        onSort={setSort}
        compact
      />
      <div className="slot-results" onMouseLeave={() => setHover(null)}>
        {results.map((i) => (
          <button
            key={i.id}
            className="slot-result"
            onClick={() => onPick(i.id)}
            onMouseEnter={() => setHover(i.id)}
            onFocus={() => setHover(i.id)}
          >
            <img
              src={itemIcon(i.icon)}
              alt=""
              width="28"
              height="28"
              loading="lazy"
            />
            <span>
              {t(i.n)}
              <StatBadges
                enc={enc}
                itemId={i.id}
                filters={filters}
                sort={sort}
              />
            </span>
            <span className="muted small">Lvl {i.lvl}</span>
          </button>
        ))}
        {(q.trim() || browsing) && !results.length && (
          <div className="muted small">No matching item for this slot.</div>
        )}
        {!q.trim() && !browsing && (
          <div className="muted small">
            Type a name, or add a stat filter / sort to browse.
          </div>
        )}
      </div>
      {preview && (
        <div className="item-tip static">
          <ItemTip enc={enc} item={preview} />
        </div>
      )}
      <button className="ghost small" onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

// Which side of a doll slot its tooltip opens on.
const TIP_SIDE = {
  hat: "right",
  cloak: "right",
  belt: "right",
  boots: "right",
  weapon: "right",
  amulet: "left",
  ring1: "left",
  ring2: "left",
  pet: "left",
  shield: "left",
};

const SLOT_ICONS = {
  amulet: "📿",
  hat: "🎩",
  cloak: "🧣",
  belt: "🎗️",
  boots: "👢",
  ring1: "💍",
  ring2: "💍",
  weapon: "⚔️",
  shield: "🛡️",
  pet: "🐾",
  dofus1: "🥚",
  dofus2: "🥚",
  dofus3: "🥚",
  dofus4: "🥚",
  dofus5: "🥚",
  dofus6: "🥚",
};
// Characteristic ids shown in the middle of the equipment view.
const DOLL_STATS = [
  [0, "HP"],
  [1, "AP"],
  [23, "MP"],
  [19, "Range"],
  [11, "Vitality"],
];

function Silhouette() {
  return (
    <svg className="silhouette" viewBox="0 0 100 150" aria-hidden>
      <circle cx="50" cy="24" r="16" />
      <path d="M28 48 Q50 40 72 48 L80 92 Q76 96 70 94 L66 70 L64 104 L70 142 Q62 146 56 142 L50 108 L44 142 Q38 146 30 142 L36 104 L34 70 L30 94 Q24 96 20 92 Z" />
    </svg>
  );
}

/** Details of the selected slot: item, change / copy / remove, or the item search. */
function SlotPanel({
  enc,
  side,
  build,
  other,
  slot,
  picking,
  setPicking,
  onClose,
}) {
  const t = useT();
  const roll = ROLL;
  const [editing, setEditing] = useState(false);
  const label = SLOTS.find(([k]) => k === slot)[1];
  const id = build.slots[slot];
  const it = id && enc.item.get(id);
  const otherId = other?.slots[slot];
  const otherItem = otherId && enc.item.get(otherId);
  return (
    <div className="slot-panel">
      <div className="slot-panel-head">
        <span className="slot-label">{label}</span>
        <button className="ghost small" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      {picking ? (
        <SlotPicker
          enc={enc}
          slot={slot}
          onClose={() => (it ? setPicking(false) : onClose())}
          onPick={(itemId) => {
            builderActions.equip(build.id, slot, itemId);
            setPicking(false);
          }}
        />
      ) : (
        <>
          {it ? (
            <Link to={`/item/${id}`} className="item-link">
              <img
                src={itemIcon(it.icon)}
                alt=""
                width="36"
                height="36"
                loading="lazy"
              />
              <span>
                {t(it.n)}{" "}
                <span className="muted small">
                  · {t(enc.meta.types[it.t])} · lvl {it.lvl}
                </span>
              </span>
            </Link>
          ) : (
            <span className="muted">Empty slot</span>
          )}
          {other && otherId !== id && (
            <div className="muted small slot-other">
              Build {side === "a" ? "B" : "A"} has:{" "}
              {otherItem ? t(otherItem.n) : "nothing"}
            </div>
          )}
          <div className="slot-buttons">
            <button className="small" onClick={() => setPicking(true)}>
              {it ? "Change" : "Equip"}
            </button>
            {other && otherId !== id && (
              <button
                className="small"
                onClick={() =>
                  builderActions.equip(build.id, slot, otherId ?? null)
                }
              >
                Copy from {side === "a" ? "B" : "A"}
              </button>
            )}
            {it && (
              <button
                className={`small ${editing ? "on" : ""}`}
                onClick={() => setEditing((v) => !v)}
              >
                ✎ {editing ? "Done editing" : "Edit stats"}
              </button>
            )}
            {it && (
              <button
                className="small danger"
                onClick={() => builderActions.equip(build.id, slot, null)}
              >
                Remove
              </button>
            )}
          </div>
          {it && editing && (
            <ItemStatEditor enc={enc} build={build} slot={slot} roll={roll} />
          )}
        </>
      )}
    </div>
  );
}

/** Edits the rolled values of an equipped item and adds extra ("exo") effects. */
function ItemStatEditor({ enc, build, slot, roll }) {
  const t = useT();
  const id = build.slots[slot];
  const it = enc.item.get(id);
  const [extraEffect, setExtraEffect] = useState("");
  const [extraValue, setExtraValue] = useState("1");
  const chars = enc.meta.characteristics ?? {};
  const mod = modFor(build, slot) ?? { itemId: id, eff: {}, extra: [] };
  const save = (next) => builderActions.setMod(build.id, slot, next);
  const statEffects = (it.eff ?? [])
    .map((e, i) => [e, i, enc.meta.effects[e[0]]])
    .filter(([, , m]) => m?.c);
  // Positive stat effects, one per characteristic, for the extra-effect list.
  const extraOptions = useMemo(() => {
    const seen = new Set();
    return Object.entries(enc.meta.effects)
      .filter(
        ([, m]) =>
          m.c && m.sign > 0 && chars[m.c] && !seen.has(m.c) && seen.add(m.c),
      )
      .sort(
        (x, y) =>
          (chars[x[1].c].cat ?? 9) - (chars[y[1].c].cat ?? 9) ||
          (chars[x[1].c].o ?? 0) - (chars[y[1].c].o ?? 0),
      );
  }, [enc]);
  if (!it) return null;

  return (
    <div className="stat-editor">
      {statEffects.map(([[effectId, from, to], i, m]) => {
        const lo = to && to !== from ? Math.min(from, to) : from;
        const hi = to && to !== from ? Math.max(from, to) : from;
        const value = mod.eff[i] ?? rollValue(from, to, roll);
        const edited = mod.eff[i] != null;
        return (
          <label key={i} className={`stat-edit-row ${edited ? "edited" : ""}`}>
            <span className={m.sign < 0 ? "neg" : ""}>
              {m.sign < 0 ? "−" : ""}
              {t(chars[m.c]) || `#${m.c}`}
            </span>
            <input
              inputMode="numeric"
              value={value}
              aria-label={`${t(chars[m.c])} value`}
              onChange={(e) => {
                const v = e.target.value.replace(/[^\d]/g, "");
                const eff = { ...mod.eff };
                if (v === "") delete eff[i];
                else eff[i] = Number(v);
                save({ ...mod, eff });
              }}
            />
            <span className="muted small">
              {lo === hi ? `fixed ${lo}` : `${lo}–${hi}`}
            </span>
          </label>
        );
      })}
      {(mod.extra ?? []).map(([effectId, v], k) => {
        const m = enc.meta.effects[effectId];
        return (
          <div key={`x${k}`} className="stat-edit-row edited extra">
            <span>✨ {t(chars[m?.c]) || `#${effectId}`}</span>
            <input
              inputMode="numeric"
              value={v}
              aria-label="Extra effect value"
              onChange={(e) => {
                const extra = mod.extra.map((x, j) =>
                  j === k
                    ? [x[0], Number(e.target.value.replace(/[^\d]/g, "")) || 0]
                    : x,
                );
                save({ ...mod, extra });
              }}
            />
            <button
              className="small danger"
              onClick={() =>
                save({ ...mod, extra: mod.extra.filter((_, j) => j !== k) })
              }
            >
              ✕
            </button>
          </div>
        );
      })}
      <div className="stat-edit-add">
        <select
          value={extraEffect}
          onChange={(e) => setExtraEffect(e.target.value)}
          aria-label="Extra effect"
        >
          <option value="">+ Extra effect (exo)…</option>
          {extraOptions.map(([eid, m]) => (
            <option key={eid} value={eid}>
              {t(chars[m.c])}
            </option>
          ))}
        </select>
        <input
          inputMode="numeric"
          value={extraValue}
          onChange={(e) => setExtraValue(e.target.value.replace(/[^\d]/g, ""))}
          aria-label="Value"
        />
        <button
          className="small"
          disabled={!extraEffect}
          onClick={() => {
            save({
              ...mod,
              extra: [
                ...(mod.extra ?? []),
                [Number(extraEffect), Number(extraValue) || 1],
              ],
            });
            setExtraEffect("");
          }}
        >
          Add
        </button>
      </div>
      {isModded(mod) && (
        <button className="ghost small" onClick={() => save(null)}>
          Reset to max rolls
        </button>
      )}
    </div>
  );
}

/** Level, characteristic points (game costs) and scrolls of a build. */
function CharacterPanel({ enc, build, stats }) {
  const t = useT();
  const ch = charOf(build);
  const total = pointsForLevel(ch.level);
  const spent = pointsSpent(ch);
  const left = total - spent;
  const chars = enc.meta.characteristics ?? {};
  const update = (fn) => builderActions.setChar(build.id, (c) => (fn(c), c));
  const add = (id, n) =>
    update((c) => {
      let cur = c.base[id] ?? 0;
      let budget = pointsForLevel(c.level) - pointsSpent(c);
      for (let k = 0; k < n && nextPointCost(id, cur) <= budget; k++) {
        budget -= nextPointCost(id, cur);
        cur++;
      }
      c.base[id] = cur;
    });
  const remove = (id, n) =>
    update((c) => (c.base[id] = Math.max(0, (c.base[id] ?? 0) - n)));

  return (
    <details className="char-panel" open>
      <summary>
        Character · lvl {ch.level} ·{" "}
        <span className={left < 0 ? "error" : left > 0 ? "ok" : "muted"}>
          {left} point{Math.abs(left) === 1 ? "" : "s"} left
        </span>
      </summary>
      <div className="char-level">
        <label>
          Level{" "}
          <input
            inputMode="numeric"
            value={ch.level}
            onChange={(e) =>
              update(
                (c) =>
                  (c.level = clampLevel(
                    e.target.value.replace(/\D/g, "") || 1,
                  )),
              )
            }
            aria-label="Character level"
          />
        </label>
        <span className="muted small">
          {spent}/{total} points spent
        </span>
      </div>
      <table className="char-table">
        <thead>
          <tr>
            <th>Stat</th>
            <th>Points</th>
            <th title="Scrolls (max 100, free)">Scroll</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {CHAR_STATS.map(([id, label]) => {
            const base = ch.base[id] ?? 0;
            const cost = nextPointCost(id, base);
            return (
              <tr key={id}>
                <td>
                  <span className="char-name">
                    <CharIcon enc={enc} c={id} size={16} />{" "}
                    {t(chars[id]) || label}
                  </span>
                  <div className="muted tiny">
                    {cost} pt{cost > 1 ? "s" : ""} / point
                  </div>
                </td>
                <td>
                  <div className="pts-input">
                    <button
                      className="small"
                      onClick={() => remove(id, 10)}
                      aria-label={`-10 ${label}`}
                    >
                      «
                    </button>
                    <button
                      className="small"
                      onClick={() => remove(id, 1)}
                      aria-label={`-1 ${label}`}
                    >
                      −
                    </button>
                    <input
                      inputMode="numeric"
                      value={base}
                      aria-label={`${label} points`}
                      onChange={(e) =>
                        update(
                          (c) =>
                            (c.base[id] =
                              Number(e.target.value.replace(/\D/g, "")) || 0),
                        )
                      }
                    />
                    <button
                      className="small"
                      onClick={() => add(id, 1)}
                      aria-label={`+1 ${label}`}
                    >
                      +
                    </button>
                    <button
                      className="small"
                      onClick={() => add(id, 10)}
                      aria-label={`+10 ${label}`}
                    >
                      »
                    </button>
                  </div>
                </td>
                <td>
                  <input
                    className="scroll-input"
                    inputMode="numeric"
                    value={ch.scroll[id] ?? 0}
                    aria-label={`${label} scroll`}
                    onChange={(e) =>
                      update(
                        (c) =>
                          (c.scroll[id] = Math.min(
                            MAX_SCROLL,
                            Number(e.target.value.replace(/\D/g, "")) || 0,
                          )),
                      )
                    }
                  />
                </td>
                <td className="char-total">{stats.totals.get(id) ?? 0}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="row">
        <button
          className="small"
          onClick={() =>
            update((c) =>
              CHAR_STATS.forEach(([id]) => (c.scroll[id] = MAX_SCROLL)),
            )
          }
        >
          Scroll all (100)
        </button>
        <button
          className="small"
          onClick={() =>
            update((c) => {
              // put every remaining point into the stat with the most invested (or Vitality)
              const main = [...CHAR_STATS].sort(
                (x, y) => (c.base[y[0]] ?? 0) - (c.base[x[0]] ?? 0),
              )[0][0];
              let cur = c.base[main] ?? 0;
              let budget = pointsForLevel(c.level) - pointsSpent(c);
              while (nextPointCost(main, cur) <= budget) {
                budget -= nextPointCost(main, cur);
                cur++;
              }
              c.base[main] = cur;
            })
          }
        >
          Rest into main stat
        </button>
        <button
          className="small danger"
          onClick={() => update((c) => (c.base = {}))}
        >
          Reset points
        </button>
      </div>
      <p className="muted tiny">
        Costs as in game: Vitality 1:1, Wisdom 3:1,
        Strength/Intelligence/Chance/Agility 1, 2, 3 then 4 points per point
        every 100. 5 points per level. Scrolls are free (max 100).
      </p>
    </details>
  );
}

function BuildColumn({ enc, side, build, other, label, stats, otherStats }) {
  const t = useT();
  const st = useBuilds();
  const roll = ROLL;
  const [selected, setSelected] = useState(null);
  const [picking, setPicking] = useState(false);
  const [copied, setCopied] = useState(false);

  const share = () => {
    const url = `${location.origin}${location.pathname}#/builder?import=${encodeURIComponent(encodeShare(build))}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className={`build-col build-${side}`}>
      <div className="build-head">
        <span className="build-tag">{label}</span>
        <select
          value={build?.id ?? ""}
          onChange={(e) => builderActions.select(side, e.target.value)}
          aria-label={`Build ${label}`}
        >
          {side === "b" && <option value="">— none (no comparison) —</option>}
          {st.builds.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className="build-actions">
        <button
          className="small"
          onClick={() =>
            builderActions.create(side, `Build ${st.builds.length + 1}`)
          }
        >
          New
        </button>
        {build && (
          <>
            <button
              className="small"
              onClick={() =>
                builderActions.create(side, `${build.name} (copy)`, build)
              }
            >
              Duplicate
            </button>
            <button
              className="small"
              onClick={() => {
                const name = prompt("Build name", build.name);
                if (name?.trim()) builderActions.rename(build.id, name.trim());
              }}
            >
              Rename
            </button>
            <button className="small" onClick={share}>
              {copied ? "✓ Link copied" : "Share"}
            </button>
            <button
              className="small danger"
              onClick={() =>
                confirm(`Delete build "${build.name}"?`) &&
                builderActions.remove(build.id)
              }
            >
              Delete
            </button>
          </>
        )}
      </div>

      {build ? (
        <>
          <div className="build-body">
            <StatSheet enc={enc} stats={stats} other={otherStats} />
            <div className="build-main">
            <div className="doll">
              {SLOTS.map(([key, slotLabel]) => {
                const id = build.slots[key];
                const it = id && enc.item.get(id);
                const differs = other && other.slots[key] !== build.slots[key];
                return (
                  <button
                    key={key}
                    className={`doll-slot ${it ? "filled" : ""} ${differs ? "differs" : ""} ${selected === key ? "selected" : ""} ${isModded(modFor(build, key)) ? "modded" : ""}`}
                    style={{ gridArea: key }}
                    title={it ? undefined : `${slotLabel}: empty`}
                    aria-label={
                      it ? `${slotLabel}: ${t(it.n)}` : `${slotLabel}: empty`
                    }
                    onClick={() => {
                      setSelected(key);
                      setPicking(!it);
                    }}
                  >
                    {it ? (
                      <>
                        <img src={itemIcon(it.icon)} alt="" loading="lazy" />
                        <span
                          className={`item-tip ${TIP_SIDE[key] ?? "above"}`}
                          role="tooltip"
                        >
                          <ItemTip
                            enc={enc}
                            item={it}
                            build={build}
                            slot={key}
                            roll={roll}
                          />
                        </span>
                      </>
                    ) : (
                      <span className="slot-ph" aria-hidden>
                        {SLOT_ICONS[key]}
                      </span>
                    )}
                  </button>
                );
              })}
              <div className="doll-center">
                <Silhouette />
                <div className="doll-name">{build.name}</div>
                <div className="doll-stats">
                  {DOLL_STATS.map(([cid, name]) => (
                    <span key={cid} title={name}>
                      <CharIcon enc={enc} c={cid} size={15} />
                      <strong>{stats.totals.get(cid) ?? 0}</strong>
                    </span>
                  ))}
                </div>
                <div className="muted small">
                  {`Lvl ${stats.charLevel}`}
                  {stats.level ? ` · gear lvl ${stats.level}` : ""}
                </div>
              </div>
            </div>
            {selected && (
              <SlotPanel
                enc={enc}
                side={side}
                build={build}
                other={other}
                slot={selected}
                picking={picking}
                setPicking={setPicking}
                onClose={() => (setSelected(null), setPicking(false))}
              />
            )}
            <CharacterPanel enc={enc} build={build} stats={stats} />
            </div>
          </div>
        </>
      ) : (
        <p className="muted">
          Pick a second build to compare it with build A, or create a new one.
        </p>
      )}
    </div>
  );
}

const STAT_GROUPS = [
  [2, "Main"],
  [4, "Damage"],
  [3, "Secondary"],
  [5, "Resistances"],
  [1, "Other"],
];

const charsWithHp = (enc) => ({
  ...(enc.meta.characteristics ?? {}),
  [HP_ID]: { en: "Health Points", fr: "Points de vie", cat: 2, o: -1 },
});

/** A build's characteristics, grouped like the game's sheet, with the difference to the other build. */
function StatSheet({ enc, stats, other }) {
  const t = useT();
  const chars = charsWithHp(enc);
  const ids = new Set([
    ...stats.totals.keys(),
    ...(other?.totals.keys() ?? []),
  ]);
  return (
    <div className="stat-sheet">
      {STAT_GROUPS.map(([cat, title]) => {
        const rows = [...ids]
          .filter((id) => (chars[id]?.cat ?? 1) === cat)
          .sort((x, y) => (chars[x]?.o ?? 99) - (chars[y]?.o ?? 99));
        if (!rows.length) return null;
        return (
          <div key={cat} className="stat-sheet-group">
            <div className="stat-sheet-title">{title}</div>
            {rows.map((id) => {
              const v = stats.totals.get(id) ?? 0;
              const d = other ? v - (other.totals.get(id) ?? 0) : 0;
              return (
                <div
                  key={id}
                  className={`stat-sheet-row ${v === 0 ? "zero" : ""}`}
                >
                  <CharIcon enc={enc} c={id} />
                  <span className="stat-sheet-name">
                    {t(chars[id]) || `#${id}`}
                  </span>
                  <span className={`stat-sheet-val ${v < 0 ? "neg" : ""}`}>
                    {v}
                  </span>
                  {other && (
                    <span
                      className={`stat-sheet-diff ${d > 0 ? "up" : d < 0 ? "down" : ""}`}
                    >
                      {d > 0 ? `+${d}` : d < 0 ? d : ""}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function StatsTable({ enc, a, b }) {
  const t = useT();
  const chars = charsWithHp(enc);
  const ids = new Set([...a.totals.keys(), ...(b?.totals.keys() ?? [])]);
  const fmt = (v) => (v == null || v === 0 ? "—" : v > 0 ? `${v}` : `${v}`);
  return (
    <div className="stats-table">
      {STAT_GROUPS.map(([cat, title]) => {
        const rows = [...ids]
          .filter((id) => (chars[id]?.cat ?? 1) === cat)
          .sort((x, y) => (chars[x]?.o ?? 99) - (chars[y]?.o ?? 99));
        if (!rows.length) return null;
        return (
          <table key={cat}>
            <thead>
              <tr>
                <th>{title}</th>
                <th>A</th>
                {b && <th>B</th>}
                {b && <th>B − A</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((id) => {
                const va = a.totals.get(id) ?? 0;
                const vb = b?.totals.get(id) ?? 0;
                const d = vb - va;
                return (
                  <tr key={id} className={b && d ? "changed" : ""}>
                    <td>
                      <CharIcon enc={enc} c={id} size={16} />{" "}
                      {t(chars[id]) || `#${id}`}
                    </td>
                    <td className={va < 0 ? "neg" : ""}>{fmt(va)}</td>
                    {b && <td className={vb < 0 ? "neg" : ""}>{fmt(vb)}</td>}
                    {b && (
                      <td className={d > 0 ? "up" : d < 0 ? "down" : "muted"}>
                        {d > 0 ? `+${d}` : d < 0 ? d : "="}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
      })}
    </div>
  );
}

/** Active set bonuses of a build: what they give now (counted in the stats) and with one more item. */
function SetBonuses({ enc, stats, label }) {
  const t = useT();
  const lang = useLang();
  if (!stats.sets.length) return null;
  const fmt = (list) =>
    list.map((e) => formatEffect(enc.meta, lang, e)).filter(Boolean);
  return (
    <div className="set-bonuses">
      <div className="set-bonuses-title">{label}</div>
      {stats.sets.map((s) => {
        const now = fmt(s.bonus);
        const next = s.next ? fmt(s.next) : [];
        return (
          <div key={s.id} className="set-bonus">
            <div className="set-bonus-head">
              <Link to={`/set/${s.id}`}>{t(enc.set.get(s.id)?.n)}</Link>
              <span className={s.count === s.total ? "ok" : "muted"}>
                {s.count}/{s.total} items
              </span>
            </div>
            {now.length ? (
              <ul className="set-bonus-list">
                {now.map((x, i) => (
                  <li key={i} className={/^-/.test(x) ? "neg" : ""}>
                    {x}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="muted small">
                No bonus with {s.count} item{s.count > 1 ? "s" : ""}.
              </div>
            )}
            {next.length > 0 && (
              <div className="muted small set-next">
                With {s.count + 1} items: {next.join(", ")}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Download / upload all builds as a JSON file. */
function BuildsBackup() {
  const fileRef = useRef(null);
  const [msg, setMsg] = useState(null);
  const doExport = () => {
    const blob = new Blob([builderActions.exportJson()], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `dofus-builds-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <button className="small" onClick={doExport}>
        ⬇ Export builds
      </button>
      <button className="small" onClick={() => fileRef.current.click()}>
        ⬆ Import builds
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={async (e) => {
          const file = e.target.files[0];
          e.target.value = "";
          if (!file) return;
          try {
            const n = builderActions.importJson(await file.text());
            setMsg({ ok: true, text: `Imported ${n} build(s).` });
          } catch (err) {
            setMsg({ ok: false, text: `Import failed: ${err.message}` });
          }
        }}
      />
      {msg && (
        <span className={`small ${msg.ok ? "ok" : "error"}`}>{msg.text}</span>
      )}
    </>
  );
}

export function BuilderPage() {
  const enc = useEncyclopedia();
  const st = useBuilds();
  const route = useRoute();
  const t = useT();
  if (!enc.data) {
    return enc.error ? (
      <div className="page error">
        Could not load the encyclopedia:{" "}
        {String(enc.error.message ?? enc.error)}
      </div>
    ) : (
      <div className="page muted">Loading items…</div>
    );
  }
  const e = enc.data;
  const a = st.builds.find((x) => x.id === st.a) ?? st.builds[0];
  const b = st.builds.find((x) => x.id === st.b) ?? null;
  const sa = buildStats(e, a, ROLL);
  const sb = b ? buildStats(e, b, ROLL) : null;
  const shared = route.params.get("import")
    ? decodeShare(route.params.get("import"))
    : null;
  const warnA = warnings(e, a, t);
  const warnB = b ? warnings(e, b, t) : [];

  return (
    <div className="page builder-page">
      <h1>Builder</h1>
      <p className="muted">
        Equip items in build A and, to compare, in build B. Click a slot to
        change it or edit the item&apos;s stats, and set the character&apos;s
        level, points and scrolls below each build. Changed slots are
        highlighted and the table shows the difference. Builds are saved
        automatically in this browser; export them to keep a backup.
      </p>

      {shared && (
        <div className="notice share-notice">
          Shared build <strong>{shared.name}</strong> (
          {Object.keys(shared.slots).length} items).{" "}
          <button
            className="small"
            onClick={() => {
              builderActions.create("a", shared.name, shared);
              navigate("/builder");
            }}
          >
            Add to my builds as A
          </button>{" "}
          <button
            className="small"
            onClick={() => {
              builderActions.create("b", shared.name, shared);
              navigate("/builder");
            }}
          >
            Add as B (compare)
          </button>
        </div>
      )}

      <div className="toolbar">
        {!b && (
          <button
            className="small"
            onClick={() => builderActions.create("b", `${a.name} (variant)`, a)}
          >
            Compare with a copy of A
          </button>
        )}
        <BuildsBackup />
      </div>

      <div className={`build-grid ${b ? "two" : ""}`}>
        <BuildColumn
          enc={e}
          side="a"
          label="A"
          build={a}
          other={b}
          stats={sa}
          otherStats={sb}
        />
        <BuildColumn
          enc={e}
          side="b"
          label="B"
          build={b}
          other={a}
          stats={sb}
          otherStats={sa}
        />
      </div>

      {[...warnA.map((w) => `A: ${w}`), ...warnB.map((w) => `B: ${w}`)].map(
        (w) => (
          <p key={w} className="error small">
            ⚠ {w}
          </p>
        ),
      )}

      <h2>Sets &amp; comparison</h2>
      <div className="build-levels muted small">
        Required level: A {sa.level || "—"}
        {sb ? ` · B ${sb.level || "—"}` : ""}
      </div>
      {(sa.sets.length > 0 || sb?.sets.length > 0) && (
        <div className={`set-bonus-grid ${sb ? "two" : ""}`}>
          <SetBonuses
            enc={e}
            stats={sa}
            label="Set bonuses A (included in stats)"
          />
          {sb && (
            <SetBonuses
              enc={e}
              stats={sb}
              label="Set bonuses B (included in stats)"
            />
          )}
        </div>
      )}
      {sb && (
        <details className="compare-details">
          <summary>Comparison table (A, B, B − A)</summary>
          <StatsTable enc={e} a={sa} b={sb} />
        </details>
      )}
    </div>
  );
}
