// Generates docs/references.md and docs/evidence-register.md from the JSON
// store, so the docs cannot drift from the data. Pure.
import type { Certainty, Reference, Register } from './types.ts';

const GENERATED =
  '<!-- Generated from evidence/*.json by `npm run evidence:docs`. Do not edit by hand. -->';

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function renderReferences(references: Reference[]): string {
  const sections: string[] = [];
  for (const r of references)
    if (!sections.includes(r.section)) sections.push(r.section);
  const verified = references.filter((r) => r.status === 'verified').length;
  const out = [
    '# References',
    '',
    GENERATED,
    '',
    'Every claim in these documents cites a key below, such as `[Leong2015]`. The',
    'source of truth is [`evidence/references.json`](../evidence/references.json).',
    '',
    '**Status.** ✓ = the DOI resolves at Crossref and its title and year match',
    '(`npm run evidence:check-dois`), or, for sources without a DOI, the source was',
    'located and read. ◐ = not yet machine-checked. CI fails on any DOI that does',
    'not resolve or does not match (requirement EV-4), and a playbook may cite only',
    '✓ entries.',
    '',
    `${verified} of ${references.length} references are ✓.`,
  ];
  for (const section of sections) {
    out.push(
      '',
      `## ${section}`,
      '',
      '| Key | Reference | Status |',
      '|---|---|---|'
    );
    for (const r of references.filter((x) => x.section === section)) {
      const mark = r.status === 'verified' ? '✓' : '◐';
      const note = r.statusNote ? ` (${r.statusNote})` : '';
      out.push(`| ${r.key} | ${cell(r.citation)} | ${mark}${cell(note)} |`);
    }
  }
  return out.join('\n') + '\n';
}

const CERTAINTY: Record<Certainty, string> = {
  high: 'High',
  'moderate-high': 'Moderate–high',
  moderate: 'Moderate',
  'low-moderate': 'Low–moderate',
  low: 'Low',
  'very-low': 'Very low',
  screening: 'Screening only',
  none: '—',
};

const cites = (text: string, keys: string[]) =>
  keys.length ? `${text} [${keys.join(', ')}]` : text;

export function renderRegister(register: Register): string {
  const out = [
    '# Evidence register',
    '',
    GENERATED,
    '',
    'The measures and interventions physio considers, with their evidence and',
    'certainty, under the rules in [evidence-standard.md](evidence-standard.md).',
    'Source of truth: [`evidence/register.json`](../evidence/register.json).',
    '',
    '## Measures',
    '',
    '| Measure | Method (reliability) | Interpretation (validity) | Our hardware | Certainty | Gaps |',
    '|---|---|---|---|---|---|',
  ];
  for (const m of register.measures) {
    out.push(
      `| ${cell(m.name)} | ${cell(cites(m.method, m.methodCite))} | ${cell(cites(m.interpretation, m.interpretationCite))} | ${cell(m.hardware)} | ${cell(m.certaintyNote || CERTAINTY[m.certainty])} | ${cell(m.gaps.join(' '))} |`
    );
  }
  out.push(
    '',
    '## Interventions',
    '',
    '| Intervention | Tradition | Best evidence | Certainty | Status |',
    '|---|---|---|---|---|'
  );
  for (const i of register.interventions) {
    const evidence = i.cite.length
      ? cites(i.evidence, i.cite)
      : `${i.evidence} ${i.searchNote ?? ''}`.trim();
    out.push(
      `| ${cell(i.name)} | ${cell(i.tradition)} | ${cell(evidence)} | ${cell(i.certaintyNote || CERTAINTY[i.certainty])} | ${cell(i.statusNote)} |`
    );
  }
  return out.join('\n') + '\n';
}
