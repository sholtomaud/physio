// Compares a stored reference with the record Crossref holds for its DOI, so
// a mistyped or invented DOI, title or year fails CI (evidence rule E9).

export interface StoredRef {
  key: string;
  title: string;
  year?: number;
}

/** The parts of a Crossref `works` message this check reads. */
export interface CrossrefWork {
  title?: string[];
  subtitle?: string[];
  issued?: { 'date-parts'?: number[][] };
  published?: { 'date-parts'?: number[][] };
  'published-print'?: { 'date-parts'?: number[][] };
  'published-online'?: { 'date-parts'?: number[][] };
}

export function normaliseTitle(title: string): string {
  return title
    .replace(/<[^>]+>/g, ' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const words = (t: string) => normaliseTitle(t).split(' ').filter(Boolean);

function share(a: string[], b: string[]): number {
  if (a.length === 0) return 0;
  const set = new Set(b);
  return a.filter((w) => set.has(w)).length / a.length;
}

/**
 * True when nearly all of the stored title's words are in the found title
 * and most of the found title's words are in the stored one, so a fragment
 * such as "The PHQ-9" does not pass for the full title.
 */
export function titleMatches(stored: string, found: string): boolean {
  const s = words(stored);
  const f = words(found);
  return share(s, f) >= 0.9 && share(f, s) >= 0.75;
}

function years(work: CrossrefWork): number[] {
  return [
    work.issued,
    work.published,
    work['published-print'],
    work['published-online'],
  ]
    .map((d) => d?.['date-parts']?.[0]?.[0])
    .filter((y): y is number => typeof y === 'number');
}

/** Problems found, as short messages; empty when the reference agrees. */
export function compareWithCrossref(
  ref: StoredRef,
  work: CrossrefWork
): string[] {
  const problems: string[] = [];
  const title = work.title?.[0] ?? '';
  const withSubtitle = work.subtitle?.[0]
    ? `${title}: ${work.subtitle[0]}`
    : title;
  if (!titleMatches(ref.title, title) && !titleMatches(ref.title, withSubtitle))
    problems.push(`title: stored "${ref.title}", Crossref "${withSubtitle}"`);
  const ys = years(work);
  if (ref.year !== undefined && ys.length > 0 && !ys.includes(ref.year))
    problems.push(`year: stored ${ref.year}, Crossref ${ys[0]}`);
  return problems;
}
