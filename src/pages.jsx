import { useMemo, useRef, useState } from 'react';
import { useData, chainOf, search, achievementState, ALIGNMENTS } from './data.js';
import { actions, navigate, useProgress, useProgressState, useRoute } from './store.js';
import { Link, ProgressBar, SearchBox, goDungeon, useStartText, useT } from './components/common.jsx';
import { ChainView, QuestCard } from './components/Chain.jsx';
import { AchievementList, AchievementRow, achievementsForChain } from './components/Achievements.jsx';
import { itemIcon, monsterImg } from './encyclopedia.js';
import { AlmanaxToday } from './encyclopediaPages.jsx';

function useDungeonSearchProps() {
  const data = useData();
  const t = useT();
  return {
    items: data.dungeons,
    getTexts: (d) => [d.n.en, d.n.fr, ...d.bosses.flatMap((b) => [b.n.en, b.n.fr])],
    render: (d) => (
      <span className="sugg">
        <span>{t(d.n)}</span>
        <span className="muted">
          {d.bosses.map((b) => t(b.n)).join(', ')} · Lvl {d.lvl}
        </span>
      </span>
    ),
    onSelect: goDungeon,
  };
}

/**
 * Quest lines of a dungeon (one per quest requiring it), required ones first, shortest first.
 * Event and repeatable lines (e.g. the Tiwotokar/Tiwagrum/Tiwaapi Simulation events) are optional:
 * they are listed but don't count towards completing the dungeon.
 */
function dungeonTargets(data, d) {
  return d.quests
    .filter((id) => data.quest.has(id))
    .map((id) => {
      const q = data.quest.get(id);
      return { id, size: chainOf(data, [id]).size, opt: !!(q.ev || q.rep) };
    })
    .sort((a, b) => a.opt - b.opt || a.size - b.size || a.id - b.id);
}

/** Completion of a dungeon's quest lines for the given progress. */
function dungeonStatus(data, d, progress) {
  const lines = dungeonTargets(data, d).map((x) => ({
    ...x,
    done: [...chainOf(data, [x.id])].every((q) => progress.quests[q]),
  }));
  // If a dungeon only has optional lines, those count (otherwise it could never be completed).
  const counted = lines.some((x) => !x.opt) ? lines.filter((x) => !x.opt) : lines;
  const chain = counted.length ? chainOf(data, counted.map((x) => x.id)) : null;
  return {
    lines,
    counted,
    optional: lines.length - counted.length,
    linesDone: counted.filter((x) => x.done).length,
    chain,
    have: chain ? [...chain].filter((q) => progress.quests[q]).length : 0,
    complete: counted.length > 0 && counted.every((x) => x.done),
  };
}

export function Home() {
  const data = useData();
  const t = useT();
  const progress = useProgress();
  const searchProps = useDungeonSearchProps();
  const [onlyQuests, setOnlyQuests] = useState(true);
  const list = data.dungeons.filter((d) => !onlyQuests || d.quests.length);

  return (
    <div className="page">
      <section className="hero">
        <h1>Find a dungeon</h1>
        <p className="muted">See the full quest chain that leads to it, the achievements it unlocks, and track your progress.</p>
        <SearchBox {...searchProps} placeholder="Dungeon or boss name…" autoFocus />
        <AlignmentNote />
      </section>
      <AlmanaxToday />

      <div className="toolbar">
        <h2>All dungeons</h2>
        <label className="inline">
          <input type="checkbox" checked={onlyQuests} onChange={(e) => setOnlyQuests(e.target.checked)} /> Only with a quest chain
        </label>
      </div>
      <div className="dungeon-grid">
        {list.map((d) => {
          // A dungeon is complete only when every required quest line leading to it is done.
          const { counted, optional, linesDone, chain: all, have, complete } = dungeonStatus(data, d, progress);
          return (
            <Link key={d.id} to={`/dungeon/${d.id}`} className={`dungeon-card ${complete ? 'complete' : ''}`}>
              <div className="dungeon-card-head">
                <strong>
                  {complete && '✓ '}
                  {t(d.n)}
                </strong>
                <span className="lvl">Lvl {d.lvl}</span>
              </div>
              <div className="muted">{d.bosses.map((b) => t(b.n)).join(', ') || '—'}</div>
              {all ? (
                <>
                  <div className="lines">
                    <span>
                      {counted.length} quest line{counted.length > 1 ? 's' : ''}
                      {optional > 0 && <span className="muted"> (+{optional} optional)</span>}
                    </span>
                    <span className={complete ? 'ok' : linesDone ? 'partial' : 'muted'}>
                      {linesDone}/{counted.length} done
                    </span>
                  </div>
                  <ProgressBar have={have} total={all.size} small />
                </>
              ) : (
                <div className="muted small">No quest chain</div>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function DungeonPage({ id }) {
  const data = useData();
  const t = useT();
  const route = useRoute();
  const progress = useProgress();
  const d = data.dungeon.get(id);
  const status = d ? dungeonStatus(data, d, progress) : null;
  const targets = status?.lines ?? [];
  const wanted = Number(route.params.get('target'));
  const target = targets.find((x) => x.id === wanted)?.id ?? targets[0]?.id;
  const targetArr = useMemo(() => (target != null ? [target] : []), [target]);
  const chain = useMemo(() => chainOf(data, targetArr), [data, targetArr]);
  if (!d) return <NotFound what="Dungeon" />;

  const chainAchs = achievementsForChain(data, chain).filter((a) => !d.ach.includes(a));

  return (
    <div className="page">
      <header className="page-head">
        <div className="kicker">Dungeon · Lvl {d.lvl}</div>
        <h1>{t(d.n)}</h1>
        <div className="facts">
          {d.sub != null && data.subareas[d.sub] && <span>📍 {t(data.subareas[d.sub])}</span>}
          {d.entrance && (
            <span>
              🚪 Entrance [{d.entrance.x},{d.entrance.y}]
              {d.entrance.sub != null && data.subareas[d.entrance.sub] && d.entrance.sub !== d.sub
                ? ` · ${t(data.subareas[d.entrance.sub])}`
                : ''}
            </span>
          )}
          <span>Min. level {d.minLvl}</span>
          {d.rooms ? <span>{d.rooms} rooms</span> : null}
        </div>
      </header>

      <section className="dungeon-details">
        <div className="detail-block">
          <h3>Boss{d.bosses.length > 1 ? 'es' : ''}</h3>
          {d.bosses.map((b) => (
            <Link key={b.id} to={`/monster/${b.id}`} className="item-link">
              {b.gfx != null && <img src={monsterImg(b.gfx)} alt="" width="40" height="40" loading="lazy" />}
              <span>
                {t(b.n)} {b.lvl ? <span className="muted">· lvl {b.lvl}</span> : null}
              </span>
            </Link>
          ))}
        </div>
        {d.keys?.length > 0 && (
          <div className="detail-block">
            <h3>Key</h3>
            {d.keys.map((k) => (
              <Link key={k.id} to={`/item/${k.id}`} className="item-link">
                {k.icon != null && <img src={itemIcon(k.icon)} alt="" width="40" height="40" loading="lazy" />}
                <span>
                  {k.qty > 1 ? `${k.qty}× ` : ''}
                  {t(k.n)}
                </span>
              </Link>
            ))}
          </div>
        )}
        {d.monsters?.length > 0 && (
          <div className="detail-block wide">
            <h3>Monsters</h3>
            <div className="monster-chips">
              {d.monsters.map((m) => (
                <Link key={m.id} to={`/monster/${m.id}`} className="item-link small">
                  {m.gfx != null && <img src={monsterImg(m.gfx)} alt="" width="28" height="28" loading="lazy" />}
                  <span>
                    {t(m.n)}
                    {m.lv ? <span className="muted"> · {m.lv[0] === m.lv[1] ? m.lv[0] : `${m.lv[0]}–${m.lv[1]}`}</span> : null}
                    {m.mini ? <span className="badge">Arch</span> : null}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      {targets.length === 0 ? (
        <p className="notice">No quest requires defeating this dungeon.</p>
      ) : (
        <>
          {targets.length > 1 && (
            <div className="targets">
              <div className="muted">
                {status.counted.length} quest line{status.counted.length > 1 ? 's lead' : ' leads'} to this dungeon (
                {status.linesDone}/{status.counted.length} done)
                {status.optional > 0 && `, plus ${status.optional} optional event/repeatable line(s) that don't count`}
                . Showing the chain to:
              </div>
              <div className="chips">
                {targets.map((x) => (
                  <button
                    key={x.id}
                    className={`chip ${x.id === target ? 'on' : ''} ${x.done ? 'chip-done' : ''} ${
                      x.opt && status.optional ? 'chip-opt' : ''
                    }`}
                    onClick={() => navigate(`/dungeon/${id}?target=${x.id}`)}
                  >
                    {x.done && '✓ '}
                    {t(data.quest.get(x.id).n)} <span className="muted">({x.size})</span>
                    {x.opt && status.optional > 0 && <span className="badge opt">optional</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <h2>Quest chain</h2>
          <ChainView targets={targetArr} highlightDungeon={id} />
        </>
      )}

      <AchievementList ids={d.ach} title="Dungeon achievements" />
      <AchievementList ids={chainAchs} title="Achievements progressed by this chain" />
    </div>
  );
}

export function QuestPage({ id }) {
  const data = useData();
  const t = useT();
  const startText = useStartText();
  const q = data.quest.get(id);
  const targets = useMemo(() => [id], [id]);
  if (!q) {
    const hiddenQ = data.allQuest.get(id);
    if (!hiddenQ) return <NotFound what="Quest" />;
    return (
      <div className="page">
        <div className="kicker">Quest · Lvl {hiddenQ.lvl}</div>
        <h1>{t(hiddenQ.n)}</h1>
        <p className="notice">
          This quest is not available to your character&apos;s alignment, so it is hidden from chains and lists. You can
          change the alignment on the <Link to="/characters">Characters</Link> page.
        </p>
      </div>
    );
  }
  const unlocks = data.unlocks.get(id) ?? [];
  const achs = data.achByQuest.get(id) ?? [];
  const cat = data.categories.quest[q.cat];

  return (
    <div className="page">
      <header className="page-head">
        <div className="kicker">
          Quest · Lvl {q.lvl}
          {cat ? ` · ${t(cat)}` : ''}
        </div>
        <h1>{t(q.n)}</h1>
        <div className="facts">
          <span>📍 {startText(q) ?? 'Start location unknown'}</span>
          {q.dng?.map((dId) => (
            <Link key={dId} to={`/dungeon/${dId}`} className="chip">
              ⚔️ {t(data.dungeon.get(dId)?.n) || `Dungeon ${dId}`}
            </Link>
          ))}
        </div>
        {q.crit && (
          <details className="crit">
            <summary>Raw start condition</summary>
            <code>{q.crit}</code>
            <p className="muted small">
              Qf = quest finished, Qa = quest active, Qc = quest can be started, PL = character level, “|” = or, “!” = not.
            </p>
          </details>
        )}
      </header>

      <h2>Chain to this quest</h2>
      <ChainView targets={targets} />

      {unlocks.length > 0 && (
        <section>
          <h2>Unlocks</h2>
          {unlocks.map((u) => (
            <QuestCard key={u} id={u} showReq={false} />
          ))}
        </section>
      )}
      <AchievementList ids={achs} title="Achievements requiring this quest" />
    </div>
  );
}

export function AchievementPage({ id }) {
  const data = useData();
  const t = useT();
  const a = data.achievement.get(id);
  const targets = useMemo(() => a?.quests ?? [], [a]);
  if (!a) return <NotFound what="Achievement" />;
  const cat = data.categories.achievement[a.cat];

  return (
    <div className="page">
      <header className="page-head">
        <div className="kicker">
          Achievement · {a.pts} pts{cat ? ` · ${t(cat)}` : ''}
        </div>
        <h1>{t(a.n)}</h1>
        <p className="muted">{t(a.d)}</p>
        <div className="facts">
          {a.dng?.map((dId) => (
            <Link key={dId} to={`/dungeon/${dId}`} className="chip">
              ⚔️ {t(data.dungeon.get(dId)?.n)}
            </Link>
          ))}
        </div>
        <AchievementRow id={id} />
      </header>

      {a.achs.length > 0 && <AchievementList ids={a.achs} title="Required achievements" />}
      {a.quests.length > 0 && (
        <>
          <h2>Quests for this achievement</h2>
          <ChainView targets={targets} />
        </>
      )}
    </div>
  );
}

export function QuestsPage() {
  const data = useData();
  const route = useRoute();
  const [q, setQ] = useState(route.params.get('q') ?? '');
  const results = useMemo(
    () => search(data.quests, q, (x) => [x.n.en, x.n.fr, String(x.id)], 60),
    [data, q],
  );
  return (
    <div className="page">
      <h1>Quests</h1>
      <input
        type="search"
        className="big-input"
        placeholder="Search quests by name…"
        value={q}
        autoFocus
        onChange={(e) => setQ(e.target.value)}
      />
      {q.trim() && <p className="muted">{results.length === 60 ? 'First 60 results' : `${results.length} results`}</p>}
      {results.map((x) => (
        <QuestCard key={x.id} id={x.id} showReq={false} />
      ))}
    </div>
  );
}

/** Achievements of a category including all of its sub-categories. */
function achsInCat(data, c) {
  return [...(data.achByCat.get(c) ?? []), ...(data.catChildren.get(c) ?? []).flatMap((ch) => achsInCat(data, ch))];
}

export function AchievementsPage() {
  const data = useData();
  const t = useT();
  const route = useRoute();
  const progress = useProgress();
  const [q, setQ] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const cats = data.categories.achievement;

  const results = useMemo(
    () => search(data.achievements, q, (x) => [x.n.en, x.n.fr, x.d.en ?? '', x.d.fr ?? ''], 100),
    [data, q],
  );
  const doneSet = useMemo(
    () => new Set(data.achievements.filter((a) => achievementState(data, a.id, progress).done).map((a) => a.id)),
    [data, progress],
  );
  const stats = (ids) => {
    let done = 0;
    let pts = 0;
    let totalPts = 0;
    for (const id of ids) {
      const p = data.achievement.get(id).pts ?? 0;
      totalPts += p;
      if (doneSet.has(id)) {
        done++;
        pts += p;
      }
    }
    return { done, total: ids.length, pts, totalPts };
  };

  // Selected category; a parent without its own achievements opens its first sub-category, like in game.
  let sel = Number(route.params.get('cat'));
  if (!cats[sel]) sel = data.catTops[0];
  if (!data.achByCat.get(sel)?.length && data.catChildren.get(sel)?.length) sel = data.catChildren.get(sel)[0];
  const top = cats[sel].parent || sel;
  const go = (c) => navigate(`/achievements?cat=${c}`);

  const overall = stats(data.achievements.map((a) => a.id));
  const own = data.achByCat.get(sel) ?? [];
  const selStats = stats(own);
  const shown = hideDone ? own.filter((id) => !doneSet.has(id)) : own;
  const subs = data.catChildren.get(top) ?? [];

  return (
    <div className="page">
      <h1>Achievements</h1>
      <ProgressBar have={overall.done} total={overall.total} label={`All achievements · ${overall.pts} / ${overall.totalPts} pts`} />
      <input
        type="search"
        className="big-input"
        placeholder="Search all achievements…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      {q.trim() ? (
        <>
          <p className="muted">{results.length === 100 ? 'First 100 results' : `${results.length} results`}</p>
          <div className="ach-list">
            {results.map((x) => (
              <AchievementRow key={x.id} id={x.id} />
            ))}
          </div>
        </>
      ) : (
        <div className="ach-browser">
          <div className="cat-mobile">
            <select value={top} onChange={(e) => go(e.target.value)} aria-label="Category">
              {data.catTops.map((c) => (
                <option key={c} value={c}>
                  {t(cats[c])} ({stats(achsInCat(data, c)).done}/{achsInCat(data, c).length})
                </option>
              ))}
            </select>
            {subs.length > 0 && (
              <select value={sel} onChange={(e) => go(e.target.value)} aria-label="Sub-category">
                {data.achByCat.get(top)?.length > 0 && <option value={top}>{t(cats[top])} (general)</option>}
                {subs.map((c) => (
                  <option key={c} value={c}>
                    {t(cats[c])} ({stats(achsInCat(data, c)).done}/{achsInCat(data, c).length})
                  </option>
                ))}
              </select>
            )}
          </div>

          <aside className="cat-tree">
            {data.catTops.map((c) => {
              const s = stats(achsInCat(data, c));
              const open = c === top;
              return (
                <div key={c} className="cat-group">
                  <button className={`cat ${c === sel ? 'on' : ''} ${open ? 'open' : ''}`} onClick={() => go(c)}>
                    <span>{t(cats[c])}</span>
                    <span className="cat-count">
                      {s.done}/{s.total}
                    </span>
                  </button>
                  {open &&
                    (data.catChildren.get(c) ?? []).map((ch) => {
                      const cs = stats(achsInCat(data, ch));
                      return (
                        <button key={ch} className={`cat sub ${ch === sel ? 'on' : ''}`} onClick={() => go(ch)}>
                          <span>{t(cats[ch])}</span>
                          <span className={`cat-count ${cs.done === cs.total && cs.total ? 'full' : ''}`}>
                            {cs.done}/{cs.total}
                          </span>
                        </button>
                      );
                    })}
                </div>
              );
            })}
          </aside>

          <section className="cat-content">
            <div className="kicker">{sel !== top ? `${t(cats[top])} ›` : 'Category'}</div>
            <h2 className="cat-title">{t(cats[sel])}</h2>
            <ProgressBar
              have={selStats.done}
              total={selStats.total}
              label={`${selStats.pts} / ${selStats.totalPts} pts`}
            />
            <label className="inline">
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide done
            </label>
            <div className="ach-list">
              {shown.map((id) => (
                <AchievementRow key={id} id={id} />
              ))}
            </div>
            {own.length === 0 && <p className="muted">No achievements in this category.</p>}
          </section>
        </div>
      )}
    </div>
  );
}

function AlignmentNote() {
  const data = useData();
  const progress = useProgress();
  const al = ALIGNMENTS[progress.align];
  return (
    <p className="muted small align-note">
      {al ? (
        <>
          Showing quests for <strong>{al.label}</strong> · {data.hiddenCount} quests of other alignments hidden ·{' '}
          <Link to="/characters">change</Link>
        </>
      ) : (
        <>
          Alignment not set: all faction quests are shown. <Link to="/characters">Set Bonta / Brakmar</Link> to hide
          the other side.
        </>
      )}
    </p>
  );
}

function AlignmentSelect({ value, onChange }) {
  return (
    <label className="align-select">
      <span className="muted small">Alignment</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not set (show all quests)</option>
        {Object.entries(ALIGNMENTS).map(([k, v]) => (
          <option key={k} value={k}>
            {v.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function CharactersPage() {
  const data = useData();
  const state = useProgressState();
  const fileRef = useRef(null);
  const [msg, setMsg] = useState(null);

  const doExport = () => {
    const blob = new Blob([actions.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dofus-quests-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const doImport = async (file) => {
    try {
      const text = await file.text();
      const replace = confirm(
        'Replace ALL current characters with the imported ones?\n\nOK = replace everything\nCancel = add imported characters next to the existing ones',
      );
      const n = actions.importJson(text, replace ? 'replace' : 'merge');
      setMsg({ ok: true, text: `Imported ${n} character(s).` });
    } catch (e) {
      setMsg({ ok: false, text: `Import failed: ${e.message}` });
    }
  };

  return (
    <div className="page">
      <h1>Characters & progress</h1>
      <p className="muted">Progress is saved in this browser only. Use export/import to back it up or move it to another device.</p>
      <p className="muted">
        Set each character&apos;s alignment to hide quests it can never take: the other faction&apos;s alignment quests
        and faction variants (e.g. Frigost&apos;s Destiny / Fate / Rivalry). Neutral hides every quest that needs a
        faction.
      </p>
      <div className="char-list">
        {state.chars.map((c) => {
          const questsDone = Object.keys(c.quests).filter((k) => data.quest.has(Number(k))).length;
          const achDone = data.achievements.filter((a) => achievementState(data, a.id, c).done).length;
          return (
            <div key={c.id} className={`char ${c.id === state.active ? 'active' : ''}`}>
              <input
                className="char-name"
                value={c.name}
                aria-label="Character name"
                onChange={(e) => actions.renameChar(c.id, e.target.value)}
              />
              <AlignmentSelect value={c.align} onChange={(v) => actions.setAlign(c.id, v)} />
              <div className="muted small">
                {questsDone} quests · {achDone} achievements
              </div>
              <div className="char-actions">
                {c.id === state.active ? (
                  <span className="badge next">Active</span>
                ) : (
                  <button onClick={() => actions.switchChar(c.id)}>Switch to</button>
                )}
                <button
                  className="danger"
                  onClick={() => confirm(`Delete "${c.name}" and all of its progress?`) && actions.removeChar(c.id)}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="add-char"
        onSubmit={(e) => {
          e.preventDefault();
          const name = new FormData(e.target).get('name').trim();
          if (name) actions.addChar(name);
          e.target.reset();
        }}
      >
        <input name="name" placeholder="New character name" />
        <button type="submit">Add character</button>
      </form>

      <h2>Backup</h2>
      <div className="row">
        <button onClick={doExport}>⬇ Export progress (JSON)</button>
        <button onClick={() => fileRef.current.click()}>⬆ Import progress</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            if (e.target.files[0]) doImport(e.target.files[0]);
            e.target.value = '';
          }}
        />
      </div>
      {msg && <p className={msg.ok ? 'ok' : 'error'}>{msg.text}</p>}
    </div>
  );
}

export function NotFound({ what = 'Page' }) {
  return (
    <div className="page">
      <h1>{what} not found</h1>
      <Link to="/">← Back to dungeons</Link>
    </div>
  );
}
