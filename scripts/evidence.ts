// The evidence store's CLI. No dependencies; Node runs it as-is.
//
//   npm run evidence:check        schemas, cross-references, generated docs up to date
//   npm run evidence:docs         regenerate docs/references.md and docs/evidence-register.md
//   npm run evidence:check-dois   resolve every DOI at Crossref and compare title and year
//                                 (add --update to mark matching references verified)
import fs from 'node:fs';
import path from 'node:path';
import { validate, type Schema } from '../src/core/evidence/schema.ts';
import { checkIntegrity } from '../src/core/evidence/integrity.ts';
import {
  renderReferences,
  renderRegister,
} from '../src/core/evidence/render.ts';
import {
  compareWithCrossref,
  type CrossrefWork,
} from '../src/core/evidence/match.ts';
import type { Reference, Register } from '../src/core/evidence/types.ts';

const GENERATED = ['docs/references.md', 'docs/evidence-register.md'];

const readJson = (root: string, file: string) =>
  JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

export interface Store {
  references: Reference[];
  register: Register;
}

export function loadStore(root: string): Store {
  return {
    references: readJson(root, 'evidence/references.json').references,
    register: readJson(root, 'evidence/register.json'),
  };
}

function markdownFiles(root: string, dir: string): string[] {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) return markdownFiles(root, rel);
    return e.name.endsWith('.md') ? [rel.split(path.sep).join('/')] : [];
  });
}

export function generatedDocs(store: Store): Record<string, string> {
  return {
    'docs/references.md': renderReferences(store.references),
    'docs/evidence-register.md': renderRegister(store.register),
  };
}

/** Every problem with the store as it is on disk; empty when all is well. */
export function checkStore(root: string): string[] {
  const problems: string[] = [];
  for (const [file, schema] of [
    ['evidence/references.json', 'evidence/schemas/references.schema.json'],
    ['evidence/register.json', 'evidence/schemas/register.schema.json'],
  ]) {
    for (const e of validate(
      readJson(root, schema) as Schema,
      readJson(root, file)
    ))
      problems.push(`${file} ${e}`);
  }
  if (problems.length) return problems;

  const store = loadStore(root);
  const docs: Record<string, string> = {};
  for (const file of [
    ...markdownFiles(root, 'docs'),
    'README.md',
    'AGENTS.md',
  ]) {
    if (!GENERATED.includes(file))
      docs[file] = fs.readFileSync(path.join(root, file), 'utf8');
  }
  problems.push(...checkIntegrity(store.references, store.register, docs));

  for (const [file, content] of Object.entries(generatedDocs(store))) {
    const target = path.join(root, file);
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content)
      problems.push(`${file} is out of date; run npm run evidence:docs`);
  }
  return problems;
}

export type Fetch = (
  url: string,
  init?: { headers?: Record<string, string> }
) => Promise<{
  status: number;
  json(): Promise<unknown>;
}>;

export interface DoiResult {
  key: string;
  doi: string;
  ok: boolean;
  problems: string[];
}

const sleep = (ms: number) =>
  ms ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

/**
 * Looks up each DOI at Crossref, one at a time, and compares title and year.
 * A rate-limited (429) or unavailable (503) lookup is retried with
 * exponential backoff from `retryMs` before it is reported (#45).
 */
export async function checkDois(
  references: Reference[],
  fetchFn: Fetch,
  delayMs = 100,
  retries = 5,
  retryMs = delayMs * 10
): Promise<DoiResult[]> {
  const results: DoiResult[] = [];
  for (const r of references) {
    if (!r.doi) continue;
    const url = `https://api.crossref.org/works/${encodeURIComponent(r.doi)}`;
    let problems: string[];
    try {
      let res = await fetchFn(url, {
        headers: { 'User-Agent': 'physio-evidence-check/1.0' },
      });
      for (
        let attempt = 0;
        attempt < retries && (res.status === 429 || res.status === 503);
        attempt++
      ) {
        await sleep(retryMs * 2 ** attempt);
        res = await fetchFn(url, {
          headers: { 'User-Agent': 'physio-evidence-check/1.0' },
        });
      }
      if (res.status === 404) problems = ['DOI not found at Crossref'];
      else if (res.status !== 200)
        problems = [`Crossref answered HTTP ${res.status}`];
      else {
        const body = (await res.json()) as { message: CrossrefWork };
        problems = compareWithCrossref(r, body.message);
      }
    } catch (err) {
      problems = [`lookup failed: ${(err as Error).message}`];
    }
    results.push({
      key: r.key,
      doi: r.doi,
      ok: problems.length === 0,
      problems,
    });
    await sleep(delayMs);
  }
  return results;
}

async function main(command: string | undefined, flags: string[]) {
  const root = process.cwd();
  if (command === 'docs') {
    for (const [file, content] of Object.entries(
      generatedDocs(loadStore(root))
    )) {
      fs.writeFileSync(path.join(root, file), content);
      console.log(`wrote ${file}`);
    }
    return 0;
  }
  if (command === 'check') {
    const problems = checkStore(root);
    for (const p of problems) console.error(p);
    if (problems.length) return 1;
    console.log('Evidence store is consistent.');
    return 0;
  }
  if (command === 'check-dois') {
    const store = loadStore(root);
    const results = await checkDois(
      store.references,
      fetch as unknown as Fetch
    );
    for (const r of results)
      console.log(
        `${r.ok ? 'ok  ' : 'FAIL'} ${r.key} ${r.doi}${r.ok ? '' : `\n     ${r.problems.join('\n     ')}`}`
      );
    const failed = results.filter((r) => !r.ok);
    if (flags.includes('--update')) {
      const okKeys = new Set(results.filter((r) => r.ok).map((r) => r.key));
      const file = path.join(root, 'evidence/references.json');
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const ref of data.references as Reference[])
        if (okKeys.has(ref.key)) ref.status = 'verified';
      fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
      console.log('Updated statuses; run npm run evidence:docs.');
    }
    console.log(
      `\n${results.length - failed.length} of ${results.length} DOIs match.`
    );
    return failed.length ? 1 : 0;
  }
  console.error(
    'usage: node scripts/evidence.ts check | docs | check-dois [--update]'
  );
  return 2;
}

if (import.meta.main) {
  process.exitCode = await main(process.argv[2], process.argv.slice(3));
}
