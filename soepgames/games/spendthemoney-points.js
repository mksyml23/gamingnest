import { auth } from './firebase-app.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.1.0/firebase-functions.js';

const functions = getFunctions(auth.app, 'europe-west1');
const startCallable = httpsCallable(functions, 'startSpendTheMoneyQuest');
const actionCallable = httpsCallable(functions, 'recordSpendTheMoneyAction');
let authReadyResolve;
let authReadyResolved = false;
const authReady = new Promise(resolve => { authReadyResolve = resolve; });

onAuthStateChanged(auth, user => {
  if (!authReadyResolved) {
    authReadyResolved = true;
    authReadyResolve(user);
  }
}, error => {
  if (!authReadyResolved) {
    authReadyResolved = true;
    authReadyResolve(null);
  }
  console.error('Spend The Money auth check failed', error);
});

const api = Object.freeze({
  async waitForAuth() {
    await authReady;
    return auth.currentUser;
  },
  async startQuest(gameState) {
    await authReady;
    if (!auth.currentUser) throw new Error('Sign in to earn GamingNest points.');
    if (!gameState || !Number.isSafeInteger(gameState.expectedBalance) || gameState.expectedBalance < 0 || !gameState.expectedInventory || typeof gameState.expectedInventory !== 'object' || Array.isArray(gameState.expectedInventory)) {
      throw new Error('Current game state cannot be verified.');
    }
    const response = await startCallable({
      expectedBalance: gameState.expectedBalance,
      expectedInventory: gameState.expectedInventory
    });
    return response.data;
  },
  async recordAction({ sessionId, questId, operationId, action, productId }) {
    await authReady;
    if (!auth.currentUser) throw new Error('Sign in to earn GamingNest points.');
    const response = await actionCallable({ sessionId, questId, operationId, action, productId });
    return response.data;
  }
});

window.SpendTheMoneyPointsApi = api;
window.dispatchEvent(new Event('spendthemoney-points-ready'));
