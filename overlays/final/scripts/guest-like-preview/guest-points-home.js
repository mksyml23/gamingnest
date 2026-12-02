import { auth, firestore } from './firebase-app.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import { collection, getDocs, limit, orderBy, query } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js';
import { estimateGuestRank, readGuestPointPreview, setGuestLikeCandidate } from './guest-points-preview.js';
import { createGuestLikeAuthBridge } from './guest-like-auth-bridge.js';

const points = document.getElementById('guest-points-preview-total');
const rank = document.getElementById('guest-points-preview-rank');
const note = document.getElementById('guest-points-preview-note');
const panel = document.getElementById('guest-points-preview');
const fallback = { guestPointsNoRows: 'No account leaderboard entries yet.', guestPointsBelowTop: 'Outside the sampled top {sampled}; exact rank unknown.', guestPointsRank: 'Estimated rank #{rank} among {sampled} entries.', guestPointsRankLoading: 'Loading public leaderboard estimate…', guestPointsUnavailable: 'Leaderboard estimate unavailable.', guestPointsNoteEvents: '{count} local events. Unverified; these points will not transfer to an account.', guestPointsNoteEmpty: 'No guest activity yet. Unverified points will not transfer to an account.' };
const t = (key, vars = {}) => {
  const translated = typeof window.gnTranslate === 'function' ? window.gnTranslate(key, vars) : key;
  const text = translated === key ? (fallback[key] || key) : translated;
  return text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''));
};
if (panel && points && rank && note) {
  let leaderboardRows = null;
  let leaderboardPromise = null;
  const updateRank = () => {
    if (!leaderboardRows) return;
    const result = estimateGuestRank(leaderboardRows, readGuestPointPreview().totalPoints, 100);
    if (!result) {
      rank.textContent = t('guestPointsNoRows');
    } else if (result.type === 'outside-top') {
      rank.textContent = t('guestPointsBelowTop', { sampled: result.sampled });
    } else {
      rank.textContent = t('guestPointsRank', { rank: result.rank, sampled: result.sampled });
    }
  };
  const loadLeaderboard = () => {
    if (leaderboardRows || leaderboardPromise) return;
    rank.textContent = t('guestPointsRankLoading');
    leaderboardPromise = getDocs(query(collection(firestore, 'pointsLeaderboard'), orderBy('totalPoints', 'desc'), limit(100)))
      .then(snapshot => {
        leaderboardRows = snapshot.docs.map(document => ({ uid: document.id, ...document.data() }));
        updateRank();
      })
      .catch(error => {
        console.warn('[GamingNest guest points] public leaderboard unavailable', error);
        rank.textContent = t('guestPointsUnavailable');
      })
      .finally(() => { leaderboardPromise = null; });
  };
  const refresh = () => {
    const preview = readGuestPointPreview();
    points.textContent = String(preview.totalPoints);
    if (preview.events.length) {
      note.textContent = t('guestPointsNoteEvents', { count: preview.events.length });
    } else {
      note.textContent = t('guestPointsNoteEmpty');
    }
    updateRank();
  };
  const recordGuestLike = (game, liked) => {
    setGuestLikeCandidate(game, liked);
    refresh();
  };
  const guestLikeBridge = createGuestLikeAuthBridge({
    subscribeAuth: callback => onAuthStateChanged(auth, callback),
    recordGuestLike
  });
  window.addEventListener('gamingnest:guest-like', guestLikeBridge.handle);
  refresh();
  window.addEventListener('storage', event => {
    if (event.key === 'gamingnest.guestPointsPreview.v1') refresh();
  });
  window.addEventListener('focus', refresh);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('gamingnest:localechange', refresh);
  loadLeaderboard();
}
