// Cross-checks the evidence store against itself and against the docs that
// cite it. Pure: callers pass file contents in.
import type { Reference, Register } from './types.ts';

/** Citation keys written as [Key] or [Key1, Key2]; markdown links are skipped. */
export function citedKeys(markdown: string): string[] {
  const keys: string[] = [];
  for (const m of markdown.matchAll(
    /\[([A-Za-z][A-Za-z0-9-]*(?:,\s*[A-Za-z][A-Za-z0-9-]*)*)\](?!\()/g
  )) {
    keys.push(...m[1].split(/,\s*/));
  }
  return keys;
}

export function checkIntegrity(
  references: Reference[],
  register: Register,
  docs: Record<string, string>
): string[] {
  const problems: string[] = [];
  const known = new Set<string>();
  const dois = new Map<string, string>();

  for (const r of references) {
    if (known.has(r.key)) {
      problems.push(`duplicate key ${r.key}`);
      continue;
    }
    known.add(r.key);
    if (r.doi) {
      const doi = r.doi.toLowerCase();
      const other = dois.get(doi);
      if (other) problems.push(`duplicate DOI ${doi} (${other}, ${r.key})`);
      else dois.set(doi, r.key);
    }
    if (r.kind === 'article' && !r.doi && !r.url)
      problems.push(
        `reference ${r.key} is an article with neither a DOI nor a URL`
      );
  }

  const used = new Set<string>();
  const use = (where: string, keys: string[]) => {
    for (const k of keys) {
      used.add(k);
      if (!known.has(k)) problems.push(`${where} cites unknown key ${k}`);
    }
  };

  for (const [file, text] of Object.entries(docs)) use(file, citedKeys(text));

  for (const m of register.measures) {
    use(`measure ${m.id}`, [...m.methodCite, ...m.interpretationCite]);
    if (m.methodCite.length === 0 && !m.gaps.some((g) => /method/i.test(g)))
      problems.push(
        `measure ${m.id} has no method citation and records no gap (E2)`
      );
    if (
      m.interpretationCite.length === 0 &&
      !m.gaps.some((g) => /interpretation/i.test(g))
    )
      problems.push(
        `measure ${m.id} has no interpretation citation and records no gap (E2)`
      );
  }
  for (const i of register.interventions) {
    use(`intervention ${i.id}`, i.cite);
    if (
      i.cite.length === 0 &&
      !(i.status === 'evaluated-not-supported' && i.searchNote)
    )
      problems.push(
        `intervention ${i.id} cites nothing; only evaluated-not-supported with a searchNote may (E1)`
      );
  }

  for (const r of references)
    if (!used.has(r.key)) problems.push(`reference ${r.key} is never cited`);
  return problems;
}
