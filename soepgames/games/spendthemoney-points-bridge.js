(function () {
  'use strict';
  let installed = false;

  function install(api) {
    if (installed || !api) return;
    const originalStart = window.startRandomQuest;
    const originalBuy = window.buyProduct;
    const originalSell = window.sellProduct;
    if (typeof originalStart !== 'function' || typeof originalBuy !== 'function' || typeof originalSell !== 'function') return;
    installed = true;

    let activeSession = null;
    let starting = false;
    let revision = 0;
    let actionQueue = Promise.resolve();
    const setStatus = message => {
      if (typeof DOM !== 'undefined' && DOM.qDesc) DOM.qDesc.textContent = message;
    };
    function localSnapshot() {
      const currentBalance = typeof balance === 'number' ? balance : Number(balance);
      if (!Number.isSafeInteger(currentBalance) || currentBalance < 0) return null;
      const source = typeof historyData === 'undefined' || !historyData ? {} : historyData;
      if (typeof source !== 'object' || Array.isArray(source)) return null;
      const expectedInventory = {};
      for (const [productId, entry] of Object.entries(source)) {
        const quantity = entry && entry.qty;
        if (quantity === 0) continue;
        if (!Number.isSafeInteger(quantity) || quantity < 0) return null;
        if (quantity > 0) expectedInventory[productId] = quantity;
      }
      return { expectedBalance: currentBalance, expectedInventory };
    }
    function sameInventory(left, right) {
      if (!left || typeof left !== 'object' || Array.isArray(left) || !right || typeof right !== 'object' || Array.isArray(right)) return false;
      const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
      for (const key of keys) {
        const a = left[key] || 0, b = right[key] || 0;
        if (a !== b) return false;
      }
      return true;
    }
    const operationId = () => window.crypto && typeof window.crypto.randomUUID === 'function'
      ? window.crypto.randomUUID()
      : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);

    function queueAction(action, productId) {
      const session = activeSession;
      if (!session || session.completed) return actionQueue;
      const payload = {
        sessionId: session.sessionId,
        questId: session.questId,
        operationId: operationId(),
        action,
        productId
      };
      actionQueue = actionQueue.then(async () => {
        if (activeSession !== session || session.completed) return;
        const user = await api.waitForAuth();
        if (!user || user.uid !== session.uid || activeSession !== session) throw new Error("Account changed during quest");
        let result;
        try {
          result = await api.recordAction(payload);
        } catch (firstError) {
          result = await api.recordAction(payload);
        }
        if (activeSession !== session) return;
        if (result && Number.isSafeInteger(result.balance)) session.balance = result.balance;
        if (result && result.inventory && typeof result.inventory === 'object') session.inventory = result.inventory;
        if (result && result.completed) {
          session.completed = true;
          setStatus(result.pointsAwarded
            ? 'Server verified: +' + result.points + ' GamingNest points.'
            : 'Quest verified. Points were already recorded.');
        }
      }).catch(error => {
        if (activeSession === session) {
          activeSession = null;
          setStatus('Verification stopped. This quest earns no points.');
        }
        console.warn('Spend The Money verification failed', error);
      });
      return actionQueue;
    }

    window.startRandomQuest = async function () {
      const args = arguments;
      const receiver = this;
      if (currentQuest.active || starting) return;
      starting = true;
      try {
        const startRevision = revision;
        await actionQueue;
        if (revision !== startRevision || currentQuest.active) return;
        let user = null;
        try { user = await api.waitForAuth(); } catch (error) { console.warn('Spend The Money auth check failed', error); }
        if (revision !== startRevision || currentQuest.active) return;
        if (!user) return originalStart.apply(receiver, args);
        const snapshot = localSnapshot();
        const startLocally = message => {
          activeSession = null;
          const localResult = originalStart.apply(receiver, args);
          if (currentQuest.active) setStatus(message);
          return localResult;
        };
        if (!snapshot) return startLocally('Game state cannot be verified. This quest earns no GamingNest points.');
        let serverQuest;
        try {
          serverQuest = await api.startQuest(snapshot);
          const currentUser = await api.waitForAuth();
          if (!currentUser || currentUser.uid !== user.uid) throw new Error('Account changed during quest start');
        } catch (error) {
          if (revision !== startRevision || currentQuest.active) return;
          const localResult = startLocally('Server verification is unavailable. This quest earns no GamingNest points.');
          console.warn('Spend The Money quest verification unavailable', error);
          return localResult;
        }
        if (revision !== startRevision || currentQuest.active) return;
        if (!serverQuest || typeof serverQuest.sessionId !== 'string' || typeof serverQuest.questId !== 'string' || !serverQuest.targetItems || typeof serverQuest.targetItems !== 'object' || Array.isArray(serverQuest.targetItems) || !serverQuest.progressItems || typeof serverQuest.progressItems !== 'object' || Array.isArray(serverQuest.progressItems) || !Number.isSafeInteger(serverQuest.reward) || !Number.isFinite(serverQuest.durationSec) || !Number.isFinite(serverQuest.expiresAtMs) || serverQuest.balance !== snapshot.expectedBalance || !sameInventory(serverQuest.inventory || {}, snapshot.expectedInventory)) {
          return startLocally('Quest verification is unavailable. This quest earns no GamingNest points.');
        }
        const remaining = Math.min(serverQuest.durationSec, Math.ceil((serverQuest.expiresAtMs - Date.now()) / 1000));
        if (remaining <= 0) return startLocally('Quest verification expired. This quest earns no GamingNest points.');
        const localResult = originalStart.apply(receiver, args);
        if (!currentQuest.active) return localResult;
        clearInterval(currentQuest.timerId);
        currentQuest.targetItems = serverQuest.targetItems;
        currentQuest.progressItems = serverQuest.progressItems;
        currentQuest.reward = serverQuest.reward;
        currentQuest.timeLeft = remaining;
        currentQuest.serverSessionId = serverQuest.sessionId;
        currentQuest.serverQuestId = serverQuest.questId;
        activeSession = { sessionId: serverQuest.sessionId, questId: serverQuest.questId, uid: user.uid, completed: false };
        setStatus('Quest in progress. GamingNest points require server confirmation.');
        renderQuestList();
        DOM.qTimer.style.display = 'block';
        DOM.qBtn.style.display = 'none';
        currentQuest.timerId = setInterval(questTick, 1000);
        questTick();
        return localResult;
      } finally {
        starting = false;
      }
    };

    // Reset or changing the starting balance invalidates pending verification.
    const cancelVerification = () => { revision++; activeSession = null; };
    if (typeof document !== 'undefined') {
      const reset = document.getElementById('resetBtn');
      if (reset && typeof reset.onclick === 'function') {
        const originalReset = reset.onclick;
        reset.onclick = function () { cancelVerification(); return originalReset.apply(this, arguments); };
      }
    }
    if (typeof window.setNewStartingBalance === 'function') {
      const originalSetBalance = window.setNewStartingBalance;
      window.setNewStartingBalance = function () { cancelVerification(); return originalSetBalance.apply(this, arguments); };
    }
    if (typeof window.failQuest === 'function') {
      const originalFail = window.failQuest;
      window.failQuest = function () { cancelVerification(); return originalFail.apply(this, arguments); };
    }

    // The game bound the old function before this bridge was installed.
    if (typeof DOM !== 'undefined' && DOM.qBtn) DOM.qBtn.onclick = window.startRandomQuest;

    window.buyProduct = function (product) {
      if (starting) return;
      const validPurchase = product && balance >= product.price;
      const wasActive = currentQuest.active;
      if (validPurchase) revision++;
      const result = originalBuy.apply(this, arguments);
      if (validPurchase && wasActive && activeSession) void queueAction('buy', product.id);
      return result;
    };

    window.sellProduct = function (product) {
      if (starting) return;
      const validSale = product && historyData[product.id] && historyData[product.id].qty > 0;
      const wasActive = currentQuest.active;
      if (validSale) revision++;
      const result = originalSell.apply(this, arguments);
      if (validSale && wasActive && activeSession) void queueAction('sell', product.id);
      return result;
    };
  }

  window.addEventListener('spendthemoney-points-ready', () => install(window.SpendTheMoneyPointsApi), { once: true });
  if (window.SpendTheMoneyPointsApi) install(window.SpendTheMoneyPointsApi);
})();
