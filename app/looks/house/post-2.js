// The post office, the rooms of the later units of System Design (the first twelve: post-1.js), each named after its unit.
import { B, O, E, D, S_, T, G, N, shell, pend, pane } from './art.js';
import { letter, parcel, tube, counter, slate, sheet, pin, plate, say, ring, dial, arrow, hand, who } from './post-kit.js';

const door = (c, x, y, w, h, f = '#8d9aa1') => B(x, y, w, h, c(f), 0.8) + B(x + 1.6, y + 1.6, w - 3.2, h - 3.2, c('#000000'), 0.6, ' opacity=".12"') + O(x + w - 3.2, y + h / 2, 0.9, c('#38424d'));

export const POST_2 = [
  // relational databases. Two lines stand under one stamp: both count, or neither. The cards say on which page a name is.
  { unit: 'sd-u11-relational', w: 150, lamps: [{ ...pend(50, 11, 0.7, '#e0a43a'), r: 150 }], draw(c) {
    return shell(c, 150, { wall: '#7a4b52', low: '#5f373e', tint: '#8a5a61' })
      + counter(c, 8, 90, 74, '#6b4630', '#7d5638')
      + G(53, 73, 1, 0, D('M-40 1L-37 -42Q-18 -47 0 -41Q18 -47 37 -42L40 1Q18 -5 0 0Q-18 -5 -40 1z', c('#2f5f58')) + D('M-37 -2L-34.500 -40.500Q-17 -45 0 -39V-2Q-18 -7 -37 -2z', c('#fbf3df')) + D('M37 -2L34.500 -40.500Q17 -45 0 -39V-2Q18 -7 37 -2z', c('#f3e8cd'))
        + S_('M-15 -41V-5M18 -41V-5M0 -39V-2', c('#c8a9a0'), 0.7) + N(5, (i) => S_(`M-34 ${-32.5 + i * 6.4}H-2M2 ${-32.5 + i * 6.4}H34`, c('#d9cbb0'), 0.6))
        + say(c, -32, -34, 'Asha', 4.6) + T(-7.6, -34, 4.6, '-20', c('#a03228')) + say(c, -32, -27.6, 'Ravi', 4.6) + T(-7.6, -27.6, 4.6, '+20', c('#2f7a4a')) + S_('M-35.500 -38.500h34v13.400h-34z', c('#c8413a'), 1.1) + G(-9, -17, 1, -9, B(-14, -5.4, 28, 10.8, 'none', 1.6, ` stroke="${c('#c8413a')}" stroke-width="1.300"`) + T(0, 2.2, 6.4, 'both', c('#c8413a'))))
      + G(75, 47, 1, 14, B(-2.6, -15, 5.2, 11, c('#7d4a2c'), 2) + O(0, -16, 4.4, c('#a9683f')) + B(-10, -4, 20, 6, c('#8a5433'), 1.2) + B(-10, 1.6, 20, 2.4, c('#c8413a'), 0.6))
      + B(106, 56, 38, 39, c('#a9683f'), 1.2) + B(109, 78, 32, 13, c('#8a5433'), 0.8) + O(125, 84.5, 1.3, c('#e0b24a')) + N(6, (i) => B(110 + i * 1.6, 41 + i * 2.6, 24, 16, c(i % 2 ? '#f0dfae' : '#fbf3df'), 0.6)) + T(130, 61, 5, 'Ravi', c('#38424d')) + T(130, 67.4, 5, 'p. 31', c('#a03228')) + B(106, 69, 38, 5, c('#c08a55'), 1) + plate(c, 125, 34, 'index', 5.4);
  } },

  // NoSQL. Five pieces of furniture for five ways to ask: by key, a whole folder, rows of uneven length, who knows whom, and big things in crates.
  { unit: 'sd-u12-nosql', w: 150, lamps: [{ ...pend(84, 9, 0.6, '#c8553d'), r: 150 }], draw(c) {
    return shell(c, 150, { wall: '#87965c', low: '#62703d', floor: '#8f7a62', tint: '#97a56c' })
      + B(5, 38, 31, 57, c('#4a5863'), 1.2) + N(12, (i) => door(c, 7 + (i % 3) * 9.4, 40.5 + Math.floor(i / 3) * 13.4, 8.4, 12, ['#7f9aa8', '#8dab96', '#c99a5f'][(i * 2 + Math.floor(i / 3)) % 3])) + G(24, 33, 1, 24, O(-4, 0, 2.6, 'none', ` stroke="${c('#e0b24a')}" stroke-width="1.500"`) + S_('M-1.400 0h8.400v2.400M4.400 0v2', c('#e0b24a'), 1.5))
      + B(40, 66, 28, 29, c('#a9683f'), 1.2) + N(5, (i) => D(`M${42 + i * 4.6} 66v-${[19, 16, 21, 17, 19][i]}h6.400l1.600 2.400v${[16.6, 13.6, 18.6, 14.6, 16.6][i]}z`, c(['#e0b24a', '#c8553d', '#4b6fa5', '#e0a43a', '#3f7d78'][i])) + B(43.4 + i * 4.6, 56, 3, 6, c('#fbf3df'), 0.3)) + B(43, 71, 22, 8, c('#c08a55'), 0.6) + B(43, 83, 22, 8, c('#c08a55'), 0.6) + O(54, 75, 1, c('#6b4630')) + O(54, 87, 1, c('#6b4630'))
      + B(72, 42, 32, 53, c('#6b4630'), 1.2) + N(6, (r) => N([5, 2, 4, 1, 3, 5][r], (i) => B(74.4 + i * 5.6, 45 + r * 8.2, 4.8, 6, c(['#fbf3df', '#8fb0c0', '#e0b24a'][(i + r) % 3]), 0.4)) + B(73, 51.6 + r * 8.2, 30, 0.9, c('#a9683f')))
      + B(107, 8, 40, 40, c('#6b4630'), 1.2) + B(109.4, 10.4, 35.2, 35.2, c('#d3a46a')) + S_('M116 18L130 15L139 27L126 32L116 18M126 32L118 41M126 32L138 40M139 27L138 40', c('#c8413a'), 0.9) + [[116, 18], [130, 15], [139, 27], [126, 32], [118, 41], [138, 40]].map(([x, y], i) => O(x, y, 2.9, c(['#d9a27a', '#8d5a3c', '#c98d62'][i % 3])) + D(`M${x - 2.9} ${y - 0.4}a2.900 2.900 0 0 1 5.800 0z`, c(i % 2 ? '#2b2320' : '#7a4a2a'))).join('')
      + [[108, 76, 38, 19, '#b97a4b'], [111, 60, 24, 16, '#a9683f'], [136, 64, 11, 12, '#c08a55']].map(([x, y, w, h, f]) => B(x, y, w, h, c(f), 0.8) + S_(`M${x + 2} ${y + 2}h${w - 4}v${h - 4}h${4 - w}zM${x + 2} ${y + 2}l${w - 4} ${h - 4}`, c('#6b4025'), 1)).join('');
  } },

  // replication. One writes, the others copy it line by line; the last copy is a line behind just now.
  { unit: 'sd-u13-replication', w: 150, lamps: [{ ...pend(76, 11, 0.7, '#3f7d78'), r: 150 }], draw(c) {
    const book = (x, n, own) => G(x, 66, 1, 0, D('M-20 4L-17.500 -24H17.500L20 4z', c(own ? '#a03f2b' : '#38558a')) + D('M-17.500 1.600L-15.400 -22H15.400L17.500 1.600z', c('#fbf3df')) + N(n, (i) => S_(`M${-13.4 - i * 0.4} ${-17.6 + i * 5}h${[21, 16, 23, 18][i]}`, c(i === 3 ? '#c8413a' : '#5b6e76'), 1.9)));
    return shell(c, 150, { wall: '#c9b184', low: '#a58c5c', tint: '#d9c396' })
      + plate(c, 26, 20, 'writes here', 5) + plate(c, 100, 20, 'copies, to read', 5) + S_('M53 25.500H147', c('#6b4630'), 0.9) + S_('M53 25.500v4M147 25.500v4', c('#6b4630'), 0.9)
      + who(c, 27, 71, 0.9, { skin: '#c98d62', hair: '#8d9296', style: 'bun', top: '#7a4b6b', L: '-8 -13', R: '10 -16', glasses: true })
      + B(2, 70, 146, 5, c('#c08a55'), 1) + B(6, 75, 138, 20, c('#8a5433'), 1) + N(4, (i) => B(9 + i * 34, 78, 30, 14, c('#a9683f'), 1))
      + book(26, 4, true) + book(75, 4) + book(122, 3)
      + G(42, 58, 1, 30, D('M-1 0q-2 -10 3 -18q5 8 1 18z', c('#eef6f2')) + S_('M0 5V-12', c('#6b4630'), 1)) + G(140, 56, 1, 30, D('M-1 0q-2 -10 3 -18q5 8 1 18z', c('#eef6f2')) + S_('M0 5V-12', c('#6b4630'), 1)) + G(93, 58, 1, 30, D('M-1 0q-2 -10 3 -18q5 8 1 18z', c('#eef6f2')) + S_('M0 5V-12', c('#6b4630'), 1))
      + arrow(c, 46, 84, 58, 84, '#fff3d2', 1.6) + arrow(c, 95, 84, 105, 84, '#fff3d2', 1.6);
  } },

  // consistency. The wire to one board is cut, so it still shows the old price. A price is written on two of the three and read from two: one board is in both.
  { unit: 'sd-u14-consistency', w: 150, lamps: [{ ...pend(50, 8, 0.6, '#c8553d'), r: 160 }], draw(c) {
    const brd = (x, y, p, old) => B(x - 17, y, 34, 26, c('#6b4630'), 1.2) + B(x - 15, y + 2, 30, 22, c('#2e4a45'), 0.5) + T(x, y + 9, 4.4, 'stamp', c('#a9c0b4')) + T(x, y + 19.5, 10, p, c(old ? '#c9b48a' : '#ffe08a'));
    return shell(c, 150, { wall: '#6c93a6', low: '#47687e', tint: '#7ba2b4' })
      + S_('M27 24Q50 18 74 24', c('#23292e'), 1.3) + S_('M74 24Q84 15 93 16', c('#23292e'), 1.3) + S_('M105 18Q114 17 121 26', c('#23292e'), 1.3) + S_('M93 16l2.600 -2.600M93 16l3 1.600M105 18l-2.800 -2.200M105 18l-2.600 2.400', c('#e0a43a'), 0.9)
      + brd(27, 24, '5') + brd(74, 24, '5') + brd(121, 26, '4', true)
      + E(50.5, 37.5, 46, 19, 'none', ` stroke="${c('#ffc940')}" stroke-width="2" stroke-dasharray="4 3"`) + E(97.5, 38.5, 46, 19, 'none', ` stroke="${c('#dff1f6')}" stroke-width="2" stroke-dasharray="1 3.4"`) + plate(c, 99, 64, 'read from 2', 5, '#dff1f6')
      + who(c, 130, 95, 0.7, { skin: '#e2b591', hair: '#5a3420', style: 'long', top: '#c8553d', skirt: '#38558a', L: '-8 -15', R: '9 -28' }) + who(c, 71, 95, 0.7, { skin: '#8d5a3c', hair: '#1f1a18', style: 'short', top: '#e0a43a', legs: '#2f3f4c', L: '-10 -28', R: '8 -15' })
      + B(8, 74, 40, 21, c('#8a5433'), 1) + B(6, 70, 44, 5, c('#c08a55'), 1) + plate(c, 28, 84, 'written on 2', 5, '#ffd98f') + letter(c, 18, 67, 0.8, '#fbf3df', -6) + letter(c, 36, 66.6, 0.8, '#cfe0dc', 5);
  } },

  // partitioning. The cabinets stand in a ring, each with a stretch of the alphabet; a new one takes letters only from its neighbour.
  { unit: 'sd-u15-partitioning', w: 150, lamps: [{ ...pend(75, 10, 0.7, '#e0a43a'), r: 150 }], draw(c) {
    const cab = (x, y, s, t, f = '#a9683f') => G(x, y, s, 0, B(-10, -26, 20, 28, c(f), 1) + D('M-10 -26l3 -4h20l-3 4z', c('#d0a06a')) + D('M10 -26l3 -4v28l-3 4z', c('#6b4025')) + N(2, (i) => B(-8, -23.6 + i * 12.6, 16, 11, c('#c99a5f'), 0.6) + B(-2, -15.4 + i * 12.6, 4, 1.2, c('#6b4630'), 0.4)) + B(-7, -21.6, 14, 6, c('#fbf3df'), 0.4) + T(0, -16.9, 4.9, t, c('#38424d')));
    return shell(c, 150, { wall: '#6f8fb0', low: '#4d6c8d', tint: '#7e9dbd' })
      + E(75, 76, 58, 19, c('#5a3a24'), ' opacity=".28"') + E(75, 70, 55, 17, 'none', ` stroke="${c('#f0dfae')}" stroke-width="2.200"`) + S_('M101 55.200Q121 59.500 129 67', c('#ffc940'), 3.4)
      + cab(50, 57, 0.86, 'A-D') + cab(97, 56, 0.86, 'E-G') + cab(21, 73, 1, 'V-Z') + cab(129, 74, 1.06, 'H-J', '#c8553d')
      + letter(c, 109, 45, 0.7, '#fbf3df', 10) + letter(c, 117, 49, 0.7, '#cfe0dc', 24) + S_('M104 38Q116 36 124 42', c('#fff3d2'), 1.3) + S_('M120.500 42.600L124.500 42.300L123.400 38.400', c('#fff3d2'), 1.3)
      + cab(46, 91, 1.12, 'P-U') + cab(98, 92, 1.12, 'K-O') + plate(c, 130, 36, 'new', 5.6, '#ffd98f');
  } },

  // queues and events. Jobs wait on the belt; each goes to one worker, and who started first need not finish first. A notice is copied to everyone who asked for it.
  { unit: 'sd-u16-messaging', w: 187, lamps: [pend(46, 12, 0.75, '#4b6fa5'), pend(112, 12, 0.7, '#4b6fa5')], draw(c, m) {
    return shell(c, 187, { wall: '#87965c', low: '#62703d', floor: '#8f7a62', tint: '#97a56c' })
      + pane(c, m, 10, 14, 24, 24)
      + B(-6, 66, 84, 7, c('#4a5863'), 3.5) + N(6, (i) => O(4 + i * 14.4, 69.5, 2.2, c('#aebbbd'))) + B(12, 73, 4, 22, c('#38424d')) + B(58, 73, 4, 22, c('#38424d'))
      + parcel(c, -4, 66, 15, 14) + parcel(c, 14, 66, 12, 18, '#a9683f') + parcel(c, 29, 66, 16, 12) + parcel(c, 48, 66, 13, 15, '#d0a06a') + parcel(c, 64, 66, 12, 11, '#a9683f') + plate(c, 37, 85, 'waiting', 5.6)
      + who(c, 93, 95, 1, { skin: '#c98d62', hair: '#5a3420', style: 'cap', top: '#c8553d', apron: '#e9d9b4', L: '-10 -24', R: '8 -22' }) + parcel(c, 78, 72, 11, 10, '#c08a55')
      + who(c, 121, 95, 1, { skin: '#8d5a3c', hair: '#2f6b66', style: 'scarf', top: '#e0a43a', skirt: '#5a4a6a', apron: '#e9d9b4', L: '-6 -20', R: '10 -27' }) + parcel(c, 126, 71, 12, 10, '#a9683f') + G(134, 62, 1, 0, O(0, 0, 4.6, c('#3f8a52')) + S_('M-2 .2l1.500 1.800l2.700 -3.800', c('#f6eed9'), 1.3))
      + S_('M160 27L146 47M160 27V47M160 27L175 47', c('#c8413a'), 1.2) + B(147, 9, 26, 19, c('#fbf3df'), 1) + pin(c, 160, 11.4) + T(160, 18, 5, 'order', c('#38424d')) + T(160, 24.4, 5, 'paid', c('#38424d'))
      + [['pack', 146], ['bill', 160.5], ['tell', 175]].map(([t, x]) => B(x - 6.6, 48, 13.2, 47, c('#6b4630'), 0.8) + B(x - 5.2, 50, 10.4, 14, c('#3f281b'), 0.5) + B(x - 3.8, 51.6, 7.6, 9.6, c('#fbf3df'), 0.4) + S_(`M${x - 2.4} 54.200h4.800M${x - 2.4} 57h3.400`, c('#8b8f8c'), 0.8) + B(x - 5.4, 66.5, 10.8, 5.6, c('#f6eed9'), 0.4) + T(x, 70.8, 3.9, t, c('#38424d')) + B(x - 5.2, 75, 10.4, 17, c('#8a5433'), 0.5)).join('');
  } },

  // delivery. The same parcel comes twice; its number is in the book already, so the second changes nothing. What nobody can deliver is set aside.
  { unit: 'sd-u17-delivery', w: 187, lamps: [pend(58, 12, 0.75, '#c8553d'), pend(140, 12, 0.7, '#c8553d')], draw(c) {
    return shell(c, 187, { wall: '#7d6f9c', low: '#5d5079', tint: '#8c7fab' })
      + counter(c, 10, 114, 70) + parcel(c, 14, 70, 22, 21, '#c08a55', 'k7') + parcel(c, 41, 70, 22, 21, '#c08a55', 'k7') + S_('M20 42q11 -9 24 -3', c('#fff3d2'), 1.4) + S_('M41 36l4 3l-4.400 2.600', c('#fff3d2'), 1.4) + plate(c, 33, 31, 'again', 5.6)
      + G(96, 70, 1, 0, D('M-24 0L-20 -34H22L26 0z', c('#a03f2b')) + D('M-21 -2L-17.600 -32H19.600L23 -2z', c('#fbf3df')) + T(1, -25, 5, 'seen already', c('#8b6f4a')) + [['k5', -14], ['k6', -14], ['k7', -14]].map(([t], i) => (i === 2 ? B(-19, -11.6, 40, 8, c('#f0c04c'), 1, ' opacity=".8"') : '') + say(c, -14, -18.6 + i * 6.4, t, 5.6) + S_(`M4 ${-20.4 + i * 6.4}l1.800 2l3.600 -4.400`, c('#3f8a52'), 1.4)).join(''))
      + who(c, 136, 95, 1, { skin: '#d9a27a', hair: '#7a4a2a', style: 'curly', top: '#3f7d78', legs: '#38424d', L: '-15 -27', R: '8 -15' })
      + B(148, 33, 38, 4, c('#6b4630'), 0.8) + B(152, 37, 2.4, 5, c('#6b4630')) + B(180, 37, 2.4, 5, c('#6b4630')) + G(168, 33, 1, 0, D('M-13 0L-14 -14L-3 -17L12 -14L13 0z', c('#a9683f')) + S_('M-14 -14L0 -11L12 -14M0 -11V0', c('#7d4a2c'), 1) + S_('M-9 -9l5 5M-4 -9l-5 5', c('#c8413a'), 1.5) + S_('M6 -13l2 5l-3 3l2 4', c('#4a2b19'), 0.9)) + plate(c, 167, 47.5, 'set aside', 5) + B(152, 62, 30, 33, c('#a9683f'), 1) + N(3, (i) => B(154, 64.5 + i * 10, 26, 8, c('#c08a55'), 0.6) + O(167, 68.5 + i * 10, 1, c('#6b4630')));
  } },

  // real-time delivery. An open line is told the moment something comes; whoever only has the hatch must come and ask again and again.
  { unit: 'sd-u18-realtime', w: 187, lamps: [pend(56, 9, 0.65, '#e0a43a'), pend(148, 11, 0.7, '#e0a43a')], draw(c) {
    const jack = (i) => [22 + (i % 6) * 13.6, 25 + Math.floor(i / 6) * 10.5], on = [2, 7, 9, 16], cord = [['#c8413a', 28], ['#e0a43a', 48], ['#3f7d78', 68], ['#4b6fa5', 88]];
    return shell(c, 187, { wall: '#a86f5a', low: '#855242', tint: '#b87f6a' })
      + B(10, 14, 92, 81, c('#6b4630'), 2) + B(14, 18, 84, 36, c('#23303a'), 1) + N(18, (i) => { const [x, y] = jack(i); return O(x, y, 3, c('#4a5863')) + O(x, y, 1.6, c('#0f161b')) + O(x + 4.6, y - 3.4, 1.2, c(on.includes(i) ? '#ffd57e' : '#4a5863')); })
      + D('M8 62H104L108 69H4z', c('#c08a55')) + B(8, 69, 96, 26, c('#7d4a2c'), 1) + cord.map(([k, x], i) => { const [a, b] = jack(on[i]); return S_(`M${a} ${b}Q${(a + x) / 2 + 3} 60 ${x} 64`, c(k), 1.7) + O(a, b, 2, c(k)) + B(x - 1.6, 61, 3.2, 5, c(k), 0.8); }).join('') + plate(c, 56, 85, 'open lines', 6)
      + who(c, 110, 95, 0.95, { skin: '#e2b591', hair: '#2b2320', style: 'bun', top: '#4b6fa5', skirt: '#4a4456', L: '-15 -36', R: '8 -15' }) + G(110, 95, 0.95, 0, S_('M-5.400 -38a5.600 6.600 0 0 1 10.800 0', c('#23292e'), 1.2) + B(-6.6, -39.6, 2.6, 4.4, c('#23292e'), 1) + B(4, -39.6, 2.6, 4.4, c('#23292e'), 1))
      + B(130, 26, 54, 69, c('#e9d9b4'), 1.5) + B(134, 30, 46, 36, c('#2c3f4a')) + who(c, 162, 84, 0.95, { skin: '#c98d62', hair: '#8d9296', style: 'short', top: '#6f8f5e', beard: true, L: '-9 -17', R: '9 -17' }) + B(130, 64, 54, 5, c('#c08a55'), 1) + B(133, 69, 48, 26, c('#a9683f'), 1) + D('M136 33h34q2 0 2 2v7q0 2 -2 2h-12l1 4l-5 -4h-18q-2 0 -2 -2v-7q0 -2 2 -2z', c('#fbf3df')) + T(153, 40.4, 4, 'anything yet?', c('#38424d'))
      + N(5, (i) => S_(`M${140 + i * 6} 77v8`, c('#f6eed9'), 1.5)) + S_('M137 83.500L167 78.500', c('#f6eed9'), 1.5) + N(3, (i) => S_(`M${171 + i * 3.6} 77v8`, c('#f6eed9'), 1.5));
  } },

  // fan-out. A letter is copied into the box of every follower; the famous writer's hangs once on the board, and each comes to read it. The outbox is filled together with the ledger.
  { unit: 'sd-u19-data-flow', w: 187, lamps: [pend(44, 11, 0.7, '#3f7d78'), pend(150, 9, 0.6, '#3f7d78')], draw(c) {
    const boxes = N(12, (i) => { const x = 60 + (i % 4) * 14.6, y = 18 + Math.floor(i / 4) * 14.6; return B(x, y, 13, 13, c('#3f281b'), 0.6) + G(x + 6.5, y + 6, 1, (i * 13) % 14 - 7, letter(c, 0, 0, 0.68)) + B(x + 3, y + 10, 7, 2, c('#e0b24a'), 0.4); });
    return shell(c, 187, { wall: '#5d8f86', low: '#437068', tint: '#6d9f96' })
      + tube(c, 'M22 38H34', 6) + S_('M34 38Q46 24 58 24M34 38H58M34 38Q46 53 58 53', c('#f0dfae'), 1.8) + letter(c, 14, 36, 1.35, '#fbf3df', -6)
      + B(57, 15, 62, 48, c('#6b4630'), 1.5) + boxes + plate(c, 88, 11, 'a copy in each', 5)
      + slate(c, 128, 16, 50, 38) + sheet(c, 139, 21, 28, 22, '#f3d777') + pin(c, 153, 23) + letter(c, 153, 31.5, 1.15) + T(153, 41, 4.4, 'famous', c('#38424d')) + plate(c, 153, 62, 'one, to read', 5)
      + who(c, 134, 95, 0.72, { skin: '#8d5a3c', hair: '#1f1a18', style: 'curly', top: '#e0a43a', legs: '#2f3f4c', R: '9 -24' }) + who(c, 169, 95, 0.72, { skin: '#d9a27a', hair: '#a0522d', style: 'long', top: '#c8553d', skirt: '#4a4456', L: '-9 -24' })
      + B(6, 74, 98, 4, c('#c08a55'), 1) + B(10, 78, 3, 17, c('#7d4a2c')) + B(97, 78, 3, 17, c('#7d4a2c')) + G(30, 74, 1, 0, D('M-18 0L-15.500 -12H15.500L18 0z', c('#a03f2b')) + D('M-15.500 -1.400L-13.400 -11H13.400L15.500 -1.400z', c('#fbf3df')) + S_('M-11 -8h20M-11.500 -5h16', c('#8b8f8c'), 1)) + S_('M50 68h8M54 64v8', c('#fff3d2'), 1.5) + B(62, 62, 28, 12, c('#4b6fa5'), 1) + letter(c, 70, 61, 0.8, '#fbf3df', -10) + letter(c, 81, 61, 0.8, '#cfe0dc', 8) + B(62, 65, 28, 9, c('#5b82ba'), 1) + T(76, 71.4, 5, 'outbox', c('#f6eed9'));
  } },

  // availability. One lamp is out and the room is still lit, for the other hangs on a wire of its own. The one switch both hang on is ringed: that is what could still take all the light.
  { unit: 'sd-u20-availability', w: 187, lamps: [{ ...pend(150, 26, 1.25, '#e0a43a'), r: 170 }], draw(c) {
    return shell(c, 187, { wall: '#7a6a8f', low: '#5b4c70', tint: '#8979a0' })
      + S_('M93.500 52V18M93.500 18Q93.500 6 80 6H38V16M93.500 18Q93.500 6 107 6H150', c('#23292e'), 1.8) + D('M25.500 27Q27 15.500 38 15.500T50.500 27z', c('#6f7a80')) + E(38, 27, 12.5, 2, c('#4a5358')) + O(38, 29.5, 4, c('#8d9aa1')) + S_('M36 28l1.600 3l1.600 -2.600l1.200 2.600', c('#38424d'), 0.7) + G(38, 45, 1, -5, sheet(c, -12, -5.5, 24, 11, '#f3d777') + T(0, 2, 5.4, 'out', c('#a03228')))
      + B(80, 48, 27, 36, c('#4a5863'), 2) + B(83, 51, 21, 30, c('#c6d0d2'), 1) + B(90, 60, 7, 14, c('#38424d'), 1) + G(93.5, 67, 1, 0, B(-2.4, -13, 4.8, 13, c('#c8413a'), 1.6) + O(0, -13, 3.6, c('#e0553f'))) + T(93.5, 80, 3.9, 'on', c('#38424d')) + ring(c, 93.5, 66, 23, 25.5, '#ff6a4d', 2.4) + plate(c, 93.5, 38, 'both hang on this', 4.6)
      + B(126, 76, 52, 4, c('#c08a55'), 1) + B(130, 80, 3, 15, c('#7d4a2c')) + B(171, 80, 3, 15, c('#7d4a2c')) + B(132, 72, 22, 4, c('#fbf3df'), 0.5) + letter(c, 164, 72, 0.9, '#fbf3df', -5)
      + who(c, 48, 95, 1, { skin: '#a86f48', hair: '#23292e', style: 'short', top: '#4b6fa5', legs: '#2f3f4c', L: '-9 -30', R: '9 -15' }) + B(14, 54, 3, 41, c('#a9683f')) + B(30, 54, 3, 41, c('#a9683f')) + N(4, (i) => B(15, 60 + i * 9, 17, 2.4, c('#c08a55')));
  } },

  // resilience. A breaker opens and the fault stays behind it; the sand-glass says how long to wait and no longer; one flooded room, and its doors keep the others dry.
  { unit: 'sd-u21-resilience', w: 187, lamps: [pend(94, 11, 0.7, '#e0a43a')], draw(c) {
    return shell(c, 187, { wall: '#4f8078', low: '#3a655f', tint: '#5d9087' })
      + G(0, 9, 1, 0, B(10, 16, 70, 46, c('#38424d'), 2) + B(13, 19, 64, 40, c('#c6d0d2'), 1) + N(4, (i) => { const x = 22 + i * 15.4, open = i === 2; return S_(`M${x} 21v7M${x} 50v7`, c(open ? '#8d9aa1' : '#c99a3f'), 2) + B(x - 5, 28, 10, 22, c('#4a5863'), 1.2) + (open ? G(x, 45, 1, 42, B(-2, -13, 4, 14, c('#e0553f'), 1.2)) + O(x, 24, 1.6, c('#e0553f')) : B(x - 2, 31, 4, 14, c('#e9efe2'), 1.2) + O(x, 24, 1.6, c('#6fc07a'))); }) + plate(c, 53, 70, 'open: fails at once', 4.6))
      + G(101, 70, 1, 0, B(-10, -26, 20, 3.4, c('#8a5433'), 1) + B(-10, 1, 20, 3.4, c('#8a5433'), 1) + S_('M-8.400 -23V1M8.400 -23V1', c('#a9683f'), 1.6) + D('M-6.600 -22.600h13.200q0 8 -5.200 11.400q5.200 3.400 5.200 12h-13.200q0 -8.600 5.200 -12q-5.200 -3.400 -5.200 -11.400z', c('#e6f0ee'), ' opacity=".5"') + D('M-4.600 -18h9.200q-1 4 -4 6.400h-1.200q-3 -2.400 -4 -6.400z', c('#e0a43a')) + D('M-5.600 .6q.6 -5 5.600 -6t5.600 6z', c('#e0a43a')) + S_('M0 -12V-5', c('#e0a43a'), 0.9)) + B(88, 74.4, 26, 3.6, c('#c08a55'), 1) + B(99.5, 78, 3.4, 17, c('#7d4a2c'))
      + D('M122 34H184L178 90Q152 97 128 90z', c('#8a5433')) + D('M125.500 37H180.500L175.400 87.500Q152 93 130.600 87.500z', c('#e3cf9f')) + D('M141 37H156V91Q148 91.500 141 90z', c('#bfe0ec'), ' opacity=".5"') + D('M141 56q4 -3 7.500 0t7.500 0V91Q148 91.500 141 90z', c('#4b8fb5')) + S_('M141 37V90.500M156 37V91M168 37V89.500', c('#6b4630'), 2.6) + [[138, 62], [153, 62], [165, 62]].map(([x, y]) => B(x + 1.4, y, 3.4, 16, c('#c8553d'), 0.6) + O(x + 3, y + 8, 0.8, c('#f6eed9'))).join('') + S_('M146 44v3M150 42v3.600M152 47v3', c('#4b8fb5'), 1.2) + parcel(c, 131, 86, 7, 8) + parcel(c, 170, 86, 7, 7, '#a9683f') + plate(c, 152, 29, 'doors shut', 5);
  } },

  // coordination. Two hands of three are enough to choose who leads. The safe opens for the newer key; the old leader's, with the lower number, is refused.
  { unit: 'sd-u22-coordination', w: 187, lamps: [pend(54, 11, 0.7, '#c8553d'), pend(144, 11, 0.7, '#c8553d')], draw(c) {
    const key = (x, y, t, f, r = 0) => G(x, y, 1, r, O(0, 0, 7.4, c(f)) + O(0, 0, 5.2, c('#fbf3df')) + T(0, 2.4, 7, t, c('#38424d')) + S_('M7 0H22V4.500M17 0V4', c(f), 2.4));
    return shell(c, 187, { wall: '#93a9b5', low: '#6f8895', pat: 'd', tint: '#b4c5ce' })
      + who(c, 26, 92, 1.02, { skin: '#c98d62', hair: '#7a4b6b', style: 'scarf', top: '#e0a43a', L: '-8 -45', R: '8 -15' }) + who(c, 54, 92, 1.02, { skin: '#8d5a3c', hair: '#1f1a18', style: 'curly', top: '#c8553d', L: '-8 -45', R: '8 -15' }) + who(c, 82, 92, 1.02, { skin: '#e2b591', hair: '#8d9296', style: 'bald', top: '#4b6fa5', L: '-7 -17', R: '7 -17', glasses: true, beard: true })
      + hand(c, 17.6, 45.5, '#c98d62') + hand(c, 45.6, 45.5, '#8d5a3c') + D('M8 73H100L104 79H4z', c('#c08a55')) + B(7, 79, 94, 16, c('#7d4a2c'), 1) + plate(c, 54, 89, '2 of 3: elected', 6)
      + G(-10, 0, 1, 0, B(118, 36, 48, 56, c('#4a5863'), 2) + B(122, 40, 40, 48, c('#6b7a85'), 1.4) + O(136, 64, 9.5, c('#38424d')) + O(136, 64, 7.4, c('#c6d0d2')) + S_('M136 58v12M130 64h12', c('#4a5863'), 1.8) + B(152, 57, 6, 13, c('#c99a3f'), 1) + B(154.2, 60, 1.6, 6, c('#23292e'), 0.8) + B(122, 92, 8, 3.4, c('#38424d')) + B(154, 92, 8, 3.4, c('#38424d')) + key(177, 63, '8', '#e0a43a', 180).replace('>8<', ' transform="rotate(180)">8<')
      + G(142, 28, 1, 0, B(-24, -9.5, 48, 15, c('#f6eed9'), 1) + T(0, 0.4, 6.4, '8 opens it', c('#38424d')))) + key(177, 84, '7', '#8d9aa1', 180).replace('>7<', ' transform="rotate(180)">7<') + S_('M157 78l10 10M167 78l-10 10', c('#c8413a'), 2);
  } },

  // operations. The gauge measures, the bell calls somebody, the jar holds the minutes that may still go wrong this month, and one thread runs through every stamp of a letter's way.
  { unit: 'sd-u23-operations', w: 187, lamps: [pend(94, 9, 0.65, '#4b6fa5')], draw(c) {
    return shell(c, 187, { wall: '#c98a6b', low: '#a8614b', tint: '#d59a7c' })
      + O(40, 42, 27, c('#38424d')) + O(40, 42, 24, c('#f6eed9')) + S_('M22.500 52A20 20 0 0 1 40 22', c('#6fae7a'), 4.4) + S_('M40 22A20 20 0 0 1 56 30', c('#e0a43a'), 4.4) + S_('M56 30A20 20 0 0 1 57.500 52', c('#c8413a'), 4.4) + S_('M40 42L53.500 31', c('#38424d'), 2.2) + O(40, 42, 3, c('#38424d')) + T(40, 58, 5.6, 'slow: 2%', c('#38424d'))
      + S_('M66 34Q78 30 84 28', c('#23292e'), 1.2) + G(94, 38, 1, 0, B(-1.6, -14, 3.2, 5, c('#6b4630')) + D('M-11 6q2 -3 2 -8q0 -9 9 -9t9 9q0 5 2 8z', c('#e0b24a')) + O(0, 8, 2.6, c('#b8842a')) + S_('M-15 -4q-3 4 -1 8M15 -4q3 4 1 8', c('#fff3d2'), 1.3))
      + B(12, 76, 104, 4, c('#c08a55'), 1) + B(18, 80, 3, 15, c('#7d4a2c')) + B(106, 80, 3, 15, c('#7d4a2c'))
      + G(94, 76, 1, 0, B(-11, -20, 22, 20, c('#e6f0ee'), 2.4, ' opacity=".45"') + B(-10, -9.5, 20, 9, c('#e0a43a'), 2) + N(5, (i) => O(-7 + i * 3.6, -10 - (i % 2) * 1.2, 1.9, c('#f0c04c'))) + B(-9, -23, 18, 4, c('#8a5433'), 1)) + plate(c, 63, 88.5, 'may still fail: 43 min', 5)
      + slate(c, 122, 14, 58, 74) + [['door', 26], ['sort', 41], ['shelf', 56], ['out', 71]].map(([t, y], i) => G(134, y, 1, [-4, 3, -2, 5][i], B(-7, -6, 14, 12, c(['#c8553d', '#4b6fa5', '#e0a43a', '#3f7d78'][i]), 0.6) + B(-5.4, -4.4, 10.8, 8.8, c('#fbf3df'), 0.4) + O(0, 0, 2.6, c(['#c8553d', '#4b6fa5', '#e0a43a', '#3f7d78'][i]))) + say(c, 145, y + 2, t, 5.6, '#f4ecd8') + T(171, y + 2, 5.2, ['2', '5', '190', '3'][i], c(i === 2 ? '#ff9b86' : '#a9c0b4'))).join('') + S_('M134 18V26Q139 33 134 41T134 56T134 71V82', c('#ff6a4d'), 1.2) + T(163, 84, 4, 'ms', c('#a9c0b4'));
  } },

  // two classic designs. The machine takes a long address and gives a short ticket; the sieve says "surely not seen" or "perhaps seen", never "surely".
  { unit: 'sd-u24-core-cases', w: 150, lamps: [{ ...pend(44, 9, 0.6, '#3f7d78'), r: 150 }], draw(c) {
    return shell(c, 150, { wall: '#b7a5c0', low: '#8f7a9c', tint: '#c5b5cd' })
      + D('M2 25H40v16H2z', c('#fbf3df')) + T(19.5, 31.6, 3.8, 'shop.in/offers', c('#38424d')) + T(19.5, 37.6, 3.8, '/may/shoes?p=3', c('#38424d')) + B(36, 20, 36, 32, c('#4b6fa5'), 3) + B(40, 24, 28, 13, c('#f6eed9'), 1) + T(54, 33, 6.4, 'short', c('#38424d')) + O(46, 44.5, 3, c('#e0a43a')) + B(52, 42, 14, 5, c('#23303a'), 1) + S_('M72 32h7v-8', c('#c6d0d2'), 2.2) + O(79, 22.6, 2.4, c('#c8413a')) + G(59, 54.5, 1, 4, B(-10, -5, 20, 11, c('#f0c04c'), 1) + T(0, 2.9, 6.6, 'a7F', c('#38424d'))) + S_('M40 52v13M68 52v13', c('#38424d'), 2.4)
      + counter(c, 6, 80, 65)
      + who(c, 24, 88, 0.86, { skin: '#d9a27a', hair: '#5a3420', style: 'long', top: '#3f7d78', L: '-8 -14', R: '9 -20' }) + counter(c, 6, 80, 68)
      + B(93, 20, 52, 26, c('#6b4630'), 1.4) + B(95.4, 22.4, 47.2, 21.2, c('#d3a46a'), 0.6) + N(10, (i) => O(101.4 + (i % 5) * 8.8, 28 + Math.floor(i / 5) * 10, 3, c([1, 3, 7].includes(i) ? '#ffc940' : '#3a2418'))) + plate(c, 119, 16, 'seen before?', 5)
      + letter(c, 104, 53, 0.8, '#cfe0dc', -8) + S_('M104 48V41', c('#fff3d2'), 1.2, ' stroke-dasharray="1.500 1.800"')
      + B(94, 62, 24, 33, c('#a9683f'), 1) + B(121, 62, 24, 33, c('#a9683f'), 1) + D('M94 62h24l-3 5h-18z', c('#3f281b')) + D('M121 62h24l-3 5h-18z', c('#3f281b')) + T(106, 77, 4.8, 'surely', c('#f6eed9')) + T(106, 83.5, 4.8, 'not', c('#f6eed9')) + T(133, 80, 4.6, 'perhaps', c('#f6eed9'));
  } },

  // People on the move: letters wait with a place marked for each reader; a map in squares, where the nearest cab to Ada
  // stands just over a line; a driver who has been asked and has not answered.
  { unit: 'sd-u25-social-realtime', w: 300, lamps: [pend(84, 11, 0.7, '#3f7d78'), pend(214, 11, 0.7, '#c8553d')], draw(c) {
    const cab = (x, y, s = 1, r = 0) => G(x, y, s, r, B(-6, -2.6, 12, 4.8, c('#f0c04c'), 1.4) + B(-3, -5, 6.4, 3, c('#f0c04c'), 1.2) + B(-2, -4.4, 4.4, 2, c('#8fc0d2'), 0.4) + O(-3.4, 2.4, 1.3, c('#38424d')) + O(3.4, 2.4, 1.3, c('#38424d')));
    const marker = (x, t, k) => D(`M${x} 46l-3.600 6h7.200z`, c(k)) + plate(c, x, 60, t, 5, k, '#fbf3df');
    return shell(c, 300, { wall: '#c9925a', low: '#a87140', tint: '#d5a26c' })
      // the conversation, numbered; each of Amara's devices keeps its own place in it
      + B(6, 30, 76, 16, c('#6b4630'), 1.2) + N(5, (i) => B(8.4 + i * 14.6, 32, 13, 12, c('#3f281b'), 0.6) + letter(c, 14.9 + i * 14.6, 37, 0.66, i % 2 ? '#cfe0dc' : '#fbf3df') + T(14.9 + i * 14.6, 43.6, 3.6, 41 + i, c('#f6eed9')))
      + plate(c, 44, 24, 'one numbered list', 5.2) + marker(29, 'phone', '#4b6fa5') + marker(73, 'laptop', '#3f7d78')
      // the phone that is off: what it has not had waits for it
      + B(10, 74, 62, 4, c('#c08a55'), 1) + B(14, 78, 3, 17, c('#7d4a2c')) + B(66, 78, 3, 17, c('#7d4a2c')) + G(34, 73, 1, -8, B(-11, -5, 22, 9, c('#23292e'), 1.6) + B(-9, -3.4, 18, 5.6, c('#1c2a30'), 0.6)) + T(47, 67, 6, 'z', c('#fbf3df')) + T(52, 62, 4.6, 'z', c('#fbf3df')) + T(56, 58.6, 3.6, 'z', c('#fbf3df')) + plate(c, 34, 87, 'off for 3 days', 4.8)
      // the map, in squares: Ada stands by a line, and the nearest cab is just over it
      + B(94, 10, 116, 70, c('#6b4630'), 1.6) + B(97, 13, 110, 64, c('#e3cf9f'), 0.6) + D('M97 66Q120 56 136 63T180 68T207 57V77H97z', c('#8fc0d2')) + S_('M97 35H207M124.500 13V77', c('#fbf3df'), 2.4) + S_('M152 13V77M179.500 13V77M97 56H207', c('#fbf3df'), 1.4)
      + B(124.5, 13, 27.5, 43, c('#ffc940'), 0, ' opacity=".35"') + B(152, 13, 27.5, 43, c('#ffc940'), 0, ' opacity=".18"')
      + S_('M97 34.500H207M124.500 13V77M152 13V77M179.500 13V77M97 56H207', c('#8a6a4a'), 0.8, ' stroke-dasharray="3 2"')
      + E(146, 29, 15, 15, 'none', ` stroke="${c('#a03f2b')}" stroke-width="1.100" stroke-dasharray="2.600 2"`)
      + D('M146 32q-6 -6.600 -6 -10.600a6 6 0 0 1 12 0q0 4 -6 10.600z', c('#c8413a')) + O(146, 21.4, 2.2, c('#fbf3df')) + T(137, 20, 5.2, 'Ada', c('#6b2419'))
      + cab(158, 30) + E(158, 29.6, 9, 7, 'none', ` stroke="${c('#2f7a4a')}" stroke-width="1.300"`) + cab(132, 50) + cab(108, 24) + cab(192, 46) + cab(188, 22) + cab(114, 46) + cab(166, 66, 1, 8)
      + plate(c, 152, 86.6, 'ask the squares around', 5.4)
      // the driver, asked: the sand runs, and nothing comes back
      + D('M222 82q0 -6 5 -7l6 -10q2 -3 6 -3h26q4 0 6 3l7 10h7q6 0 6 6v10h-69z', c('#f0c04c')) + D('M236 66h14v9h-20zM254 66h10q2 0 3 1.600l5 7.400h-18z', c('#bcd8e2')) + B(250, 80, 8, 2, c('#b8842a'), 1) + O(235, 92, 6, c('#23292e')) + O(235, 92, 2.4, c('#aebbbd')) + O(279, 92, 6, c('#23292e')) + O(279, 92, 2.4, c('#aebbbd'))
      + who(c, 219, 95, 0.95, { skin: '#8d5a3c', hair: '#1f1a18', style: 'cap', top: '#4b6fa5', legs: '#2f3f4c', L: '-12 -20', R: '14 -30', beard: true })
      + G(232.5, 63, 1, 10, B(-4, -7.4, 8, 13, c('#23292e'), 1.4) + B(-3, -5.6, 6, 9, c('#ffe3a0'), 0.6) + T(0, 1, 5.4, '?', c('#38424d')))
      + D('M234 20h52q3 0 3 3v19q0 3 -3 3h-36l-10 11l2 -11h-8q-3 0 -3 -3V23q0 -3 3 -3z', c('#fbf3df')) + T(261, 30.6, 5.8, 'cab for Ada?', c('#38424d')) + T(261, 39.6, 5.2, 'no answer yet', c('#a03228'))
      + G(284, 63, 1, 0, B(-6, -11.4, 12, 2.2, c('#6b4630'), 0.6) + B(-6, 3, 12, 2.2, c('#6b4630'), 0.6) + D('M-4.600 -9.200h9.200q0 4.600 -3.400 6.200q3.400 1.800 3.400 6h-9.200q0 -4.200 3.400 -6q-3.400 -1.600 -3.400 -6.200z', c('#e6f0ee'), ' opacity=".8"') + D('M-3 -6.400h6l-3 3.400z', c('#e0a43a')) + D('M-3.800 3q.6 -3.600 3.800 -4.400t3.800 4.400z', c('#e0a43a')));
  } },

  // payments and bookings. Every sum stands in two columns, and the columns agree. The seat is only held, with the time the hold ends by itself.
  { unit: 'sd-u27-reliable-money', w: 150, lamps: [{ ...pend(75, 9, 0.6, '#c8553d'), r: 150 }], draw(c) {
    return shell(c, 150, { wall: '#5f7f6c', low: '#456250', tint: '#6f8f7c' })
      + counter(c, 4, 74, 74) + G(41, 73, 1, 0, D('M-35 1L-32 -44H32L35 1z', c('#8a3f30')) + D('M-32 -2L-29.400 -42H29.400L32 -2z', c('#fbf3df')) + S_('M0 -42V-2', c('#b9a987'), 0.9) + T(-15, -35, 5, 'from', c('#4b6fa5')) + T(15, -35, 5, 'to', c('#4b6fa5')) + S_('M-28.600 -32H28.600', c('#b9a987'), 0.8) + [['500', '500'], ['120', '120'], ['80', '80']].map(([a, b], i) => T(-15, -25 + i * 6.6, 5.8, a, c('#38424d')) + T(15, -25 + i * 6.6, 5.8, b, c('#38424d'))).join('') + S_('M-27 -9.400H-3M3 -9.400H27', c('#38424d'), 0.9) + T(-15, -3.4, 6.2, '700', c('#2f7a4a')) + T(15, -3.4, 6.2, '700', c('#2f7a4a')))
      + B(86, 14, 60, 56, c('#6b4630'), 1.5) + B(88.6, 16.6, 54.8, 50.8, c('#f6eed9')) + B(96, 19, 40, 4, c('#c8553d'), 1) + N(20, (i) => { const x = 94 + (i % 5) * 11, y = 28 + Math.floor(i / 5) * 9.6, held = i === 12; return D(`M${x - 3.6} ${y}h7.200v4q0 2 -2 2h-3.200q-2 0 -2 -2z`, c(held ? '#f0c04c' : [2, 3, 6, 7, 8, 14].includes(i) ? '#8b8f8c' : '#6fae7a')); }) + S_('M118 52Q122 62 124 74', c('#6b4630'), 0.8) + G(121, 81, 1, -4, B(-21, -7.500, 42, 15, c('#f0c04c'), 1) + O(-17.500, 0, 1.2, c('#6b4630')) + T(1.500, -0.8, 5, 'held until', c('#38424d')) + T(1.500, 5.4, 5.6, '12:10', c('#a03228')));
  } },

  // mock interviews. One question nobody has seen, an empty board, the whole time on the clock; afterwards five questions,
  // each answered with the minute of a sentence that was really said, or with nothing. There are no marks.
  { unit: 'sd-u28-mocks', w: 150, lamps: [{ ...pend(48, 10, 0.65, '#e0a43a'), r: 150 }], draw(c) {
    const five = [['asked', '4:00'], ['number', ''], ['build', '26:00'], ['broke', ''], ['gave up', '41:00']];
    return shell(c, 150, { wall: '#8a5f78', low: '#6c455d', tint: '#987088' })
      + S_('M22 95L30 60M88 95L80 60', c('#6b4630'), 2.8) + B(10, 20, 88, 46, c('#a9683f'), 1.5) + B(13, 23, 82, 40, c('#fbf8ee')) + S_('M20 29L30 27M22 33l5 -1', c('#e6e2d4'), 1.2) + B(12, 65.5, 84, 3, c('#c08a55'), 1) + B(30, 63.400, 10, 2.2, c('#c8413a'), 1) + B(44, 63.400, 10, 2.2, c('#4b6fa5'), 1)
      + G(54, 44, 1, -4, B(-17, -11, 34, 22, c('#e9d9b4'), 1) + S_('M-16.500 -10.500L0 2L16.500 -10.500', c('#b9a987'), 1.1) + O(0, 1.500, 4.6, c('#c8413a')) + T(0, 3.8, 6, '?', c('#f6eed9')))
      + dial(c, 121, 24, 12, 0, 45) + T(121, 44, 5, '45 min', c('#f6eed9'))
      + G(122, 70, 1, 3, sheet(c, -23, -21, 46, 43, '#f6eed9') + pin(c, 0, -19) + T(0, -12.6, 4.6, 'five questions', c('#38424d')) + S_('M-20 -10H20', c('#b9a987'), 0.7)
        + five.map(([q, at], i) => { const y = -4 + i * 5.8; return say(c, -20, y, `${i + 1} ${q}`, 4.4) + T(13.5, y, 4.4, at || '\u2013', c(at ? '#2f7a4a' : '#a03228')); }).join(''))
      + who(c, 68, 97, 0.86, { skin: '#c98d62', hair: '#1f1a18', style: 'short', top: '#4b6fa5', legs: '#2f3f4c', L: '-10 -24', R: '8 -15', glasses: true });
  } },
];
