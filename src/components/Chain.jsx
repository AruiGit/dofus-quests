import { useMemo, useState } from 'react';
import dagre from '@dagrejs/dagre';
import { useData, chainOf, tiersOf, nextQuests } from '../data.js';
import { actions, useProgress } from '../store.js';
import { Link, ProgressBar, useStartText, useT } from './common.jsx';

export function QuestCard({ id, isNext, isTarget, chainSet, showReq = true, highlightDungeon }) {
  const data = useData();
  const t = useT();
  const startText = useStartText();
  const progress = useProgress();
  const q = data.quest.get(id);
  const done = !!progress.quests[id];
  const start = startText(q);
  const reqs = q.req.filter((r) => data.quest.has(r));

  const markUpTo = () => {
    const ancestors = [...chainOf(data, [id])];
    const missing = ancestors.filter((a) => !progress.quests[a]).length;
    if (missing > 3 && !confirm(`Mark ${missing} quests (this one and everything before it) as done?`)) return;
    actions.setQuests(ancestors, true);
  };

  return (
    <div className={`quest ${done ? 'done' : ''} ${isNext ? 'next' : ''} ${isTarget ? 'target' : ''}`} id={`q-${id}`}>
      <label className="check" title={done ? 'Mark as not done' : 'Mark as done'}>
        <input type="checkbox" checked={done} onChange={() => actions.toggleQuest(id)} />
        <span className="box" aria-hidden />
      </label>
      <div className="quest-main">
        <div className="quest-title">
          <Link to={`/quest/${id}`}>{t(q.n)}</Link>
          {isNext && <span className="badge next">Next</span>}
          {isTarget && <span className="badge target">Goal</span>}
          {highlightDungeon != null && q.dng?.includes(highlightDungeon) && (
            <span className="badge dungeon">Dungeon</span>
          )}
          {q.rep && <span className="badge">Repeatable</span>}
          {q.ev && <span className="badge">Event</span>}
        </div>
        <div className="quest-meta">
          <span className="lvl">Lvl {q.lvl}</span>
          {start ? <span>📍 {start}</span> : <span className="muted">Start location unknown</span>}
        </div>
        {showReq && reqs.length > 0 && (
          <div className="quest-req">
            Requires:{' '}
            {reqs.map((r, i) => (
              <span key={r}>
                {i > 0 && ', '}
                <a
                  href={chainSet?.has(r) ? `#q-${r}` : `#/quest/${r}`}
                  onClick={(e) => {
                    if (!chainSet?.has(r)) return;
                    e.preventDefault();
                    document.getElementById(`q-${r}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className={progress.quests[r] ? 'req-done' : ''}
                >
                  {t(data.quest.get(r).n)}
                </a>
              </span>
            ))}
          </div>
        )}
      </div>
      <button className="ghost small" onClick={markUpTo} title="Mark this quest and all its prerequisites as done">
        ✓ up to here
      </button>
    </div>
  );
}

/** Full prerequisite chain leading to `targets`, as a tiered list or a diagram. */
export function ChainView({ targets, highlightDungeon }) {
  const data = useData();
  const progress = useProgress();
  const [view, setView] = useState('list');
  const [hideDone, setHideDone] = useState(false);
  const chain = useMemo(() => chainOf(data, targets), [data, targets]);
  const tiers = useMemo(() => tiersOf(data, chain), [data, chain]);
  const next = nextQuests(data, chain, progress.quests);
  const nextSet = new Set(next);
  const targetSet = new Set(targets);
  const doneCount = [...chain].filter((id) => progress.quests[id]).length;

  if (!chain.size) return <p className="muted">No quest data for this chain.</p>;

  return (
    <section className="chain">
      <ProgressBar have={doneCount} total={chain.size} label="Quest chain progress" />
      {next.length > 0 ? (
        <div className="next-box">
          <strong>Next to do:</strong>{' '}
          {next.slice(0, 6).map((id, i) => (
            <span key={id}>
              {i > 0 && ' · '}
              <a
                href={`#q-${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  setView('list');
                  setHideDone(false);
                  setTimeout(() => document.getElementById(`q-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
                }}
              >
                <QuestName id={id} />
              </a>
            </span>
          ))}
          {next.length > 6 && <span className="muted"> +{next.length - 6} more</span>}
        </div>
      ) : (
        <div className="next-box complete">🎉 Chain complete!</div>
      )}

      <div className="toolbar">
        <div className="segmented">
          <button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')}>
            List
          </button>
          <button className={view === 'diagram' ? 'on' : ''} onClick={() => setView('diagram')}>
            Diagram
          </button>
        </div>
        {view === 'list' && (
          <label className="inline">
            <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide done
          </label>
        )}
        <span className="muted">{chain.size} quests</span>
      </div>

      {view === 'list' ? (
        <ol className="tiers">
          {tiers.map((tier, i) => {
            const shown = hideDone ? tier.filter((id) => !progress.quests[id]) : tier;
            if (!shown.length) return null;
            const tierDone = tier.every((id) => progress.quests[id]);
            return (
              <li key={i} className={`tier ${tierDone ? 'tier-done' : ''}`}>
                <div className="tier-head">Step {i + 1}</div>
                {shown.map((id) => (
                  <QuestCard
                    key={id}
                    id={id}
                    isNext={nextSet.has(id)}
                    isTarget={targetSet.has(id)}
                    chainSet={chain}
                    highlightDungeon={highlightDungeon}
                  />
                ))}
              </li>
            );
          })}
        </ol>
      ) : (
        <Diagram chain={chain} nextSet={nextSet} targetSet={targetSet} />
      )}
    </section>
  );
}

function QuestName({ id }) {
  const data = useData();
  const t = useT();
  return t(data.quest.get(id).n);
}

const NODE_W = 190;
const NODE_H = 54;

function Diagram({ chain, nextSet, targetSet }) {
  const data = useData();
  const t = useT();
  const progress = useProgress();
  const [selected, setSelected] = useState(null);

  const layout = useMemo(() => {
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: 'TB', nodesep: 24, ranksep: 46, marginx: 12, marginy: 12 });
    g.setDefaultEdgeLabel(() => ({}));
    for (const id of chain) g.setNode(String(id), { width: NODE_W, height: NODE_H });
    for (const id of chain) for (const r of data.quest.get(id).req) if (chain.has(r)) g.setEdge(String(r), String(id));
    dagre.layout(g);
    return {
      nodes: g.nodes().map((n) => ({ id: Number(n), ...g.node(n) })),
      edges: g.edges().map((e) => ({ key: `${e.v}-${e.w}`, from: Number(e.v), points: g.edge(e).points })),
      width: g.graph().width,
      height: g.graph().height,
    };
  }, [data, chain]);

  const clip = (s, n = 26) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

  return (
    <>
      <p className="muted hint">Click a quest to open its details. Scroll the diagram to explore.</p>
      <div className="diagram">
        <svg width={layout.width} height={layout.height}>
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" className="arrow-head" />
            </marker>
          </defs>
          {layout.edges.map((e) => (
            <polyline
              key={e.key}
              points={e.points.map((p) => `${p.x},${p.y}`).join(' ')}
              className={`edge ${progress.quests[e.from] ? 'edge-done' : ''}`}
              markerEnd="url(#arrow)"
            />
          ))}
          {layout.nodes.map((n) => {
            const q = data.quest.get(n.id);
            const cls = [
              'node',
              progress.quests[n.id] && 'done',
              nextSet.has(n.id) && 'next',
              targetSet.has(n.id) && 'target',
              selected === n.id && 'selected',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <g
                key={n.id}
                className={cls}
                transform={`translate(${n.x - NODE_W / 2},${n.y - NODE_H / 2})`}
                onClick={() => setSelected(n.id)}
              >
                <title>{t(q.n)}</title>
                <rect width={NODE_W} height={NODE_H} rx="8" />
                <text x="10" y="22" className="node-title">
                  {progress.quests[n.id] ? '✓ ' : ''}
                  {clip(t(q.n))}
                </text>
                <text x="10" y="41" className="node-sub">
                  Lvl {q.lvl}
                  {nextSet.has(n.id) ? ' · NEXT' : ''}
                  {targetSet.has(n.id) ? ' · GOAL' : ''}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {selected != null && (
        <div className="diagram-detail">
          <QuestCard id={selected} isNext={nextSet.has(selected)} isTarget={targetSet.has(selected)} />
        </div>
      )}
    </>
  );
}
