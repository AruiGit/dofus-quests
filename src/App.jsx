import { useEffect, useMemo, useState } from 'react';
import { ALIGNMENTS, DataContext, dataFor, loadData } from './data.js';
import { actions, setLang, useLang, useProgress, useProgressState, useRoute } from './store.js';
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
import {
  AlmanaxPage,
  CraftPage,
  ItemPage,
  ItemsPage,
  MonsterPage,
  MonstersPage,
  SetPage,
  SetsPage,
} from './encyclopediaPages.jsx';
import { BuilderPage } from './builder.jsx';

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
    case 'items':
      return <ItemsPage />;
    case 'item':
      return <ItemPage key={num} id={num} />;
    case 'sets':
      return <SetsPage />;
    case 'set':
      return <SetPage key={num} id={num} />;
    case 'monsters':
      return <MonstersPage />;
    case 'monster':
      return <MonsterPage key={num} id={num} />;
    case 'builder':
      return <BuilderPage />;
    case 'craft':
      return <CraftPage />;
    case 'almanax':
      return <AlmanaxPage />;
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
    ['/items', 'Encyclopedia', ['items', 'item', 'sets', 'set', 'monsters', 'monster']],
    ['/builder', 'Builder', ['builder']],
    ['/craft', 'Craft', ['craft']],
    ['/almanax', 'Almanax', ['almanax']],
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
              {`👤 ${c.name}${ALIGNMENTS[c.align] ? ` (${ALIGNMENTS[c.align].label})` : ''}`}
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
  const [raw, setRaw] = useState(null);
  const [error, setError] = useState(null);
  const route = useRoute();
  const align = useProgress().align;
  // Data as seen by the active character: quests of the other faction are removed.
  const data = useMemo(() => (raw ? dataFor(raw, align) : null), [raw, align]);

  useEffect(() => {
    loadData().then(setRaw, setError);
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
