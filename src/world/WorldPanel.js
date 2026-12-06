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
 * reloads. The seed, season and weather stay in the engine's scene menu: a
 * guided world takes its terrain from the seed but follows its own table, so
 * the road complexity setting has no effect on it.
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
    // A map world's corridor arrives (or fails its check) after the panel is built.
    this._unsubMap = [wr.on('load', () => this._render()), wr.on('loadError', () => this._render())];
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

    // Map worlds this build pins (WP15).
    this.mapRow = wpEl('label', 'pd-wrow');
    this.mapRow.appendChild(wpEl('span', null, 'Map'));
    this.mapSel = wpEl('select');
    for (const m of list.maps) {
      const o = wpEl('option', null, m.map);
      o.value = m.spec;
      o.title = m.label;
      this.mapSel.appendChild(o);
    }
    this.mapRow.appendChild(this.mapSel);
    // Packs an open world may drive (WP20, WP21).
    this.openRow = wpEl('label', 'pd-wrow');
    this.openRow.appendChild(wpEl('span', null, 'Pack'));
    this.openSel = wpEl('select');
    for (const p of list.open || []) {
      const o = wpEl('option', null, p.pack);
      o.value = p.spec;
      o.title = p.label;
      this.openSel.appendChild(o);
    }
    this.openRow.appendChild(this.openSel);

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
    this.content.append(this.kindRow, this.testRow, this.mapRow, this.openRow, this.specRow, this.handRow, this.err);

    const stop = (fn) => (e) => {
      e.stopPropagation();
      fn();
    };
    for (const ctl of [this.kindSel, this.testSel, this.mapSel, this.openSel, this.specIn, this.handSel]) {
      ctl.addEventListener('click', (e) => e.stopPropagation());
    }
    this.kindSel.addEventListener('change', () => this._render());
    this.testSel.addEventListener('change', () => this._render());
    this.mapSel.addEventListener('change', () => this._render());
    this.openSel.addEventListener('change', () => this._render());
    this.specIn.addEventListener('input', () => this._render());
    this.handSel.addEventListener('change', () => this._render());

    const btns = wpEl('div', 'pd-wbtns');
    this.loadBtn = wpEl('button', 'apply', 'Load world');
    this.loadBtn.addEventListener('click', stop(() => this._load()));
    this.ruralBtn = wpEl('button', null, 'Back to rural');
    this.ruralBtn.addEventListener('click', stop(() => this._rural()));
    // An open world resumes where the car was: this starts the next load at the pack's start.
    this.forgetBtn = wpEl('button', null, 'Forget position');
    this.forgetBtn.title = "Start the next load at the pack's start, with the odometer at 0";
    this.forgetBtn.addEventListener('click', stop(() => this._forget()));
    btns.append(this.loadBtn, this.ruralBtn, this.forgetBtn);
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
    if (cfg.kind === 'map') this.mapSel.value = spec;
    if (cfg.kind === 'open') this.openSel.value = spec;
  }

  /** The world the form describes: a spec string, or null with no input yet. */
  _formSpec() {
    const kind = this.kindSel.value;
    const hand = this._handShown() && this.handSel.value === 'right' ? ';hand:right' : '';
    if (kind === 'map') return this.mapSel.value || null;
    if (kind === 'open') return this.openSel.value || null;
    if (kind !== 'test') return kind + hand;
    if (this.testSel.value !== WP_CUSTOM) return this.testSel.value + hand;
    const text = this.specIn.value.trim();
    return text || null;
  }

  /** Whether the form offers a traffic hand: a synthetic world or a built-in test table. */
  _handShown() {
    const kind = this.kindSel.value;
    return kind === 'highway' || kind === 'suburban' || kind === 'urban' || (kind === 'test' && this.testSel.value !== WP_CUSTOM);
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

  _forget() {
    if (this.busy || !this.wr.openForget) return;
    this.wr.openForget();
    this.forgot = true;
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
    const map = this.wr.map ? this.wr.map() : null;
    const open = this.wr.open ? this.wr.open() : null;
    const extras = [
      open && open.state === 'loading' ? 'loading its pack' : null,
      open && open.state === 'failed' ? 'NOT LOADED: ' + open.error.code + (open.error.file ? ' (' + open.error.file + ')' : '') : null,
      map && map.state === 'loading' ? 'loading its corridor' : null,
      map && map.state === 'failed' ? 'NOT LOADED: ' + map.error.code + (map.error.file ? ' (' + map.error.file + ')' : '') : null,
      synth ? 'laid out from seed ' + synth.seed : null,
      a.terrain ? a.terrain + ' terrain' : null,
      a.lanes ? 'own lanes' : null,
      a.deco ? 'own roadside' : null,
      a.hand === 'right' ? 'right-hand traffic' : null,
    ].filter(Boolean);
    this.now.innerHTML =
      wpEsc(a.guided ? a.spec : 'Rural (native road)') +
      '<small>' + wpEsc(a.guided ? a.label + (extras.length ? ' · ' + extras.join(', ') : '') : 'The engine plans the road from the seed') + '</small>';

    const kind = this.kindSel.value;
    const isTest = kind === 'test';
    const isCustom = isTest && this.testSel.value === WP_CUSTOM;
    this.testRow.classList.toggle('hidden', !isTest);
    this.mapRow.classList.toggle('hidden', kind !== 'map');
    this.openRow.classList.toggle('hidden', kind !== 'open');
    this.forgetBtn.classList.toggle('hidden', !open || open.state !== 'ready' || !!this.forgot);
    this.specRow.classList.toggle('hidden', !isCustom);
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
    if (kind === 'map' || map) {
      notes.push('A map world follows a pinned route through OpenStreetMap data (map data © OpenStreetMap contributors, ODbL). ' +
        'It loads only when its files match this build exactly; the seed shapes the ground, not the route. Traffic keeps to the side the map drives on.');
    }
    if (kind === 'open' || open) {
      notes.push('An open world drives every street of an OpenStreetMap pack (map data © OpenStreetMap contributors, ODbL): ' +
        'turn wherever you like. A reload resumes where the car was, odometer included; <b>Forget position</b> starts the next load at the pack\'s start. ' +
        'The autopilot drives the town by itself, choosing its own turns. No traffic yet.');
    }
    if (this.forgot) notes.push('Position forgotten: the next load starts at the pack\'s start.');
    notes.push(
      'A world is read when the page loads: <b>Load world</b> stores it and reloads. ' +
        'Seed, season and weather stay in the scene menu; a guided world takes its terrain from the seed ' +
        'but follows its own road, so road complexity has no effect. Each world keeps its own saved progress.'
    );
    this.note.innerHTML = notes.join(' ');
  }

  dispose() {
    if (this._observer) this._observer.disconnect();
    if (this._unsub) this._unsub();
    if (this._unsubMap) this._unsubMap.forEach((fn) => fn());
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

function wpEsc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
