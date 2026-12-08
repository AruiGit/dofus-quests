import { useState, useSyncExternalStore } from 'react';
import { search } from './data.js';
import { navigate, useRoute } from './store.js';
import { Link, useT } from './components/common.jsx';
import { itemIcon, useEncyclopedia } from './encyclopedia.js';

// ---------- slots ----------
// [key, label, allowed item super types]
export const SLOTS = [
  ['amulet', 'Amulet', [1]],
  ['hat', 'Hat', [10]],
  ['cloak', 'Cloak', [11]],
  ['belt', 'Belt', [4]],
  ['boots', 'Boots', [5]],
  ['ring1', 'Ring', [3]],
  ['ring2', 'Ring', [3]],
  ['weapon', 'Weapon', [2]],
  ['shield', 'Shield', [7]],
  ['pet', 'Pet / Mount', [12]],
  ['dofus1', 'Dofus / Trophy', [13]],
  ['dofus2', 'Dofus / Trophy', [13]],
  ['dofus3', 'Dofus / Trophy', [13]],
  ['dofus4', 'Dofus / Trophy', [13]],
  ['dofus5', 'Dofus / Trophy', [13]],
  ['dofus6', 'Dofus / Trophy', [13]],
];
const SLOT_TYPES = Object.fromEntries(SLOTS.map(([k, , st]) => [k, st]));
const superTypeOf = (enc, item) => enc.meta.types[item.t]?.st;

// ---------- store (localStorage) ----------
const KEY = 'dofus-quests:builds:v1';
const newBuild = (name, slots = {}) => ({ id: Math.random().toString(36).slice(2, 10), name, slots });
let state = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.builds) && s.builds.length) return s;
  } catch {
    /* ignore */
  }
  const b = newBuild('Build 1');
  return { builds: [b], a: b.id, b: null, roll: 'max' };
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
const updateBuild = (id, fn) => set({ ...state, builds: state.builds.map((b) => (b.id === id ? fn(b) : b)) });

export const builderActions = {
  equip(buildId, slot, itemId) {
    updateBuild(buildId, (b) => {
      const slots = { ...b.slots };
      if (itemId == null) delete slots[slot];
      else slots[slot] = itemId;
      return { ...b, slots };
    });
  },
  /** Puts an item into build A: the first empty matching slot, else the first matching slot. */
  equipAuto(enc, itemId) {
    const item = enc.item.get(itemId);
    const st = item && superTypeOf(enc, item);
    const build = state.builds.find((b) => b.id === state.a);
    const fitting = SLOTS.filter(([, , types]) => types.includes(st)).map(([k]) => k);
    if (!build || !fitting.length) return null;
    const slot = fitting.find((k) => !build.slots[k]) ?? fitting[0];
    builderActions.equip(build.id, slot, itemId);
    return build.name;
  },
  select(side, id) {
    set({ ...state, [side]: id || null });
  },
  create(side, name, slots) {
    const b = newBuild(name, slots);
    set({ ...state, builds: [...state.builds, b], [side]: b.id });
  },
  rename(id, name) {
    updateBuild(id, (b) => ({ ...b, name }));
  },
  remove(id) {
    let builds = state.builds.filter((b) => b.id !== id);
    if (!builds.length) builds = [newBuild('Build 1')];
    const a = builds.some((b) => b.id === state.a) ? state.a : builds[0].id;
    const b = builds.some((x) => x.id === state.b) ? state.b : null;
    set({ ...state, builds, a, b });
  },
  setRoll(roll) {
    set({ ...state, roll });
  },
};
export const isEquippable = (enc, item) => SLOTS.some(([, , types]) => types.includes(superTypeOf(enc, item)));

// ---------- stats ----------
function rollValue(from, to, roll) {
  const hasRange = to != null && to !== 0 && to !== from;
  if (!hasRange) return from;
  return roll === 'min' ? Math.min(from, to) : Math.max(from, to);
}

/** Sums item effects (chosen roll) and set bonuses per characteristic. */
function buildStats(enc, build, roll) {
  const totals = new Map();
  const add = ([effectId, from, to]) => {
    const m = enc.meta.effects[effectId];
    if (!m?.c) return;
    totals.set(m.c, (totals.get(m.c) ?? 0) + m.sign * rollValue(from, to, roll));
  };
  const setItems = new Map(); // setId -> distinct item ids
  let level = 0;
  for (const id of Object.values(build?.slots ?? {})) {
    const it = enc.item.get(id);
    if (!it) continue;
    level = Math.max(level, it.lvl);
    (it.eff ?? []).forEach(add);
    if (it.set) {
      if (!setItems.has(it.set)) setItems.set(it.set, new Set());
      setItems.get(it.set).add(id);
    }
  }
  const sets = [];
  for (const [setId, ids] of setItems) {
    const s = enc.set.get(setId);
    if (!s) continue;
    (s.b[ids.size] ?? []).forEach(add);
    sets.push({ id: setId, count: ids.size, total: s.items.length });
  }
  return { totals, sets, level };
}

function warnings(enc, build, t) {
  const out = [];
  const ids = Object.entries(build?.slots ?? {});
  const seen = new Map();
  for (const [slot, id] of ids) {
    const it = enc.item.get(id);
    if (!it) continue;
    const st = superTypeOf(enc, it);
    if ((st === 13 || (st === 3 && it.set)) && seen.has(id)) out.push(`${t(it.n)} is equipped twice`);
    seen.set(id, slot);
  }
  return out;
}

// ---------- share links ----------
const encodeShare = (b) => btoa(unescape(encodeURIComponent(JSON.stringify({ n: b.name, s: b.slots }))));
function decodeShare(str) {
  try {
    const o = JSON.parse(decodeURIComponent(escape(atob(str))));
    if (o && typeof o.n === 'string' && o.s && typeof o.s === 'object') {
      const slots = Object.fromEntries(
        Object.entries(o.s).filter(([k, v]) => SLOT_TYPES[k] && Number.isInteger(v)),
      );
      return { name: o.n.slice(0, 60), slots };
    }
  } catch {
    /* invalid link */
  }
  return null;
}

// ---------- UI ----------

function SlotPicker({ enc, slot, onPick, onClose }) {
  const t = useT();
  const [q, setQ] = useState('');
  const types = SLOT_TYPES[slot];
  const pool = enc.items.filter((i) => types.includes(superTypeOf(enc, i)) && i.eff?.length);
  const results = q.trim()
    ? search(pool, q, (i) => [i.n.en, i.n.fr ?? ''], 40)
    : [];
  return (
    <div className="slot-picker">
      <input
        type="search"
        autoFocus
        placeholder="Search item…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key === 'Enter' && results[0]) onPick(results[0].id);
        }}
      />
      <div className="slot-results">
        {results.map((i) => (
          <button key={i.id} className="slot-result" onClick={() => onPick(i.id)}>
            <img src={itemIcon(i.icon)} alt="" width="28" height="28" loading="lazy" />
            <span>{t(i.n)}</span>
            <span className="muted small">Lvl {i.lvl}</span>
          </button>
        ))}
        {q.trim() && !results.length && <div className="muted small">No matching item for this slot.</div>}
      </div>
      <button className="ghost small" onClick={onClose}>
        Cancel
      </button>
    </div>
  );
}

const SLOT_ICONS = {
  amulet: '📿',
  hat: '🎩',
  cloak: '🧣',
  belt: '🎗️',
  boots: '👢',
  ring1: '💍',
  ring2: '💍',
  weapon: '⚔️',
  shield: '🛡️',
  pet: '🐾',
  dofus1: '🥚',
  dofus2: '🥚',
  dofus3: '🥚',
  dofus4: '🥚',
  dofus5: '🥚',
  dofus6: '🥚',
};
// Characteristic ids shown in the middle of the equipment view.
const DOLL_STATS = [
  [1, 'AP'],
  [23, 'MP'],
  [19, 'Range'],
  [11, 'Vitality'],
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
function SlotPanel({ enc, side, build, other, slot, picking, setPicking, onClose }) {
  const t = useT();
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
              <img src={itemIcon(it.icon)} alt="" width="36" height="36" loading="lazy" />
              <span>
                {t(it.n)}{' '}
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
              Build {side === 'a' ? 'B' : 'A'} has: {otherItem ? t(otherItem.n) : 'nothing'}
            </div>
          )}
          <div className="slot-buttons">
            <button className="small" onClick={() => setPicking(true)}>
              {it ? 'Change' : 'Equip'}
            </button>
            {other && otherId !== id && (
              <button className="small" onClick={() => builderActions.equip(build.id, slot, otherId ?? null)}>
                Copy from {side === 'a' ? 'B' : 'A'}
              </button>
            )}
            {it && (
              <button className="small danger" onClick={() => builderActions.equip(build.id, slot, null)}>
                Remove
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function BuildColumn({ enc, side, build, other, label, stats }) {
  const t = useT();
  const st = useBuilds();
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
        <select value={build?.id ?? ''} onChange={(e) => builderActions.select(side, e.target.value)} aria-label={`Build ${label}`}>
          {side === 'b' && <option value="">— none (no comparison) —</option>}
          {st.builds.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className="build-actions">
        <button className="small" onClick={() => builderActions.create(side, `Build ${st.builds.length + 1}`)}>
          New
        </button>
        {build && (
          <>
            <button className="small" onClick={() => builderActions.create(side, `${build.name} (copy)`, { ...build.slots })}>
              Duplicate
            </button>
            <button
              className="small"
              onClick={() => {
                const name = prompt('Build name', build.name);
                if (name?.trim()) builderActions.rename(build.id, name.trim());
              }}
            >
              Rename
            </button>
            <button className="small" onClick={share}>
              {copied ? '✓ Link copied' : 'Share'}
            </button>
            <button
              className="small danger"
              onClick={() => confirm(`Delete build "${build.name}"?`) && builderActions.remove(build.id)}
            >
              Delete
            </button>
          </>
        )}
      </div>

      {build ? (
        <>
          <div className="doll">
            {SLOTS.map(([key, slotLabel]) => {
              const id = build.slots[key];
              const it = id && enc.item.get(id);
              const differs = other && other.slots[key] !== build.slots[key];
              return (
                <button
                  key={key}
                  className={`doll-slot ${it ? 'filled' : ''} ${differs ? 'differs' : ''} ${selected === key ? 'selected' : ''}`}
                  style={{ gridArea: key }}
                  title={it ? `${slotLabel}: ${t(it.n)} (lvl ${it.lvl})` : `${slotLabel}: empty`}
                  aria-label={it ? `${slotLabel}: ${t(it.n)}` : `${slotLabel}: empty`}
                  onClick={() => {
                    setSelected(key);
                    setPicking(!it);
                  }}
                >
                  {it ? (
                    <img src={itemIcon(it.icon)} alt="" loading="lazy" />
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
                  <span key={cid}>
                    <strong>{stats.totals.get(cid) ?? 0}</strong> {name}
                  </span>
                ))}
              </div>
              <div className="muted small">{stats.level ? `Lvl ${stats.level} gear` : 'No items yet'}</div>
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
        </>
      ) : (
        <p className="muted">Pick a second build to compare it with build A, or create a new one.</p>
      )}
    </div>
  );
}

const STAT_GROUPS = [
  [2, 'Main'],
  [4, 'Damage'],
  [3, 'Secondary'],
  [5, 'Resistances'],
  [1, 'Other'],
];

function StatsTable({ enc, a, b }) {
  const t = useT();
  const chars = enc.meta.characteristics ?? {};
  const ids = new Set([...a.totals.keys(), ...(b?.totals.keys() ?? [])]);
  const fmt = (v) => (v == null || v === 0 ? '—' : v > 0 ? `${v}` : `${v}`);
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
                  <tr key={id} className={b && d ? 'changed' : ''}>
                    <td>{t(chars[id]) || `#${id}`}</td>
                    <td className={va < 0 ? 'neg' : ''}>{fmt(va)}</td>
                    {b && <td className={vb < 0 ? 'neg' : ''}>{fmt(vb)}</td>}
                    {b && <td className={d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}>{d > 0 ? `+${d}` : d < 0 ? d : '='}</td>}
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

function SetSummary({ enc, stats, label }) {
  const t = useT();
  if (!stats.sets.length) return null;
  return (
    <div className="set-summary">
      <strong>{label}:</strong>{' '}
      {stats.sets.map((s, i) => (
        <span key={s.id}>
          {i > 0 && ' · '}
          <Link to={`/set/${s.id}`}>{t(enc.set.get(s.id)?.n)}</Link> {s.count}/{s.total}
        </span>
      ))}
    </div>
  );
}

export function BuilderPage() {
  const enc = useEncyclopedia();
  const st = useBuilds();
  const route = useRoute();
  const t = useT();
  if (!enc.data) {
    return enc.error ? (
      <div className="page error">Could not load the encyclopedia: {String(enc.error.message ?? enc.error)}</div>
    ) : (
      <div className="page muted">Loading items…</div>
    );
  }
  const e = enc.data;
  const a = st.builds.find((x) => x.id === st.a) ?? st.builds[0];
  const b = st.builds.find((x) => x.id === st.b) ?? null;
  const sa = buildStats(e, a, st.roll);
  const sb = b ? buildStats(e, b, st.roll) : null;
  const shared = route.params.get('import') ? decodeShare(route.params.get('import')) : null;
  const warnA = warnings(e, a, t);
  const warnB = b ? warnings(e, b, t) : [];

  return (
    <div className="page builder-page">
      <h1>Builder</h1>
      <p className="muted">
        Equip items in build A and, to compare, in build B. Changed slots are highlighted and the table shows the
        difference. Stats come from equipment and set bonuses only (no characteristic points). Builds are saved in
        this browser.
      </p>

      {shared && (
        <div className="notice share-notice">
          Shared build <strong>{shared.name}</strong> ({Object.keys(shared.slots).length} items).{' '}
          <button
            className="small"
            onClick={() => {
              builderActions.create('a', shared.name, shared.slots);
              navigate('/builder');
            }}
          >
            Add to my builds as A
          </button>{' '}
          <button
            className="small"
            onClick={() => {
              builderActions.create('b', shared.name, shared.slots);
              navigate('/builder');
            }}
          >
            Add as B (compare)
          </button>
        </div>
      )}

      <div className="toolbar">
        <div className="segmented">
          <button className={st.roll === 'max' ? 'on' : ''} onClick={() => builderActions.setRoll('max')}>
            Max rolls
          </button>
          <button className={st.roll === 'min' ? 'on' : ''} onClick={() => builderActions.setRoll('min')}>
            Min rolls
          </button>
        </div>
        {!b && (
          <button className="small" onClick={() => builderActions.create('b', `${a.name} (variant)`, { ...a.slots })}>
            Compare with a copy of A
          </button>
        )}
      </div>

      <div className={`build-grid ${b ? 'two' : ''}`}>
        <BuildColumn enc={e} side="a" label="A" build={a} other={b} stats={sa} />
        <BuildColumn enc={e} side="b" label="B" build={b} other={a} stats={sb} />
      </div>

      {[...warnA.map((w) => `A: ${w}`), ...warnB.map((w) => `B: ${w}`)].map((w) => (
        <p key={w} className="error small">
          ⚠ {w}
        </p>
      ))}

      <h2>Stats</h2>
      <div className="build-levels muted small">
        Required level: A {sa.level || '—'}
        {sb ? ` · B ${sb.level || '—'}` : ''}
      </div>
      <SetSummary enc={e} stats={sa} label="Sets A" />
      {sb && <SetSummary enc={e} stats={sb} label="Sets B" />}
      {sa.totals.size || sb?.totals.size ? (
        <StatsTable enc={e} a={sa} b={sb} />
      ) : (
        <p className="muted">Equip some items to see the stats.</p>
      )}
    </div>
  );
}
