import { useEffect, useId, useRef, useState } from 'react';
import { useData, search as runSearch } from '../data.js';
import { pick, useLang, navigate } from '../store.js';

export function useT() {
  const lang = useLang();
  return (obj) => pick(obj, lang);
}

export function Link({ to, children, className, title }) {
  return (
    <a href={`#${to}`} className={className} title={title}>
      {children}
    </a>
  );
}

export function ProgressBar({ have, total, label, small }) {
  const pct = total ? Math.round((have / total) * 100) : 0;
  return (
    <div className={`progress ${small ? 'small' : ''}`}>
      {label && (
        <div className="progress-label">
          <span>{label}</span>
          <span>
            {have}/{total} · {pct}%
          </span>
        </div>
      )}
      <div className="progress-track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`progress-fill ${pct === 100 ? 'full' : ''}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Location text for where a quest starts. */
export function useStartText() {
  const data = useData();
  const t = useT();
  return (q) => {
    const s = q.start;
    if (!s) return null;
    const parts = [];
    if (s.npc && data.npcs[s.npc]) parts.push(t(data.npcs[s.npc]));
    if (s.sub != null && data.subareas[s.sub]) parts.push(t(data.subareas[s.sub]));
    if (s.x != null) parts.push(`[${s.x},${s.y}]`);
    return parts.length ? parts.join(' · ') : null;
  };
}

/**
 * Text input with live suggestions.
 * items: array; getTexts(item) -> strings to match; render(item) -> suggestion content; onSelect(item)
 */
export function SearchBox({ items, getTexts, render, onSelect, placeholder, autoFocus, limit = 8 }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const wrap = useRef(null);
  const results = runSearch(items, q, getTexts, limit);

  useEffect(() => {
    const close = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const choose = (it) => {
    setOpen(false);
    setQ('');
    onSelect(it);
  };

  return (
    <div className="searchbox" ref={wrap}>
      <input
        type="search"
        value={q}
        placeholder={placeholder}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && results[active]) {
            choose(results[active]);
          } else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && results.length > 0 && (
        <ul className="suggestions" id={listId} role="listbox">
          {results.map((it, i) => (
            <li
              key={it.id}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : ''}
              onPointerEnter={() => setActive(i)}
              onPointerDown={(e) => {
                e.preventDefault();
                choose(it);
              }}
            >
              {render(it)}
            </li>
          ))}
        </ul>
      )}
      {open && q.trim() && results.length === 0 && <div className="suggestions empty">No matches</div>}
    </div>
  );
}

export const goDungeon = (d) => navigate(`/dungeon/${d.id}`);
