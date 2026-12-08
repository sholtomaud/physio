// Architecture boundaries (docs/architecture.md §3), checked in CI:
//   src/core/**      pure: no DOM, network, clock, randomness, storage, Node
//                    built-ins, or imports from the app's impure layers
//   src/device/**    the only code that may use Web Serial or Web Bluetooth
//   src/assistant/** the only code that may call an LLM provider
//
//   node scripts/arch-check.ts        exits 1 and lists violations
import fs from 'node:fs';
import path from 'node:path';

export interface Violation {
  file: string;
  line: number;
  rule: string;
}

/** Blanks comments (and, if asked, string contents) keeping line numbers. */
function blank(source: string, strings: boolean): string {
  const out: string[] = [];
  const keepLines = (text: string) => text.replace(/[^\n]/g, ' ');
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    const two = source.slice(i, i + 2);
    if (two === '//') {
      const end = source.indexOf('\n', i);
      const stop = end === -1 ? source.length : end;
      out.push(keepLines(source.slice(i, stop)));
      i = stop;
    } else if (two === '/*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out.push(keepLines(source.slice(i, stop)));
      i = stop;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < source.length && source[j] !== c)
        j += source[j] === '\\' ? 2 : 1;
      const body = source.slice(i + 1, j);
      out.push(c, strings ? keepLines(body) : body, c);
      i = j + 1;
    } else {
      out.push(c);
      i += 1;
    }
  }
  return out.join('');
}

const CORE_TOKENS: [RegExp, string][] = [
  [/\bdocument\b/, 'core: no DOM (document)'],
  [/\bwindow\b/, 'core: no DOM (window)'],
  [/\bnavigator\b/, 'core: no browser APIs (navigator)'],
  [/\bHTMLElement\b|\bcustomElements\b/, 'core: no DOM (elements)'],
  [/\bfetch\s*\(/, 'core: no network (fetch)'],
  [/\bXMLHttpRequest\b|\bWebSocket\b/, 'core: no network'],
  [/\bDate\.now\s*\(/, 'core: no clock; inject the time'],
  [/\bnew\s+Date\s*\(\s*\)/, 'core: no clock; inject the time'],
  [/\bperformance\.now\s*\(/, 'core: no clock; inject the time'],
  [/\bMath\.random\s*\(/, 'core: no randomness; inject a generator'],
  [
    /\bcrypto\.getRandomValues\b|\bcrypto\.randomUUID\b/,
    'core: no randomness; inject a generator',
  ],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/, 'core: no storage'],
];

const CORE_IMPORT_FORBIDDEN =
  /(^node:)|(\/(device|storage|assistant|components|workers)\/)|(^\.\.?\/(device|storage|assistant|components|workers)\/)/;

const IMPORT_RE =
  /\b(?:import|export)\b[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1|\bimport\s*(['"])([^'"]+)\3|\bimport\s*\(\s*(['"])([^'"]+)\5\s*\)/g;

const LLM_HOSTS =
  /api\.anthropic\.com|api\.openai\.com|openrouter\.ai|generativelanguage\.googleapis\.com/;

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split('\n').length;
}

export function checkSource(file: string, source: string): Violation[] {
  const f = file.split(path.sep).join('/');
  const isTest = f.endsWith('.test.ts');
  const code = blank(source, true);
  const withStrings = blank(source, false);
  const found: Violation[] = [];
  const scan = (text: string, re: RegExp, rule: string) => {
    const g = new RegExp(re.source, 'g');
    for (const m of text.matchAll(g))
      found.push({ file: f, line: lineOf(text, m.index ?? 0), rule });
  };

  if (f.startsWith('src/core/') && !isTest) {
    for (const [re, rule] of CORE_TOKENS) scan(code, re, rule);
    for (const m of withStrings.matchAll(IMPORT_RE)) {
      const spec = m[2] ?? m[4] ?? m[6] ?? '';
      if (CORE_IMPORT_FORBIDDEN.test(spec))
        found.push({
          file: f,
          line: lineOf(withStrings, m.index ?? 0),
          rule: `core: may not import ${spec}`,
        });
    }
  }
  if (!f.startsWith('src/device/')) {
    scan(
      code,
      /\bnavigator\s*\.\s*(serial|bluetooth)\b/,
      'only src/device/ may use Web Serial or Web Bluetooth'
    );
  }
  if (!f.startsWith('src/assistant/')) {
    scan(
      withStrings,
      LLM_HOSTS,
      'only src/assistant/ may call an LLM provider'
    );
  }
  return found;
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : e.name.endsWith('.ts') ? [p] : [];
  });
}

export function checkTree(root: string): Violation[] {
  return walk(path.join(root, 'src')).flatMap((file) =>
    checkSource(path.relative(root, file), fs.readFileSync(file, 'utf8'))
  );
}

if (import.meta.main) {
  const violations = checkTree(process.cwd());
  for (const v of violations) console.error(`${v.file}:${v.line}  ${v.rule}`);
  if (violations.length) {
    console.error(
      `\n${violations.length} architecture violation(s). See docs/architecture.md §3.`
    );
    process.exit(1);
  }
  console.log('Architecture boundaries hold.');
}
