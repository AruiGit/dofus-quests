import { useData, achievementState } from '../data.js';
import { actions, useProgress } from '../store.js';
import { Link, ProgressBar, useT } from './common.jsx';

export function AchievementRow({ id }) {
  const data = useData();
  const t = useT();
  const progress = useProgress();
  const a = data.achievement.get(id);
  if (!a) return null;
  const st = achievementState(data, id, progress);
  return (
    <div className={`ach ${st.done ? 'done' : ''}`}>
      <label className="check" title={st.derived ? 'Completed through its quests' : 'Mark as done'}>
        <input type="checkbox" checked={st.done} disabled={st.derived && !st.manual} onChange={() => actions.toggleAch(id)} />
        <span className="box" aria-hidden />
      </label>
      <img src={`https://api.dofusdb.fr/img/achievements/${a.icon}.png`} alt="" loading="lazy" width="36" height="36" />
      <div className="ach-main">
        <div className="ach-title">
          <Link to={`/achievement/${id}`}>{t(a.n)}</Link>
          <span className="pts">{a.pts} pts</span>
        </div>
        <div className="muted ach-desc">{t(a.d)}</div>
        {st.trackable && <ProgressBar have={st.have} total={st.total} small />}
      </div>
    </div>
  );
}

export function AchievementList({ ids, title = 'Achievements' }) {
  const data = useData();
  const progress = useProgress();
  const list = ids.filter((id) => data.achievement.has(id));
  if (!list.length) return null;
  const done = list.filter((id) => achievementState(data, id, progress).done).length;
  return (
    <section className="achievements">
      <h2>{title}</h2>
      <ProgressBar have={done} total={list.length} label="Achievements completed" />
      <div className="ach-list">
        {list.map((id) => (
          <AchievementRow key={id} id={id} />
        ))}
      </div>
    </section>
  );
}

/** Achievements whose quest requirements touch the given chain. */
export function achievementsForChain(data, chain) {
  const ids = new Set();
  for (const q of chain) for (const a of data.achByQuest.get(q) ?? []) ids.add(a);
  return [...ids];
}
