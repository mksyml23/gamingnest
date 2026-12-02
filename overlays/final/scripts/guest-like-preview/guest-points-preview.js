import { rewardFor } from './game-points-core.js';

export const GUEST_PREVIEW_STORAGE_KEY = 'gamingnest.guestPointsPreview.v1';
export const GUEST_PREVIEW_MAX_EVENTS = 5000;

function validCandidate(row) {
  return row && typeof row === 'object' && typeof row.game === 'string' &&
    typeof row.event === 'string' && rewardFor(row.game, row.event) > 0;
}

export function readGuestPointPreview(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(GUEST_PREVIEW_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const events = Array.isArray(parsed?.events) ? parsed.events.filter(validCandidate).slice(-GUEST_PREVIEW_MAX_EVENTS) : [];
    const seen = new Set();
    const unique = events.filter(row => {
      const key = `${row.game}\0${row.event}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return {
      events: unique,
      totalPoints: unique.reduce((sum, row) => sum + rewardFor(row.game, row.event), 0)
    };
  } catch {
    return { events: [], totalPoints: 0 };
  }
}

// This is an unverified, browser-local estimate only. It never sends claims,
// changes account data, or creates transferable guest credit.
export function recordGuestPointCandidate(game, event, storage = globalThis.localStorage) {
  if (!validCandidate({ game, event })) return { recorded: false, totalPoints: readGuestPointPreview(storage).totalPoints };
  const preview = readGuestPointPreview(storage);
  if (preview.events.some(row => row.game === game && row.event === event)) {
    return { recorded: false, duplicate: true, totalPoints: preview.totalPoints };
  }
  if (preview.events.length >= GUEST_PREVIEW_MAX_EVENTS) {
    return { recorded: false, full: true, totalPoints: preview.totalPoints };
  }
  const events = [...preview.events, { game, event }];
  try {
    if (typeof storage?.setItem !== 'function') throw new Error('Local storage unavailable');
    storage.setItem(GUEST_PREVIEW_STORAGE_KEY, JSON.stringify({ version: 1, events }));
    return { recorded: true, totalPoints: preview.totalPoints + rewardFor(game, event) };
  } catch {
    return { recorded: false, storageUnavailable: true, totalPoints: preview.totalPoints };
  }
}

// Guest likes are a reversible local estimate, never a claim on an account.
export function setGuestLikeCandidate(game, liked, storage = globalThis.localStorage) {
  if (typeof liked !== 'boolean' || !validCandidate({ game, event: 'like' })) return { changed: false, totalPoints: readGuestPointPreview(storage).totalPoints };
  if (liked) {
    const result = recordGuestPointCandidate(game, 'like', storage);
    return { changed: result.recorded, totalPoints: result.totalPoints };
  }
  const preview = readGuestPointPreview(storage);
  const events = preview.events.filter(row => !(row.game === game && row.event === 'like'));
  if (events.length === preview.events.length) return { changed: false, totalPoints: preview.totalPoints };
  try {
    if (typeof storage?.setItem !== 'function') throw new Error('Local storage unavailable');
    storage.setItem(GUEST_PREVIEW_STORAGE_KEY, JSON.stringify({ version: 1, events }));
    return { changed: true, totalPoints: preview.totalPoints - rewardFor(game, 'like') };
  } catch {
    return { changed: false, totalPoints: preview.totalPoints };
  }
}

// The public query returns only the first 100 rows. Never imply that a guest
// score below that cutoff has a known exact global rank.
export function estimateGuestRank(rows, totalPoints, maxRows = 100) {
  if (!Array.isArray(rows) || rows.length === 0 || !Number.isFinite(totalPoints) || totalPoints < 0) return null;
  const ranked = rows.slice(0, maxRows)
    .map(row => Number(row?.totalPoints))
    .filter(points => Number.isSafeInteger(points) && points >= 0)
    .sort((a, b) => b - a);
  if (!ranked.length) return null;
  const ahead = ranked.filter(points => points > totalPoints).length;
  if (ahead >= maxRows || (ranked.length >= maxRows && totalPoints < ranked[ranked.length - 1])) {
    return { type: 'outside-top', minimumRank: maxRows + 1, sampled: ranked.length };
  }
  return { type: 'estimate', rank: ahead + 1, sampled: ranked.length, tiePossible: ranked.includes(totalPoints) };
}
