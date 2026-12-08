// Pre-participation screening before exertion protocols (#27, SF-4).
//
// The screen is the PAR-Q+ [Warburton2011, PARQplus2024]. Its terms require
// the entire questionnaire with no changes, so physio does not reproduce or
// adapt it: the user completes the official form and records its outcome
// here. A clearance lasts at most 12 months and ends if health changes, as
// the form says.
//
// Before each session, a short check of physio's own asks about the
// red-flag symptoms in docs/safety-and-regulatory.md §5 and the form's
// advice to delay when ill or rescreen after a health change. Its wording is
// fixed text, to be reviewed by a clinician before it is relied on (§5).
// Pure: times are passed in.

export type ParqOutcome =
  /** NO to every general health question. */
  | 'all-no'
  /** YES to one or more, then cleared through the ePARmed-X+, a qualified
   * exercise professional or a physician. */
  | 'cleared-after-follow-up'
  /** YES to one or more, not (yet) cleared. */
  | 'not-cleared';

export interface ScreeningRecord {
  /** ms since the epoch. */
  completedAt: number;
  outcome: ParqOutcome;
  /** The version date printed on the form used. */
  formVersion: string;
  clearedBy?: 'eparmedx' | 'professional' | 'physician';
}

export interface ScreeningStatus {
  allowed: boolean;
  message: string;
  /** When the clearance lapses, if there is one. */
  expiresAt?: number;
}

const PARQ_URL = 'https://eparmedx.com';

/** The same calendar date 12 months later, in UTC. */
export function clearanceExpiry(completedAt: number): number {
  const d = new Date(completedAt);
  return Date.UTC(
    d.getUTCFullYear() + 1,
    d.getUTCMonth(),
    d.getUTCDate(),
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getUTCMilliseconds()
  );
}

export function screeningStatus(
  record: ScreeningRecord | undefined,
  nowMs: number
): ScreeningStatus {
  if (!record)
    return {
      allowed: false,
      message: `Complete the PAR-Q+ (${PARQ_URL}) and record its outcome before any exertion test.`,
    };
  const expiresAt = clearanceExpiry(record.completedAt);
  if (nowMs >= expiresAt)
    return {
      allowed: false,
      expiresAt,
      message:
        'Your PAR-Q+ was completed more than 12 months ago. Complete it again before any exertion test.',
    };
  if (record.outcome === 'not-cleared')
    return {
      allowed: false,
      expiresAt,
      message: `You answered YES on the PAR-Q+. Seek further information before exertion tests: complete the ePARmed-X+ (${PARQ_URL}) or see a qualified exercise professional or your doctor, then record the clearance.`,
    };
  return {
    allowed: true,
    expiresAt,
    message:
      'PAR-Q+ clearance on record. It ends 12 months after you completed it, or sooner if your health changes.',
  };
}

export const SESSION_QUESTIONS = [
  {
    id: 'red-flag',
    text: 'Right now or today, have you had chest pain or pressure, fainting, sudden weakness or numbness, or severe shortness of breath?',
  },
  {
    id: 'illness',
    text: 'Do you have a temporary illness such as a cold or fever?',
  },
  {
    id: 'health-changed',
    text: 'Has your health changed since you completed the PAR-Q+ (a new diagnosis, injury, medication or pregnancy)?',
  },
] as const;

export type SessionQuestionId = (typeof SESSION_QUESTIONS)[number]['id'];

export interface SessionCheck {
  allowed: boolean;
  severity: 'ok' | 'emergency' | 'delay' | 'rescreen' | 'incomplete';
  message: string;
}

/** Fixed rules, checked in order of urgency. */
export function sessionCheck(
  answers: Partial<Record<SessionQuestionId, boolean>>
): SessionCheck {
  if (answers['red-flag'])
    return {
      allowed: false,
      severity: 'emergency',
      message:
        'Stop. Do not do the test. Chest pain or pressure, fainting, sudden weakness or numbness, or severe shortness of breath can be signs of an emergency. If you have any of these now, call your local emergency number.',
    };
  if (SESSION_QUESTIONS.some((q) => answers[q.id] === undefined))
    return {
      allowed: false,
      severity: 'incomplete',
      message: 'Answer every question first.',
    };
  if (answers.illness)
    return {
      allowed: false,
      severity: 'delay',
      message:
        'Not today. With a temporary illness it is best to wait until you feel better.',
    };
  if (answers['health-changed'])
    return {
      allowed: false,
      severity: 'rescreen',
      message:
        'Your health has changed, so your clearance no longer holds. Complete the PAR-Q+ again, and talk to your doctor or a qualified exercise professional if it says so.',
    };
  return {
    allowed: true,
    severity: 'ok',
    message: 'Cleared for this session.',
  };
}
