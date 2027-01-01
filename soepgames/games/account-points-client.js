import { auth } from './firebase-app.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js';

const functions = getFunctions(auth.app, 'europe-west1');
const markOpenedCall = httpsCallable(functions, 'markGameOpened');
const setLikeCall = httpsCallable(functions, 'setGameLike');
const pointStateCall = httpsCallable(functions, 'getGamingNestPointState');
const aliases = Object.freeze({ angryflap: 'spacejumper', chronocore: 'chrono-core' });

window.markGamingNestGameOpened = async (gameId) => {
    if (!auth.currentUser) return { signedIn: false };
    return (await markOpenedCall({ gameId })).data;
};

window.setGamingNestGameLike = async (gameId, liked) => {
    if (!auth.currentUser) return { signedIn: false };
    return (await setLikeCall({ gameId, liked })).data;
};

window.getGamingNestPointState = async () => {
    if (!auth.currentUser) return { signedIn: false };
    return (await pointStateCall({})).data;
};

function installGamePointHooks() {
    const originalOpen = window.handleGameClick;
    if (typeof originalOpen === 'function' && !originalOpen.__gamingNestPointsWrapped) {
        const wrappedOpen = async function (event, gameId, url) {
            if (event && typeof event.preventDefault === 'function') event.preventDefault();
            try {
                await Promise.race([
                    window.markGamingNestGameOpened(gameId),
                    new Promise((resolve) => setTimeout(resolve, 900))
                ]);
            } catch (error) {
                console.warn('Account open points unavailable:', error);
            }
            return originalOpen.call(this, event, gameId, url);
        };
        wrappedOpen.__gamingNestPointsWrapped = true;
        window.handleGameClick = wrappedOpen;
    }

    const originalToggle = window.toggleLike;
    if (typeof originalToggle === 'function' && !originalToggle.__gamingNestPointsWrapped) {
        const wrappedToggle = async function (event, gameId, button) {
            if (event && typeof event.preventDefault === 'function') event.preventDefault();
            if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
            if (auth.currentUser) {
                try {
                    const state = await window.getGamingNestPointState();
                    if (state && state.signedIn !== false) {
                        const canonicalId = aliases[gameId] || gameId;
                        const serverLiked = Array.isArray(state.likedGames) && state.likedGames.includes(canonicalId);
                        await window.setGamingNestGameLike(gameId, !serverLiked);
                        localStorage.setItem('like_' + gameId, String(serverLiked));
                    }
                } catch (error) {
                    console.warn('Account like points unavailable:', error);
                }
            }
            return originalToggle.call(this, event, gameId, button);
        };
        wrappedToggle.__gamingNestPointsWrapped = true;
        window.toggleLike = wrappedToggle;
    }
}

if (document.readyState === 'complete') {
    installGamePointHooks();
} else {
    window.addEventListener('load', installGamePointHooks, { once: true });
}
