/*! Climate Rooms Card | MIT License | https://github.com/Cataclysm/climate-rooms-card */
// A card for Home Assistant dashboards: one row per room with temperature, humidity and what its heating does.
// The curves are drawn by custom:spark-graph-card (https://github.com/Cataclysm/spark-graph-card) when it is installed.
// One file, no build step.
(() => {
  const VERSION = '1.1.0';
  const TAG = 'climate-rooms-card', GRAPH = 'spark-graph-card';
  const REPO = 'https://github.com/Cataclysm/climate-rooms-card';

  // ---- texts: English and German built in, every other language uses English ---------------------------------
  const TEXT = {
    en: {
      title: 'Room climate', room: 'Room', temperature: 'Temperature', humidity: 'Humidity', temp: 'Temp.', hum: 'Hum.', now: 'Now',
      heating: 'Heating', heatingTo: 'Heating to {t}', cooling: 'Cooling', coolingTo: 'Cooling to {t}', target: 'Target {t}',
      reached: 'Target {t} reached', idle: 'Not heating', off: 'Heating off', offline: 'Heating offline', none: 'No heating',
      heat1: '1 room heating', heatN: '{n} rooms heating', heat0: 'No heating active', cool1: '1 room cooling', coolN: '{n} rooms cooling',
      noRooms: 'No rooms found. Set a temperature sensor in the area settings, or list the rooms under "rooms".',
      missing: 'Entity not available: {id}', noArea: 'Area not found: {id}',
      cfgRooms: '"rooms" must be a list', cfgRoom: 'room {i} needs "area", "temperature" or "climate"',
      cfgHeating: 'room {i}: "heating" must be an entity id or a list of them', cfgNum: '"{k}" must be a number from {a} to {b}',
    },
    de: {
      title: 'Raumklima', room: 'Raum', temperature: 'Temperatur', humidity: 'Feuchte', temp: 'Temp.', hum: 'Feuchte', now: 'Jetzt',
      heating: 'heizt', heatingTo: 'heizt auf {t}', cooling: 'kühlt', coolingTo: 'kühlt auf {t}', target: 'Soll {t}',
      reached: 'Soll {t} erreicht', idle: 'heizt nicht', off: 'Heizung aus', offline: 'Heizung offline', none: 'ohne Heizung',
      heat1: '1 Raum heizt', heatN: '{n} Räume heizen', heat0: 'keine Heizung aktiv', cool1: '1 Raum kühlt', coolN: '{n} Räume kühlen',
      noRooms: 'Keine Räume gefunden. In den Bereichseinstellungen einen Temperatursensor wählen oder die Räume unter „rooms“ angeben.',
      missing: 'Entität nicht verfügbar: {id}', noArea: 'Bereich nicht gefunden: {id}',
      cfgRooms: '„rooms“ muss eine Liste sein', cfgRoom: 'Raum {i} braucht „area“, „temperature“ oder „climate“',
      cfgHeating: 'Raum {i}: „heating“ muss eine Entitäts-ID oder eine Liste davon sein', cfgNum: '„{k}“ muss eine Zahl von {a} bis {b} sein',
    },
  };
  const baseLang = l => String(l || 'en').toLowerCase().split(/[-_]/)[0];
  const tr = (lang, key, vars = {}) => (TEXT[baseLang(lang)] || TEXT.en)[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  // config errors appear before hass is known: use the page's language
  const uiLang = () => (typeof document !== 'undefined' && document.querySelector('home-assistant')?.hass?.locale?.language)
    || (typeof navigator !== 'undefined' && navigator.language) || 'en';
  const langOf = h => h?.locale?.language || h?.language || 'en';
  const fail = (key, vars) => { throw new Error(`${TAG}: ${tr(uiLang(), key, vars)}`); };

  // ---- helpers -----------------------------------------------------------------------------------------------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const str = v => (typeof v === 'string' && v.trim()) || null;
  const toNum = v => { const n = v === null || v === '' ? NaN : Number(v); return isFinite(n) ? n : null; };
  const gone = s => !s || s.state === 'unavailable' || s.state === 'unknown';

  // numbers follow the number format of the Home Assistant profile. Formatters are kept: building one is slow
  const NF = new Map();
  function fmtNum(h, x, dec) {
    const lang = langOf(h), nf = h?.locale?.number_format || 'language', key = `${lang}|${nf}|${dec}`;
    let F = NF.get(key);
    if (!F) {
      const loc = {comma_decimal: ['en-US', 'en'], decimal_comma: ['de', 'es', 'it'], space_comma: ['fr', 'sv', 'cs'], quote_decimal: ['de-CH'], system: undefined}[nf];
      const o = {minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: nf !== 'none'};
      try { F = new Intl.NumberFormat(nf === 'none' ? 'en-US' : nf === 'system' ? undefined : loc || lang, o); } catch (e) { F = new Intl.NumberFormat('en', o); }
      NF.set(key, F);
    }
    return F.format(x);
  }

  // bring the DOM below `a` in line with `b`, touching only what differs. What is inside [data-g] belongs to the graphs
  function morph(a, b) {
    const A = [...a.childNodes], B = [...b.childNodes];
    B.forEach((n, i) => {
      const o = A[i];
      if (!o) { a.appendChild(n); return; }
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { a.replaceChild(n, o); return; }
      if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
      const graph = o.hasAttribute('data-g') && n.hasAttribute('data-g');
      for (const {name} of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const {name, value} of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      if (!graph) morph(o, n);
    });
    for (const o of A.slice(B.length)) o.remove();
  }

  // ---- what a room's heating does ------------------------------------------------------------------------------
  // Climate entities report target and current temperature in the unit Home Assistant is set to. Many radiator thermostats
  // have no `hvac_action`; for those, further than this from the target means the heating (or cooling) is on
  const GAP = .2;
  const HEAT = 'heat', COOL = 'cool';
  const lowOf = a => toNum(a.target_temp_low ?? a.temperature), highOf = a => toNum(a.target_temp_high ?? a.temperature);
  // 'heat', 'cool' or null for one source: a climate entity, or anything that is on while the room heats
  function activity(s) {
    if (gone(s) || s.state === 'off') return null;
    if (!s.entity_id.startsWith('climate.')) return s.state === 'on' || s.state === 'heating' || s.state === 'open' || toNum(s.state) > 0 ? HEAT : null;
    const a = s.attributes;
    if (a.hvac_action) return ['heating', 'preheating', 'defrosting'].includes(a.hvac_action) ? HEAT : a.hvac_action === 'cooling' ? COOL : null;
    const cur = toNum(a.current_temperature), low = lowOf(a), high = highOf(a);
    if (cur === null) return null;
    if (['heat', 'auto', 'heat_cool'].includes(s.state) && low !== null && cur < low - GAP) return HEAT;
    // "auto" is not taken for cooling: a radiator thermostat on its schedule is above its target quite often
    if (['cool', 'heat_cool'].includes(s.state) && high !== null && cur > high + GAP) return COOL;
    return null;
  }
  // the target counts as reached only when a source knows its temperature and none is beyond its target
  function reached(sources) {
    const known = sources.filter(s => !gone(s) && s.entity_id.startsWith('climate.') && toNum(s.attributes.current_temperature) !== null);
    return known.length > 0 && known.every(s => { const c = toNum(s.attributes.current_temperature), a = s.attributes, low = lowOf(a), high = highOf(a);
      return !(s.state !== COOL && low !== null && c < low - GAP) && !(s.state === COOL && high !== null && c > high + GAP); });
  }

  const LINE = 'color-mix(in srgb, var(--primary-text-color, #fff) 15%, transparent)';
  const CSS = `
:host { display:block; container-type:inline-size; }
ha-card { display:block; padding:14px 16px; line-height:normal; -webkit-backdrop-filter:var(--ha-card-backdrop-filter, none); backdrop-filter:var(--ha-card-backdrop-filter, none); }
.hdr { display:flex; align-items:center; gap:10px; margin-bottom:10px; min-height:32px; }
.hdr ha-icon { flex:none; --mdc-icon-size:22px; color:var(--secondary-text-color); }
.hdr .t { flex:1 0 auto; max-width:75%; font-size:18px; color:var(--primary-text-color); }
.hdr .m { flex:0 1 auto; min-width:0; font-size:12px; color:var(--secondary-text-color); text-align:right; }
ha-card.in-box { padding-top:10px; }   /* the header is the box's */
.warn { font-size:12px; color:var(--warning-color, #ffb74d); margin:-4px 0 8px; }
.none { font-size:13px; color:var(--secondary-text-color); }
/* one grid for the labels and all rows: the name column is as wide as the longest name, the curves share the rest */
.g3 { display:grid; grid-template-columns:fit-content(60%) minmax(0, 1fr) minmax(48px, auto); gap:8px 10px; }
.g2 { display:grid; grid-template-columns:minmax(0, 1fr) minmax(48px, auto); gap:8px 10px; }
.g4 { display:grid; gap:8px 10px; grid-template-columns:fit-content(50%) minmax(0, 1fr) minmax(0, 1fr) minmax(48px, auto); }
.cl, .rw { display:grid; row-gap:0; grid-column:1 / -1; grid-template-columns:subgrid; align-items:center; }
.cl { font-size:11px; font-weight:700; letter-spacing:.1em; line-height:13px; text-transform:uppercase; color:color-mix(in srgb, var(--primary-text-color) 78%, transparent); padding-bottom:2px; margin-bottom:2px; border-bottom:1px solid ${LINE}; }
.cl .sh { display:none; }
.cl > span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.cl > :first-child { padding-left:28px; }   /* over the names, not the icons */
.cl > :last-child { text-align:right; }
.rw { min-height:calc(var(--rows-graph) + 4px); }
.nm { display:grid; grid-template-columns:20px minmax(0, 1fr); align-items:center; column-gap:8px; min-width:0; }
.nm ha-icon { display:flex; --mdc-icon-size:18px; color:var(--secondary-text-color); }
.nm > div { min-width:0; }
.n { font-size:14px; line-height:1.2; color:var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.s { font-size:11px; color:var(--secondary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.heat .s, .heat .nm ha-icon, .i-heat { color:var(--climate-rooms-heat-color, var(--state-climate-heat-color, #ff8100)) !important; }
.cool .s, .cool .nm ha-icon, .i-cool { color:var(--climate-rooms-cool-color, var(--state-climate-cool-color, #2b9af9)) !important; }
.nw { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; line-height:1.15; }
.nw .v { font-size:16px; color:var(--primary-text-color); }
.nw .u { font-size:11px; color:var(--secondary-text-color); }
.gr { min-width:0; height:var(--rows-graph); overflow:hidden; } .gr > * { display:block; }
[data-r] { cursor:pointer; } [data-r]:focus-visible { outline:2px solid var(--primary-color, #03a9f4); outline-offset:2px; border-radius:4px; }
@media (hover:hover) { .rw:has([data-r]:hover) .n { text-decoration:underline; text-decoration-color:color-mix(in srgb, currentColor 35%, transparent); text-underline-offset:3px; } }
@container (max-width: 479px) { .cl .lg { display:none; } .cl .sh { display:inline; } }   /* no room for the long labels */
@container (max-width: 359px) {        /* narrow: only the temperature curve */
  .g4 { grid-template-columns:fit-content(60%) minmax(0, 1fr) minmax(48px, auto); }
  .g4 .hu { display:none; }
}
`;

  // ==== visual editor: the kit ================================================================================
  // The same text in all cards of https://github.com/Cataclysm; change it in one, copy it to all.
  // It draws an option editor from a list of parts, with Home Assistant's own elements (ha-form and its selectors, ha-expansion-panel,
  // the card editors). A part is a field, {grid: fields}, {panel, icon, parts}, {list, …}, {object, parts}, {cards}, {badges} or {visibility}.
  const EditorKit = (() => {
    const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const blank = v => v == null || v === '' || (Array.isArray(v) ? !v.length : isMap(v) && !Object.values(v).some(x => x !== undefined));
    const node = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
    const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

    // ---- fields: an option, the form fields that edit it (`form`), and the way from one to the other (`read`, `write`)
    const field = (key, selector, o = {}) => ({key, keep: o.keep, form: () => [{name: key, selector, ...o}], read: v => ({[key]: v}), write: f => f[key]});
    const F = {
      field,
      text: (key, o) => field(key, {text: {}}, o),
      texts: (key, o) => F.list(field(key, {text: {multiple: true}}, o)),
      icon: (key = 'icon', o) => field(key, {icon: {}}, o),
      bool: (key, on = false, o) => field(key, {boolean: {}}, {default: on, ...o}),
      number: (key, min, max, o = {}) => field(key, {number: {min, max, mode: 'box', step: o.step ?? 1, ...(o.unit ? {unit_of_measurement: o.unit} : {})}}, o),
      entity: (key, filter, o = {}) => field(key, {entity: {...(filter ? {filter} : {}), ...(o.multiple ? {multiple: true, reorder: true} : {})}}, o),
      entities: (key, filter, o) => F.list(F.entity(key, filter, {multiple: true, ...o})),
      color: (key = 'color', o = {}) => field(key, {ui_color: {...(o.extra ? {extra_options: o.extra} : {})}}, o),
      select: (key, options, o = {}) => field(key, {select: {mode: 'dropdown', options, ...(o.multiple ? {multiple: true} : {}), ...(o.custom ? {custom_value: true} : {})}}, o),
      // states of the entity in the same form
      states: (key, o) => F.list(field(key, {state: {multiple: true}}, {context: {filter_entity: 'entity', filter_attribute: 'attribute'}, ...o})),
      // one switch for one value of an option
      only: (key, value, label = key) => ({key, form: () => [{name: key, label, selector: {boolean: {}}}], read: v => ({[key]: v === value}), write: x => (x[key] ? value : undefined)}),
      action: (key = 'tap_action', o = {}) => field(key, {ui_action: o.preset ? {default_action: o.preset} : {}}, o),
      // an entity that goes under one of several keys, by its domain: {entity: 'sensor', calendar: 'calendar'}
      source: (label, keys, o = {}) => ({key: null, form: () => [{name: 'source', label, selector: {entity: {filter: Object.values(keys).map(domain => ({domain}))}}, ...o}], read: (_, all) => ({source: Object.keys(keys).map(k => all[k]).find(Boolean)}),
        apply: (x, all) => { const k = Object.keys(keys).find(k => x.source?.startsWith(`${keys[k]}.`)); return {...(k ? {[k]: x.source} : {}), ...without(all, ...Object.keys(keys))}; }}),
      // the header options most cards share: `title: false` hides title and icon
      head: (c, ...more) => ({panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()]), ...more]}),
      // the question before an action runs; Home Assistant's action selector has no field for it
      confirm: (key = 'tap_action') => { const id = `${key}?`; return {key, form: v => (isMap(v) && v.action && v.action !== 'none' ? [{name: id, label: 'confirm', helper: 'h_confirm', selector: {text: {}}}] : []),
        read: v => ({[id]: isMap(v?.confirmation) ? v.confirmation.text : undefined}), write: (x, old) => (x[id] ? {...old, confirmation: {...(isMap(old.confirmation) ? old.confirmation : {}), text: x[id]}} : without(old, 'confirmation'))}; },
      // an option that takes one value or a list
      list: f => ({...f, read: v => f.read(v == null ? undefined : [].concat(v)), write: (x, old) => { const v = f.write(x, old); return Array.isArray(v) && v.length === 1 && typeof old === 'string' ? v[0] : v; }}),
      // two numbers, [low, high]; the second one follows while only one is given
      pair: (key, labels, o = {}) => { const [a, b] = [0, 1].map(i => `${key}${i}`); return {key, form: () => [{grid: [a, b].map((name, i) => ({name, label: labels[i], selector: {number: {mode: 'box', step: 'any', ...o}}}))}],
        read: v => ({[a]: v?.[0], [b]: v?.[1]}), write: x => (x[a] == null && x[b] == null ? undefined : [x[a] ?? x[b], x[b] ?? x[a]])}; },
      // an option that `false` (or another value) turns off: a switch in front of it
      off: (f, label, none = false) => { const on = `${f.key}?`; return {...f,
        form: v => [{name: on, label, selector: {boolean: {}}}, ...(v === none ? [] : f.form(v))], read: v => ({...f.read(v === none ? undefined : v), [on]: v !== none}), write: (x, old) => (x[on] ? f.write(x, old) : {exact: none})}; },
      // true or false, where true is "as if not set"
      flag: (key, label) => ({key, form: () => [{name: key, label: label || key, selector: {boolean: {}}}], read: v => ({[key]: v !== false}), write: x => (x[key] ? undefined : false)}),
      // a number or an entity: two fields, the one filled last counts
      either: (key, number, filter) => { const id = `${key}@`; return {key,
        form: () => [{grid: [{name: key, selector: {number: {min: 0, mode: 'box', step: 'any', ...number}}}, {name: id, label: `${key}_entity`, selector: {entity: filter ? {filter} : {}}}]}],
        read: v => (typeof v === 'string' && isNaN(v) ? {[id]: v} : {[key]: v == null ? undefined : +v}), write: (x, old) => (x[id] && (x[key] == null || typeof old !== 'string') ? x[id] : x[key])}; },
      // entity ids and patterns (`sensor.*_battery`, `/…/`): a picker and a list of texts
      patterns: (key, filter, helper = 'h_patterns') => { const more = `${key}*`, id = /^[a-z_]+\.[a-z0-9_]+$/; return {key,
        form: () => [{name: key, selector: {entity: {multiple: true, ...(filter ? {filter} : {})}}}, {name: more, label: `${key}_patterns`, helper, selector: {text: {multiple: true}}}],
        read: v => { const L = [].concat(v ?? []).map(String); return {[key]: L.filter(x => id.test(x)), [more]: L.filter(x => !id.test(x))}; }, write: x => [...(x[key] || []), ...(x[more] || []).filter(Boolean)]}; },
      // what no other field covers, as YAML
      rest: (label, ...known) => ({key: null, form: () => [{name: '*', label, selector: {object: {}}}], read: (_, all) => ({'*': without(all, ...known)}),
        apply: (x, all) => ({...Object.fromEntries(Object.entries(all).filter(([k]) => known.includes(k))), ...(isMap(x['*']) ? x['*'] : {})})}),
    };
    const flat = fields => fields.flatMap(f => f.grid || [f]);

    // ---- views: each has an element, update(part, value, set), and passes on Home Assistant's state
    const VIEWS = {
      fields(ed) {
        let fields, value, data, set;
        const el = node('ha-form', {computeLabel: s => s.label ?? '', computeHelper: s => s.helper});
        const labelled = s => (s.grid ? {type: 'grid', name: '', schema: s.grid.map(labelled)} : {...s, label: ed.t(s.label || s.name), helper: s.helper ? ed.t(s.helper) : ed.has(`h_${s.label || s.name}`) ? ed.t(`h_${s.label || s.name}`) : undefined});
        const names = f => f.form(value[f.key]).flatMap(s => s.grid || [s]).map(s => s.name);
        el.addEventListener('value-changed', ev => {
          ev.stopPropagation();
          const now = ev.detail.value; let out = {...value};
          for (const f of flat(fields)) {
            if (names(f).every(n => same(now[n], data[n]))) continue;
            if (f.apply) { out = f.apply(now, out); continue; }
            const v = f.write(now, value[f.key]), s = f.form(value[f.key])[0];
            // a switch or choice back at its default needs no line in the configuration
            if (isMap(v) && 'exact' in v) out[f.key] = v.exact;
            else if ((blank(v) && !f.keep) || (typeof v !== 'number' && v === s.default)) delete out[f.key]; else out[f.key] = v;
          }
          set(out);
        });
        return {el, hass: h => { el.hass = h; }, update(part, v, s) {
          fields = part.fields; value = v; set = s;
          data = Object.assign({}, ...flat(fields).map(f => f.read(v[f.key], v)));
          el.schema = fields.flatMap(f => (f.grid ? [{type: 'grid', name: '', schema: f.grid.flatMap(g => g.form(v[g.key])).map(labelled)}] : f.form(v[f.key]).map(labelled)));
          el.data = data; el.hass = ed.hass;
        }};
      },
      // a panel to unfold; what is in it is made when it opens
      panel(ed) {
        const box = node('div', {className: 'in'}), icon = node('ha-icon', {slot: 'leading-icon'}), el = node('ha-expansion-panel', {outlined: true}, icon, box);
        let inner, args;
        const fill = () => { inner ||= group(ed, box); inner.update(...args); };
        el.addEventListener('expanded-will-change', ev => { if (ev.target === el && ev.detail.expanded) fill(); });
        return {el, icon, hass: h => inner?.hass(h), update(part, value, set) {
          el.header = part.title ?? ed.t(part.panel); el.secondary = part.secondary || ''; icon.icon = part.icon; icon.hidden = !part.icon;
          args = [part.parts, value, set];
          if (part.open && !inner) { el.expanded = true; fill(); } else if (inner) fill();
        }};
      },
      // an option that holds options of its own
      object(ed) { const el = node('div', {className: 'in'}), inner = group(ed, el);
        return {el, hass: inner.hass, update(part, value, set) { inner.update(part.parts, isMap(value[part.object]) ? value[part.object] : {}, v => set(blank(v) ? without(value, part.object) : {...value, [part.object]: v})); }}; },
      // a list of entries, each a panel; also for maps ({id: options}), where `id` names the field with the key.
      // A new entry that is not complete yet (`need`) stays here and out of the configuration; `found`: incomplete ones that were in it already stay
      list(ed) {
        const label = node('div', {className: 'label'}), help = node('div', {className: 'help'}), rows = node('div', {className: 'rows'}), adder = node('div');
        const sort = node('ha-sortable', {handleSelector: '.handle', draggableSelector: '.row'}, rows), el = node('div', {className: 'list'}, label, help, sort, adder);
        let part, value, set, items = null, sent, panels = [], open = -1, add, found = new WeakSet();
        const wide = x => (isMap(x) ? x : {[part.main]: x}), narrow = x => (part.main && !part.id && isMap(x) && Object.keys(x).length === 1 && x[part.main] !== undefined ? x[part.main] : x);
        const load = v => (v == null ? (part.preset?.() ?? []) : part.id ? Object.entries(v).map(([k, o]) => ({[part.id]: k, ...(part.scalar ? {[part.scalar]: o} : o)})) : [].concat(v)).map(wide);
        const save = () => { const done = items.filter(x => !part.need || part.need(x) || found.has(x));
          return !part.id ? done.map(narrow) : Object.fromEntries(done.filter(x => !blank(x[part.id])).map(x => [x[part.id], part.scalar ? x[part.scalar] : without(x, part.id)])); };
        const commit = () => { const all = save(), old = value[part.list], single = !part.id && all.length === 1 && old != null && !Array.isArray(old), v = blank(all) && !part.keep ? undefined : single ? all[0] : all; sent = JSON.stringify(v); draw();
          if (!same(v, value[part.list])) set(v === undefined ? without(value, part.list) : {...value, [part.list]: v}); };
        const insert = x => { items = [...items, x]; open = items.length - 1; panels.forEach(p => { p.el.expanded = false; }); commit(); };
        sort.addEventListener('item-moved', ev => { ev.stopPropagation(); const {oldIndex, newIndex} = ev.detail, L = [...items]; L.splice(newIndex, 0, ...L.splice(oldIndex, 1)); items = L; reset(); commit(); });
        const reset = () => { panels = []; rows.replaceChildren(); open = -1; };
        function draw() {
          while (panels.length > items.length) panels.pop().row.remove();
          items.forEach((x, i) => {
            let p = panels[i];
            if (!p) {
              p = VIEWS.panel(ed);
              const drop = node('ha-icon-button', {slot: 'icons', label: ed.t('remove')}, node('ha-icon', {icon: 'mdi:delete'}));
              drop.addEventListener('click', ev => { ev.stopPropagation(); items = items.filter((_, k) => k !== i); reset(); commit(); });
              p.el.prepend(node('ha-icon', {slot: 'leading-icon', className: 'handle', icon: 'mdi:drag', title: ed.t('move')})); p.el.append(drop);
              p.row = node('div', {className: 'row'}, p.el);
              panels.push(p); rows.append(p.row);
            }
            p.update({title: part.title(x, ed.hass) || ed.t('new_entry'), secondary: part.secondary?.(x, ed.hass), icon: part.icon?.(x, ed.hass), parts: part.parts, open: i === open}, x, v => { if (found.has(x) && !part.need(v)) found.add(v); items = items.map((y, k) => (k === i ? v : y)); commit(); });
          });
          sort.disabled = items.length < 2 || !!part.id;
          rows.classList.toggle('fixed', sort.disabled);
        }
        return {el, hass: h => { for (const p of panels) p.hass(h); add?.hass(h); }, update(p, v, s) {
          part = p; value = v; set = s;
          label.textContent = ed.t(p.label || p.list); help.textContent = p.help ? ed.t(p.help) : ''; help.hidden = !p.help;
          const now = JSON.stringify(v[p.list]);
          if (!items || now !== sent || (now === undefined && p.preset && !items.length)) { const L = load(v[p.list]); if (items?.length !== L.length) reset(); items = L; sent = now; for (const x of L) if (part.need && !part.need(x)) found.add(x); }
          draw();
          if (p.types) { add ||= VIEWS.fields(ed); if (!add.el.isConnected) adder.replaceChildren(add.el); const pick = () => add.update({fields: [F.select('add', part.types, {label: part.add || 'add'})]}, {}, x => { if (x.add) { insert(part.make(x.add)); pick(); } }); pick(); }
          else if (!adder.firstChild) { const b = node('ha-button', {appearance: 'filled', size: 's'}, node('ha-icon', {slot: 'start', icon: 'mdi:plus'}), ed.t(p.add || 'add')); b.addEventListener('click', () => insert(part.make?.() ?? {})); adder.append(b); }
        }};
      },
      // cards in this card: Home Assistant's editor of the vertical stack. `single`: one card, which becomes a row when a second is added
      cards(ed) {
        const label = node('div', {className: 'label'}), el = node('div', {className: 'list'}, label);
        let part, value, set, stack;
        const cards = () => { const c = value[part.cards]; return part.single ? (c ? [c] : []) : c || []; };
        const feed = () => { if (!stack) return; stack.hass = ed.hass; stack.lovelace = ed.lovelace; if (!same(cards(), stack._shown)) { stack._shown = cards(); if (stack._selectedCard >= cards().length) stack._selectedCard = 0; stack.setConfig({type: 'vertical-stack', cards: cards()}); } };
        haEditor('vertical-stack', {cards: []}).then(e => { if (!e) return;
          stack = e; stack._schema = [];                           // without the stack's own title
          stack.addEventListener('config-changed', ev => { ev.stopPropagation(); const L = ev.detail.config.cards || [];
            if (same(L, cards())) return;
            stack._shown = part.single && L.length > 1 ? null : L;
            const v = !part.single ? L : L.length > 1 ? {type: 'horizontal-stack', cards: L} : L[0];
            set(v === undefined ? without(value, part.cards) : {...value, [part.cards]: v}); });
          el.append(stack); feed(); });
        return {el, hass: () => feed(), update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.cards); feed(); }};
      },
      // the badges of Home Assistant's heading card
      badges(ed) {
        const label = node('div', {className: 'label'}), list = node('hui-heading-badges-editor'), el = node('div', {className: 'list'}, label, list);
        let part, value, set;
        const put = L => set(L.length ? {...value, [part.badges]: L} : without(value, part.badges));
        list.addEventListener('heading-badges-changed', ev => { ev.stopPropagation(); put(ev.detail.badges); });
        list.addEventListener('edit-heading-badge', ev => { ev.stopPropagation(); const i = ev.detail.index;
          el.dispatchEvent(new CustomEvent('edit-sub-element', {bubbles: true, composed: true, detail: {type: 'heading-badge', config: value[part.badges][i], saveConfig: c => put(value[part.badges].map((b, k) => (k === i ? c : b)))}})); });
        return {el, hass: h => { list.hass = h; }, update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.badges); list.hass = ed.hass; if (!same(list.badges, v[p.badges] || [])) list.badges = v[p.badges] || []; }};
      },
      // conditions, as on any card
      visibility(ed) {
        const v = node('hui-card-visibility-editor'), el = node('div', {}, v);
        let set;
        v.addEventListener('value-changed', ev => { ev.stopPropagation(); set(ev.detail.value); });
        return {el, hass: h => { v.hass = h; }, update(p, x, s) { set = s; v.hass = ed.hass; v.config = x; }};
      },
    };
    const kindOf = p => ['panel', 'object', 'list', 'cards', 'badges', 'visibility'].find(k => p[k] !== undefined) || 'fields';
    // several parts below each other; fields that follow each other share a form
    function group(ed, box) {
      let views = [];
      return {hass: h => { for (const v of views) v.hass(h); }, update(parts, value, set) {
        const runs = [];
        for (const p of (typeof parts === 'function' ? parts(value) : parts).filter(Boolean)) {
          const kind = kindOf(p), last = runs[runs.length - 1];
          if (kind !== 'fields') runs.push({kind, id: `${kind}:${p[kind]}`, part: p}); else if (last?.kind === 'fields') last.part.fields.push(p); else runs.push({kind, id: 'fields', part: {fields: [p]}});
        }
        views = runs.map((r, i) => (views[i]?.id === r.id ? views[i] : Object.assign(VIEWS[r.kind](ed), {id: r.id})));
        runs.forEach((r, i) => { if (r.kind !== 'fields' && r.kind !== 'panel') views[i].el.dataset.option = r.kind === 'visibility' ? r.kind : r.part[r.kind]; });
        views.forEach((v, i) => { if (box.children[i] !== v.el) box.insertBefore(v.el, box.children[i] || null); });
        while (box.children.length > views.length) box.lastElementChild.remove();
        views.forEach((v, i) => v.update(runs[i].part, value, set));
      }};
    }

    // Home Assistant loads its editors when they are needed: ask a card of its own for its editor
    async function haEditor(type, config) {
      try { const h = await window.loadCardHelpers(); h.createCardElement({type, ...config}); await customElements.whenDefined(`hui-${type}-card`);
        return await customElements.get(`hui-${type}-card`).getConfigElement(); } catch (e) { return null; }
    }
    let ready, loaded = false;
    const load = () => (ready ||= haEditor('heading', {heading: ''}).then(() => { loaded = true; }));

    const TEXT = {
      en: {add: 'Add', remove: 'Remove', move: 'Move', new_entry: 'New entry', name: 'Name', title: 'Title', icon: 'Icon', color: 'Colour', entity: 'Entity', entities: 'Entities', tap_action: 'Tap action', confirm: 'Ask first', h_confirm: 'The question shown before the action runs.', show_title: 'Show title', header: 'Header',
        h_patterns: '* stands for any text, /…/ is a regular expression.', h_wildcards: '* stands for any text.'},
      de: {add: 'Hinzufügen', remove: 'Entfernen', move: 'Verschieben', new_entry: 'Neuer Eintrag', name: 'Name', title: 'Titel', icon: 'Symbol', color: 'Farbe', entity: 'Entität', entities: 'Entitäten', tap_action: 'Aktion beim Tippen', confirm: 'Nachfrage', h_confirm: 'Diese Frage erscheint, bevor die Aktion ausgeführt wird.', show_title: 'Titel anzeigen', header: 'Kopf',
        h_patterns: '* steht für beliebigen Text, /…/ ist ein regulärer Ausdruck.', h_wildcards: '* steht für beliebigen Text.'},
    };
    const CSS = `:host, .in, .list { display:flex; flex-direction:column; } :host, .in { gap:24px; } .in { padding:12px 0; } .list { gap:8px; }
.label { font-size:14px; font-weight:500; color:var(--primary-text-color); } .help { font-size:12px; color:var(--secondary-text-color); } [hidden] { display:none !important; }
.rows { display:flex; flex-direction:column; gap:8px; } .handle { cursor:grab; color:var(--secondary-text-color); } .fixed .handle { display:none; } ha-icon[slot=leading-icon] { margin-inline-end:8px; color:var(--secondary-text-color); }
ha-expansion-panel { --expansion-panel-summary-padding:0 8px; --expansion-panel-content-padding:0 12px; } ha-icon-button { color:var(--secondary-text-color); } ha-icon-button ha-icon { display:flex; }`;

    // defines the editor element of a card. parts(config, t, hass) lists what it shows; texts: {en: {…}, de: {…}}
    function define(tag, parts, texts) {
      class CardEditor extends HTMLElement {
        static texts = {en: {...TEXT.en, ...texts.en}, de: {...TEXT.de, ...texts.de}};
        constructor() { super(); this.attachShadow({mode: 'open'}).append(node('style', {textContent: CSS})); this._box = this.shadowRoot; }
        has(k) { return k in texts.en || k in TEXT.en; }
        t(k) { const l = String(this._hass?.locale?.language || this._hass?.language || 'en').toLowerCase().split(/[-_]/)[0]; return texts[l]?.[k] ?? TEXT[l]?.[k] ?? texts.en[k] ?? TEXT.en[k] ?? k; }
        setConfig(c) { this._config = c; this._draw(); }
        set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); else this._group?.hass(h); }
        get hass() { return this._hass; }
        set lovelace(l) { this._lovelace = l; this._group?.hass(this._hass); }
        get lovelace() { return this._lovelace; }
        _draw() {
          if (!loaded) { load().then(() => this._draw()); return; }
          if (!this._config || !this._hass) return;
          if (!this._group) { const box = node('div', {className: 'in'}); box.style.padding = 0; this._box.append(box); this._group = group(this, box); }
          this._group.update(parts(this._config, k => this.t(k), this._hass), this._config, c => {
            this._config = c;
            this.dispatchEvent(new CustomEvent('config-changed', {bubbles: true, composed: true, detail: {config: c}}));
            this._draw();
          });
        }
      }
      if (!customElements.get(tag)) customElements.define(tag, CardEditor);
      return () => document.createElement(tag);
    }
    // a colour as Home Assistant's colour picker writes it ("deep-purple") or any CSS colour
    const NAMED = /^(primary|accent|red|pink|(deep-)?purple|indigo|(light-)?blue|cyan|teal|(light-)?green|lime|yellow|amber|(deep-)?orange|brown|(light-|dark-|blue-)?grey|black|white)$/;
    const color = c => (NAMED.test(c) ? `var(--${c}-color, ${c})` : c);
    return {F, define, color};
  })();
  const editor = (() => {
    const {F, define} = EditorKit, sensor = device_class => ({domain: 'sensor', device_class});
    const parts = (c, t, h) => [{list: 'rooms', main: 'area', add: 'add_room', make: () => ({}), need: x => x.area || x.temperature || x.climate, icon: x => x.icon || h.areas?.[x.area]?.icon || 'mdi:home-thermometer-outline',
        // without a list the card shows all rooms it finds: start from these
        preset: () => ClimateRoomsCard.prototype._find.call({_hass: h, _cfg: {rooms: null}}).map(r => ({area: r.area})),
        title: x => x.name || h.areas?.[x.area]?.name || h.states[x.climate || x.temperature]?.attributes?.friendly_name || x.area || x.climate || x.temperature,
        parts: [F.field('area', {area: {}}, {helper: 'h_area'}), {grid: [F.text('name'), F.icon()]}, F.entity('temperature', sensor('temperature')), F.entity('humidity', sensor('humidity')), F.off(F.entity('climate', {domain: 'climate'}), 'show_climate'),
          F.entities('heating', undefined, {helper: 'h_heating'}), F.action('tap_action', {preset: 'more-info'}), F.confirm()]},
      {panel: 'curves', icon: 'mdi:chart-bell-curve-cumulative', parts: [F.flag('graphs'), ...(c.graphs === false ? [] : [{grid: [F.number('hours_to_show', 1, 168, {unit: 'h', default: 24}), F.number('graph_height', 20, 200, {unit: 'px', default: 30})]}])]},
      F.head(c), F.action('tap_action', {preset: 'more-info'}), F.confirm()];
    return define('climate-rooms-card-editor', parts, {
      en: {rooms: 'Rooms', add_room: 'Add room', area: 'Area', h_area: 'Fills in everything that is empty below.', temperature: 'Temperature', humidity: 'Humidity', show_climate: 'Use the thermostat', climate: 'Thermostat', heating: 'Heating seen at', h_heating: 'Thermostats, or a valve or pump. Empty: the thermostat.',
        tap_action: 'Tap on a room', curves: 'Curves', graphs: 'Show curves', h_graphs: 'Needs the Spark Graph Card.', hours_to_show: 'Period', graph_height: 'Height'},
      de: {rooms: 'Räume', add_room: 'Raum hinzufügen', area: 'Bereich', h_area: 'Füllt alles aus, was unten leer ist.', temperature: 'Temperatur', humidity: 'Luftfeuchtigkeit', show_climate: 'Thermostat verwenden', climate: 'Thermostat', heating: 'Heizen erkennen an', h_heating: 'Thermostate, ein Ventil oder eine Pumpe. Leer: das Thermostat.',
        tap_action: 'Tippen auf einen Raum', curves: 'Kurven', graphs: 'Kurven anzeigen', h_graphs: 'Braucht die Spark Graph Card.', hours_to_show: 'Zeitraum', graph_height: 'Höhe'},
    });
  })();

  class ClimateRoomsCard extends HTMLElement {
    static getConfigElement() { return editor(); }
    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      this._graphs = new Map();
      const act = (ev, action) => {
        const t = ev.target.closest?.('[data-r]'), r = t && this._shown?.[+t.dataset.r];
        if (!r) return;
        ev.stopPropagation(); ev.preventDefault();
        this.dispatchEvent(new CustomEvent('hass-action', {bubbles: true, composed: true, detail: {action, config: {entity: r.climate || r.temperature, tap_action: r.tap}}}));
      };
      this.shadowRoot.addEventListener('click', ev => act(ev, 'tap'));
      this.shadowRoot.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') act(ev, 'tap'); });
    }

    setConfig(c = {}) {
      if (c.rooms != null && !Array.isArray(c.rooms)) fail('cfgRooms');
      const number = (k, d, a, b) => { const v = c[k] ?? d; if (typeof v !== 'number' || !(v >= a && v <= b)) fail('cfgNum', {k, a, b}); return v; };
      const rooms = c.rooms?.length ? c.rooms.map((x, i) => {
        const r = typeof x === 'string' ? {area: x} : x || {};
        if (!str(r.area) && !str(r.temperature) && !str(r.climate)) fail('cfgRoom', {i: i + 1});
        const heating = r.heating == null ? null : [].concat(r.heating);
        if (heating?.some(id => !str(id))) fail('cfgHeating', {i: i + 1});
        return {area: str(r.area), name: r.name != null ? String(r.name) : null, icon: str(r.icon), temperature: str(r.temperature), humidity: str(r.humidity),
          climate: r.climate === false ? false : str(r.climate), heating, tap: r.tap_action || c.tap_action || {action: 'more-info'}};
      }) : null;
      this._cfg = {title: c.title === false ? false : c.title != null ? String(c.title) : null, icon: str(c.icon), rooms, tap: c.tap_action || {action: 'more-info'},
        graphs: c.graphs !== false, hours: number('hours_to_show', 24, 1, 168), height: number('graph_height', 30, 20, 200)};
      this._seen = this._rooms = null;
      this._graphs.clear();
      if (this._hass) this.hass = this._hass;
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._cfg || !hass) return;
      const h = hass, reg = [this._cfg, h.entities, h.devices, h.areas];
      if (!this._rooms || reg.some((x, i) => x !== this._reg[i])) { this._reg = reg; this._rooms = this._find(); }
      // HA hands over a new hass with every state change of the house: draw only when something shown here is new
      const seen = [this._rooms, h.locale, h.config, h.themes?.darkMode, ...this._ids().map(id => h.states[id])];
      if (!this._seen || seen.length !== this._seen.length || seen.some((x, i) => x !== this._seen[i])) { this._seen = seen; this._render(); }
      else for (const g of this._graphs.values()) if (g.isConnected) g.hass = h;
    }
    get hass() { return this._hass; }

    connectedCallback() {
      this._render();
      // the graph card can be loaded later than this one
      if (!customElements.get(GRAPH)) customElements.whenDefined(GRAPH).then(() => { if (this.isConnected) this._render(); });
    }

    // the rooms with their entities; what the configuration leaves out comes from the area
    _find() {
      const h = this._hass, byArea = {};
      for (const [id, e] of Object.entries(h.entities || {})) {
        if (!id.startsWith('climate.') || e.hidden) continue;
        const area = e.area_id || h.devices?.[e.device_id]?.area_id;
        if (area) (byArea[area] = byArea[area] || []).push(id);
      }
      const list = this._cfg.rooms || Object.values(h.areas || {}).filter(a => a.temperature_entity_id || byArea[a.area_id])
        .map(a => ({area: a.area_id, tap: this._cfg.tap}));
      return list.map(r => {
        const a = (r.area && h.areas?.[r.area]) || null, own = byArea[r.area] || [];
        const climate = r.climate === false ? null : r.climate || own[0] || null;
        const temperature = r.temperature || a?.temperature_entity_id || null;
        return {...r, climate, temperature, humidity: r.humidity || a?.humidity_entity_id || null, noArea: r.area && !a ? r.area : null,
          // where it is seen that the room heats: given, else the thermostat, else all thermostats of the area
          sources: r.heating || (r.climate ? [r.climate] : climate ? own : []),
          name: r.name ?? a?.name ?? h.states[climate || temperature]?.attributes?.friendly_name ?? (climate || temperature || r.area)};
      });
    }
    _ids() { return this._rooms.flatMap(r => [r.temperature, r.humidity, r.climate, ...r.sources]).filter(Boolean); }

    // one room as it is now
    _room(r) {
      const h = this._hass, lang = langOf(h), T = (k, v) => tr(lang, k, v), S = id => (id ? h.states[id] : undefined);
      const c = S(r.climate), a = c?.attributes || {}, src = r.sources.map(S);
      const deg = v => `${fmtNum(h, v, 1)}°`, sys = h.config?.unit_system?.temperature || '°C';
      const ts = S(r.temperature), hs = S(r.humidity);
      const t = r.temperature ? (gone(ts) ? null : toNum(ts.state)) : gone(c) ? null : toNum(a.current_temperature);
      const hu = r.humidity ? (gone(hs) ? null : toNum(hs.state)) : gone(c) ? null : toNum(a.current_humidity);
      const has = !!(r.climate || r.sources.length), lost = has && (r.climate ? gone(c) : src.every(gone)), off = !!r.climate && c?.state === 'off';
      const acts = lost || off ? [] : src.map(activity), act = acts.includes(HEAT) ? HEAT : acts.includes(COOL) ? COOL : null;
      const one = toNum(a.temperature), low = lowOf(a), high = highOf(a);
      const range = one === null && low !== null && high !== null ? `${fmtNum(h, low, 1)}–${deg(high)}` : null;
      const goal = act === HEAT ? low : act === COOL ? high : one;
      const text = !has ? T('none') : lost ? T('offline') : off ? T('off')
        : act === HEAT ? (goal !== null ? T('heatingTo', {t: deg(goal)}) : T('heating'))
        : act === COOL ? (goal !== null ? T('coolingTo', {t: deg(goal)}) : T('cooling'))
        : ['dry', 'fan_only'].includes(c?.state) ? (h.formatEntityState ? h.formatEntityState(c) : c.state)
        : range ? T('target', {t: range}) : goal === null ? T('idle') : T(reached(src) ? 'reached' : 'target', {t: deg(goal)});
      // the average over all rooms is in Home Assistant's unit, whatever a single sensor uses
      const unit = ts?.attributes?.unit_of_measurement || sys, avg = t === null || unit === sys ? t : sys === '°F' ? t * 1.8 + 32 : (t - 32) / 1.8;
      return {t, hu, avg, act, text, ts, hs, lost: has ? lost : null};
    }

    _render() {
      if (!this._cfg || !this._hass || !this._rooms || !this.isConnected) return;
      const root = this.shadowRoot;
      if (!root.firstChild) root.innerHTML = `<style>${CSS}</style><ha-card></ha-card>`;
      const t = document.createElement('template');
      t.innerHTML = this._html();
      const card = root.querySelector('ha-card');
      morph(card, t.content);
      this._fillGraphs(card);
    }

    // the header. Inside a box with a header of its own (custom:dash-stack, https://github.com/Cataclysm/dash-popup) the box
    // shows it: it answers the event with preventDefault(). Without a box nobody answers, and the card draws it itself
    _header(title, text, act) {
      const c = this._cfg, own = c.title === false, name = c.title ?? title;
      const icon = act ? (act === HEAT ? 'mdi:radiator' : 'mdi:snowflake') : c.icon || 'mdi:home-thermometer-outline';
      const color = act === HEAT ? 'var(--climate-rooms-heat-color, var(--state-climate-heat-color, #ff8100))' : 'var(--climate-rooms-cool-color, var(--state-climate-cool-color, #2b9af9))';
      const boxed = !this.dispatchEvent(new CustomEvent('dash-header', {bubbles: true, composed: true, cancelable: true, detail: {
        ...(own ? {} : {name, icon: c.icon || 'mdi:home-thermometer-outline'}), ...(act ? {icon, icon_color: color} : {}), text}}));
      this.shadowRoot.querySelector('ha-card').classList.toggle('in-box', boxed);
      if (boxed || (own && !text)) return '';
      return `<div class="hdr">${own ? '<span class="t"></span>' : `<ha-icon icon="${esc(icon)}"${act ? ` class="i-${act}"` : ''}></ha-icon><span class="t">${esc(name)}</span>`}<span class="m">${esc(text)}</span></div>`;
    }

    _html() {
      const c = this._cfg, h = this._hass, lang = langOf(h), T = (k, v) => tr(lang, k, v);
      const rooms = this._shown = this._rooms.map(r => ({...r, now: this._room(r)}));
      const mean = k => { const v = rooms.map(r => r.now[k]).filter(x => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const t = mean('avg'), hu = mean('hu'), count = a => rooms.filter(r => r.now.act === a).length, nh = count(HEAT), nc = count(COOL);
      const text = [nh ? T(nh === 1 ? 'heat1' : 'heatN', {n: nh}) : '', nc ? T(nc === 1 ? 'cool1' : 'coolN', {n: nc}) : '',
        !nh && !nc && rooms.some(r => r.climate || r.sources.length) ? T(rooms.every(r => r.now.lost !== false) ? 'offline' : 'heat0') : '',
        t !== null ? `Ø\u00a0${fmtNum(h, t, 1)}°` : '', hu !== null ? `${fmtNum(h, hu, 0)}\u00a0%` : ''].filter(Boolean).join(' · ');
      const head = this._header(T('title'), text, nh ? HEAT : nc ? COOL : null);
      if (!rooms.length) return `${head}<div class="none">${esc(T('noRooms'))}</div>`;

      const areas = [...new Set(rooms.map(r => r.noArea).filter(Boolean))], lost = [...new Set(this._ids().filter(id => !h.states[id]))];
      const warn = [areas.length ? T('noArea', {id: areas.join(', ')}) : '', lost.length ? T('missing', {id: lost.join(', ')}) : ''].filter(Boolean)
        .map(x => `<div class="warn">${esc(x)}</div>`).join('');
      const curves = c.graphs && !!customElements.get(GRAPH), wet = curves && rooms.some(r => r.humidity);
      // numbers in the colours of their curves
      const paint = (s, v, scale) => { const f = s && v !== null && window.SparkGraphCard?.colorOf?.(s, scale, h.themes?.darkMode !== false), x = f && f(v); return x ? ` style="color:${esc(x)}"` : ''; };
      const cell = (cls, id, k) => `<div class="gr ${cls}" data-g="${id && h.states[id] ? esc(k + id) : ''}"></div>`;
      const label = (cls, long, short) => `<span class="${cls}" title="${esc(T(long))}"><span class="lg">${esc(T(long))}</span><span class="sh">${esc(T(short))}</span></span>`;
      const rows = rooms.map((r, i) => {
        const n = r.now, tap = r.tap?.action !== 'none' && (r.climate || r.temperature) ? ` data-r="${i}"` : '';
        const icon = n.act === HEAT ? 'mdi:radiator' : n.act === COOL ? 'mdi:snowflake' : r.icon || 'mdi:home-thermometer-outline';
        return `<div class="rw ${n.act || ''}"><div class="nm"${tap}${tap ? ' role="button" tabindex="0"' : ''}><ha-icon icon="${esc(icon)}"></ha-icon><div><div class="n">${esc(r.name)}</div><div class="s">${esc(n.text)}</div></div></div>`
          + (curves ? cell('te', r.temperature, `${i}t:`) + (wet ? cell('hu', r.humidity, `${i}h:`) : '') : '')
          + `<div class="nw"${tap}><div class="v"${paint(n.ts, n.t, 'auto')}>${n.t === null ? '–' : `${esc(fmtNum(h, n.t, 1))}°`}</div>`
          + `<div class="u"${paint(n.hs, n.hu, 'humidity')}>${n.hu !== null ? `${esc(fmtNum(h, n.hu, 0))} %` : r.humidity ? '–' : ''}</div></div></div>`;
      }).join('');
      return `${head}${warn}<div class="g${curves ? (wet ? 4 : 3) : 2}" style="--rows-graph:${c.height}px"><div class="cl"><span>${esc(T('room'))}</span>`
        + `${curves ? `${label('te', 'temperature', 'temp')}${wet ? label('hu', 'humidity', 'hum') : ''}` : ''}<span>${esc(T('now'))}</span></div>${rows}</div>`;
    }

    // put the graph elements into their cells; they stay the same elements as long as the room keeps its sensor
    _fillGraphs(card) {
      const used = new Set();
      for (const cell of card.querySelectorAll('[data-g]')) {
        const key = cell.dataset.g;
        if (!key) { cell.replaceChildren(); continue; }
        used.add(key);
        let g = this._graphs.get(key);
        if (!g) {
          g = document.createElement(GRAPH);
          g.setConfig({type: `custom:${GRAPH}`, entity: key.slice(key.indexOf(':') + 1), hours_to_show: this._cfg.hours, height: this._cfg.height, header: false, frame: false,
            ...(/^\d+h:/.test(key) ? {scale: 'humidity'} : {})});
          this._graphs.set(key, g);
        }
        g.hass = this._hass;
        if (cell.firstChild !== g || cell.childNodes.length > 1) cell.replaceChildren(g);
      }
      for (const key of [...this._graphs.keys()]) if (!used.has(key)) this._graphs.delete(key);
    }

    getCardSize() { return 2 + Math.ceil((this._rooms?.length ?? this._cfg?.rooms?.length ?? 5) * .7); }
    getGridOptions() { return {columns: 12, min_columns: 6}; }

    static getStubConfig() { return {type: `custom:${TAG}`}; }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, ClimateRoomsCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === TAG))
    window.customCards.push({type: TAG, name: 'Climate Rooms Card', description: "Every room's temperature, humidity and heating, one row per room.", preview: true, documentationURL: REPO});
  window.ClimateRoomsCard = {VERSION, TEXT, activity, reached};      // exported for the tests
  console.info(`%c CLIMATE-ROOMS-CARD %c ${VERSION} `, 'background:#ff8100;color:#000;font-weight:700', 'background:#333;color:#fff');
})();
