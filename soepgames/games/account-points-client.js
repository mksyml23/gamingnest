import { auth } from "./firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";

const functions = getFunctions(auth.app, "europe-west1");
const markOpenedCall = httpsCallable(functions, "markGameOpened");
const setLikeCall = httpsCallable(functions, "setGameLike");
const pointStateCall = httpsCallable(functions, "getGamingNestPointState");
const aliases = Object.freeze({ angryflap: "spacejumper", chronocore: "chrono-core" });
const guestOpenedKey = "gamingnest_guest_opened_games_v1";

function canonicalGameId(gameId) {
  return typeof gameId === "string" ? aliases[gameId] || gameId : "";
}

function readGuestOpenedGames() {
  try {
    const value = JSON.parse(localStorage.getItem(guestOpenedKey) || "[]");
    return Array.isArray(value) ? [...new Set(value.filter(id => typeof id === "string" && id.length > 0 && id.length <= 80))] : [];
  } catch {
    return [];
  }
}

function rememberGuestOpen(gameId) {
  const canonicalId = canonicalGameId(gameId);
  if (!canonicalId || canonicalId.length > 80) return;
  try {
    const opened = readGuestOpenedGames();
    if (!opened.includes(canonicalId)) {
      opened.push(canonicalId);
      localStorage.setItem(guestOpenedKey, JSON.stringify(opened));
    }
  } catch (error) {
    console.warn("Guest open estimate could not be saved locally:", error);
  }
}

window.getGamingNestGuestPointState = () => {
  const openedGames = readGuestOpenedGames();
  const likedGames = new Set();
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith("like_") || localStorage.getItem(key) !== "true") continue;
      const gameId = canonicalGameId(key.slice(5));
      if (gameId) likedGames.add(gameId);
    }
  } catch (error) {
    console.warn("Guest like estimate could not be read locally:", error);
  }
  return {
    signedIn: false,
    openedGameCount: openedGames.length,
    likedGameCount: likedGames.size,
    points: openedGames.length * 3 + likedGames.size * 5
  };
};

window.markGamingNestGameOpened = async gameId => {
  if (!auth.currentUser) {
    rememberGuestOpen(gameId);
    return { signedIn: false };
  }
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
  if (typeof originalOpen === "function" && !originalOpen.__gamingNestPointsWrapped) {
    const wrappedOpen = async function(event, gameId, url) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      try {
        await Promise.race([
          window.markGamingNestGameOpened(gameId),
          new Promise(resolve => setTimeout(resolve, 900))
        ]);
      } catch (error) {
        console.warn("Account open points unavailable:", error);
      }
      return originalOpen.call(this, event, gameId, url);
    };
    wrappedOpen.__gamingNestPointsWrapped = true;
    window.handleGameClick = wrappedOpen;
  }

  const originalToggle = window.toggleLike;
  if (typeof originalToggle === "function" && !originalToggle.__gamingNestPointsWrapped) {
    const wrappedToggle = async function(event, gameId, button) {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      if (event && typeof event.stopPropagation === "function") event.stopPropagation();
      if (auth.currentUser) {
        try {
          const state = await window.getGamingNestPointState();
          if (state && state.signedIn !== false) {
            const canonicalId = canonicalGameId(gameId);
            const serverLiked = Array.isArray(state.likedGames) && state.likedGames.includes(canonicalId);
            await window.setGamingNestGameLike(gameId, !serverLiked);
            localStorage.setItem("like_" + gameId, String(serverLiked));
          }
        } catch (error) {
          console.warn("Account like points unavailable:", error);
        }
      }
      return originalToggle.call(this, event, gameId, button);
    };
    wrappedToggle.__gamingNestPointsWrapped = true;
    window.toggleLike = wrappedToggle;
  }
}

if (document.readyState === "complete") {
  installGamePointHooks();
} else {
  window.addEventListener("load", installGamePointHooks, { once: true });
}

import("./account-points-leaderboard.js").catch(error => {
  console.warn("GamingNest leaderboard unavailable:", error);
});