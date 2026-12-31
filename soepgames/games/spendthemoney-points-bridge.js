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
      if (currentQuest.active) return;
      if (activeSession) {
        await actionQueue;
        activeSession = null;
      }
      let user = null;
      try { user = await api.waitForAuth(); } catch (error) { console.warn('Spend The Money auth check failed', error); }
      if (!user) return originalStart.apply(this, args);

      let serverQuest;
      try {
        serverQuest = await api.startQuest(balance);
      } catch (error) {
        const localResult = originalStart.apply(this, args);
        if (currentQuest.active) setStatus('Server verification is unavailable. This quest earns no GamingNest points.');
        console.warn('Spend The Money quest verification unavailable', error);
        return localResult;
      }

      const localResult = originalStart.apply(this, args);
      if (!currentQuest.active) return localResult;
      clearInterval(currentQuest.timerId);
      currentQuest.targetItems = serverQuest.targetItems;
      currentQuest.progressItems = Object.fromEntries(Object.keys(serverQuest.targetItems).map(id => [id, 0]));
      currentQuest.reward = serverQuest.reward;
      currentQuest.timeLeft = serverQuest.durationSec;
      currentQuest.serverSessionId = serverQuest.sessionId;
      currentQuest.serverQuestId = serverQuest.questId;
      activeSession = { sessionId: serverQuest.sessionId, questId: serverQuest.questId, completed: false };
      setStatus('Server-verified quest. Complete it for 3 GamingNest points.');
      renderQuestList();
      DOM.qTimer.style.display = 'block';
      DOM.qBtn.style.display = 'none';
      currentQuest.timerId = setInterval(questTick, 1000);
      questTick();
      return localResult;
    };

    // The game bound the old function before this bridge was installed.
    if (typeof DOM !== 'undefined' && DOM.qBtn) DOM.qBtn.onclick = window.startRandomQuest;

    window.buyProduct = function (product) {
      const validPurchase = product && balance >= product.price;
      const result = originalBuy.apply(this, arguments);
      if (validPurchase && activeSession) void queueAction('buy', product.id);
      return result;
    };

    window.sellProduct = function (product) {
      const validSale = product && historyData[product.id] && historyData[product.id].qty > 0;
      const result = originalSell.apply(this, arguments);
      if (validSale && activeSession) void queueAction('sell', product.id);
      return result;
    };
  }

  window.addEventListener('spendthemoney-points-ready', () => install(window.SpendTheMoneyPointsApi), { once: true });
  if (window.SpendTheMoneyPointsApi) install(window.SpendTheMoneyPointsApi);
})();
