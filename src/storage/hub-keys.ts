// The signing key each hub last reported (#70, ADR 0003), so the app notices
// a hub whose firmware was reinstalled with another key. Small and per
// device, so localStorage; it holds key fingerprints, never health data.

const KEY = 'physio.hub-keys';
const PENDING = 'physio.hub-keys.pending';

function read(): Record<string, string> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof v === 'object' && v !== null
      ? (v as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export const knownHubKey = (hub: string): string | undefined => read()[hub];

export function rememberHubKey(hub: string, key: string) {
  localStorage.setItem(KEY, JSON.stringify({ ...read(), [hub]: key }));
}

/** The key of firmware just installed over USB: the next hub to report it
 * is the one installed, and its new key is expected, not a warning. */
export const expectHubKey = (key: string | null) =>
  key === null
    ? localStorage.removeItem(PENDING)
    : localStorage.setItem(PENDING, key);

export const expectedHubKey = (): string | undefined =>
  localStorage.getItem(PENDING) ?? undefined;
