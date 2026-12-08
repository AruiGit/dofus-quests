// Filtering and sorting items by their characteristics (max rolls).
import { useT } from './components/common.jsx';

const CAT_LABELS = { 2: 'Main', 4: 'Damage', 3: 'Secondary', 5: 'Resistances', 1: 'Other' };

export const statOf = (enc, itemId, c) => enc.itemStats.get(itemId)?.get(c) ?? 0;

/**
 * filters: [{ c, min }] – the item must have at least `min` of characteristic c (or any if empty).
 * sort: 'lvl-desc' | 'lvl-asc' | 'name' | 'stat:<c>'
 */
export function applyStatFilters(enc, list, filters, sort) {
  const active = filters.filter((f) => f.c);
  let out = active.length
    ? list.filter((i) =>
        active.every((f) => {
          const v = statOf(enc, i.id, Number(f.c));
          return f.min === '' || f.min == null ? v > 0 : v >= Number(f.min);
        }),
      )
    : list;
  if (sort) {
    out = [...out];
    if (sort === 'lvl-asc') out.sort((a, b) => a.lvl - b.lvl || a.id - b.id);
    else if (sort === 'name') out.sort((a, b) => a.n.en.localeCompare(b.n.en));
    else if (sort.startsWith('stat:')) {
      const c = Number(sort.slice(5));
      out.sort((a, b) => statOf(enc, b.id, c) - statOf(enc, a.id, c) || b.lvl - a.lvl);
    } else out.sort((a, b) => b.lvl - a.lvl || a.id - b.id);
  }
  return out;
}

function StatSelect({ enc, value, onChange, placeholder }) {
  const t = useT();
  const chars = enc.meta.characteristics ?? {};
  const groups = {};
  for (const c of enc.statList) (groups[chars[c].cat ?? 1] ??= []).push(c);
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} aria-label="Characteristic">
      <option value="">{placeholder}</option>
      {[2, 4, 3, 5, 1]
        .filter((cat) => groups[cat])
        .map((cat) => (
          <optgroup key={cat} label={CAT_LABELS[cat]}>
            {groups[cat].map((c) => (
              <option key={c} value={c}>
                {t(chars[c])}
              </option>
            ))}
          </optgroup>
        ))}
    </select>
  );
}

/** Rows of "stat ≥ min" filters plus a sort selector. */
export function StatFilters({ enc, filters, onFilters, sort, onSort, compact }) {
  const t = useT();
  const chars = enc.meta.characteristics ?? {};
  const update = (k, patch) => onFilters(filters.map((f, j) => (j === k ? { ...f, ...patch } : f)));
  return (
    <div className={`stat-filters ${compact ? 'compact' : ''}`}>
      {filters.map((f, k) => (
        <div key={k} className="stat-filter-row">
          <StatSelect enc={enc} value={f.c} onChange={(c) => update(k, { c })} placeholder="Characteristic…" />
          <span className="muted">≥</span>
          <input
            inputMode="numeric"
            placeholder="any"
            value={f.min ?? ''}
            onChange={(e) => update(k, { min: e.target.value.replace(/[^\d-]/g, '') })}
            aria-label="Minimum value"
          />
          <button className="small danger" onClick={() => onFilters(filters.filter((_, j) => j !== k))} aria-label="Remove filter">
            ✕
          </button>
        </div>
      ))}
      <div className="stat-filter-row">
        <button className="small" onClick={() => onFilters([...filters, { c: '', min: '' }])}>
          + Filter by stat
        </button>
        <label className="inline small">
          Sort
          <select value={sort} onChange={(e) => onSort(e.target.value)} aria-label="Sort">
            <option value="">Default</option>
            <option value="lvl-desc">Level (high → low)</option>
            <option value="lvl-asc">Level (low → high)</option>
            <option value="name">Name</option>
            <optgroup label="Highest stat">
              {enc.statList.map((c) => (
                <option key={c} value={`stat:${c}`}>
                  {t(chars[c])}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
      </div>
    </div>
  );
}

/** Values of the filtered / sorted characteristics of an item, shown on result cards. */
export function StatBadges({ enc, itemId, filters, sort }) {
  const t = useT();
  const chars = enc.meta.characteristics ?? {};
  const cs = [...new Set([...filters.map((f) => Number(f.c)), sort?.startsWith('stat:') ? Number(sort.slice(5)) : null])].filter(
    Boolean,
  );
  if (!cs.length) return null;
  return (
    <span className="stat-badges">
      {cs.map((c) => {
        const v = statOf(enc, itemId, c);
        return (
          <span key={c} className={`stat-badge ${v < 0 ? 'neg' : v === 0 ? 'zero' : ''}`}>
            {v > 0 ? '+' : ''}
            {v} {t(chars[c])}
          </span>
        );
      })}
    </span>
  );
}
