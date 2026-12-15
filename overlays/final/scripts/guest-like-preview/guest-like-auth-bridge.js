// Buffer like-state changes until Firebase's initial auth state resolves.
// Guest candidates stay browser-local; signed-in changes never reach this recorder.
export function createGuestLikeAuthBridge({ subscribeAuth, recordGuestLike }) {
  if (typeof subscribeAuth !== 'function' || typeof recordGuestLike !== 'function') {
    throw new TypeError('subscribeAuth and recordGuestLike are required');
  }
  let resolved = false;
  let signedIn = false;
  const pending = new Map();
  const unsubscribe = subscribeAuth(user => {
    resolved = true;
    signedIn = !!user;
    if (!signedIn) {
      for (const [game, liked] of pending) recordGuestLike(game, liked);
    }
    pending.clear();
  });


  const handle = event => {
    const game = event?.detail?.game;
    const liked = event?.detail?.liked;
    if (typeof game !== 'string' || typeof liked !== 'boolean') return;
    if (!resolved) pending.set(game, liked);
    else if (!signedIn) recordGuestLike(game, liked);
  };


  return {
    handle,
    dispose() {
      pending.clear();
      if (typeof unsubscribe === 'function') unsubscribe();
    }
  };
}

