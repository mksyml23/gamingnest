import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initPointsLeaderboardDrawer } from '../soepgames/games/points-leaderboard-drawer.js';

class Element {
  constructor(id = '') { this.id = id; this.attrs = {}; this.handlers = {}; this.children = []; this.style = {}; this.dataset = {}; this.hidden = false; this.classNames = new Set(); this.classList = { add: name => this.classNames.add(name) }; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, fn) { this.handlers[k] = fn; }
  appendChild(child) { this.children.push(child); child.parent = this; return child; }
  append(...children) { children.forEach(child => this.appendChild(child)); }
  insertAdjacentElement(_where, child) { this.appendChild(child); }
  querySelectorAll() { return this.children.filter(child => child.focusable); }
  focus() { this.doc.activeElement = this; }
}
class TestDocument {
  constructor() {
    this.body = new Element('body'); this.body.doc = this; this.body.style.overflow = 'auto';
    this.panel = new Element('gamingnest-points'); this.panel.doc = this;
    this.heading = new Element('points-heading'); this.heading.doc = this;
    this.link = new Element('account-link'); this.link.doc = this; this.link.focusable = true;
    this.secondAction = new Element('points-tab'); this.secondAction.doc = this; this.secondAction.focusable = true;
    this.panel.appendChild(this.link); this.panel.appendChild(this.secondAction); this.activeElement = null; this.handlers = {};
  }
  getElementById(id) { return id === this.panel.id ? this.panel : id === this.heading.id ? this.heading : null; }
  createElement() { const el = new Element(); el.doc = this; return el; }
  addEventListener(k, fn) { this.handlers[k] = fn; }
}
const doc = new TestDocument();
const controls = initPointsLeaderboardDrawer(doc);
assert.ok(controls, 'drawer initialized');
assert.equal(doc.panel.hidden, true);
assert.equal(doc.panel.getAttribute('aria-modal'), 'true');
assert.equal(doc.panel.getAttribute('aria-labelledby'), 'points-heading');
assert.equal(controls.trigger.getAttribute('aria-controls'), 'gamingnest-points');
assert.equal(controls.trigger.getAttribute('aria-expanded'), 'false');
assert.equal(controls.trigger.id, 'gn-points-dock');
controls.trigger.handlers.click();
assert.equal(doc.panel.hidden, false);
assert.equal(doc.panel.getAttribute('aria-hidden'), 'false');
assert.equal(doc.body.style.overflow, 'hidden');
assert.equal(doc.activeElement, controls.close, 'opening moves focus into drawer');
let prevented = false;
doc.handlers.keydown({ key: 'Tab', shiftKey: false, preventDefault() { prevented = true; } });
assert.equal(prevented, true, 'Tab from close wraps to first drawer action');
assert.equal(doc.activeElement, doc.link);
prevented = false;
doc.handlers.keydown({ key: 'Tab', shiftKey: true, preventDefault() { prevented = true; } });
assert.equal(prevented, true, 'Shift+Tab from first action wraps to last');
assert.equal(doc.activeElement, doc.secondAction);
prevented = false;
doc.handlers.keydown({ key: 'Tab', shiftKey: false, preventDefault() { prevented = true; } });
assert.equal(prevented, true, 'Tab from last action wraps to first');
assert.equal(doc.activeElement, doc.link);
doc.handlers.keydown({ key: 'Escape', preventDefault() {} });
assert.equal(doc.panel.hidden, true, 'Escape closes drawer');
assert.equal(doc.panel.getAttribute('aria-hidden'), 'true');
assert.equal(controls.trigger.getAttribute('aria-expanded'), 'false');
assert.equal(doc.body.style.overflow, 'auto', 'body scroll restored');
assert.equal(doc.activeElement, controls.trigger, 'focus returns to opener');
assert.equal(initPointsLeaderboardDrawer(doc), null, 'initializer is idempotent');

const home = await readFile(new URL('../soepgames/index.html', import.meta.url), 'utf8');
const installer = await readFile(new URL('../scripts/points-leaderboard-overlay/install.py', import.meta.url), 'utf8');
const crossInstaller = await readFile(new URL('../scripts/apply-crossgame-points.py', import.meta.url), 'utf8');
const css = await readFile(new URL('../soepgames/games/points-leaderboard.css', import.meta.url), 'utf8');
const moduleSource = await readFile(new URL('../soepgames/games/points-leaderboard-home.js', import.meta.url), 'utf8');
for (const id of ['gamingnest-points', 'points-heading', 'points-account-status', 'points-leaderboard-body', 'guest-points-preview', 'guest-points-preview-total', 'guest-points-preview-rank', 'guest-points-preview-note']) {
  assert.ok(home.includes(`id="${id}"`), `preserved homepage element #${id}`);
}
assert.match(home, /href="\/games\/points-leaderboard\.css"/);
assert.match(installer, /points-leaderboard\.css/);
assert.match(installer, /points-leaderboard-drawer\.js/);
assert.match(crossInstaller, /points-leaderboard-home\.js/);
assert.match(moduleSource, /points-leaderboard-drawer\.js/);
assert.match(css, /prefers-reduced-motion:\s*reduce/);
assert.match(css, /max-height:\s*min\(78dvh/);
assert.match(css, /width:\s*min\(390px, calc\(100vw - 44px\)\)/);
console.log('PASS: accessible open/close, focus cycle and restore, idempotence, preserved IDs, and generated-build stylesheet wiring');
