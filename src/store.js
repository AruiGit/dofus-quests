import { useSyncExternalStore } from 'react';

// ---------- progress (per character), persisted in localStorage ----------
const KEY = 'dofus-quests:progress:v1';

const newChar = (name) => ({
  id: Math.random().toString(36).slice(2, 10),
  name,
  quests: {},
  achs: {},
});

function initial() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (valid(s)) return s;
  } catch {
    /* ignore corrupted storage */
  }
  const c = newChar('My character');
  return { version: 1, active: c.id, chars: [c] };
}

function valid(s) {
  return (
    s &&
    Array.isArray(s.chars) &&
    s.chars.length > 0 &&
    s.chars.every((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && c.quests && c.achs)
  );
}

let state = initial();
const listeners = new Set();

function set(next) {
  state = next;
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}

const subscribe = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

// Keep several open tabs in sync.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  try {
    const s = JSON.parse(e.newValue);
    if (valid(s)) {
      state = s;
      listeners.forEach((l) => l());
    }
  } catch {
    /* ignore */
  }
});

export const useProgressState = () => useSyncExternalStore(subscribe, () => state, () => state);

export function useProgress() {
  const s = useProgressState();
  return s.chars.find((c) => c.id === s.active) ?? s.chars[0];
}

function updateActive(fn) {
  set({ ...state, chars: state.chars.map((c) => (c.id === state.active ? fn(c) : c)) });
}

export const actions = {
  setQuests(ids, value) {
    updateActive((c) => {
      const quests = { ...c.quests };
      for (const id of ids) value ? (quests[id] = 1) : delete quests[id];
      return { ...c, quests };
    });
  },
  toggleQuest(id) {
    const c = state.chars.find((x) => x.id === state.active);
    actions.setQuests([id], !c.quests[id]);
  },
  /** Marks/unmarks achievements (manual flag) and quests in one update. */
  setAchsAndQuests(achIds, questIds, value) {
    updateActive((c) => {
      const achs = { ...c.achs };
      const quests = { ...c.quests };
      for (const id of achIds) value ? (achs[id] = 1) : delete achs[id];
      for (const id of questIds) value ? (quests[id] = 1) : delete quests[id];
      return { ...c, achs, quests };
    });
  },
  toggleAch(id) {
    updateActive((c) => {
      const achs = { ...c.achs };
      achs[id] ? delete achs[id] : (achs[id] = 1);
      return { ...c, achs };
    });
  },
  addChar(name) {
    const c = newChar(name);
    set({ ...state, chars: [...state.chars, c], active: c.id });
  },
  renameChar(id, name) {
    set({ ...state, chars: state.chars.map((c) => (c.id === id ? { ...c, name } : c)) });
  },
  /** alignment: 'bonta' | 'brakmar' | 'neutral' | '' (not set = show everything) */
  setAlign(id, alignment) {
    set({ ...state, chars: state.chars.map((c) => (c.id === id ? { ...c, align: alignment || undefined } : c)) });
  },
  removeChar(id) {
    let chars = state.chars.filter((c) => c.id !== id);
    if (!chars.length) chars = [newChar('My character')];
    set({ ...state, chars, active: chars.some((c) => c.id === state.active) ? state.active : chars[0].id });
  },
  switchChar(id) {
    set({ ...state, active: id });
  },
  exportJson() {
    return JSON.stringify({ app: 'dofus-quests', exportedAt: new Date().toISOString(), ...state }, null, 2);
  },
  /** mode 'replace' overwrites everything, 'merge' adds imported characters (renaming id clashes). */
  importJson(text, mode = 'merge') {
    const s = JSON.parse(text);
    if (!valid(s)) throw new Error('This file does not look like a Dofus Quests progress export.');
    const clean = s.chars.map((c) => ({
      id: c.id,
      name: c.name,
      ...(['bonta', 'brakmar', 'neutral'].includes(c.align) ? { align: c.align } : {}),
      quests: Object.fromEntries(Object.keys(c.quests).map((k) => [k, 1])),
      achs: Object.fromEntries(Object.keys(c.achs).map((k) => [k, 1])),
    }));
    if (mode === 'replace') {
      set({ version: 1, chars: clean, active: clean.some((c) => c.id === s.active) ? s.active : clean[0].id });
    } else {
      const ids = new Set(state.chars.map((c) => c.id));
      const added = clean.map((c) => (ids.has(c.id) ? { ...c, id: newChar(c.name).id } : c));
      set({ ...state, chars: [...state.chars, ...added] });
    }
    return clean.length;
  },
};

// ---------- language ----------
const LANG_KEY = 'dofus-quests:lang';
let lang = localStorage.getItem(LANG_KEY) === 'fr' ? 'fr' : 'en';
const langListeners = new Set();
export const useLang = () =>
  useSyncExternalStore(
    (l) => (langListeners.add(l), () => langListeners.delete(l)),
    () => lang,
    () => lang,
  );
export function setLang(l) {
  lang = l;
  localStorage.setItem(LANG_KEY, l);
  document.documentElement.lang = l;
  langListeners.forEach((f) => f());
}
/** Picks the current language from a {en, fr} object, falling back to the other one. */
export const pick = (obj, l) => obj?.[l] ?? obj?.en ?? obj?.fr ?? '';

// ---------- hash router (works on GitHub Pages without 404 tricks) ----------
const parseHash = () => {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  return { parts: path.split('/').filter(Boolean), params: new URLSearchParams(qs) };
};
let route = parseHash();
const routeListeners = new Set();
window.addEventListener('hashchange', () => {
  route = parseHash();
  window.scrollTo(0, 0);
  routeListeners.forEach((l) => l());
});
export const useRoute = () =>
  useSyncExternalStore(
    (l) => (routeListeners.add(l), () => routeListeners.delete(l)),
    () => route,
    () => route,
  );
export const navigate = (path) => (location.hash = path);

// ---------- craft list (shared by all characters) ----------
const CRAFT_KEY = 'dofus-quests:craft:v1';
let craft = (() => {
  try {
    const c = JSON.parse(localStorage.getItem(CRAFT_KEY));
    if (c && typeof c.items === 'object' && typeof c.have === 'object') return c;
  } catch {
    /* ignore */
  }
  return { items: {}, have: {}, expand: false };
})();
const craftListeners = new Set();
function setCraft(next) {
  craft = next;
  localStorage.setItem(CRAFT_KEY, JSON.stringify(craft));
  craftListeners.forEach((l) => l());
}
export const useCraft = () =>
  useSyncExternalStore(
    (l) => (craftListeners.add(l), () => craftListeners.delete(l)),
    () => craft,
    () => craft,
  );
export const craftActions = {
  add(id, qty = 1) {
    setCraft({ ...craft, items: { ...craft.items, [id]: (craft.items[id] ?? 0) + qty } });
  },
  setQty(id, qty) {
    const items = { ...craft.items };
    if (qty > 0) items[id] = qty;
    else delete items[id];
    setCraft({ ...craft, items });
  },
  toggleHave(id) {
    const have = { ...craft.have };
    have[id] ? delete have[id] : (have[id] = 1);
    setCraft({ ...craft, have });
  },
  setExpand(expand) {
    setCraft({ ...craft, expand });
  },
  clear() {
    setCraft({ items: {}, have: {}, expand: craft.expand });
  },
};
