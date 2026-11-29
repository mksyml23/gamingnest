import { createAdExperiment } from './ad-experiment.mjs';

// Deliberately fictional, self-contained copy. Never load external ads or track views.
export const MOCK_ADS = Object.freeze([
  { title: 'Emergency Nap Hotline', tag: 'Rest now. Panic later.', body: 'Our certified pillow consultants recommend one dramatic sigh and absolutely no productivity.' },
  { title: 'Pocket-Sized Black Hole', tag: 'Almost fits in your pocket.', body: 'It only swallowed one sock, three deadlines, and the concept of Tuesday. Probably safe.' },
  { title: 'Invisible Sandwich™', tag: 'Now with 100% fewer crumbs.', body: 'You cannot see it, but your lunch break has never felt more mysterious.' },
  { title: 'Definitely Not A Mimic', tag: 'A totally normal treasure chest.', body: 'We asked it not to bite. It said “define bite,” so please read the tiny print.' },
  { title: 'Procrastination Premium', tag: 'Do tomorrow what you could do today.', body: 'Upgrade now and receive a complimentary reminder to upgrade again later.' },
  { title: 'Quantum Socks', tag: 'Both socks are missing and present.', body: 'The laundry dimension is real. Our support team is also currently in it.' },
  { title: 'Dragon-Safe Toast', tag: 'Toasty, not toasted.', body: 'Crisp edges, zero village damage. Dragons not included; fire insurance definitely not included.' },
  { title: 'Keyboard for Tiny Wizards', tag: 'Every spell has a backspace.', body: 'Includes 104 keys and one suspiciously powerful Escape key.' },
  { title: 'Budget Time Machine', tag: 'Travel to five minutes ago.', body: 'Perfect for retrieving that snack you just finished. Batteries sold in another timeline.' },
  { title: 'Mildly Haunted Doormat', tag: 'It whispers “wipe your feet.”', body: 'A very polite ghost with excellent housekeeping standards.' },
  { title: 'Invisible Paint', tag: 'For walls you would rather not see.', body: 'One coat makes the room look exactly the same. Two coats also look exactly the same.' },
  { title: 'Goblin-Proof Lunchbox', tag: 'Mostly goblin-proof.', body: 'The goblin read the label and has agreed to negotiate for half your crisps.' },
  { title: 'Certified Hero Cape', tag: 'Dramatic entrances sold separately.', body: 'May catch on doors, furniture, and the occasional plot twist.' },
  { title: 'Cloud Storage Cloud', tag: 'Now with actual weather.', body: 'Your files are safe unless it rains. Our meteorologist is a wizard with a tiny umbrella.' },
  { title: 'Anti-Lag Potato', tag: 'High performance. Low starch.', body: 'Plug it in for a boost. Please do not plug it into the computer.' },
  { title: 'Pocket Dungeon Map', tag: 'The exit is probably here.', body: 'Every corner is a shortcut if you believe in yourself and ignore the minotaur.' },
  { title: 'Fancy Gravel', tag: 'Each pebble has a backstory.', body: 'A stunning collection of rocks that are not rocks, according to their manager.' },
  { title: 'Boss-Fight Bubble Wrap', tag: 'Pop before the rematch.', body: 'Provides +2 confidence and absolutely no armor against lasers.' },
  { title: 'Emergency Victory Confetti', tag: 'For small, medium, and imaginary wins.', body: 'Biodegradable, dramatic, and mysteriously still in your hair tomorrow.' },
  { title: 'The Button That Does Nothing', tag: 'Press for a sense of purpose.', body: 'Thank you. The button appreciates your support and will continue doing nothing.' }
]);

export function makeAdExperimentShop(React, jsx) {
  return function AdExperimentShop({ lang, onReward, onStart }) {
    const dutch = lang === 'nl';
    const [state, setState] = React.useState({ status: 'closed', seconds: 10, clicks: 0, persistent: true });
    const controller = React.useRef(null), dialog = React.useRef(null), opener = React.useRef(null), reward = React.useRef(onReward);
    reward.current = onReward;
    React.useEffect(() => {
      const instance = createAdExperiment({ onChange: setState, onReward: () => reward.current?.() === true, onStart });
      controller.current = instance; setState(instance.getState());
      return () => { instance.destroy(); controller.current = null; };
    }, []);
    React.useEffect(() => {
      const node = dialog.current;
      if (!node) return;
      if (state.status !== 'closed' && !node.open) node.showModal();
      if (state.status === 'closed' && node.open) { node.close(); opener.current?.focus(); }
    }, [state.status]);
    const close = () => controller.current?.close();
    const selectedAd = MOCK_ADS[Math.max(0, state.clicks - 1) % MOCK_ADS.length];
    const panel = { boxSizing: 'border-box', width: '100%', padding: '14px', border: '1px solid #36e6d1', borderRadius: '14px', background: 'linear-gradient(145deg,#07151c,#111b2a 55%,#171329)', color: '#f5fbff', fontFamily: 'ui-monospace,monospace', fontSize: '12px', boxShadow: '0 16px 55px #0009' };
    const button = { padding: '10px 14px', background: 'linear-gradient(110deg,#55ead5,#82f5a6)', color: '#061215', border: 0, borderRadius: '9px', fontWeight: '900', cursor: 'pointer' };
    return jsx.jsxs('section', { id: 'aces-ad-experiment', 'aria-label': dutch ? 'Fictieve advertentieproef' : 'Mock ad experiment', className: 'aces-ad-experiment', style: panel, children: [
      jsx.jsxs('div', { className: 'aces-ad-offer', children: [
        jsx.jsxs('div', { children: [jsx.jsx('strong', { children: dutch ? 'PAUZEPLEK // FICTIEVE AD' : 'BREAK ROOM // MOCK AD' }), jsx.jsx('p', { children: dutch ? 'Een grapadvertentie uit de ACES-wereld; geen echte advertentie of advertentieweergave.' : 'A joke ad from the ACES universe; no paid advertising is served or tracked.' })] }),
        jsx.jsx('button', { ref: opener, type: 'button', id: 'aces-ad-start', style: button, onClick: () => controller.current?.click(), children: dutch ? 'Bekijk grap-ad · 10 sec · +500 Bits' : 'Watch joke ad · 10 sec · +500 Bits' })
      ] }),
      jsx.jsxs('dialog', { ref: dialog, id: 'aces-ad-dialog', className: 'aces-ad-dialog', 'aria-labelledby': 'aces-ad-title', 'aria-describedby': 'aces-ad-description', onKeyDown: event => { if (event.key === 'Escape') event.stopPropagation(); }, onCancel: event => { event.preventDefault(); close(); }, onClose: close, children: [
        jsx.jsxs('div', { className: 'aces-ad-card', children: [
          jsx.jsxs('div', { className: 'aces-ad-topline', children: [jsx.jsx('span', { children: 'ACES // BREAK ROOM' }), jsx.jsx('span', { children: dutch ? 'FICTIEF · GEEN ECHTE AD' : 'FICTIONAL · NOT A REAL AD' })] }),
          jsx.jsx('div', { className: 'aces-ad-illustration', 'aria-hidden': true, children: '✦  ◈  ✦' }),
          jsx.jsx('h2', { id: 'aces-ad-title', children: selectedAd.title }),
          jsx.jsx('strong', { className: 'aces-ad-tagline', children: selectedAd.tag }),
          jsx.jsx('p', { id: 'aces-ad-description', children: selectedAd.body }),
          jsx.jsx('p', { className: 'aces-ad-note', children: dutch ? 'Blijf 10 seconden in beeld. Sluiten of herladen vóór het einde geeft niets; verborgen tabbladen pauzeren.' : 'Stay for 10 visible seconds. Closing or reloading early gives nothing; hidden tabs pause.' }),
          jsx.jsx('p', { role: 'status', 'aria-live': 'polite', id: 'aces-ad-status', children: state.status === 'completed' ? (dutch ? 'Klaar: +500 Bits!' : 'Done: +500 Bits!') : state.status === 'failed' ? (dutch ? 'Opslaan mislukt. Geen Bits toegekend.' : 'Save failed. No Bits awarded.') : (dutch ? `Nog ${state.seconds} seconden` : `${state.seconds} seconds remaining`) }),
          jsx.jsx('button', { type: 'button', id: 'aces-ad-close', className: 'aces-ad-close', onClick: close, children: dutch ? 'Sluiten' : 'Close' })
        ] })
      ] })
    ] });
  };
}
