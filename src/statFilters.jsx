// Filtering and sorting items by their characteristics (max rolls).
import { useT } from "./components/common.jsx";

const CAT_LABELS = {
  2: "Main",
  4: "Damage",
  3: "Secondary",
  5: "Resistances",
  1: "Other",
};

export const statOf = (enc, itemId, c) =>
  enc.itemStats.get(itemId)?.get(c) ?? 0;

/**
 * filters: [{ c, min }] – the item must have at least `min` of characteristic c (or any if empty).
 * sort: '' | 'lvl-desc' | 'lvl-asc' | 'name' | 'stat:<c>' (highest first) | 'stat:<c>:asc' (lowest first).
 * Sorting by a characteristic keeps only items that have it.
 */
export function applyStatFilters(enc, list, filters, sort) {
  const active = filters.filter((f) => f.c);
  let out = active.length
    ? list.filter((i) =>
        active.every((f) => {
          const v = statOf(enc, i.id, Number(f.c));
          return f.min === "" || f.min == null ? v > 0 : v >= Number(f.min);
        }),
      )
    : list;
  if (sort) {
    out = [...out];
    if (sort === "lvl-asc") out.sort((a, b) => a.lvl - b.lvl || a.id - b.id);
    else if (sort === "name") out.sort((a, b) => a.n.en.localeCompare(b.n.en));
    else if (sort.startsWith("stat:")) {
      const [, cs, dir] = sort.split(":");
      const c = Number(cs);
      const k = dir === "asc" ? 1 : -1;
      out = out.filter((i) => statOf(enc, i.id, c) !== 0);
      out.sort(
        (a, b) =>
          k * (statOf(enc, a.id, c) - statOf(enc, b.id, c)) || b.lvl - a.lvl,
      );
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
    <select
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Characteristic"
    >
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
export function StatFilters({
  enc,
  filters,
  onFilters,
  sort,
  onSort,
  compact,
}) {
  const t = useT();
  const chars = enc.meta.characteristics ?? {};
  const update = (k, patch) =>
    onFilters(filters.map((f, j) => (j === k ? { ...f, ...patch } : f)));
  return (
    <div className={`stat-filters ${compact ? "compact" : ""}`}>
      {filters.map((f, k) => (
        <div key={k} className="stat-filter-row">
          <StatSelect
            enc={enc}
            value={f.c}
            onChange={(c) => update(k, { c })}
            placeholder="Characteristic…"
          />
          <span className="muted">≥</span>
          <input
            inputMode="numeric"
            placeholder="any"
            value={f.min ?? ""}
            onChange={(e) =>
              update(k, { min: e.target.value.replace(/[^\d-]/g, "") })
            }
            aria-label="Minimum value"
          />
          <button
            className="small danger"
            onClick={() => onFilters(filters.filter((_, j) => j !== k))}
            aria-label="Remove filter"
          >
            ✕
          </button>
        </div>
      ))}
      <div className="stat-filter-row">
        <button
          className="small"
          onClick={() => onFilters([...filters, { c: "", min: "" }])}
        >
          + Filter by stat
        </button>
        <label className="inline small">
          Sort
          <select
            value={sort.replace(/:asc$/, "")}
            onChange={(e) =>
              onSort(
                e.target.value +
                  (sort.endsWith(":asc") && e.target.value.startsWith("stat:")
                    ? ":asc"
                    : ""),
              )
            }
            aria-label="Sort"
          >
            <option value="">Default</option>
            <option value="lvl-desc">Level (high → low)</option>
            <option value="lvl-asc">Level (low → high)</option>
            <option value="name">Name</option>
            <optgroup label="By characteristic">
              {enc.statList.map((c) => (
                <option key={c} value={`stat:${c}`}>
                  {t(chars[c])}
                </option>
              ))}
            </optgroup>
          </select>
          {sort.startsWith("stat:") && (
            <button
              className="small"
              onClick={() =>
                onSort(
                  sort.endsWith(":asc") ? sort.slice(0, -4) : sort + ":asc",
                )
              }
              title="Reverse the order"
            >
              {sort.endsWith(":asc") ? "↑ Lowest first" : "↓ Highest first"}
            </button>
          )}
        </label>
      </div>
    </div>
  );
}

/** Values of the filtered / sorted characteristics of an item, shown on result cards. */
export function StatBadges({ enc, itemId, filters, sort }) {
  const t = useT();
  const chars = enc.meta.characteristics ?? {};
  const cs = [
    ...new Set([
      ...filters.map((f) => Number(f.c)),
      sort?.startsWith("stat:") ? Number(sort.split(":")[1]) : null,
    ]),
  ].filter(Boolean);
  if (!cs.length) return null;
  return (
    <span className="stat-badges">
      {cs.map((c) => {
        const v = statOf(enc, itemId, c);
        return (
          <span
            key={c}
            className={`stat-badge ${v < 0 ? "neg" : v === 0 ? "zero" : ""}`}
          >
            <CharIcon enc={enc} c={c} size={13} />
            {v > 0 ? "+" : ""}
            {v} {t(chars[c])}
          </span>
        );
      })}
    </span>
  );
}

/** The in-game icon of a characteristic (HP uses a heart), or nothing if there is none. */
export function CharIcon({ enc, c, size = 18 }) {
  if (c === 0)
    return (
      <span
        className="char-icon hp"
        style={{ width: size, height: size }}
        aria-hidden
      >
        ❤
      </span>
    );
  const a = enc.meta.characteristics?.[c]?.a;
  if (!a)
    return (
      <span
        className="char-icon"
        style={{ width: size, height: size }}
        aria-hidden
      />
    );
  return (
    <img
      className="char-icon"
      src={`${import.meta.env.BASE_URL}img/characteristics/${a}.png`}
      alt=""
      width={size}
      height={size}
      loading="lazy"
    />
  );
}
