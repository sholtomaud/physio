// The uncertified-tool notice (SF-2): one text, shown on first run, on every
// page (app-footer), and at the top of every report and export.

export const NOTICE =
  'physio is a self-built, uncertified diagnostic tool: not cleared, approved or CE-marked. Its diagnoses are evidence-graded hypotheses and do not replace a clinician. If you are unwell, see one.';

/** Raise when the notice's meaning changes, so first-run shows it again. */
export const NOTICE_VERSION = 1;

/** A report or export with the notice at the top, once. */
export function withNotice(text: string): string {
  const head = `> ${NOTICE}\n\n`;
  return text.startsWith(head) ? text : head + text;
}
