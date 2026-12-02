/* Accessible compact points drawer. Keeps the existing leaderboard DOM and IDs intact. */
const focusableSelector = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function initPointsLeaderboardDrawer(doc = document) {
  const panel = doc.getElementById('gamingnest-points');
  const heading = doc.getElementById('points-heading');
  if (!panel || !heading || panel.dataset.drawerReady === 'true') return null;

  panel.dataset.drawerReady = 'true';
  panel.classList.add('gn-points-drawer');
  panel.removeAttribute('style');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'points-heading');
  panel.setAttribute('aria-hidden', 'true');
  panel.hidden = true;
  doc.body.appendChild(panel);

  const trigger = doc.createElement('button');
  trigger.type = 'button';
  trigger.className = 'gn-points-dock';
  trigger.id = 'gn-points-dock';
  trigger.setAttribute('aria-controls', 'gamingnest-points');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', 'Open GamingNest points leaderboard');
  trigger.innerHTML = '<span class="gn-points-dock__icon" aria-hidden="true">✦</span><span class="gn-points-dock__label">Points</span>';

  const backdrop = doc.createElement('div');
  backdrop.className = 'gn-points-backdrop';
  backdrop.hidden = true;
  backdrop.setAttribute('aria-hidden', 'true');

  const close = doc.createElement('button');
  close.type = 'button';
  close.className = 'gn-points-close';
  close.setAttribute('aria-label', 'Close points leaderboard');
  close.innerHTML = '<span aria-hidden="true">×</span>';
  heading.insertAdjacentElement('afterend', close);
  doc.body.append(backdrop, trigger);

  let priorOverflow = '';
  const open = () => {
    panel.hidden = false;
    backdrop.hidden = false;
    panel.setAttribute('aria-hidden', 'false');
    trigger.setAttribute('aria-expanded', 'true');
    priorOverflow = doc.body.style.overflow;
    doc.body.style.overflow = 'hidden';
    close.focus();
  };
  const shut = () => {
    panel.hidden = true;
    backdrop.hidden = true;
    panel.setAttribute('aria-hidden', 'true');
    trigger.setAttribute('aria-expanded', 'false');
    doc.body.style.overflow = priorOverflow;
    trigger.focus();
  };
  trigger.addEventListener('click', open);
  close.addEventListener('click', shut);
  backdrop.addEventListener('click', shut);
  doc.addEventListener('keydown', event => {
    if (panel.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      shut();
    } else if (event.key === 'Tab') {
      const items = [...panel.querySelectorAll(focusableSelector)].filter(el => el !== close && !el.hidden && el.getAttribute('aria-hidden') !== 'true');
      if (!items.length) {
        event.preventDefault();
        close.focus();
        return;
      }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && (doc.activeElement === first || doc.activeElement === close)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (doc.activeElement === last || doc.activeElement === close)) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  return { panel, trigger, close, backdrop, open, closeDrawer: shut };
}

if (typeof document !== 'undefined') initPointsLeaderboardDrawer(document);
