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
        if (result.completed) {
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
        activeSession = null;
        let user = null;
        try { user = await api.waitForAuth(); } catch (error) { console.warn('Spend The Money auth check failed', error); }
        if (revision !== startRevision || currentQuest.active) return;
        if (!user) return originalStart.apply(receiver, args);
        const fresh = () => balance === 10000000000 && (typeof historyData === 'undefined' || Object.keys(historyData).length === 0);
        if (!fresh()) {
          const localResult = originalStart.apply(receiver, args);
          if (currentQuest.active) setStatus('Your current game continues locally. This quest earns no GamingNest points.');
          return localResult;
        }
        let serverQuest;
        try {
          serverQuest = await api.startQuest();
          const currentUser = await api.waitForAuth();
          if (!currentUser || currentUser.uid !== user.uid) throw new Error('Account changed during quest start');
        } catch (error) {
          if (revision !== startRevision || currentQuest.active) return;
          const localResult = originalStart.apply(receiver, args);
          if (currentQuest.active) setStatus('Server verification is unavailable. This quest earns no GamingNest points.');
          console.warn('Spend The Money quest verification unavailable', error);
          return localResult;
        }
        if (revision !== startRevision || currentQuest.active || !fresh()) return;
        if (!serverQuest || typeof serverQuest.sessionId !== 'string' || typeof serverQuest.questId !== 'string' || !serverQuest.targetItems || !Number.isFinite(serverQuest.durationSec) || !Number.isFinite(serverQuest.expiresAtMs)) {
          const localResult = originalStart.apply(receiver, args);
          if (currentQuest.active) setStatus('Quest verification is unavailable. This quest earns no GamingNest points.');
          return localResult;
        }
        const remaining = Math.min(serverQuest.durationSec, Math.ceil((serverQuest.expiresAtMs - Date.now()) / 1000));
        if (remaining <= 0) {
          const localResult = originalStart.apply(receiver, args);
          if (currentQuest.active) setStatus('Quest verification expired. This quest earns no GamingNest points.');
          return localResult;
        }
        const localResult = originalStart.apply(receiver, args);
        if (!currentQuest.active) return localResult;
        clearInterval(currentQuest.timerId);
        currentQuest.targetItems = serverQuest.targetItems;
        currentQuest.progressItems = Object.fromEntries(Object.keys(serverQuest.targetItems).map(id => [id, 0]));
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
      const validPurchase = product && balance >= product.price;
      const wasActive = currentQuest.active;
      if (validPurchase) revision++;
      const result = originalBuy.apply(this, arguments);
      if (validPurchase && wasActive && activeSession) void queueAction('buy', product.id);
      return result;
    };

    window.sellProduct = function (product) {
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
