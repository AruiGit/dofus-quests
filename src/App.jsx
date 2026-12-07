import { useEffect, useState } from 'react';
import { DataContext, loadData } from './data.js';
import { actions, setLang, useLang, useProgressState, useRoute } from './store.js';
import { Link } from './components/common.jsx';
import {
  AchievementPage,
  AchievementsPage,
  CharactersPage,
  DungeonPage,
  Home,
  NotFound,
  QuestPage,
  QuestsPage,
} from './pages.jsx';

function Page({ route }) {
  const [section, id] = route.parts;
  const num = Number(id);
  switch (section) {
    case undefined:
      return <Home />;
    case 'dungeon':
      return <DungeonPage key={num} id={num} />;
    case 'quest':
      return <QuestPage key={num} id={num} />;
    case 'achievement':
      return <AchievementPage key={num} id={num} />;
    case 'quests':
      return <QuestsPage />;
    case 'achievements':
      return <AchievementsPage />;
    case 'characters':
      return <CharactersPage />;
    default:
      return <NotFound />;
  }
}

function Header({ route }) {
  const lang = useLang();
  const state = useProgressState();
  const section = route.parts[0];
  const nav = [
    ['/', 'Dungeons', ['dungeon', undefined]],
    ['/quests', 'Quests', ['quests', 'quest']],
    ['/achievements', 'Achievements', ['achievements', 'achievement']],
  ];
  return (
    <header className="topbar">
      <Link to="/" className="brand">
        🗺️ <span>Dofus Quests</span>
      </Link>
      <nav>
        {nav.map(([to, label, sections]) => (
          <Link key={to} to={to} className={sections.includes(section) ? 'on' : ''}>
            {label}
          </Link>
        ))}
      </nav>
      <div className="topbar-right">
        <select
          value={state.active}
          aria-label="Active character"
          onChange={(e) => (e.target.value === '__manage' ? (location.hash = '/characters') : actions.switchChar(e.target.value))}
        >
          {state.chars.map((c) => (
            <option key={c.id} value={c.id}>
              👤 {c.name}
            </option>
          ))}
          <option value="__manage">⚙ Manage characters…</option>
        </select>
        <button className="ghost small" onClick={() => setLang(lang === 'en' ? 'fr' : 'en')} title="Data language">
          {lang === 'en' ? 'EN' : 'FR'}
        </button>
      </div>
    </header>
  );
}

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const route = useRoute();

  useEffect(() => {
    loadData().then(setData, setError);
  }, []);

  return (
    <>
      <Header route={route} />
      <main>
        {error ? (
          <div className="page error">Could not load data: {String(error.message ?? error)}</div>
        ) : !data ? (
          <div className="page muted">Loading quest data…</div>
        ) : (
          <DataContext.Provider value={data}>
            <Page route={route} />
          </DataContext.Provider>
        )}
      </main>
      <footer>
        {data?.meta && (
          <span>
            Data: <a href="https://dofusdb.fr">DofusDB</a>
            {data.meta.gameVersion ? ` · game ${data.meta.gameVersion}` : ''} · updated{' '}
            {new Date(data.meta.fetchedAt).toLocaleDateString()}
          </span>
        )}
        <span>Fan-made, not affiliated with Ankama.</span>
      </footer>
    </>
  );
}
