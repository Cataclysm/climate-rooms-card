// climate-rooms-card: which rooms, what the heating does, header, the graph card in the rows, actions
import fs from 'fs';
import {hassOf, card, $, $$, text, sleep, throws, ok, done, X} from './setup.mjs';
const TAG = 'climate-rooms-card';
ok(X.VERSION === JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version, 'one version number everywhere');

const temp = (v, n, u = '°C') => [v, u, 'temperature', n], hum = v => [v, '%', 'humidity', 'H'];
const cl = (state, a = {}) => [state, undefined, undefined, 'Thermostat', a];
const S = {
  'sensor.living_t': temp(21.34, 'Living'), 'sensor.living_h': hum(47.4), 'climate.living': cl('heat', {temperature: 21, current_temperature: 21.3}),
  'sensor.bath_t': temp(19, 'Bath'), 'sensor.bath_h': hum(61), 'climate.bath': cl('heat', {temperature: 22, current_temperature: 19}),
  'sensor.store_t': temp(15, 'Store'),
};
const ROOMS = [
  {name: 'Living room', temperature: 'sensor.living_t', humidity: 'sensor.living_h', climate: 'climate.living'},
  {name: 'Bathroom', temperature: 'sensor.bath_t', humidity: 'sensor.bath_h', climate: 'climate.bath'},
  {name: 'Store', temperature: 'sensor.store_t'}];
const subs = c => $$(c, '.s').map(text), names = c => $$(c, '.n').map(text), head = c => text($(c, '.hdr .m'));
const one = (climate, extra = {}, more = {}) => { const c = card(TAG, {rooms: [{name: 'R', climate: 'climate.x', ...extra}]}, hassOf({'climate.x': climate, ...more})); return subs(c)[0]; };

let h = hassOf(S), c = card(TAG, {rooms: ROOMS}, h);
ok(names(c).join('|') === 'Living room|Bathroom|Store', 'one row per room, in the given order');
ok(subs(c).join('|') === 'Target 21.0° reached|Heating to 22.0°|No heating', 'what each heating does', subs(c));
ok($$(c, '.v').map(text).join('|') === '21.3°|19.0°|15.0°' && $$(c, '.u').map(text).join('|') === '47 %|61 %|', 'temperature with one decimal, humidity whole');
ok(head(c) === '1 room heating · Ø 18.4° · 54 %', 'header: heating rooms and averages', head(c));
ok($$(c, '.rw')[1].classList.contains('heat') && $(c, '.hdr ha-icon').getAttribute('icon') === 'mdi:radiator', 'a heating room is marked');
ok($$(c, '.gr').length === 0 && $(c, '.g2'), 'without the graph card: no empty graph columns');
c = card(TAG, {rooms: ROOMS}, hassOf(S, {lang: 'de'}));
ok(subs(c).join('|') === 'Soll 21,0° erreicht|heizt auf 22,0°|ohne Heizung' && head(c) === '1 Raum heizt · Ø 18,4° · 54 %', 'German texts and numbers', head(c));

// heating state
ok(one(cl('heat', {temperature: 21, current_temperature: 20.9})) === 'Target 21.0° reached', 'just below the target is not heating');
ok(one(cl('heat', {temperature: 21, current_temperature: 18, hvac_action: 'idle'})) === 'Target 21.0°', 'hvac_action wins; an idle thermostat below its target has not reached it');
ok(one(cl('heat', {temperature: 21, current_temperature: 22, hvac_action: 'heating'})) === 'Heating to 21.0°', 'hvac_action heating');
ok(one(cl('cool', {temperature: 23, current_temperature: 26})) === 'Cooling to 23.0°', 'cooling without hvac_action');
ok(one(cl('auto', {temperature: 18, current_temperature: 22})) === 'Target 18.0° reached', 'a radiator on its schedule above the target does not cool');
ok(one(cl('heat_cool', {target_temp_low: 20, target_temp_high: 24, current_temperature: 22})) === 'Target 20.0–24.0°', 'a range');
ok(one(cl('heat_cool', {target_temp_low: 20, target_temp_high: 24, current_temperature: 19})) === 'Heating to 20.0°', 'a range, too cold');
ok(one(cl('off', {temperature: 21, current_temperature: 10})) === 'Heating off' && one(cl('unavailable')) === 'Heating offline', 'off and offline');
ok(one(cl('heat', {temperature: 21})) === 'Target 21.0°', 'no current temperature: does not claim that the target is reached');
ok(one(cl('heat', {temperature: 21}), {heating: ['climate.a', 'climate.b']}, {'climate.a': cl('heat', {temperature: 21, current_temperature: 22}), 'climate.b': cl('heat', {temperature: 21, current_temperature: 18})}) === 'Heating to 21.0°', 'a group heats when one of its members does');
ok(one(cl('heat', {temperature: 21, current_temperature: 18}), {heating: 'binary_sensor.v'}, {'binary_sensor.v': ['off']}) === 'Target 21.0°', 'a valve sensor decides over the comparison');
ok(one(cl('heat', {temperature: 21, current_temperature: 21}), {heating: 'sensor.v'}, {'sensor.v': [35, '%']}) === 'Heating to 21.0°', 'a valve opening in percent');

// offline sensors, own values of the thermostat
c = card(TAG, {rooms: ROOMS}, hassOf({...S, 'sensor.living_t': temp('unavailable', 'x'), 'sensor.bath_h': hum('unknown')}));
ok($$(c, '.v').map(text)[0] === '–' && $$(c, '.u').map(text)[1] === '–' && head(c).includes('Ø 17.0°'), 'unavailable values are a dash and left out of the average', head(c));
c = card(TAG, {rooms: [{climate: 'climate.living'}]}, hassOf(S));
ok(text($(c, '.v')) === '21.3°' && names(c)[0] === 'Thermostat', "a room with only a thermostat shows the thermostat's temperature and name");
c = card(TAG, {rooms: [{temperature: 'sensor.nope'}]}, hassOf(S));
ok(text($(c, '.warn')) === 'Entity not available: sensor.nope', 'a wrong entity id is named');
c = card(TAG, {rooms: [{temperature: 'sensor.f'}, {temperature: 'sensor.store_t'}]}, hassOf({...S, 'sensor.f': temp(59, 'F', '°F')}));
ok(head(c) === 'Ø 15.0°', 'mixed units: the average is converted', head(c));

// areas
const REG = {areas: {living: {area_id: 'living', name: 'Living', temperature_entity_id: 'sensor.living_t', humidity_entity_id: 'sensor.living_h'}, bath: {area_id: 'bath', name: 'Bath'}, attic: {area_id: 'attic', name: 'Attic'}},
  devices: {d: {area_id: 'bath'}}, entities: {'climate.living': {area_id: 'living'}, 'climate.bath': {device_id: 'd'}, 'climate.gone': {area_id: 'attic', hidden: true}}};
c = card(TAG, {}, hassOf(S, REG));
ok(names(c).join('|') === 'Living|Bath' && subs(c)[1] === 'Heating to 22.0°' && text($(c, '.u')) === '47 %', 'without configuration: the areas with a temperature sensor or a thermostat', names(c));
c = card(TAG, {rooms: ['bath', {area: 'living', name: 'Lounge', climate: false}, {area: 'moon'}]}, hassOf(S, REG));
ok(names(c).join('|') === 'Bath|Lounge|moon' && subs(c)[1] === 'No heating' && text($(c, '.warn')) === 'Area not found: moon', 'areas by id, single settings on top', names(c));
c = card(TAG, {}, hassOf(S));
ok(text($(c, '.none')).startsWith('No rooms found'), 'no rooms: says what to do');

// header inside a box
const box = document.createElement('div'); let detail; box.addEventListener('dash-header', e => { detail = e.detail; e.preventDefault(); });
document.body.append(box); c = document.createElement(TAG); c.setConfig({rooms: ROOMS}); box.append(c); c.hass = h;
ok(!$(c, '.hdr') && detail.name === 'Room climate' && detail.icon === 'mdi:radiator' && detail.text.startsWith('1 room heating'), 'a box around the card gets the header', detail);

// redraws and actions
c = card(TAG, {rooms: [{...ROOMS[0], tap_action: {action: 'navigate', navigation_path: '#living'}}, {...ROOMS[1], tap_action: {action: 'none'}}, ROOMS[2]]}, h);
let draws = 0; const html = c._html; c._html = function () { draws++; return html.call(this); };
c.hass = {...h, states: {...h.states, 'sensor.other': {entity_id: 'sensor.other', state: '1', attributes: {}}}};
ok(draws === 0, 'an unrelated state change does not redraw');
const row = $(c, '.rw'), acts = []; c.addEventListener('hass-action', e => acts.push(e.detail));
c.hass = {...h, states: {...h.states, 'sensor.living_t': {...h.states['sensor.living_t'], state: '23'}}};
ok(draws === 1 && $(c, '.rw') === row && text($(c, '.v')) === '23.0°', 'a new value changes the text and keeps the elements');
$$(c, '.nm').forEach(e => e.click()); $(c, '.nm').dispatchEvent(new window.KeyboardEvent('keydown', {key: 'Enter', bubbles: true, composed: true}));
ok(acts.length === 3 && acts[0].config.tap_action.navigation_path === '#living' && acts[1].config.entity === 'sensor.store_t' && acts[1].config.tap_action.action === 'more-info' && acts[2].action === 'tap',
  'a tap runs the room\'s action, by default the details; "none" is not clickable; the keyboard works', acts);

// text is never markup
c = card(TAG, {rooms: [{name: '<img src=x>', temperature: 'sensor.store_t'}]}, h);
ok(!$(c, 'img') && names(c)[0] === '<img src=x>', 'names are escaped');

ok(/"rooms"/.test(throws(() => card(TAG, {rooms: 'x'}, h))) && /room 1/.test(throws(() => card(TAG, {rooms: [{name: 'x'}]}, h))) && /hours_to_show/.test(throws(() => card(TAG, {hours_to_show: 0}, h))), 'configuration errors name the option');

// the graph card, loaded later
c = card(TAG, {rooms: ROOMS, hours_to_show: 12}, h);
const mute = card(TAG, {rooms: ROOMS, graphs: false}, h);
class Graph extends window.HTMLElement { setConfig(x) { this.cfg = x; } set hass(x) { this.h = x; this.n = (this.n || 0) + 1; } }
customElements.define('spark-graph-card', Graph);
window.SparkGraphCard = {colorOf: (s, scale, dark) => (s.attributes.device_class === 'temperature' ? v => (v > 20 ? 'red' : dark ? 'blue' : 'navy') : null)};
await sleep(20);
const G = $$(c, 'spark-graph-card');
ok(G.length === 5 && $(c, '.g4') && $$(c, '.cl > span').map(e => text(e.querySelector('.lg') || e)).join('|') === 'Room|Temperature|Humidity|Now', 'the graph card appearing later fills the rows', G.length);
ok(JSON.stringify(G[0].cfg) === JSON.stringify({type: 'custom:spark-graph-card', entity: 'sensor.living_t', hours_to_show: 12, height: 30, header: false, frame: false}), 'graph settings', G[0].cfg);
ok(G[1].cfg.entity === 'sensor.living_h' && G[1].cfg.scale === 'humidity', 'the humidity curve uses the humidity colours, whatever the sensor calls itself');
const next = {...h, states: {...h.states, 'sensor.other': {entity_id: 'sensor.other', state: '1', attributes: {}}}};
c.hass = next;
ok(G.every(g => g.h === next), 'graphs always get the newest hass');
c.hass = {...h, states: {...h.states, 'sensor.living_t': {...h.states['sensor.living_t'], state: '18'}}};
ok($$(c, 'spark-graph-card').every((g, i) => g === G[i]), 'graphs survive a redraw');
ok($(c, '.v').getAttribute('style') === 'color:blue' && !$(c, '.u').hasAttribute('style'), 'numbers take the colours of the curves');
c.hass = {...h, states: {...h.states, 'sensor.living_t': {...h.states['sensor.living_t'], state: '18'}}, themes: {darkMode: false}};
ok($(c, '.v').getAttribute('style') === 'color:navy', 'switching to a light theme takes its colours');
ok($$(mute, 'spark-graph-card').length === 0, '"graphs: false" keeps them off');
c.setConfig({rooms: [{temperature: 'sensor.store_t'}]});
ok($$(c, 'spark-graph-card').length === 1 && $(c, '.g3'), 'a new configuration draws at once; no humidity anywhere: no humidity column');

const form = customElements.get(TAG).getConfigForm();
ok(form.schema.map(f => f.name).join() === 'title,icon,rooms,graphs,hours_to_show,graph_height', 'editor fields');
done('test-rooms');
