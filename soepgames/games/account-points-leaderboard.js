import { auth } from "./firebase-app.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js";

const functions = getFunctions(auth.app, "europe-west1");
const getLeaderboard = httpsCallable(functions, "getGamingNestLeaderboard");

function installLeaderboardDrawer() {
  if (!document.body || document.getElementById("gn-points-leaderboard-trigger")) return;

  const style = document.createElement("style");
  style.textContent = `
  #gn-points-leaderboard-trigger{position:fixed;left:12px;top:50%;transform:translateY(-50%);z-index:9997;display:flex;align-items:center;justify-content:center;width:48px;min-height:132px;padding:10px 8px;border:1px solid rgba(0,191,255,.48);border-radius:14px;background:rgba(15,18,26,.96);color:#fff;font:800 12px Poppins,Arial,sans-serif;letter-spacing:.7px;writing-mode:vertical-rl;text-orientation:mixed;cursor:pointer;box-shadow:0 8px 26px rgba(0,0,0,.45)}
  #gn-points-leaderboard-trigger:hover{background:#00bfff;color:#061018}
  #gn-points-leaderboard-panel{position:fixed;left:70px;top:50%;transform:translateY(-50%);z-index:9997;display:flex;flex-direction:column;width:min(320px,calc(100vw - 84px));max-height:min(430px,calc(100vh - 32px));padding:16px;border:1px solid rgba(0,191,255,.3);border-radius:18px;background:rgba(15,18,26,.98);color:#fff;box-shadow:0 18px 48px rgba(0,0,0,.6);font-family:Poppins,Arial,sans-serif}
  #gn-points-leaderboard-panel[hidden]{display:none}
  .gn-lb-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .gn-lb-head h2{margin:0;color:#fff;font-size:1.1rem;font-weight:900}
  .gn-lb-close,.gn-lb-refresh{border:1px solid rgba(255,255,255,.12);border-radius:9px;background:rgba(255,255,255,.06);color:#fff;padding:7px 10px;font-weight:700;cursor:pointer}
  .gn-lb-close{font-size:18px;line-height:1}
  .gn-lb-subtitle{margin:8px 0 12px;color:#9ca6b7;font-size:.76rem;line-height:1.4}
  .gn-lb-status{margin:0 0 10px;color:#b8c0ce;font-size:.82rem;line-height:1.4}
  .gn-lb-list{display:flex;flex-direction:column;gap:7px;overflow:auto;list-style:none;margin:0;padding:0}
  .gn-lb-entry{display:grid;grid-template-columns:32px minmax(0,1fr) auto;align-items:center;gap:8px;padding:9px 10px;border:1px solid rgba(255,255,255,.06);border-radius:11px;background:rgba(255,255,255,.035);font-size:.82rem}
  .gn-lb-entry.is-you{border-color:rgba(0,191,255,.45);background:rgba(0,191,255,.1)}
  .gn-lb-rank{color:#00bfff;font-weight:900}
  .gn-lb-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}
  .gn-lb-score{color:#e8f7ff;font-weight:800;white-space:nowrap}
  .gn-lb-you{display:block;color:#00bfff;font-size:.64rem;letter-spacing:.5px;text-transform:uppercase}
  .gn-lb-footer{display:flex;justify-content:flex-end;margin-top:12px}
  #gn-points-leaderboard-trigger:focus-visible,#gn-points-leaderboard-panel button:focus-visible{outline:2px solid #fff;outline-offset:2px}
  @media(max-width:480px){#gn-points-leaderboard-trigger{left:8px;width:42px;min-height:120px}#gn-points-leaderboard-panel{left:58px;width:calc(100vw - 70px);padding:13px}}
  `;
  document.head.appendChild(style);

  const trigger = document.createElement("button");
  trigger.id = "gn-points-leaderboard-trigger";
  trigger.type = "button";
  trigger.textContent = "Leaderboard";
  trigger.setAttribute("aria-expanded", "false");
  trigger.setAttribute("aria-controls", "gn-points-leaderboard-panel");

  const panel = document.createElement("aside");
  panel.id = "gn-points-leaderboard-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "GamingNest account leaderboard");

  const header = document.createElement("div");
  header.className = "gn-lb-head";
  const title = document.createElement("h2");
  title.textContent = "Leaderboard";
  const close = document.createElement("button");
  close.className = "gn-lb-close";
  close.type = "button";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close leaderboard");
  header.append(title, close);

  const subtitle = document.createElement("p");
  subtitle.className = "gn-lb-subtitle";
  subtitle.textContent = "GamingNest points · account ranks are official";
  const status = document.createElement("p");
  status.className = "gn-lb-status";
  status.setAttribute("aria-live", "polite");
  const list = document.createElement("ol");
  list.className = "gn-lb-list";
  const footer = document.createElement("div");
  footer.className = "gn-lb-footer";
  const refresh = document.createElement("button");
  refresh.className = "gn-lb-refresh";
  refresh.type = "button";
  refresh.textContent = "Refresh";
  footer.appendChild(refresh);
  panel.append(header, subtitle, status, list, footer);
  document.body.append(trigger, panel);

  async function loadLeaderboard() {
    list.replaceChildren();
    const signedIn = Boolean(auth.currentUser);
    const guestState = signedIn || typeof window.getGamingNestGuestPointState !== "function"
      ? null
      : window.getGamingNestGuestPointState();
    const guestPoints = guestState && Number.isSafeInteger(guestState.points) ? Math.min(guestState.points, 1000000000) : 0;
    status.textContent = signedIn ? "Loading verified account points…" : "Guest estimate: " + guestPoints.toLocaleString() + " pts · checking rank…";
    refresh.disabled = true;
    try {
      const response = await getLeaderboard(signedIn ? {} : { guestPoints });
      const data = response && response.data ? response.data : {};
      const entries = Array.isArray(data.entries) ? data.entries : [];
      for (const entry of entries) {
        if (!entry || !Number.isSafeInteger(entry.totalPoints) || entry.totalPoints < 0) continue;
        const item = document.createElement("li");
        item.className = "gn-lb-entry" + (entry.isYou ? " is-you" : "");
        const rank = document.createElement("span");
        rank.className = "gn-lb-rank";
        rank.textContent = "#" + String(Number.isSafeInteger(entry.rank) ? entry.rank : "–");
        const name = document.createElement("span");
        name.className = "gn-lb-name";
        name.textContent = typeof entry.displayName === "string" && entry.displayName.trim() ? entry.displayName : "Player";
        if (entry.isYou) {
          const you = document.createElement("span");
          you.className = "gn-lb-you";
          you.textContent = "You";
          name.appendChild(you);
        }
        const score = document.createElement("span");
        score.className = "gn-lb-score";
        score.textContent = entry.totalPoints.toLocaleString() + " pts";
        item.append(rank, name, score);
        list.appendChild(item);
      }
      if (!signedIn) {
        const estimate = data.guestEstimate;
        if (estimate && Number.isSafeInteger(estimate.rank)) {
          const rankText = estimate.lowerBound ? String(estimate.rank) + "+" : "#" + String(estimate.rank);
          status.textContent = "Guest estimate: " + guestPoints.toLocaleString() + " pts · approx. rank " + rankText + ". Sign in to make it official.";
        } else {
          status.textContent = "Guest estimate: " + guestPoints.toLocaleString() + " pts. Sign in to join the official board.";
        }
      } else if (!list.children.length) {
        status.textContent = "No verified account points yet.";
      } else if (entries.some(entry => entry && entry.isYou)) {
        status.textContent = "You are on the board.";
      } else {
        status.textContent = "You are not in the top 25 yet.";
      }
    } catch (error) {
      console.warn("GamingNest leaderboard could not be loaded.", error);
      status.textContent = signedIn
        ? "Leaderboard is temporarily unavailable."
        : "Guest estimate: " + guestPoints.toLocaleString() + " pts · rank unavailable. Sign in to make it official.";
    } finally {
      refresh.disabled = false;
    }
  }

  function closePanel() {
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    trigger.focus();
  }

  trigger.addEventListener("click", () => {
    const shouldOpen = panel.hidden;
    panel.hidden = !shouldOpen;
    trigger.setAttribute("aria-expanded", String(shouldOpen));
    if (shouldOpen) loadLeaderboard();
  });
  close.addEventListener("click", closePanel);
  refresh.addEventListener("click", loadLeaderboard);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !panel.hidden) closePanel();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", installLeaderboardDrawer, { once: true });
} else {
  installLeaderboardDrawer();
}