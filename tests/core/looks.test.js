// A look is a skin, never a second app: what is shared names roles only, and every sheet names the same roles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookName } from '../../app/looks/name.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const names = (css) => new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));

test('the shared parts and the lesson frame name no colour and no font', () => {
  for (const p of ['app/css/looks-parts.css', 'app/views/frame.js', 'app/looks/rows.js', 'app/looks/plain/index.js', 'app/looks/plain/building.js', 'app/core/house.js']) {
    const s = read(p);
    assert.equal(s.match(/#[0-9a-f]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(/i)?.[0], undefined, `${p} names a colour`);
    assert.equal(s.match(/Eczar|Figtree|Bricolage|JetBrains/)?.[0], undefined, `${p} names a font`);
  }
});

test('a second sheet with the same role names is all a look needs for its tokens', () => {
  const house = read('app/css/look-house.css');
  const tokens = names(house.slice(0, house.indexOf('@layer screens')));
  const code = names(read('tests/fixtures/look-code.css'));
  assert.deepEqual([...tokens].filter((n) => !code.has(n)), [], 'roles the proof sheet does not name');
  assert.deepEqual([...code].filter((n) => !tokens.has(n)), [], 'names that are not roles');
});

test('the look follows the setting; every view the House draws has a plain one to fall back on', () => {
  assert.equal(lookName({}), 'house');
  assert.equal(lookName({ look: 'code' }), 'code');
  assert.equal(lookName({ look: 'nonsense' }), 'house');
  const views = (src) => [...src.matchAll(/(?:export function|export \{) (\w+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(views(read('app/looks/house/index.js')), ['FinishedView', 'HomeView', 'Nook', 'RoomView', 'StreetView']);
  assert.deepEqual(views(read('app/looks/plain/index.js')), views(read('app/looks/house/index.js')));
});
