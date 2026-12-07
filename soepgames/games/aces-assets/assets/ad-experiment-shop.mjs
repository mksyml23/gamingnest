import { createAdExperiment } from './ad-experiment.mjs';

// Fictional, in-world snippets only; none is a served or completed real advertisement.
export const MOCK_ADS = Object.freeze([
  { title: 'Nebula Noodles', message: 'A warm bowl for a long patrol.' },
  { title: 'Comet Coffee', message: 'Fuel for your next sector.' },
  { title: 'Orbit Umbrellas', message: 'Rain happens, even in space.' },
  { title: 'Moonlight Socks', message: 'Keep your boots cozy between missions.' },
  { title: 'Asteroid Postcards', message: 'Send a tiny hello from the frontier.' },
  { title: 'Cosmic Cactus', message: 'A low-maintenance desk companion.' },
  { title: 'Rocket Ramen', message: 'Ready before the countdown ends.' },
  { title: 'Saturn Sandwiches', message: 'The rings are not included.' },
  { title: 'Starlight Stationery', message: 'For notes worth keeping.' },
  { title: 'Lunar Laundry', message: 'Fresh suits for your next launch.' },
  { title: 'Meteor Mittens', message: 'Warm hands, steady controls.' },
  { title: 'Galaxy Garden Pots', message: 'Give your little green things room.' },
  { title: 'Deep-Space Donuts', message: 'A hole in the schedule, filled.' },
  { title: 'Pulsar Paperclips', message: 'Hold your mission notes together.' },
  { title: 'Tiny Telescope Co.', message: 'Big discoveries, small footprint.' },
  { title: 'Comet Tail Candles', message: 'A calmer glow for the night shift.' },
  { title: 'Gravity-Free Granola', message: 'Breakfast with a little more bounce.' },
  { title: 'The Quiet Airlock', message: 'A peaceful place to take five.' },
  { title: 'Orbiting Bookshop', message: 'One more chapter before docking.' },
  { title: 'Space Pigeon Couriers', message: 'Your message is already in orbit.' },
]);

export function makeAdExperimentShop(React, jsx) {
  return function AdExperimentShop({ lang, onReward, onStart }) {
    const dutch = lang === 'nl';
    const [state, setState] = React.useState({ status: 'closed', seconds: 10, clicks: 0, persistent: true });
    const controller = React.useRef(null), dialog = React.useRef(null), opener = React.useRef(null);
    const reward = React.useRef(onReward), start = React.useRef(onStart);
    reward.current = onReward;
    start.current = onStart;
    React.useEffect(() => {
      const instance = createAdExperiment({
        onChange: setState,
        onStart: () => start.current?.(),
        onReward: () => reward.current?.() === true,
      });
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
    const ad = MOCK_ADS[Math.max(0, state.clicks - 1) % MOCK_ADS.length];
    const panel = { padding: '16px', border: '1px solid #00e5ff66', borderRadius: '6px', background: '#071318', color: '#fff', fontSize: '12px' };
    const button = { padding: '8px 10px', background: '#00e5ff', color: '#001014', border: 0, borderRadius: '4px', fontWeight: 'bold', cursor: 'pointer' };
    return jsx.jsxs('section', { id: 'aces-ad-experiment', 'aria-label': dutch ? 'Fictieve advertentiepreview' : 'Fictional ad preview', style: panel, children: [
      jsx.jsx('button', { ref: opener, type: 'button', id: 'aces-ad-start', style: button, onClick: () => controller.current?.click(), children: dutch ? 'Bekijk grap-ad · 10 sec · +500 Bits' : 'Watch joke ad · 10 sec · +500 Bits' }),
      jsx.jsxs('dialog', { ref: dialog, id: 'aces-ad-dialog', 'aria-labelledby': 'aces-ad-title', 'aria-describedby': 'aces-ad-description', onKeyDown: event => { if (event.key === 'Escape') event.stopPropagation(); }, onCancel: event => { event.preventDefault(); close(); }, onClose: close, style: { ...panel, width: 'min(90vw, 400px)', maxHeight: '90vh', overflowY: 'auto', lineHeight: 1.5 }, children: [
        jsx.jsx('h2', { id: 'aces-ad-title', style: { fontSize: '18px', color: '#00e5ff' }, children: dutch ? 'FICTIEF · GEEN ECHTE AD' : 'FICTIONAL · NOT A REAL AD' }),
        jsx.jsx('p', { id: 'aces-ad-description', children: dutch ? 'Een volledig fictieve boodschap uit het ACES-universum. Bekijk de volledige 10 seconden voor 500 Bits. Vroeg sluiten levert niets op; de timer pauzeert wanneer dit tabblad verborgen is.' : 'A completely fictional message from the ACES universe. Watch the full 10 seconds for 500 Bits. Closing early gives nothing; the timer pauses while this tab is hidden.' }),
        jsx.jsxs('div', { style: { margin: '16px 0', padding: '18px', border: '1px solid #00ff9d', background: '#101b27', textAlign: 'center' }, children: [
          jsx.jsx('div', { style: { fontSize: '28px', color: '#00ff9d' }, 'aria-hidden': true, children: '◈ ◇ ◈' }),
          jsx.jsx('strong', { style: { fontSize: '17px' }, children: ad.title }),
          jsx.jsx('p', { style: { margin: '8px 0 0' }, children: ad.message }),
        ] }),
        jsx.jsx('p', { role: 'status', 'aria-live': 'polite', id: 'aces-ad-status', children: state.status === 'completed' ? (dutch ? 'Klaar: +500 Bits!' : 'Done: +500 Bits!') : state.status === 'failed' ? (dutch ? 'Opslaan mislukt. Geen Bits toegekend.' : 'Save failed. No Bits awarded.') : (dutch ? `Resterend: ${state.seconds} seconden` : `Remaining: ${state.seconds} seconds`) }),
        jsx.jsx('button', { type: 'button', id: 'aces-ad-close', style: button, onClick: close, children: dutch ? 'Sluiten' : 'Close' }),
      ] }),
    ] });
  };
}
