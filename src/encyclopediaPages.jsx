import { useMemo, useState } from 'react';
import { useData, search } from './data.js';
import { craftActions, useCraft, useLang, useRoute } from './store.js';
import { Link, SearchBox, useT } from './components/common.jsx';
import { NotFound } from './pages.jsx';
import { builderActions, isEquippable } from './builder.jsx';
import { formatEffect, gameToday, itemIcon, monsterImg, useAlmanax, useEncyclopedia } from './encyclopedia.js';
import { applyStatFilters, StatBadges, StatFilters } from './statFilters.jsx';

// ---------- shared bits ----------

function Loading({ state, what = 'encyclopedia' }) {
  if (state.error) return <div className="page error">Could not load the {what}: {String(state.error.message ?? state.error)}</div>;
  return <div className="page muted">Loading {what}…</div>;
}

export function ItemLink({ enc, id, qty, small }) {
  const t = useT();
  const it = enc.item.get(id);
  if (!it) return <span className="muted">#{id}</span>;
  return (
    <Link to={`/item/${id}`} className={`item-link ${small ? 'small' : ''}`}>
      <img src={itemIcon(it.icon)} alt="" loading="lazy" width={small ? 24 : 32} height={small ? 24 : 32} />
      <span>
        {qty != null && <strong className="qty">{qty}× </strong>}
        {t(it.n)}
      </span>
    </Link>
  );
}

function MonsterLink({ enc, id }) {
  const t = useT();
  const m = enc.monster.get(id);
  if (!m) return <span className="muted">#{id}</span>;
  return (
    <Link to={`/monster/${id}`} className="item-link">
      <img src={monsterImg(m.gfx)} alt="" loading="lazy" width="32" height="32" />
      <span>{t(m.n)}</span>
    </Link>
  );
}

function EncTabs({ active }) {
  const tabs = [
    ['/items', 'Items', 'items'],
    ['/sets', 'Sets', 'sets'],
    ['/monsters', 'Monsters', 'monsters'],
  ];
  return (
    <div className="segmented enc-tabs">
      {tabs.map(([to, label, key]) => (
        <a key={key} href={`#${to}`} className={active === key ? 'on' : ''}>
          {label}
        </a>
      ))}
    </div>
  );
}

function Effects({ enc, list }) {
  const lang = useLang();
  if (!list?.length) return null;
  return (
    <ul className="effects">
      {list.map((e, i) => {
        const text = formatEffect(enc.meta, lang, e);
        return text ? (
          <li key={i} className={/^-/.test(text) ? 'neg' : ''}>
            {text}
          </li>
        ) : null;
      })}
    </ul>
  );
}

function ShowMore({ shown, total, onMore }) {
  if (shown >= total) return null;
  return (
    <button className="show-more" onClick={onMore}>
      Show more ({total - shown} left)
    </button>
  );
}

// Filters survive navigating to an item and back.
const remembered = {
  items: { q: '', st: '', type: '', min: '', max: '', filters: [], sort: '', gm: false },
  monsters: { q: '', race: '' },
  sets: { q: '' },
};
function useRemembered(key) {
  const [state, setState] = useState(remembered[key]);
  const update = (patch) => {
    remembered[key] = { ...remembered[key], ...patch };
    setState(remembered[key]);
  };
  return [state, update];
}

// ---------- items ----------

export function ItemsPage() {
  const enc = useEncyclopedia();
  const t = useT();
  const [f, setF] = useRemembered('items');
  const [limit, setLimit] = useState(100);

  const results = useMemo(() => {
    if (!enc.data) return [];
    const { items, meta } = enc.data;
    const min = Number(f.min) || 0;
    const max = Number(f.max) || 9999;
    let list = items.filter(
      (i) =>
        i.lvl >= min &&
        i.lvl <= max &&
        (f.gm || !enc.data.gmItems.has(i.id)) &&
        (!f.type || i.t === Number(f.type)) &&
        (!f.st || meta.types[i.t]?.st === Number(f.st)),
    );
    if (f.q.trim()) list = search(list, f.q, (i) => [i.n.en, i.n.fr ?? '', String(i.id)], 100000);
    else list = [...list].sort((a, b) => b.lvl - a.lvl || a.n.en.localeCompare(b.n.en));
    return applyStatFilters(enc.data, list, f.filters, f.sort);
  }, [enc.data, f]);

  if (!enc.data) return <Loading state={enc} />;
  const { meta } = enc.data;
  const typeOptions = Object.entries(meta.types)
    .filter(([id, ty]) => (!f.st || ty.st === Number(f.st)) && enc.data.items.some((i) => i.t === Number(id)))
    .sort((a, b) => t(a[1]).localeCompare(t(b[1])));

  return (
    <div className="page">
      <h1>Encyclopedia</h1>
      <EncTabs active="items" />
      <div className="filters">
        <input
          type="search"
          className="big-input"
          placeholder="Search items…"
          value={f.q}
          onChange={(e) => (setF({ q: e.target.value }), setLimit(100))}
        />
        <select value={f.st} onChange={(e) => setF({ st: e.target.value, type: '' })} aria-label="Category">
          <option value="">All categories</option>
          {Object.entries(meta.superTypes)
            .filter(([id]) => enc.data.items.some((i) => meta.types[i.t]?.st === Number(id)))
            .map(([id, n]) => (
              <option key={id} value={id}>
                {t(n)}
              </option>
            ))}
        </select>
        <select value={f.type} onChange={(e) => setF({ type: e.target.value })} aria-label="Type">
          <option value="">All types</option>
          {typeOptions.map(([id, ty]) => (
            <option key={id} value={id}>
              {t(ty)}
            </option>
          ))}
        </select>
        <div className="level-range">
          <input inputMode="numeric" placeholder="Min lvl" value={f.min} onChange={(e) => setF({ min: e.target.value })} />
          <span className="muted">–</span>
          <input inputMode="numeric" placeholder="Max lvl" value={f.max} onChange={(e) => setF({ max: e.target.value })} />
        </div>
      </div>
      <StatFilters
        enc={enc.data}
        filters={f.filters}
        onFilters={(filters) => (setF({ filters }), setLimit(100))}
        sort={f.sort}
        onSort={(sort) => setF({ sort })}
      />
      <p className="muted row">
        {results.length} items
        <label className="inline small">
          <input type="checkbox" checked={f.gm} onChange={(e) => setF({ gm: e.target.checked })} /> Show GM / unobtainable
          items ({enc.data.gmItems.size})
        </label>
      </p>
      <div className="grid-list">
        {results.slice(0, limit).map((i) => (
          <Link key={i.id} to={`/item/${i.id}`} className="grid-card">
            <img src={itemIcon(i.icon)} alt="" loading="lazy" width="40" height="40" />
            <div>
              <div className="grid-card-title">{t(i.n)}</div>
              <div className="muted small">
                {t(meta.types[i.t])} · Lvl {i.lvl}
                {i.r ? ' · craftable' : ''}
              </div>
              <StatBadges enc={enc.data} itemId={i.id} filters={f.filters} sort={f.sort} />
            </div>
          </Link>
        ))}
      </div>
      <ShowMore shown={limit} total={results.length} onMore={() => setLimit((l) => l + 200)} />
    </div>
  );
}

export function ItemPage({ id }) {
  const enc = useEncyclopedia();
  const alm = useAlmanax();
  const t = useT();
  const data = useData();
  const craft = useCraft();
  const [showAllUses, setShowAllUses] = useState(false);
  const [equipped, setEquipped] = useState(null);
  if (!enc.data) return <Loading state={enc} />;
  const e = enc.data;
  const it = e.item.get(id);
  if (!it) return <NotFound what="Item" />;
  const set = it.set && e.set.get(it.set);
  const drops = e.dropsByItem.get(id) ?? [];
  const uses = e.usedIn.get(id) ?? [];
  const today = gameToday();
  const almanaxDays = (alm.data ?? []).filter((a) => a.item === id && a.d >= today).slice(0, 3);
  const keyFor = data.dungeons.filter((d) => d.keys?.some((k) => k.id === id));

  return (
    <div className="page">
      <EncTabs active="items" />
      <header className="page-head item-head">
        <img src={itemIcon(it.icon)} alt="" width="72" height="72" />
        <div>
          <div className="kicker">
            {t(e.meta.types[it.t])} · Lvl {it.lvl}
          </div>
          <h1>{t(it.n)}</h1>
          <div className="facts">
            {set && (
              <Link to={`/set/${set.id}`} className="chip">
                🧩 {t(set.n)}
              </Link>
            )}
            {keyFor.map((d) => (
              <Link key={d.id} to={`/dungeon/${d.id}`} className="chip">
                🗝️ Key for {t(d.n)}
              </Link>
            ))}
          </div>
        </div>
      </header>

      {it.eff && (
        <section>
          <h2>Effects</h2>
          <Effects enc={e} list={it.eff} />
          {isEquippable(e, it) && (
            <div className="row" style={{ marginTop: '0.75rem' }}>
              <button onClick={() => setEquipped(builderActions.equipAuto(e, id))}>🛡️ Equip in build A</button>
              {equipped && (
                <Link to="/builder" className="muted">
                  Equipped in “{equipped}” →
                </Link>
              )}
            </div>
          )}
        </section>
      )}
      {it.crit && (
        <details className="crit">
          <summary>Conditions</summary>
          <code>{it.crit}</code>
        </details>
      )}

      {it.r && (
        <section>
          <h2>
            Recipe <span className="muted small">· {t(e.meta.jobs[it.r.j]) || 'Unknown job'}</span>
          </h2>
          <div className="ing-list">
            {it.r.i.map(([ing, q]) => (
              <ItemLink key={ing} enc={e} id={ing} qty={q} />
            ))}
          </div>
          <div className="row" style={{ marginTop: '0.75rem' }}>
            <button onClick={() => craftActions.add(id, 1)}>➕ Add to craft list</button>
            {craft.items[id] && (
              <Link to="/craft" className="muted">
                In craft list: {craft.items[id]}× →
              </Link>
            )}
          </div>
        </section>
      )}

      {almanaxDays.length > 0 && (
        <section>
          <h2>Almanax offering</h2>
          {almanaxDays.map((a) => (
            <div key={a.d} className="muted">
              {a.d} · {a.q}× · <Link to="/almanax">see Almanax</Link>
            </div>
          ))}
        </section>
      )}

      {drops.length > 0 && (
        <section>
          <h2>Dropped by</h2>
          <div className="drop-list">
            {drops.map(([mId, p1, p5]) => (
              <div key={mId} className="drop-row">
                <MonsterLink enc={e} id={mId} />
                <span className="drop-pct">{p1 === p5 ? `${p1}%` : `${p1}–${p5}%`}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {uses.length > 0 && (
        <section>
          <h2>Used in {uses.length} recipe{uses.length > 1 ? 's' : ''}</h2>
          <div className="ing-list">
            {(showAllUses ? uses : uses.slice(0, 30)).map((r) => (
              <ItemLink key={r} enc={e} id={r} />
            ))}
          </div>
          {!showAllUses && uses.length > 30 && (
            <button className="show-more" onClick={() => setShowAllUses(true)}>
              Show all {uses.length}
            </button>
          )}
        </section>
      )}
    </div>
  );
}

// ---------- sets ----------

export function SetsPage() {
  const enc = useEncyclopedia();
  const t = useT();
  const [f, setF] = useRemembered('sets');
  const [limit, setLimit] = useState(100);
  const results = useMemo(() => {
    if (!enc.data) return [];
    const list = f.q.trim()
      ? search(enc.data.sets, f.q, (s) => [s.n.en, s.n.fr ?? ''], 100000)
      : [...enc.data.sets].sort((a, b) => enc.data.setLevel.get(b.id) - enc.data.setLevel.get(a.id));
    return list.filter((s) => s.items.length);
  }, [enc.data, f.q]);
  if (!enc.data) return <Loading state={enc} />;
  const e = enc.data;
  return (
    <div className="page">
      <h1>Encyclopedia</h1>
      <EncTabs active="sets" />
      <input
        type="search"
        className="big-input"
        placeholder="Search sets…"
        value={f.q}
        onChange={(ev) => setF({ q: ev.target.value })}
      />
      <p className="muted">{results.length} sets</p>
      <div className="grid-list">
        {results.slice(0, limit).map((s) => (
          <Link key={s.id} to={`/set/${s.id}`} className="grid-card set-card">
            <div className="set-icons">
              {s.items.slice(0, 4).map((id) => (
                <img key={id} src={itemIcon(e.item.get(id)?.icon)} alt="" loading="lazy" width="28" height="28" />
              ))}
            </div>
            <div>
              <div className="grid-card-title">{t(s.n)}</div>
              <div className="muted small">
                Lvl {e.setLevel.get(s.id)} · {s.items.length} items
              </div>
            </div>
          </Link>
        ))}
      </div>
      <ShowMore shown={limit} total={results.length} onMore={() => setLimit((l) => l + 200)} />
    </div>
  );
}

export function SetPage({ id }) {
  const enc = useEncyclopedia();
  const t = useT();
  if (!enc.data) return <Loading state={enc} />;
  const e = enc.data;
  const s = e.set.get(id);
  if (!s) return <NotFound what="Set" />;
  return (
    <div className="page">
      <EncTabs active="sets" />
      <header className="page-head">
        <div className="kicker">
          Set · Lvl {e.setLevel.get(id)} · {s.items.length} items
        </div>
        <h1>{t(s.n)}</h1>
      </header>
      <h2>Items</h2>
      <div className="set-items">
        {s.items.map((itemId) => {
          const it = e.item.get(itemId);
          return (
            <div key={itemId} className="set-item">
              <ItemLink enc={e} id={itemId} />
              <span className="muted small">
                {t(e.meta.types[it?.t])} · Lvl {it?.lvl}
              </span>
            </div>
          );
        })}
      </div>
      <h2>Set bonuses</h2>
      <div className="bonus-list">
        {s.b.map((list, n) =>
          list.length ? (
            <div key={n} className="bonus">
              <div className="bonus-head">{n + 1} items</div>
              <Effects enc={e} list={list} />
            </div>
          ) : null,
        )}
      </div>
    </div>
  );
}

// ---------- monsters ----------

export function MonstersPage() {
  const enc = useEncyclopedia();
  const t = useT();
  const [f, setF] = useRemembered('monsters');
  const [limit, setLimit] = useState(100);
  const results = useMemo(() => {
    if (!enc.data) return [];
    let list = enc.data.monsters.filter((m) => !f.race || m.race === Number(f.race));
    if (f.q.trim()) list = search(list, f.q, (m) => [m.n.en, m.n.fr ?? ''], 100000);
    else list = [...list].sort((a, b) => (a.lv?.[0] ?? 0) - (b.lv?.[0] ?? 0));
    return list;
  }, [enc.data, f]);
  if (!enc.data) return <Loading state={enc} />;
  const e = enc.data;
  const races = [...new Set(e.monsters.map((m) => m.race))]
    .filter((r) => e.meta.races[r])
    .sort((a, b) => t(e.meta.races[a]).localeCompare(t(e.meta.races[b])));
  return (
    <div className="page">
      <h1>Encyclopedia</h1>
      <EncTabs active="monsters" />
      <div className="filters">
        <input
          type="search"
          className="big-input"
          placeholder="Search monsters…"
          value={f.q}
          onChange={(ev) => (setF({ q: ev.target.value }), setLimit(100))}
        />
        <select value={f.race} onChange={(ev) => setF({ race: ev.target.value })} aria-label="Family">
          <option value="">All families</option>
          {races.map((r) => (
            <option key={r} value={r}>
              {t(e.meta.races[r])}
            </option>
          ))}
        </select>
      </div>
      <p className="muted">{results.length} monsters</p>
      <div className="grid-list">
        {results.slice(0, limit).map((m) => (
          <Link key={m.id} to={`/monster/${m.id}`} className="grid-card">
            <img src={monsterImg(m.gfx)} alt="" loading="lazy" width="40" height="40" />
            <div>
              <div className="grid-card-title">
                {t(m.n)} {m.boss && <span className="badge target">Boss</span>}
                {m.mini && <span className="badge">Archmonster</span>}
              </div>
              <div className="muted small">
                {t(e.meta.races[m.race])}
                {m.lv ? ` · Lvl ${m.lv[0]}${m.lv[1] !== m.lv[0] ? `–${m.lv[1]}` : ''}` : ''}
              </div>
            </div>
          </Link>
        ))}
      </div>
      <ShowMore shown={limit} total={results.length} onMore={() => setLimit((l) => l + 200)} />
    </div>
  );
}

export function MonsterPage({ id }) {
  const enc = useEncyclopedia();
  const data = useData();
  const t = useT();
  if (!enc.data) return <Loading state={enc} />;
  const e = enc.data;
  const m = e.monster.get(id);
  if (!m) return <NotFound what="Monster" />;
  const dungeons = data.dungeons.filter((d) => d.bosses.some((b) => b.id === id) || d.monsters?.some((x) => x.id === id));
  const drops = [...(m.d ?? [])].sort((a, b) => b[2] - a[2]);
  return (
    <div className="page">
      <EncTabs active="monsters" />
      <header className="page-head item-head">
        <img src={monsterImg(m.gfx)} alt="" width="96" height="96" />
        <div>
          <div className="kicker">
            {t(e.meta.races[m.race])}
            {m.lv ? ` · Lvl ${m.lv[0]}${m.lv[1] !== m.lv[0] ? `–${m.lv[1]}` : ''}` : ''}
          </div>
          <h1>
            {t(m.n)} {m.boss && <span className="badge target">Boss</span>}
          </h1>
          <div className="facts">
            {dungeons.map((d) => (
              <Link key={d.id} to={`/dungeon/${d.id}`} className="chip">
                ⚔️ {t(d.n)}
              </Link>
            ))}
          </div>
        </div>
      </header>
      {m.sub?.length > 0 && (
        <section>
          <h2>Areas</h2>
          <p className="muted">
            {m.sub
              .map((s) => data.subareas[s] && t(data.subareas[s]))
              .filter(Boolean)
              .join(' · ')}
          </p>
        </section>
      )}
      {drops.length > 0 && (
        <section>
          <h2>Drops</h2>
          <div className="drop-list">
            {drops.map(([itemId, p1, p5]) => (
              <div key={itemId} className="drop-row">
                <ItemLink enc={e} id={itemId} />
                <span className="drop-pct">{p1 === p5 ? `${p1}%` : `${p1}–${p5}%`}</span>
              </div>
            ))}
          </div>
          <p className="muted small">Base drop rates for the lowest–highest monster grade, before prospecting.</p>
        </section>
      )}
    </div>
  );
}

// ---------- craft calculator ----------

/** Totals the raw ingredients for the craft list, optionally breaking intermediate crafts down. */
function craftTotals(e, list, expand) {
  const raw = new Map();
  const intermediate = new Map();
  const jobs = new Map();
  const add = (id, qty, depth) => {
    const it = e.item.get(id);
    const ings = it?.r?.i;
    const breakDown = ings?.length && (depth === 0 || (expand && depth < 8));
    if (!breakDown) {
      raw.set(id, (raw.get(id) ?? 0) + qty);
      return;
    }
    if (depth > 0) intermediate.set(id, (intermediate.get(id) ?? 0) + qty);
    jobs.set(it.r.j, Math.max(jobs.get(it.r.j) ?? 0, it.lvl));
    for (const [ing, q] of ings) add(ing, q * qty, depth + 1);
  };
  for (const [id, qty] of Object.entries(list)) add(Number(id), qty, 0);
  return { raw, intermediate, jobs };
}

export function CraftPage() {
  const enc = useEncyclopedia();
  const craft = useCraft();
  const t = useT();
  const [copied, setCopied] = useState(false);
  if (!enc.data) return <Loading state={enc} />;
  const e = enc.data;
  const entries = Object.entries(craft.items).filter(([id]) => e.item.has(Number(id)));
  const { raw, intermediate, jobs } = craftTotals(e, craft.items, craft.expand);
  const rawList = [...raw.entries()].sort((a, b) => t(e.item.get(a[0])?.n).localeCompare(t(e.item.get(b[0])?.n)));
  const haveCount = rawList.filter(([id]) => craft.have[id]).length;

  const copy = () => {
    const text = rawList.map(([id, q]) => `${q}x ${t(e.item.get(id)?.n)}`).join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="page">
      <h1>Craft calculator</h1>
      <p className="muted">Add the items you want to craft to get the full shopping list. Saved in this browser.</p>
      <SearchBox
        items={e.craftable}
        getTexts={(i) => [i.n.en, i.n.fr ?? '']}
        render={(i) => (
          <span className="sugg-item">
            <img src={itemIcon(i.icon)} alt="" width="28" height="28" />
            <span>
              {t(i.n)} <span className="muted">· Lvl {i.lvl}</span>
            </span>
          </span>
        )}
        onSelect={(i) => craftActions.add(i.id, 1)}
        placeholder="Add a craftable item…"
      />

      {entries.length === 0 ? (
        <p className="notice" style={{ marginTop: '1rem' }}>
          Your craft list is empty. Search above, or use “Add to craft list” on an item page.
        </p>
      ) : (
        <>
          <h2>To craft</h2>
          <div className="craft-list">
            {entries.map(([id, qty]) => (
              <div key={id} className="craft-row">
                <ItemLink enc={e} id={Number(id)} />
                <span className="muted small">{t(e.meta.jobs[e.item.get(Number(id)).r?.j])}</span>
                <div className="qty-input">
                  <button className="small" onClick={() => craftActions.setQty(id, qty - 1)} aria-label="Decrease">
                    −
                  </button>
                  <input
                    inputMode="numeric"
                    value={qty}
                    aria-label="Quantity"
                    onChange={(ev) => craftActions.setQty(id, Math.max(0, Number(ev.target.value.replace(/\D/g, '')) || 0))}
                  />
                  <button className="small" onClick={() => craftActions.setQty(id, qty + 1)} aria-label="Increase">
                    +
                  </button>
                  <button className="small danger" onClick={() => craftActions.setQty(id, 0)} aria-label="Remove">
                    ✕
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="toolbar">
            <h2>Ingredients</h2>
            <label className="inline">
              <input type="checkbox" checked={craft.expand} onChange={(ev) => craftActions.setExpand(ev.target.checked)} />
              Break down craftable ingredients
            </label>
            <button className="small" onClick={copy}>
              {copied ? '✓ Copied' : '📋 Copy list'}
            </button>
            <button className="small danger" onClick={() => confirm('Clear the whole craft list?') && craftActions.clear()}>
              Clear list
            </button>
          </div>
          <div className="progress-label muted">
            <span>Gathered</span>
            <span>
              {haveCount}/{rawList.length}
            </span>
          </div>
          <div className="ing-checklist">
            {rawList.map(([id, q]) => (
              <label key={id} className={`ing-check ${craft.have[id] ? 'done' : ''}`}>
                <input type="checkbox" checked={!!craft.have[id]} onChange={() => craftActions.toggleHave(id)} />
                <ItemLink enc={e} id={id} qty={q} />
                {e.item.get(id)?.r && !craft.expand && <span className="badge">craftable</span>}
              </label>
            ))}
          </div>

          {intermediate.size > 0 && (
            <>
              <h2>Intermediate crafts</h2>
              <div className="ing-list">
                {[...intermediate.entries()].map(([id, q]) => (
                  <ItemLink key={id} enc={e} id={id} qty={q} />
                ))}
              </div>
            </>
          )}

          <h2>Professions needed</h2>
          <div className="chips">
            {[...jobs.entries()].map(([j, lvl]) => (
              <span key={j} className="chip">
                {t(e.meta.jobs[j]) || `Job ${j}`} · lvl {lvl}+
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- almanax ----------

export function AlmanaxCard({ day, big }) {
  const t = useT();
  const locale = useLang() === 'fr' ? 'fr-FR' : 'en-GB';
  const date = new Date(`${day.d}T12:00:00`);
  return (
    <div className={`almanax-card ${big ? 'big' : ''}`}>
      <div className="almanax-date">
        <span className="dow">{date.toLocaleDateString(locale, { weekday: 'short' })}</span>
        <span className="dom">{date.getDate()}</span>
        <span className="mon">{date.toLocaleDateString(locale, { month: 'short' })}</span>
      </div>
      <div className="almanax-body">
        <div className="almanax-bonus-type">{t(day.bt)}</div>
        <div className="almanax-bonus">{t(day.b)}</div>
        <div className="almanax-offering">
          {day.img && <img src={day.img} alt="" width="32" height="32" loading="lazy" />}
          <span>
            Offering: <strong>{day.q}×</strong>{' '}
            {day.item ? <Link to={`/item/${day.item}`}>{t(day.n)}</Link> : t(day.n)}
          </span>
          {day.k ? <span className="muted small">· {day.k.toLocaleString(locale)} kamas</span> : null}
        </div>
      </div>
    </div>
  );
}

export function AlmanaxPage() {
  const alm = useAlmanax();
  const t = useT();
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(30);
  if (!alm.data) return <Loading state={alm} what="Almanax" />;
  const today = gameToday();
  const upcoming = alm.data.filter((a) => a.d >= today);
  const filtered = q.trim()
    ? search(upcoming, q, (a) => [t(a.n), t(a.b), t(a.bt), a.n.en ?? '', a.n.fr ?? ''], 100000).sort((a, b) =>
        a.d.localeCompare(b.d),
      )
    : upcoming;
  const [first, ...rest] = filtered;
  return (
    <div className="page">
      <h1>Almanax</h1>
      <p className="muted">Daily offering and bonus. Search for an item or a bonus to find its next dates.</p>
      <input
        type="search"
        className="big-input"
        placeholder="Search offering or bonus (e.g. wisdom, Snowdrop)…"
        value={q}
        onChange={(e) => (setQ(e.target.value), setLimit(30))}
      />
      {first && <AlmanaxCard day={first} big={!q.trim()} />}
      <div className="almanax-list">
        {rest.slice(0, limit).map((a) => (
          <AlmanaxCard key={a.d} day={a} />
        ))}
      </div>
      <ShowMore shown={limit} total={rest.length} onMore={() => setLimit((l) => l + 60)} />
      {!filtered.length && <p className="muted">No matching day in the next year.</p>}
    </div>
  );
}
