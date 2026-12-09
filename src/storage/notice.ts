// Whether this device has acknowledged the current uncertified-tool notice
// (SF-2). A preference, so localStorage; no health data.

const KEY = 'physio.notice-acknowledged';

export const noticeAcknowledged = (version: number): boolean =>
  localStorage.getItem(KEY) === String(version);

export const acknowledgeNotice = (version: number): void =>
  localStorage.setItem(KEY, String(version));
