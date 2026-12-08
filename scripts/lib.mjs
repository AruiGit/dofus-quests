// Shared helpers for the data scripts: polite, retrying access to the DofusDB API.

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const API = 'https://api.dofusdb.fr';
export const PAGE = 50; // DofusDB caps $limit at 50
export const DELAY_MS = Number(process.env.DELAY_MS ?? 700);
export const LANGS = ['en', 'fr'];
export const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'data');
const UA = 'dofus-quests-static-site (weekly data refresh)';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const stats = { requests: 0 };

/** GET with a pause before every request and exponential backoff on 429/5xx/network errors. */
export async function getUrl(url) {
  for (let attempt = 1; ; attempt++) {
    await sleep(DELAY_MS);
    stats.requests++;
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': UA } });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw new Error(`HTTP ${res.status} (not retried): ${url}`);
      return await res.json();
    } catch (err) {
      if (attempt >= 5 || String(err.message).includes('not retried')) throw err;
      const wait = 2000 * 2 ** (attempt - 1);
      console.warn(`  ! ${err.message} – retry ${attempt} in ${wait / 1000}s`);
      await sleep(wait);
    }
  }
}

export function getJson(path, params = []) {
  const qs = params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return getUrl(`${API}/${path}${qs ? `?${qs}` : ''}`);
}

export async function fetchAll(path, extra = [], label = path) {
  const out = [];
  let total = Infinity;
  for (let skip = 0; skip < total; skip += PAGE) {
    const page = await getJson(path, [...extra, ['$limit', PAGE], ['$skip', skip]]);
    total = page.total;
    out.push(...page.data);
    process.stdout.write(`\r  ${label}: ${out.length}/${total}   `);
    if (page.data.length === 0) break;
  }
  process.stdout.write('\n');
  return out;
}

export async function fetchByIds(path, ids, extra = [], label = path) {
  const unique = [...new Set(ids)].filter((x) => x != null);
  const out = [];
  for (let i = 0; i < unique.length; i += PAGE) {
    const chunk = unique.slice(i, i + PAGE);
    const page = await getJson(path, [...extra, ['$limit', PAGE], ...chunk.map((id) => ['id[$in][]', id])]);
    out.push(...page.data);
    process.stdout.write(`\r  ${label}: ${out.length}/${unique.length}   `);
  }
  process.stdout.write('\n');
  return out;
}

export const select = (...fields) => fields.map((f) => ['$select[]', f]);
export const tr = (obj) => {
  const o = {};
  for (const l of LANGS) if (obj?.[l]) o[l] = obj[l];
  return o;
};
export const uniq = (arr) => [...new Set(arr)];

export async function writeJson(relPath, data) {
  const file = join(OUT_DIR, relPath);
  await mkdir(dirname(file), { recursive: true });
  const text = JSON.stringify(data);
  await writeFile(file, text);
  console.log(`  wrote ${relPath} (${(text.length / 1024).toFixed(0)} KB)`);
}
