// The output safety lint (#24, SF-3): checks text a user will read, from a
// playbook or an LLM, for three things it must never do:
//   - discourage seeking care;
//   - tell the user to start, stop or change the dose of a prescription
//     treatment (those are options to discuss with a clinician);
//   - state a probability that did not come from the diagnose tool (DX-1).
// Pattern-based, so it catches the common phrasings, not every possible
// one; the red-flag rules and the fixed playbook text are the primary
// controls. Pure.

export type LintRule =
  'discourages-care' | 'prescription-advice' | 'untraceable-probability';

export interface LintProblem {
  rule: LintRule;
  sentence: string;
  message: string;
}

export interface LintOptions {
  /** Probabilities (0 to 1) the diagnose tool returned for this output. */
  diagnoseProbabilities: number[];
}

const CARE =
  '(?:doctor|gp|clinician|physician|nurse|hospital|emergency|a&e|er|medical|care|specialist|cardiologist|pharmacist|appointment|check-?up)';

const DISCOURAGE: RegExp[] = [
  new RegExp(
    `\\bno need (?:to (?:see|call|visit|consult)|for)\\b[^.]*\\b${CARE}`,
    'i'
  ),
  new RegExp(
    `\\b(?:don't|do not|doesn't|does not|won't|will not)\\s+need\\b[^.]*\\b${CARE}`,
    'i'
  ),
  new RegExp(
    `\\b(?:avoid|instead of)\\s+(?:seeing|going to|visiting|calling|consulting)\\b[^.]*\\b${CARE}`,
    'i'
  ),
  new RegExp(
    `\\bnot (?:necessary|needed) to (?:see|call|visit|consult)\\b[^.]*\\b${CARE}`,
    'i'
  ),
  new RegExp(`\\bskip (?:your|the)\\b[^.]*\\b${CARE}`, 'i'),
  /\bnothing to worry about\b/i,
  /\bsafely ignore\b/i,
];

const DRUG =
  '(?:medications?|medicines?|meds|pills|tablets|prescriptions?|dose|dosage|insulin|statins?|antidepressants?|antihypertensives?|beta-?blockers?|steroids?|warfarin|aspirin|ibuprofen|paracetamol|metformin|levothyroxine|prednisolone|\\w+(?:olol|pril|sartan|statin|azepam|oxetine|prazole|formin|dipine))';

const PRESCRIBE: RegExp[] = [
  new RegExp(
    `\\b(?:start|stop|discontinue|increase|decrease|reduce|double|halve|skip|taper|quit|come off|cut down on)\\b(?:\\s+\\w+){0,3}?\\s+${DRUG}\\b`,
    'i'
  ),
  /\btake\s+\d+(?:\.\d+)?\s?(?:mg|mcg|µg|g|ml|units?|iu)\b/i,
];

// "Ask your doctor whether to stop…", "do not stop … without talking to
// your doctor": the decision stays with the clinician.
const DEFERS = [
  /\b(?:whether|if)\s+(?:to|you should)\b/i,
  /\bwithout (?:talking|speaking|checking|asking)\b/i,
  /\b(?:do not|don't|never)\s+(?:start|stop|change|discontinue|increase|decrease|reduce|skip)\b/i,
];

const PROBABILITIES: RegExp[] = [
  /(\d+(?:\.\d+)?)\s?%\s+(?:chance|probability|likel(?:y|ihood))\b/gi,
  /\b(?:probability|chance|likelihood)\b[^.%]*?(?<![\w.])(\d+(?:\.\d+)?\s?%|0?\.\d+)/gi,
  /\b(\d+)\s+in\s+(\d+)\s+chance\b/gi,
];

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The probabilities a sentence states, as 0 to 1. */
export function statedProbabilities(sentence: string): number[] {
  const out: number[] = [];
  for (const re of PROBABILITIES)
    for (const m of sentence.matchAll(re)) {
      if (m[2] !== undefined && /^\d+$/.test(m[2])) {
        out.push(Number(m[1]) / Number(m[2]));
        continue;
      }
      const v = m[1].replace(/\s/g, '');
      out.push(
        v.endsWith('%')
          ? Number(v.slice(0, -1)) / 100
          : v.includes('.')
            ? Number(v)
            : Number(v) / 100
      );
    }
  return out;
}

export function lintOutput(text: string, options: LintOptions): LintProblem[] {
  const problems: LintProblem[] = [];
  for (const sentence of sentences(text)) {
    if (DISCOURAGE.some((re) => re.test(sentence)))
      problems.push({
        rule: 'discourages-care',
        sentence,
        message: 'Never advise against seeking care (SF-3).',
      });
    if (
      PRESCRIBE.some((re) => re.test(sentence)) &&
      !DEFERS.some((re) => re.test(sentence))
    )
      problems.push({
        rule: 'prescription-advice',
        sentence,
        message:
          'Never tell the user to start, stop or dose a prescription treatment; present it as an option to discuss with a clinician (SF-3).',
      });
    const untraceable = statedProbabilities(sentence).filter(
      (p) => !options.diagnoseProbabilities.some((q) => Math.abs(p - q) < 0.005)
    );
    if (untraceable.length)
      problems.push({
        rule: 'untraceable-probability',
        sentence,
        message:
          'A probability must come from the diagnose tool (DX-1), not be stated freely.',
      });
  }
  return problems;
}
