// Everything on the page that is not the 3D picture: start screen, texts in two languages, menu, buttons, messages.
import { say, floorLabel } from '../core/words.js';
import { shortName } from '../core/rooms.js';

const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
const PICTURE = {
  adult: '<circle cx="24" cy="8" r="4.2"/><path d="M24 14v14M24 28l-5 16M24 28l5 16M24 17l-7 9M24 17l7 9"/>',
  child: '<circle cx="24" cy="19" r="4.6"/><path d="M24 25v9M24 34l-3.5 10M24 34l3.5 10M24 27l-6 5M24 27l6 5"/>',
  wheelchair: '<circle cx="21" cy="10" r="4.2"/><path d="M21 16v12h10l5 12h3M21 21h8"/><path d="M17.5 24a10.5 10.5 0 1 0 14 14"/>',
};
const KEYS = [[['W', 'A', 'S', 'D'], 'keyMove'], [['mouse'], 'keyLook'], [['↑', '↓'], 'keyMove'], [['←', '→'], 'keyTurn'], [['Shift'], 'keyRun'], [['E'], 'keyUse'], [['V'], 'keyView'], [['M'], 'keyMap'], [['L'], 'keyLight'], [['Esc'], 'keyPause']];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export class Ui {
  /** settings: {lang, person, light, view, quality, speed, map}. on: callbacks, see main.js. */
  constructor(settings, on) {
    this.s = settings; this.on = on; this.state = {};
    this.canvas = $('#view'); this.stick = $('#stick'); this.mapBox = $('#map'); this.mapCanvas = $('#map canvas'); this.menu = $('#menu'); this.touching = matchMedia('(pointer: coarse)').matches;
    for (const box of $$('[data-people]')) for (const id of Object.keys(PICTURE)) {
      const l = el('label', { innerHTML: `<input type="radio" name="who-${box.dataset.people}" value="${id}"><svg viewBox="0 0 48 48" aria-hidden="true">${PICTURE[id]}</svg><b data-t="${id}"></b><small data-t="${id}Note"></small>` });
      $('input', l).addEventListener('change', () => this.choose('person', id)); box.append(l);
    }
    for (const box of $$('[data-seg]')) for (const v of box.dataset.values.split(' ')) {
      const l = el('label'), i = el('input', { type: 'radio', name: box.dataset.seg, value: v }), t = el('span');
      if (box.dataset.seg === 'lang') { t.textContent = v === 'fa' ? 'فارسی' : 'English'; t.lang = v; } else t.dataset.t = v;
      i.addEventListener('change', () => this.choose(box.dataset.seg, v)); l.append(i, t); box.append(l);
    }
    for (const b of $$('.lang button')) b.addEventListener('click', () => this.choose('lang', b.dataset.lang));
    $('#speed').addEventListener('input', (e) => this.choose('speed', Number(e.target.value)));
    $('#show-map').addEventListener('change', (e) => this.choose('map', e.target.checked));
    $('#b-start').addEventListener('click', () => on.start()); $('#b-resume').addEventListener('click', () => this.menu.close());
    this.menu.addEventListener('close', () => on.resume());
    $('#b-menu').addEventListener('click', () => on.pause());
    $('#b-view').addEventListener('click', () => this.choose('view', this.s.view === 'third' ? 'first' : 'third'));
    $('#b-light').addEventListener('click', () => this.choose('light', this.s.light === 'day' ? 'evening' : 'day'));
    $('#b-act').addEventListener('click', () => on.act()); $('#b-lopen').addEventListener('click', () => on.lift('open')); $('#b-lshut').addEventListener('click', () => on.lift('shut'));
    $('#b-run').addEventListener('click', () => { const b = $('#b-run'), v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); on.run(v); });
    this.speak();
  }

  t(key, fill) { return say(this.s.lang, key, fill); }
  choose(key, value) { this.s[key] = value; if (key === 'lang') this.speak(); this.show(); this.on.setting(key, value); }

  /** Writes every text again in the chosen language. */
  speak() {
    const { lang } = this.s, root = document.documentElement; root.lang = lang; root.dir = lang === 'fa' ? 'rtl' : 'ltr'; document.title = this.t('title');
    for (const e of $$('[data-t]')) e.textContent = this.t(e.dataset.t);
    for (const e of $$('[data-t-label]')) e.setAttribute('aria-label', this.t(e.dataset.tLabel));
    for (const box of $$('[data-keys]')) box.replaceChildren(...KEYS.flatMap(([k, t]) => [el('span', { className: 'k' }, ...k.map((c) => el('kbd', { textContent: c === 'mouse' ? this.t('mouse') : c }))), el('span', { textContent: this.t(t) })]));
    const tip = (id, key) => { $(id).setAttribute('aria-label', this.t(key)); $(id).title = this.t(key); }; tip('#b-menu', 'menu'); tip('#b-view', 'first'); tip('#b-light', 'evening');
    const was = this.state; this.state = {}; this.last = null;
    if (was.data) { this.building(was.data); }
    if (was.error) this.fail(...was.error);
    if (was.progress !== undefined) this.progress(was.progress);
    this.show();
  }

  show() {
    const s = this.s;
    for (const i of $$('.people input')) i.checked = i.value === s.person;
    for (const i of $$('.seg input')) i.checked = i.value === s[i.name];
    for (const b of $$('.lang button')) b.setAttribute('aria-pressed', b.dataset.lang === s.lang);
    $('#speed').value = s.speed; $('#show-map').checked = s.map; this.mapBox.hidden = !s.map;
    $('#b-view').setAttribute('aria-pressed', s.view === 'first'); $('#b-light').setAttribute('aria-pressed', s.light === 'evening');
  }

  progress(share) {
    this.state.progress = share; const n = Math.round(share * 100), done = share >= 1;
    $('#bar i').style.width = n + '%'; $('#bar').setAttribute('aria-valuenow', n); $('#bar').setAttribute('aria-label', this.t('loading'));
    $('#load-say').textContent = done ? '' : n >= 90 ? this.t('preparing') : this.t('loadingPart', { n });
    $('#load').hidden = done; $('#b-start').disabled = !done;
  }

  /** The parts of the menu that come from the building's own file. */
  building(data) {
    this.state.data = data; const { lang } = this.s, box = $('#places'), levels = [...data.levels].sort((a, b) => a.elev - b.elev); box.replaceChildren();
    const levelOf = (p) => levels.filter((l) => l.elev <= p.pos[2] + 0.6).pop() || levels[0];
    for (const l of levels) {
      const here = data.places.filter((p) => levelOf(p) === l); if (!here.length) continue;
      box.append(el('h4', { textContent: floorLabel(l, lang) }));
      for (const p of here) { const b = el('button', { type: 'button', textContent: p[lang === 'fa' ? 'name_fa' : 'name_en'] || p.name_en }); b.addEventListener('click', () => this.on.place(p)); box.append(b); }
    }
  }

  begin() { $('#start').hidden = true; $('#hud').hidden = false; this.canvas.focus({ preventScroll: true }); }
  openMenu() { if (!this.menu.open) { this.menu.showModal(); $('#b-resume').focus(); } }

  fail(kind, fill = {}, detail = '') {
    this.state.error = [kind, fill, detail]; $('#start').hidden = false; $('#hud').hidden = true; if (this.menu.open) this.menu.close();
    $('#ready').hidden = true; $('#error').hidden = false; $('#error-title').textContent = this.t('errorTitle'); $('#error-text').textContent = this.t(kind, fill);
    const act = kind === 'errorMissing' ? el('a', { href: '?assets=assets-test', textContent: this.t('testScene') }) : el('button', { type: 'button', textContent: this.t('reload'), onclick: () => location.reload() });
    $('#error-act').replaceChildren(act); const d = $('#error details'); d.hidden = !detail; $('pre', d).textContent = detail;
  }

  note(key, seconds = 3.2, fill = {}) {
    const n = $('#note'); n.textContent = this.t(key, fill); n.hidden = false; clearTimeout(this.noteOff); this.noteOff = setTimeout(() => { n.hidden = true; }, seconds * 1000);
  }

  /** Called a few times a second; touches the page only where something changed. */
  tell({ place, action, lift, inCar, held }) {
    const { lang } = this.s;
    this.once('room', (place.room ? place.room.id : '-') + place.level.id, () => {
      const r = place.room, fa = r ? shortName(r.name_fa).head : say('fa', 'street'), en = r ? shortName(r.name_en).head : say('en', 'street');
      $('#room-fa').textContent = fa; $('#room-en').textContent = en; $('#floor').textContent = floorLabel(place.level, lang); this.mapCanvas.setAttribute('aria-label', this.t('map', { x: floorLabel(place.level, lang) + (r ? ', ' + (lang === 'fa' ? fa : en) : '') }));
    });
    const say1 = !action || action.kind === 'car' ? '' : action.kind === 'door' ? (action.open ? 'shutDoor' : 'openDoor') : action.here ? (lift.phase === 'open' || lift.phase === 'opening' ? '' : 'openLift') : lift.phase === 'moving' || lift.queue.length ? 'liftComing' : 'callLift';
    this.once('act', say1, () => { const b = $('#b-act'); b.hidden = !say1; if (say1) $('span', b).textContent = this.t(say1); });
    if (!lift) return;
    this.once('car', inCar, () => { $('#liftbox').hidden = !inCar; });
    if (!inCar) return;
    this.once('lift', [lift.at, lift.phase, lift.queue.join(), held].join('|'), () => {
      const moving = lift.phase === 'moving', name = (s) => floorLabel(s, lang), asked = moving ? lift.at : lift.queue[0];
      $('#lift-say').textContent = held ? this.t('stepIn') : moving ? this.t('goingTo', { x: name(lift.stops[lift.at]) }) : asked !== undefined ? this.t('goingTo', { x: name(lift.stops[asked]) }) : this.t('chooseFloor');
      $('#lift-floors').replaceChildren(...lift.stops.map((s, i) => { const b = el('button', { type: 'button', className: i === asked ? 'asked' : '', onclick: () => this.on.lift(s.level) }, el('kbd', { textContent: String(i + 1) }), el('span', { textContent: name(s) })); if (i === lift.at && !moving) b.setAttribute('aria-current', 'true'); return b; }));
      $('#b-lopen').disabled = $('#b-lshut').disabled = moving;
    });
  }

  once(key, value, act) { this.last ||= {}; if (this.last[key] !== value) { this.last[key] = value; act(); } }
}
