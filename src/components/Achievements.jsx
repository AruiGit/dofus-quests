import { useData, achievementState, chainOf } from '../data.js';
import { actions, useProgress } from '../store.js';
import { Link, ProgressBar, useT } from './common.jsx';

/** The achievement plus every achievement it requires, recursively. */
function achSubtree(data, id, seen = new Set()) {
  if (seen.has(id) || !data.achievement.has(id)) return seen;
  seen.add(id);
  for (const s of data.achievement.get(id).achs) achSubtree(data, s, seen);
  return seen;
}

/**
 * Checking an achievement marks it (and its sub-achievements) done together with all their
 * quests and those quests' prerequisite chains. Unchecking clears the flags and the
 * achievements' own quests (prerequisites stay done).
 */
export function toggleAchievement(data, id, progress) {
  const achIds = [...achSubtree(data, id)];
  const direct = [...new Set(achIds.flatMap((a) => data.achievement.get(a).quests))];
  if (!achievementState(data, id, progress).done) {
    actions.setAchsAndQuests(achIds, [...chainOf(data, direct)], true);
  } else {
    const toUnset = direct.filter((q) => progress.quests[q]);
    if (toUnset.length && !confirm(`Unmark this achievement and its ${toUnset.length} quest(s)?`)) return;
    actions.setAchsAndQuests(achIds, toUnset, false);
  }
}

export function AchievementRow({ id }) {
  const data = useData();
  const t = useT();
  const progress = useProgress();
  const a = data.achievement.get(id);
  if (!a) return null;
  const st = achievementState(data, id, progress);
  const title = st.done
    ? 'Mark as not done'
    : a.quests.length || a.achs.length
      ? 'Mark as done, including all its quests'
      : 'Mark as done';
  return (
    <div className={`ach ${st.done ? 'done' : ''}`}>
      <label className="check" title={title}>
        <input type="checkbox" checked={st.done} onChange={() => toggleAchievement(data, id, progress)} />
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
