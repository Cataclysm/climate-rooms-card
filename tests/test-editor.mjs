// The visual editor: every option of the README, both languages, and nothing changes that you did not change
import {hassOf, ok, done} from './setup.mjs';
import {open, check, documented, same} from './editor-check.mjs';
const tag = 'climate-rooms-card', type = `custom:${tag}`, hass = hassOf({'sensor.t': [20, '°C', 'temperature', 'T'], 'sensor.h': [50, '%', 'humidity', 'H'], 'climate.bed': ['heat', undefined, undefined, 'C', {current_temperature: 20}], 'switch.pump': ['on']},
  {areas: {bed: {area_id: 'bed', name: 'Bedroom', temperature_entity_id: 'sensor.t'}, hall: {area_id: 'hall', name: 'Hall'}}, entities: {'climate.bed': {area_id: 'bed'}}});
const rooms = ['bed', {area: 'hall', name: 'H', icon: 'mdi:door', temperature: 'sensor.t', humidity: 'sensor.h', climate: false, heating: ['switch.pump', 'climate.bed'], tap_action: {action: 'none'}}, {name: 'Own', temperature: 'sensor.t', climate: 'climate.bed', heating: 'switch.pump'}];
const names = await check(ok, [{tag, config: {type, rooms, hours_to_show: 12, graph_height: 40, title: 'C', icon: 'mdi:home', tap_action: {action: 'none'}}}, {tag, config: {type, graphs: false, title: false}}], hass);
ok(!documented().some(n => !names.has(n)), 'the editor has every option of the README', documented().filter(n => !names.has(n)));

let e = await open(tag, {type}, hass);
ok(e.list('rooms')[0].querySelector('.rows').children.length === 1 && e.out.length === 0, 'without rooms the editor lists the ones the card found');
ok(same(e.set('name', 'Sleep').rooms, [{area: 'bed', name: 'Sleep'}]), 'a change there writes them down', e.config);
done('test-editor');
