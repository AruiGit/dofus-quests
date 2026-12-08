# Dofus Quests

A static fan site for **Dofus 3** that shows the quest chains leading to each dungeon, the
achievements they unlock, and lets you track your progress for several characters. It also has
an item / set / monster encyclopedia, a build comparer, a craft calculator and the Almanax calendar.
It is hosted on GitHub Pages and has no backend. Progress is stored in your browser.

## Features

- **Dungeon search** with suggestions as you type. You can search by dungeon or boss name.
- **Full quest chain** for a dungeon, from the first quest to the one where you defeat it:
  - a **list view** grouped into steps
  - a **diagram view** with a graph layout
  - When several quests require the same dungeon, you pick which one the chain leads to.
- **Quest info:** name, level and start location (NPC, area, `[x,y]` map coordinates).
- **Achievements:** the dungeon's own achievements and the achievements the chain progresses.
- **Full achievement list** with the in-game categories and sub-categories, plus progress and
  points for each category. Ticking an achievement marks all of its quests done, together with
  their prerequisite chains and any required sub-achievements.
- **Search** for quests and achievements. Each quest page shows the chain to it, the quests it
  unlocks and the achievements that need it.
- **Progress tracking:**
  - a "done" checkbox on every quest
  - a "✓ up to here" button that marks a quest and all of its prerequisites
  - done quests are highlighted, and the next available quests are marked
  - progress bars for the chain and for achievements
  - several characters: add, rename, switch and delete them
  - an alignment per character (Bonta, Brakmar, Neutral or not set). Quests the character can
    never take are hidden from chains, dungeons, achievements and search. This is worked out from
    the start conditions: `Ps=1` is Bonta, `Ps=2` is Brakmar, and `Qf=X` inherits quest X's
    availability.
  - JSON export and import, either merging or replacing your characters
- **Dungeon details:** bosses, all monsters, the key and the entrance coordinates.
- **Encyclopedia:**
  - items, filterable by category, type, level and characteristics (e.g. AP ≥ 1 and
    Vitality ≥ 300, using max rolls), sortable by any characteristic, each with its effects,
    recipe, drop sources and the recipes that use it;
  - sets with their bonuses;
  - monsters with drop rates, areas and the dungeons they appear in.
  The encyclopedia data is loaded only when you open one of these pages.
- **Builder:**
  - equip items in 16 slots and compare two builds side by side
  - swap items in either build, or copy a slot from the other build
  - changed slots are highlighted, and a stats table shows A, B and the difference
  - stats include set bonuses, with a max-roll or min-roll option
  - each build has a characteristic sheet with the in-game icons (A left of its equipment, B
    right of it) showing the difference to the other build; a full comparison table is below
  - each build is shown as an in-game style equipment view; hovering an equipped item shows its
    stats as used in the build (rolls, edits and extra effects)
  - the item picker for a slot can also filter and sort by characteristics and previews the
    hovered item
  - edit an item's rolled values or add extra ("exo") effects
  - character level, characteristic points with the in-game costs and scrolls. Costs are
    Vitality 1:1 and Wisdom 3:1; Strength, Intelligence, Chance and Agility cost 1, 2, 3, then 4
    points per point every 100. You get 5 points per level and HP is 50 + 5 × level + Vitality.
    Derived values follow the game: Initiative adds Strength + Intelligence + Chance + Agility,
    Prospecting 100 + Chance / 10, Dodge and Lock Agility / 10, AP/MP Parry and Reduction
    Wisdom / 10. Items count with their max rolls; edit an item to use other values.
  - builds are saved in the browser automatically, can be exported to or imported from a JSON
    file, and can be shared with a link that includes the character and item edits
- **Craft calculator:** add items and get the total ingredients, optionally breaking
  intermediate crafts down. It includes a "gathered" checklist, the professions needed and a
  copy-to-clipboard button.
- **Almanax:** the daily offering and bonus for the coming months, searchable by item or bonus.
- English or French data, with a dark theme that works on mobile.

## Running locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev          # http://localhost:5173
```

To preview the production build at `http://localhost:4173/dofus-quests/`:

```bash
npm run build
npm run preview
```

## Data

`public/data` is generated from the [DofusDB API](https://api.dofusdb.fr), with the Almanax
coming from [dofusdude](https://docs.dofusdu.de):

```bash
npm run fetch-quests        # scripts/fetch-data.mjs: quests, dungeons, achievements (~3 min)
npm run fetch-encyclopedia  # scripts/fetch-encyclopedia.mjs: items, sets, monsters, Almanax (~10 min)
npm run fetch-data          # both
```

The script makes about one request every 0.7 s (set `DELAY_MS` to change this) and retries
with backoff on 429 and 5xx errors.

| File | Content |
| --- | --- |
| `quests.json` | Quests: name, level, category, prerequisites (`req`), raw start condition (`crit`), required dungeons (`dng`), start NPC and map |
| `dungeons.json` | Dungeons: level, bosses, monsters, key, entrance, achievements, quests that require them |
| `achievements.json` | All achievements with their quest / sub-achievement requirements and linked dungeons |
| `npcs.json`, `subareas.json`, `categories.json` | Name lookups; `categories.json` also holds the in-game achievement category tree |
| `meta.json` | Game version and fetch date |
| `enc/items.json` | Encyclopedia items: type, level, effects, recipe (`r`), set |
| `enc/monsters.json` | Monsters: family, levels, drops with rates, areas |
| `enc/sets.json`, `enc/meta.json` | Sets with bonuses; item types, effect texts with their characteristic and sign, characteristics, families, professions |
| `almanax.json` | Almanax from one week ago to about a year ahead |

### How the data is built

- **Quest graph.** Edges come from DofusDB's `need.quests`, which lists the quests named in the
  start condition. The full condition (`Qf`/`Qa`/`Qc`, OR branches, level limits) is shown as raw
  text on each quest page.
- **Quest → dungeon.** A quest requires a dungeon when one of its objectives lists that dungeon
  in `need.generated.dungeons`.
- **Language.** DofusDB has no Polish translation, so the site uses English with French as an
  option.

## Deployment

- `.github/workflows/deploy.yml` builds the site and deploys it to GitHub Pages on every push to
  `main`. The base path is `/<repo-name>/`, which is `/dofus-quests/` for this repo.
- `.github/workflows/update-data.yml` runs every Monday or on demand. It fetches fresh data,
  commits it if anything changed, and then triggers a redeploy.

Setup on GitHub:

1. Create the repo `dofus-quests` and push the `main` branch.
2. In **Settings → Pages**, set Source to **GitHub Actions**.
3. In **Settings → Actions → General → Workflow permissions**, allow **Read and write**. The
   weekly update needs this to push its commit.

## Credits

All game data comes from [DofusDB](https://dofusdb.fr). Dofus is a trademark of Ankama. This is
an unofficial fan project.
