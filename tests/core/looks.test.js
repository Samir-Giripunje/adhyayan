// Behaviour is shared and each look draws it: what is shared names no colour and no font.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookName } from '../../app/looks/name.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

test('the shared parts and the lesson frame name no colour and no font', () => {
  for (const p of ['app/css/looks-parts.css', 'app/views/frame.js', 'app/views/pages/home.js', 'app/views/pages/unit.js', 'app/views/pages/finished.js', 'app/views/pages/street.js', 'app/views/pages/parts.js', 'app/looks/pages.js', 'app/looks/rows.js', 'app/looks/icons.js', 'app/looks/theme.js', 'app/looks/plain/index.js', 'app/looks/plain/building.js', 'app/core/house.js']) {
    const s = read(p);
    assert.equal(s.match(/#[0-9a-f]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(/i)?.[0], undefined, `${p} names a colour`);
    assert.equal(s.match(/Eczar|Figtree|Bricolage|JetBrains/)?.[0], undefined, `${p} names a font`);
  }
});

test('the look follows the setting; the pages are one for every look, each look has a world for each', async () => {
  assert.equal(lookName({}), 'house');
  assert.equal(lookName({ look: 'code' }), 'code');
  assert.equal(lookName({ look: 'nonsense' }), 'house');
  const views = (src) => [...src.matchAll(/(?:export function|export \{) (\w+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(views(read('app/looks/house/index.js')), ['Defs', 'Diya', 'Nook', 'Sign']);
  assert.deepEqual(views(read('app/looks/plain/index.js')), views(read('app/looks/house/index.js')));
  // every look's module of the pages has a world for each page, and the same words (app/looks/pages.js)
  const worlds = (src) => src.match(/export const worlds = \{([^}]*)\}/)[1].split(',').map((x) => x.split(':')[0].trim()).sort();
  const voice = (src) => [...src.slice(src.indexOf('export const voice')).matchAll(/^  (\w+):/gm)].map((m) => m[1]).sort();
  const house = read('app/looks/house/pages.js'), code = read('app/looks/code/pages.js');
  assert.deepEqual(worlds(house), ['course', 'finished', 'home', 'street', 'unit']);
  assert.deepEqual(worlds(code), worlds(house));
  assert.deepEqual(voice(code), voice(house));
  // a shared page asks no look its name
  for (const p of ['home', 'unit', 'finished', 'street', 'parts']) assert.doesNotMatch(read(`app/views/pages/${p}.js`), /look ===|lookName|'house'|'code'/, `app/views/pages/${p}.js names a look`);
});

test('each look has one night: the same whether the learner chose it or the app follows the computer', () => {
  for (const look of ['house', 'code']) {
    const s = read(`app/css/look-${look}.css`);
    const names = (open) => { const at = s.indexOf(open); assert.ok(at > 0, `${look}: ${open}`); return s.slice(s.indexOf('{', at) + 1, s.indexOf('}', at)).split(';').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean); };
    assert.deepEqual(names(s.includes(`"${look}"]:not([data-theme])`) ? `:root[data-look="${look}"]:not([data-theme])` : `:root[data-look="${look}"]:not([data-theme="light"])`), names(`:root[data-look="${look}"][data-theme="dark"]`));
  }
});
