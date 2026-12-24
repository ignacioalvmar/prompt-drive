/**
 * World selection UI, injected into the game's settings sidebar as a
 * collapsible "world" section (worlds-plan.md WP7).
 *
 * Mirrors LanePanel: the React-rendered settings list mounts and unmounts as
 * the user opens and closes it, so the section is (re)injected by a
 * MutationObserver and copies the native collapsible markup.
 *
 * The section shows the world this page runs and stores another one for the
 * next load. A world is read once per load, so "Load world" stores it and
 * reloads. The seed, season, weather and road complexity stay in the engine's
 * scene menu, which also switches between the rural road, highway, suburban
 * and urban worlds. A guided world keeps its road at every complexity level:
 * the level only changes its hills (relief ladders, worlds plan section C).
 *
 * `wr` is the WorldRoads facade. Shares one scope with registry.js, store.js
 * and WorldRoads.js in world.js, so top-level names carry a WP_ / wp prefix.
 */

const WP_STYLE_ID = 'pd-world-style';
const WP_SECTION_ID = 'pd-world-section';
const WP_CONTENT_ID = 'pd-world-content';
const WP_CUSTOM = '__custom__';

const WP_CSS = `
#${WP_SECTION_ID}{background:#222;border-bottom:0.57px solid #111;cursor:pointer}
#${WP_SECTION_ID} .collapsible-cross{float:right}
#${WP_CONTENT_ID}{background:#1c1c1c;border-bottom:0.57px solid #111;
  font-family:Jura,system-ui,sans-serif;color:rgba(255,255,255,.7);
  padding:6px 10px 12px;display:none}
#${WP_CONTENT_ID}.open{display:block}
#${WP_CONTENT_ID} .pd-fam{color:#888;font-size:11px;letter-spacing:2px;
  text-transform:uppercase;margin:10px 0 4px}
#${WP_CONTENT_ID} .pd-wnow{font-size:13px;color:#eafffb;line-height:1.4}
#${WP_CONTENT_ID} .pd-wnow small{display:block;color:#8aa0a0;font-size:11px}
#${WP_CONTENT_ID} .pd-wrow{display:flex;align-items:center;justify-content:space-between;
  gap:8px;padding:4px 0;font-size:13px}
#${WP_CONTENT_ID} .pd-wrow.hidden{display:none}
#${WP_CONTENT_ID} select,#${WP_CONTENT_ID} input{flex:1 1 auto;min-width:0;max-width:62%;
  font:12px Jura,system-ui;background:#2a2a2a;color:#eafffb;border:1px solid #3a3a3a;
  border-radius:5px;padding:5px 6px}
#${WP_CONTENT_ID} input{max-width:none}
#${WP_CONTENT_ID} select:focus,#${WP_CONTENT_ID} input:focus{outline:none;border-color:#3ec6b5}
#${WP_CONTENT_ID} .pd-wbtns{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px;
  border-top:1px solid #333;padding-top:10px}
#${WP_CONTENT_ID} .pd-wbtns button{flex:1 1 auto;font:600 12px Jura,system-ui;
  background:#2a2a2a;color:#cfe9e6;border:1px solid #3a3a3a;border-radius:5px;
  padding:7px 8px;cursor:pointer;letter-spacing:1px}
#${WP_CONTENT_ID} .pd-wbtns button:hover{border-color:#3ec6b5}
#${WP_CONTENT_ID} .pd-wbtns button.apply{background:#1d3a36;border-color:#3ec6b5;color:#eafffb}
#${WP_CONTENT_ID} .pd-wbtns button:disabled{opacity:.5;cursor:default}
#${WP_CONTENT_ID} .pd-wbtns button.hidden{display:none}
#${WP_CONTENT_ID} .pd-note{font-size:11px;color:#8aa0a0;margin-top:10px;line-height:1.4}
#${WP_CONTENT_ID} .pd-note b{color:#cfe9e6}
#${WP_CONTENT_ID} .pd-legs.hidden{display:none}
#${WP_CONTENT_ID} .pd-leg{display:flex;align-items:center;gap:6px;padding:3px 0;font-size:12px}
#${WP_CONTENT_ID} .pd-leg .pd-li{width:14px;color:#888;text-align:right}
#${WP_CONTENT_ID} .pd-leg select{max-width:none;flex:1 1 50%}
#${WP_CONTENT_ID} .pd-leg input{flex:0 0 58px;width:58px}
#${WP_CONTENT_ID} .pd-leg .pd-lend{flex:0 0 58px;color:#8aa0a0;font-size:11px}
#${WP_CONTENT_ID} .pd-leg button,#${WP_CONTENT_ID} .pd-ladd{font:600 12px Jura,system-ui;background:#2a2a2a;
  color:#cfe9e6;border:1px solid #3a3a3a;border-radius:5px;padding:3px 7px;cursor:pointer}
#${WP_CONTENT_ID} .pd-leg button:disabled,#${WP_CONTENT_ID} .pd-ladd:disabled{opacity:.35;cursor:default}
#${WP_CONTENT_ID} .pd-ladd{margin-top:4px}
#${WP_CONTENT_ID} .pd-werr{font-size:11px;color:#ff9a8a;margin-top:6px;line-height:1.4}
`;

class WorldPanel {
  constructor(wr) {
    this.wr = wr;
    this.expanded = false;
    this.busy = false;
    this._injectStyle();
    this._buildSection();
    this._loadForm();
    this._scheduled = false;
    this._observer = new MutationObserver(() => this._schedule());
    this._observer.observe(document.body, { childList: true, subtree: true });
    this._tryInject();
    this._unsub = wr.subscribe(() => {
      this._loadForm();
      this._render();
    });
  }

  _injectStyle() {
    if (document.getElementById(WP_STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = WP_STYLE_ID;
    s.textContent = WP_CSS;
    document.head.appendChild(s);
  }

  _schedule() {
    if (this._scheduled) return;
    this._scheduled = true;
    requestAnimationFrame(() => {
      this._scheduled = false;
      this._tryInject();
    });
  }

  _tryInject() {
    const list = document.querySelector('.settings-input-list');
    if (!list) return;
    if (list.contains(this.header) && list.contains(this.content)) return;
    list.appendChild(this.header);
    list.appendChild(this.content);
    this._render();
  }

  _buildSection() {
    this.header = wpEl('div', 'settings-input-row settings-input-list_section collapsible');
    this.header.id = WP_SECTION_ID;
    this.cross = wpEl('div', 'collapsible-cross', '+');
    this.header.append(wpEl('div', 'collapsible-title', 'world'), this.cross);
    this.header.addEventListener('click', () => this._toggle());

    this.content = wpEl('div');
    this.content.id = WP_CONTENT_ID;
    // Keys typed here must not reach the game (pause, camera, driving).
    for (const type of ['keydown', 'keyup', 'keypress']) {
      this.content.addEventListener(type, (e) => e.stopPropagation());
    }

    this.content.appendChild(wpEl('div', 'pd-fam', 'running now'));
    this.now = wpEl('div', 'pd-wnow');
    this.content.appendChild(this.now);

    this.content.appendChild(wpEl('div', 'pd-fam', 'next load'));
    const list = this.wr.list();

    this.kindRow = wpEl('label', 'pd-wrow');
    this.kindRow.appendChild(wpEl('span', null, 'Kind'));
    this.kindSel = wpEl('select');
    for (const k of list.kinds) {
      const o = wpEl('option', null, k.available ? k.label : k.label + ' (later)');
      o.value = k.kind;
      o.disabled = !k.available;
      this.kindSel.appendChild(o);
    }
    this.kindRow.appendChild(this.kindSel);

    this.testRow = wpEl('label', 'pd-wrow');
    this.testRow.appendChild(wpEl('span', null, 'Table'));
    this.testSel = wpEl('select');
    for (const t of list.tests) {
      const o = wpEl('option', null, t.spec.slice(5) + ' (' + t.nodes + ' nodes)');
      o.value = t.spec;
      o.title = t.label;
      this.testSel.appendChild(o);
    }
    const custom = wpEl('option', null, 'custom spec…');
    custom.value = WP_CUSTOM;
    this.testSel.appendChild(custom);
    this.testRow.appendChild(this.testSel);

    // A journey's legs (plan section D, T3): kind and length per row, the
    // last leg endless. The spec field below mirrors them as text.
    this.legsBox = wpEl('div', 'pd-legs');
    this.legRows = wpEl('div');
    this.legAdd = wpEl('button', 'pd-ladd', '+ leg');
    this.legAdd.title = 'Add a leg before the last one';
    this.legsBox.append(this.legRows, this.legAdd);
    this.legKinds = (list.journey && list.journey.kinds) || ['rural', 'country', 'highway', 'suburban', 'urban'];
    this.legMin = (list.journey && list.journey.minLength) || {};
    this.legMax = (list.journey && list.journey.maxLegs) || 12;
    this.legs = [{ kind: 'rural', km: 3 }, { kind: 'suburban', km: 2 }, { kind: 'urban', km: 1 }, { kind: 'highway', km: null }];

    this.specRow = wpEl('label', 'pd-wrow');
    this.specIn = wpEl('input');
    this.specIn.type = 'text';
    this.specIn.spellcheck = false;
    this.specIn.placeholder = 'test:seg:40x0,3x-1.13;lanes:20x1+1;hand:right';
    this.specRow.appendChild(this.specIn);

    // Traffic hand (WP11) of a synthetic or built-in test world; a custom
    // spec says it itself (;hand:right).
    this.handRow = wpEl('label', 'pd-wrow');
    this.handRow.appendChild(wpEl('span', null, 'Traffic'));
    this.handSel = wpEl('select');
    for (const [value, text] of [['left', 'left-hand'], ['right', 'right-hand']]) {
      const o = wpEl('option', null, text);
      o.value = value;
      this.handSel.appendChild(o);
    }
    this.handRow.appendChild(this.handSel);

    this.err = wpEl('div', 'pd-werr');
    this.content.append(this.kindRow, this.testRow, this.legsBox, this.specRow, this.handRow, this.err);

    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    for (const ctl of [this.kindSel, this.testSel, this.specIn, this.handSel]) {
      ctl.addEventListener('click', (e) => e.stopPropagation());
    }
    this.kindSel.addEventListener('change', () => this._render());
    this.testSel.addEventListener('change', () => this._render());
    this.specIn.addEventListener('input', () => {
      // Typed legs refill the rows (when they parse).
      if (this.kindSel.value === 'journey') {
        const legs = wpParseLegs(this.specIn.value);
        if (legs) {
          this.legs = legs;
          this._buildLegs();
        }
      }
      this._render();
    });
    this.legsBox.addEventListener('click', (e) => e.stopPropagation());
    this.legAdd.addEventListener('click', stop(() => {
      if (this.legs.length >= this.legMax) return;
      const before = this.legs[this.legs.length - 2] || { kind: 'rural' };
      const kind = before.kind === 'rural' ? 'suburban' : 'rural';
      this.legs.splice(this.legs.length - 1, 0, { kind: kind, km: wpDefaultKm(kind, this.legMin) });
      this._legsChanged();
    }));
    this.handSel.addEventListener('change', () => this._render());

    const btns = wpEl('div', 'pd-wbtns');
    this.loadBtn = wpEl('button', 'apply', 'Load world');
    this.loadBtn.addEventListener('click', stop(() => this._load()));
    this.ruralBtn = wpEl('button', null, 'Back to rural');
    this.ruralBtn.addEventListener('click', stop(() => this._rural()));
    btns.append(this.loadBtn, this.ruralBtn);
    this.content.appendChild(btns);

    this.note = wpEl('div', 'pd-note');
    this.content.appendChild(this.note);
    this._applyExpanded();
  }

  /** Put the stored world into the form. */
  _loadForm() {
    const cfg = this.wr.get();
    const spec = this.wr.spec() || 'rural';
    this.kindSel.value = cfg.kind;
    this.handSel.value = cfg.hand === 'right' ? 'right' : 'left';
    if (cfg.kind === 'test') {
      const builtin = cfg.test && !cfg.pose ? 'test:' + cfg.test : null;
      this.testSel.value = builtin || WP_CUSTOM;
      if (!builtin) this.specIn.value = spec;
    }
    if (cfg.kind === 'journey') {
      this.specIn.value = cfg.journey;
      const legs = wpParseLegs(cfg.journey);
      if (legs) this.legs = legs;
    }
    this._buildLegs();
  }

  /** The world the form describes: a spec string, or null with no input yet. */
  _formSpec() {
    const kind = this.kindSel.value;
    const hand = this._handShown() && this.handSel.value === 'right' ? ';hand:right' : '';
    if (kind === 'journey') {
      // The legs, typed: country@3km>suburban@2km>urban@1km>highway.
      const legs = this.specIn.value.trim().replace(/^journey:/, '');
      return legs ? 'journey:' + legs + hand : null;
    }
    if (kind !== 'test') return kind + hand;
    if (this.testSel.value !== WP_CUSTOM) return this.testSel.value + hand;
    const text = this.specIn.value.trim();
    return text || null;
  }

  /** Whether the form offers a traffic hand: a synthetic world or a built-in test table. */
  _handShown() {
    const kind = this.kindSel.value;
    return kind === 'highway' || kind === 'suburban' || kind === 'urban' || kind === 'journey' || (kind === 'test' && this.testSel.value !== WP_CUSTOM);
  }

  _load() {
    if (this.busy) return;
    const spec = this._formSpec();
    if (!spec) return;
    // A custom spec of the stored world keeps its pose (the form has no pose).
    const stored = this.wr.get();
    const keep = stored.pose && this.wr.spec() === spec ? Object.assign(this.wr.check(spec).value || {}, { pose: stored.pose }) : spec;
    const res = this.wr.set(keep);
    if (!res.ok) {
      this.err.textContent = res.code + ': ' + res.message;
      return;
    }
    this._reload();
  }

  /** One row per leg: kind, length in km (none for the last), remove. */
  _buildLegs() {
    if (!this.legRows) return;
    this.legRows.textContent = '';
    const n = this.legs.length;
    this.legs.forEach((leg, i) => {
      const row = wpEl('div', 'pd-leg');
      row.appendChild(wpEl('span', 'pd-li', String(i + 1)));
      const sel = wpEl('select');
      for (const k of this.legKinds) {
        const o = wpEl('option', null, k);
        o.value = k;
        sel.appendChild(o);
      }
      sel.value = leg.kind;
      sel.addEventListener('change', () => {
        leg.kind = sel.value;
        if (leg.km != null) leg.km = Math.max(leg.km, wpDefaultKm(leg.kind, this.legMin, true));
        this._legsChanged();
      });
      row.appendChild(sel);
      if (i < n - 1) {
        const len = wpEl('input');
        len.type = 'number';
        len.min = String(wpDefaultKm(leg.kind, this.legMin, true));
        len.step = '0.1';
        len.value = String(leg.km);
        len.title = 'Length in km (at least ' + len.min + ' km for ' + leg.kind + ')';
        len.addEventListener('input', () => {
          const v = parseFloat(len.value);
          if (isFinite(v) && v > 0) {
            leg.km = v;
            this._legsChanged(true);
          }
        });
        row.appendChild(len);
      } else {
        row.appendChild(wpEl('span', 'pd-lend', 'endless'));
      }
      const del = wpEl('button', null, '×');
      del.title = 'Remove this leg';
      del.disabled = n <= 2;
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.legs.length <= 2) return;
        this.legs.splice(i, 1);
        // The last leg is endless.
        this.legs[this.legs.length - 1].km = null;
        this._legsChanged();
      });
      row.appendChild(del);
      this.legRows.appendChild(row);
    });
    this.legAdd.disabled = n >= this.legMax;
  }

  /** The rows changed: the text follows (rows rebuilt unless typing a length). */
  _legsChanged(typing) {
    for (let i = 0; i < this.legs.length - 1; i++) {
      if (this.legs[i].km == null) this.legs[i].km = wpDefaultKm(this.legs[i].kind, this.legMin);
    }
    this.specIn.value = wpLegsText(this.legs);
    if (!typing) this._buildLegs();
    this._render();
  }

  _rural() {
    if (this.busy) return;
    this.wr.reset();
    this._reload();
  }

  _reload() {
    this.busy = true;
    this.loadBtn.disabled = true;
    this.ruralBtn.disabled = true;
    this.loadBtn.textContent = 'Loading…';
    this.wr.apply();
  }

  _toggle() {
    this.expanded = !this.expanded;
    this._applyExpanded();
  }

  _applyExpanded() {
    this.cross.textContent = this.expanded ? '−' : '+';
    this.content.classList.toggle('open', this.expanded);
  }

  _render() {
    if (!this.now) return;
    const a = this.wr.active();
    const bootErr = this.wr.error();
    const synth = this.wr.synth ? this.wr.synth() : null;
    const extras = [
      synth ? 'laid out from seed ' + synth.seed : null,
      a.terrain ? a.terrain + ' terrain' : null,
      a.lanes ? 'own lanes' : null,
      a.deco ? 'own roadside' : null,
      a.hand === 'right' ? 'right-hand traffic' : null,
    ].filter(Boolean);
    this.now.innerHTML =
      wpEsc(a.guided ? a.spec : 'Rural') +
      '<small>' + wpEsc(a.guided ? a.label + (extras.length ? ' · ' + extras.join(', ') : '') : 'The engine plans the road from the seed') + '</small>';

    const kind = this.kindSel.value;
    const isTest = kind === 'test';
    const isCustom = isTest && this.testSel.value === WP_CUSTOM;
    this.testRow.classList.toggle('hidden', !isTest);
    this.specRow.classList.toggle('hidden', !isCustom && kind !== 'journey');
    this.legsBox.classList.toggle('hidden', kind !== 'journey');
    if (kind === 'journey' && !this.specIn.value.trim()) this.specIn.value = wpLegsText(this.legs);
    this.specIn.placeholder = kind === 'journey' ? 'country@3km>suburban@2km>urban@1km>highway' : 'test:seg:40x0,3x-1.13;lanes:20x1+1;hand:right';
    this.handRow.classList.toggle('hidden', !this._handShown());

    const spec = this._formSpec();
    const res = spec ? this.wr.check(spec) : null;
    this.err.textContent = res && !res.ok ? res.code + ': ' + res.message : '';
    this.loadBtn.disabled = this.busy || !res || !res.ok;
    this.ruralBtn.disabled = this.busy || (!a.guided && this.wr.get().kind === 'rural');

    const stored = this.wr.spec() || 'rural';
    const notes = [];
    if (bootErr) notes.push('The address bar asked for <b>' + wpEsc(bootErr.spec) + '</b>, which was refused (' + wpEsc(bootErr.code) + ').');
    if (stored !== a.spec) notes.push('Stored for the next load: <b>' + wpEsc(stored) + '</b>.');
    const synthKind = kind === 'highway' || kind === 'suburban' || kind === 'urban' ? kind : synth ? synth.kind : null;
    if (synthKind === 'highway') notes.push('The highway is endless and lays its road out from the seed: the same seed always gives the same highway, another seed (scene menu) another one.');
    if (synthKind === 'suburban') notes.push('The suburb is endless and lays its road, houses and cul-de-sacs out from the seed: the same seed always gives the same streets, another seed (scene menu) another one.');
    if (synthKind === 'urban') notes.push('The city is endless and lays its blocks, street wall and cross streets out from the seed: the same seed always gives the same streets, another seed (scene menu) another one. Set the time of day to night to see the windows lit.');
    if (kind === 'journey' || (synth && synth.kind === 'journey')) {
      notes.push('A journey is one road through several scenes, laid out from the seed; the last leg is endless. ' +
        'A <b>rural</b> leg is the engine\'s own road: its length counts straight-line progress, so it drives longer. ' +
        'A <b>country</b> leg is a planned road with the rural look.');
    }
    notes.push(
      'A world is read when the page loads: <b>Load world</b> stores it and reloads. ' +
        'Seed, season, weather and road complexity stay in the scene menu, which also switches between ' +
        'Rural, Highway, Suburban and Urban. For a highway, suburban or urban world road complexity changes only the hills ' +
        '(flat to steep); the road stays the same. Each world keeps its own saved progress.'
    );
    this.note.innerHTML = notes.join(' ');
  }

  dispose() {
    if (this._observer) this._observer.disconnect();
    if (this._unsub) this._unsub();
    if (this.header) this.header.remove();
    if (this.content) this.content.remove();
  }
}

function wpEl(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/** 'rural@3km>suburban@1500m>urban' as rows { kind, km }, or null. */
function wpParseLegs(text) {
  const parts = String(text || '').trim().replace(/^journey:/, '').replace(/;.*$/, '').split('>');
  if (parts.length < 2) return null;
  const legs = [];
  for (let i = 0; i < parts.length; i++) {
    const m = /^\s*([a-z]+)\s*(?:@\s*([0-9]*\.?[0-9]+)\s*(km|m))?\s*$/.exec(parts[i]);
    if (!m) return null;
    const last = i === parts.length - 1;
    if (!last && !m[2]) return null;
    legs.push({ kind: m[1], km: last ? null : m[3] === 'm' ? +m[2] / 1000 : +m[2] });
  }
  return legs;
}

/** Rows as a journey's legs text. */
function wpLegsText(legs) {
  return legs.map((l, i) => (i === legs.length - 1 ? l.kind : l.kind + '@' + Math.round(l.km * 1000) / 1000 + 'km')).join('>');
}

/** A new leg's length in km: its kind's shortest leg rounded up to half a km (at least 1), or with bare the shortest itself. */
function wpDefaultKm(kind, minLength, bare) {
  const min = (minLength && minLength[kind]) || 1000;
  return bare ? min / 1000 : Math.max(1, Math.ceil(min / 500) / 2);
}

function wpEsc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
