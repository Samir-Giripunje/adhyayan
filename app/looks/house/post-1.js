// The post office, the house of System Design: the rooms of its first twelve units. Each room names its unit (`unit`), so it
// stays with that unit wherever it stands (houses.js). A request is a letter. In every
// room one thing explains the unit, and it is the largest thing there; what a room means stands over its drawing.
import { B, O, E, D, S_, T, G, N, shell, pend, pane, night } from './art.js';
import { letter, parcel, tube, mouth, counter, slate, sheet, pin, plate, say, ring, hand, who } from './post-kit.js';

export const POST_1 = [
  // finding the server. A name is looked up in the book and gives a number; the slip beside it holds the answer, until its date.
  { unit: 'sd-u0a-find-the-server', w: 250, lamps: [pend(70, 12, 0.75, '#c8553d'), pend(178, 12, 0.75, '#c8553d')], draw(c) {
    const names = [['news.in', 12], ['rail.in', 31], ['shop.in', 47], ['town.in', 9]];
    return shell(c, 250, { wall: '#4d7f86', low: '#365f66', pat: 'b' })
      + B(8, 14, 62, 46, c('#6b4630'), 1.5) + N(12, (i) => { const x = 11 + (i % 4) * 14.3, y = 16.6 + Math.floor(i / 4) * 14.2, n = 40 + i; return B(x, y, 12.8, 12.4, c('#3f281b'), 0.6) + ([1, 4, 7, 10].includes(i) ? letter(c, x + 6.4, y + 5, 0.66, i % 2 ? '#fbf3df' : '#cfe0dc', i % 3 ? -6 : 5) : '') + B(x + 2.6, y + 8.4, 7.6, 4, c(n === 47 ? '#f0c04c' : '#e9d9b4'), 0.4) + T(x + 6.4, y + 11.6, 3.6, n, c('#38424d')); })
      + counter(c, 72, 126, 74)
      + G(135, 72, 1, 0, D('M-58 1L-52 -47Q-26 -54 0 -46Q26 -54 52 -47L58 1Q26 -7 0 0Q-26 -7 -58 1z', c('#8a3f30')) + D('M-54 -2.500L-49 -46Q-24 -52 0 -44V-2Q-26 -9 -54 -2.500z', c('#fbf3df')) + D('M54 -2.500L49 -46Q24 -52 0 -44V-2Q26 -9 54 -2.500z', c('#f3e8cd')) + S_('M0 -44V-2', c('#b9a987'), 1)
        + B(-49, -25.6, 98, 9, c('#f0c04c'), 1, ' opacity=".75"') + names.map(([n, k], i) => say(c, -45, -37.4 + i * 9.4, n, 6.8) + T(26, -37.4 + i * 9.4, 7.6, k, c('#2f4a57')) + S_(`M-13 ${-39.4 + i * 9.4}H13`, c('#b9a987'), 0.8, ' stroke-dasharray="1 2.4"')).join(''))
      + G(214, 34, 1, 4, sheet(c, -17, -14, 34, 27, '#f3d777') + pin(c, 0, -12.4) + T(0, -3.4, 5.2, 'shop.in', c('#38424d')) + T(0, 3.6, 7, '47', c('#2f4a57')) + T(0, 10, 4.4, 'until 17:00', c('#a03228')))
      + who(c, 214, 95, 0.92, { skin: '#c98d62', hair: '#3a2a22', style: 'bun', top: '#c8553d', skirt: '#5a3a4a', L: '-13 -21', R: '8 -15' }) + letter(c, 200, 73, 0.9, '#fbf3df', -8);
  } },

  // talking to the server. One counter numbers the pieces and signs for each; the slot takes a postcard and signs for nothing. The sealed cover hides the letter, not the address.
  { unit: 'sd-u0b-talk-to-the-server', w: 250, lamps: [pend(132, 13, 0.7, '#3f7d78'), pend(216, 13, 0.7, '#3f7d78')], draw(c) {
    return shell(c, 250, { wall: '#c9a45e', low: '#9a7638', tint: '#d8b878' })
      + B(16, 14, 108, 11, c('#6b4630'), 1) + B(17.6, 15.6, 104.8, 7.8, c('#f6eed9'), 0.5) + T(70, 21.8, 6.4, 'numbered and signed for', c('#38424d'))
      + who(c, 44, 92, 0.95, { skin: '#d9a27a', hair: '#7a4a2a', style: 'cap', top: '#4b6fa5', L: '-10 -19', R: '13 -25', glasses: true })
      + counter(c, 14, 112, 68)
      + parcel(c, 64, 68, 15, 13, '#c08a55', '1') + parcel(c, 83, 68, 15, 13, '#a9683f', '2') + parcel(c, 102, 68, 15, 13, '#d0a06a', '3')
      + [71.5, 90.5, 109.5].map((x, i) => G(x, 44, 1, [-5, 4, -3][i], sheet(c, -7, -6, 14, 12) + T(-2.6, 2.6, 6.6, i + 1, c('#38424d')) + S_('M1.200 .4l1.600 1.800l2.800 -4', c('#3f8a52'), 1.3))).join('') + S_('M62 36Q90 41 119 36', c('#6b4630'), 0.9)
      + B(24, 63, 12, 5, c('#38424d'), 1)
      + B(140, 14, 46, 11, c('#6b4630'), 1) + B(141.6, 15.6, 42.8, 7.8, c('#f6eed9'), 0.5) + T(163, 21.8, 6.4, 'postcards', c('#38424d'))
      + B(143, 34, 40, 61, c('#b8412c'), 3) + B(143, 34, 40, 7, c('#8f3222'), 3) + B(149, 47, 28, 4.4, c('#3a1c16'), 1.5) + B(151, 58, 24, 14, c('#c85a44'), 1) + T(163, 67, 3.7, 'no receipt', c('#f6eed9'))
      + G(159, 44, 1, -9, B(-7, -4.8, 14, 9.6, c('#fbf3df'), 0.6) + B(-7, -4.8, 6, 9.6, c('#8fb0c0'), 0.6)) + G(173, 29.5, 1, 16, B(-7, -4.8, 14, 9.6, c('#fbf3df'), 0.6) + B(-7, -4.8, 6, 9.6, c('#c8a05a'), 0.6))
      + D('M194 74h44l-5 21h-34z', c('#8a5433')) + B(191, 70, 50, 5, c('#c08a55'), 1)
      + G(216, 52, 1, 0, B(-22, -16, 44, 32, c('#fbf3df'), 1.2) + S_('M-21.400 -15.400L0 2L21.400 -15.400', c('#b9a987'), 1.3) + O(0, 1, 6, c('#a02f28')) + O(0, 1, 4, c('#c8413a')) + S_('M-2 1h4M0 -1v4', c('#f6dcc0'), 0.9) + T(0, 13, 4.6, 'to: shop.in', c('#38424d')));
  } },

  // speed. Two tubes: how long the way is and how wide it is are two things. The letter in the wide tube arrives with many others, not sooner because it is wide.
  { unit: 'sd-u1-speed-and-apis', w: 250, lamps: [pend(36, 11, 0.7, '#3f7d78'), pend(214, 11, 0.7, '#3f7d78')], draw(c) {
    const long = 'M252 24H66Q56 24 56 32T66 40H176Q186 40 186 47';
    return shell(c, 250, { wall: '#b7604d', low: '#8e4536', pat: 's', tint: '#c4705c' })
      + tube(c, long, 7.4) + [226, 178, 130, 84].map((x) => letter(c, x, 24, 0.52)).join('') + [92, 148].map((x) => letter(c, x, 40, 0.52)).join('')
      + mouth(c, 186, 49, 13, 7) + letter(c, 186, 60, 0.7, '#fbf3df', 12)
      + D('M168 70h36l-4 25h-28z', c('#a9683f')) + S_('M170 77h32M171 84h30', c('#7d4a2c'), 1.2) + letter(c, 181, 68.5, 0.7, '#cfe0dc', -12) + letter(c, 192, 69, 0.7, '#fbf3df', 9)
      + tube(c, 'M-20 66H50', 25) + B(48, 51, 7, 30, c('#c99a3f'), 1.5) + N(9, (i) => letter(c, 2 + (i % 3) * 17, 58 + Math.floor(i / 3) * 8, 0.8, ['#fbf3df', '#cfe0dc', '#f0dfae'][(i * 2) % 3], (i % 2) * 6 - 3))
      + letter(c, 64, 62, 0.85, '#fbf3df', 14) + letter(c, 68, 71, 0.85, '#cfe0dc', -10) + letter(c, 62, 79, 0.85, '#f0dfae', 22)
      + D('M58 82h38l-4 13h-30z', c('#a9683f')) + N(4, (i) => letter(c, 66 + i * 8, 82 - (i % 2) * 2, 0.8, i % 2 ? '#fbf3df' : '#cfe0dc', i * 7 - 10))
      + G(132, 71, 1, 0, B(-3, -26, 6, 5, c('#c99a3f'), 1) + O(0, 0, 21, c('#c99a3f')) + O(0, 0, 17.6, c('#f6eed9')) + D('M0 0L0 -15.500A15.500 15.500 0 0 1 11.400 10.500z', c('#e8a08e')) + N(12, (i) => { const a = i * Math.PI / 6; return S_(`M${(Math.sin(a) * 14).toFixed(1)} ${(-Math.cos(a) * 14).toFixed(1)}L${(Math.sin(a) * 16).toFixed(1)} ${(-Math.cos(a) * 16).toFixed(1)}`, c('#38424d'), 1.1); }) + S_('M0 0L10.600 9.800', c('#c8413a'), 1.6) + O(0, 0, 2, c('#38424d')) + D('M-13 20h26l3 4h-32z', c('#7d4a2c')))
      + who(c, 226, 95, 0.86, { skin: '#8d5a3c', hair: '#1f1a18', style: 'curly', top: '#e0a43a', legs: '#4a5863', L: '-13 -26', R: '9 -15' }) + letter(c, 211, 72, 0.7, '#fbf3df', -6);
  } },

  // the interview. A tiny wish on a slip becomes a filled-in form: who, how many, how fast, and what stays out.
  { unit: 'sd-u2-framework', w: 250, lamps: [pend(58, 13, 0.75, '#e0a43a'), pend(194, 13, 0.75, '#e0a43a')], draw(c) {
    const row = (y, q, a, out) => say(c, 87, y, q, 6.4, '#4b6fa5') + say(c, 134, y, a, 6.4) + (out ? S_(`M132 ${y - 2.2}H${134 + a.length * 3.9 + 2}`, c('#c8413a'), 1.4) : '');
    return shell(c, 250, { wall: '#7d8f6a', low: '#5b6d49', tint: '#8d9f79' })
      + G(56, 38, 1, -5, sheet(c, -14, -9, 28, 18, '#f3d777') + pin(c, 0, -7.4) + T(0, 0.6, 4.6, 'make us', c('#38424d')) + T(0, 6, 4.6, 'an app', c('#38424d')))
      + S_('M88 96L98 62M162 96L152 62', c('#7d4a2c'), 3.2) + B(76, 7, 98, 68, c('#6b4630'), 1.5) + B(79, 10, 92, 62, c('#fbf3df'), 0.8) + B(112, 4.6, 26, 5.6, c('#c99a3f'), 1.2)
      + row(20.5, 'who', 'readers') + row(31, 'how many', '2 million') + row(41.500, 'how fast', 'in 0.2 s') + S_('M86 46.500H165', c('#d9c7a0'), 0.8) + row(55, 'not now', 'chat', 1) + row(65.500, '', 'video', 1)
      + who(c, 196, 95, 1, { skin: '#e0b08a', hair: '#8d9296', style: 'long', top: '#8a4a5e', skirt: '#4a4456', L: '-24 -31', R: '8 -14', glasses: true }) + G(171, 62, 1, 40, B(-1, -9, 2, 11, c('#e0a43a'), 0.4) + D('M-1 2h2l-1 2.600z', c('#38424d')))
      + B(26, 70, 42, 4, c('#c08a55'), 1) + B(29, 74, 3, 21, c('#7d4a2c')) + B(62, 74, 3, 21, c('#7d4a2c')) + N(3, (i) => sheet(c, 34 + i * 1.5, 67 - i * 1.6, 22, 3)) + B(59, 62, 5, 8, c('#c8553d'), 1) + S_('M60.500 62v-6M62.500 62v-7.500', c('#e0a43a'), 1.2);
  } },

  // estimation. Weigh one letter, count in tens: the sack is near enough to a thousand.
  { unit: 'sd-u3-estimation', w: 250, lamps: [pend(54, 13, 0.75, '#c8553d'), pend(190, 13, 0.75, '#c8553d')], draw(c) {
    return shell(c, 250, { wall: '#5f7f9c', low: '#46637e', tint: '#7090ac' })
      + slate(c, 14, 14, 84, 42) + say(c, 21, 26, '1 letter', 6.4, '#f0dfae') + say(c, 66, 26, '20 g', 6.4, '#f4ecd8') + say(c, 21, 36.500, '1 sack', 6.4, '#f0dfae') + say(c, 62, 36.500, '≈20 kg', 6.4, '#f4ecd8') + S_('M20 40.500H92', c('#f4ecd8'), 0.7) + say(c, 21, 50, 'about 1,000', 7.6, '#ffd98f')
      + B(108, 84, 62, 11, c('#4a5863'), 2) + B(102, 79, 74, 6, c('#8d9aa1'), 1.5) + B(168, 32, 6, 50, c('#4a5863'), 1) + O(171, 26, 13, c('#38424d')) + O(171, 26, 10.8, c('#f6eed9')) + S_('M171 26L176.500 18.500', c('#c8413a'), 1.6) + D('M174 16.200a10 10 0 0 1 6 5.400l-2.800 1.300a7 7 0 0 0 -4.200 -3.800z', c('#9fc49a')) + O(171, 26, 1.4, c('#38424d'))
      + D('M112 79q-7 -24 9 -38q-3 -4 -1 -7q14 5 28 0q2 3 -1 7q16 14 9 38z', c('#d8bd8a')) + S_('M121 41q13 5 26 0', c('#8a5433'), 2.2) + S_('M118 62q3 8 1 15M150 60q-3 9 -1 17', c('#b99a63'), 1.2) + letter(c, 126, 33, 0.9, '#fbf3df', -18) + letter(c, 141, 32, 0.9, '#cfe0dc', 14) + letter(c, 133, 29, 0.9, '#fbf3df', 4)
      + B(184, 72, 62, 4, c('#c08a55'), 1) + B(188, 76, 3, 19, c('#7d4a2c')) + B(238, 76, 3, 19, c('#7d4a2c'))
      + D('M188 72l3 -5h16l3 5z', c('#4a5863')) + B(190, 63.500, 18, 2, c('#c6d0d2'), 1) + letter(c, 199, 59.500, 0.95) + [['1', 213, 5], ['10', 220, 6.5], ['100', 228.7, 8], ['1,000', 240, 10]].map(([t, x, r]) => D(`M${x - r * 0.42} 72v${-r * 1.1}h${r * 0.84}v${r * 1.1}z`, c('#c99a3f')) + O(x, 72 - r * 1.3, r * 0.26, c('#c99a3f')) + T(x, 84, 3.5, t, c('#f6eed9'))).join('')
      + who(c, 92, 95, 0.9, { skin: '#a86f48', hair: '#23292e', style: 'turban', top: '#c98a3a', L: '-9 -15', R: '15 -29', beard: true });
  } },

  // from design to a timed answer. The whole plan is on the board, and its narrowest door is ringed; the clock has its forty-five minutes in slices.
  { unit: 'sd-u4-design-flow', w: 250, lamps: [pend(64, 11, 0.7, '#3f7d78'), pend(186, 11, 0.7, '#3f7d78')], draw(c) {
    const cut = (a, b, f) => { const p = (k) => `${(Math.sin(k * Math.PI / 30) * 13).toFixed(1)} ${(-Math.cos(k * Math.PI / 30) * 13).toFixed(1)}`; return D(`M0 0L${p(a)}A13 13 0 ${b - a > 30 ? 1 : 0} 1 ${p(b)}z`, c(f)); };
    return shell(c, 250, { wall: '#c98a6b', low: '#a8614b', tint: '#d59a7c' })
      + S_('M66 96L76 66M164 96L154 66M115 96V66', c('#6b4630'), 3) + D('M52 72L58 12H172L178 72z', c('#8a5433')) + D('M56 69L61.500 15H168.500L174 69z', c('#2f5f86'))
      + N(9, (i) => S_(`M${64 + i * 12} 15L${58.5 + i * 14} 69`, c('#6f97b8'), 0.4, ' opacity=".6"')) + N(4, (i) => S_(`M59 ${26 + i * 11}H171`, c('#6f97b8'), 0.4, ' opacity=".6"'))
      + S_('M70 24H96V60H68zM96 30H136M96 52H112M122 52H136M136 24H162L164 60H136V24', c('#eaf2f6'), 1.7) + S_('M96 38V44M136 38V44', c('#2f5f86'), 2.4)
      + T(82, 45, 5.6, 'in', c('#eaf2f6')) + T(116, 43, 5.6, 'sort', c('#eaf2f6')) + T(150, 45, 5.6, 'out', c('#eaf2f6')) + ring(c, 117, 52, 9, 6.4, '#ff6a4d', 2.2)
      + G(208, 34, 1, 0, O(0, 0, 17, c('#38424d')) + O(0, 0, 15, c('#f6eed9')) + cut(0, 5, '#e0a43a') + cut(5, 15, '#3f7d78') + cut(15, 35, '#4b6fa5') + cut(35, 45, '#c8553d') + S_('M0 0V-13', c('#38424d'), 1.6) + O(0, 0, 1.8, c('#38424d')) + T(-6.4, -4.6, 5.4, '45', c('#38424d')))
      + who(c, 200, 95, 0.92, { skin: '#e2b591', hair: '#a0522d', style: 'short', top: '#6f8f5e', legs: '#4a4038', L: '-27 -30', R: '9 -14' }) + G(173, 66, 1, 60, B(-1, -9, 2, 10, c('#e0a43a'), 0.4) + D('M-1 1h2l-1 2.600z', c('#38424d')))
      + B(22, 66, 20, 29, c('#a9683f'), 1) + N(3, (i) => B(24, 69 + i * 8.6, 16, 6.4, c('#c08a55'), 0.6) + O(32, 72.2 + i * 8.6, 0.9, c('#6b4630'))) + G(30, 62, 1, -6, B(-10, -3, 24, 5, c('#eaf2f6'), 2.4) + O(14, -0.500, 2.4, c('#bcd0dc')));
  } },

  // load balancing. Any counter may serve anyone, because what must be remembered lies in one drawer all three reach. The second sorter waits for the day the first one fails.
  { unit: 'sd-u5-scale-out', w: 250, lamps: [pend(56, 12, 0.7, '#e0a43a'), pend(172, 12, 0.7, '#e0a43a')], draw(c) {
    const sorter = (x, y, on) => D(`M${x - 13} ${y}h26l-4 15h-18z`, c(on ? '#4a5863' : '#7c8a92')) + O(x, y + 7.4, 5.2, c('#f6eed9')) + (on ? S_(`M${x} ${y + 7.4}l3.400 -3`, c('#c8413a'), 1.5) : S_(`M${x} ${y + 7.4}v-4.400`, c('#8b8f8c'), 1.2)) + O(x, y + 7.4, 1, c('#23292e'));
    const way = 'M62 48V54Q62 60 74 60H92M62 54Q62 50 92 40M62 54Q64 82 92 80', men = [[114, '#c8553d', { skin: '#d9a27a', hair: '#5a3420', style: 'cap' }], [160, '#3f7d78', { skin: '#8d5a3c', hair: '#1f1a18', style: 'cap' }], [206, '#4b6fa5', { skin: '#c98d62', hair: '#2b2320', style: 'cap', glasses: true }]];
    return shell(c, 250, { wall: '#c9a45e', low: '#9a7638', tint: '#d8b878' })
      + tube(c, 'M-20 18H52Q62 18 62 28V30') + mouth(c, 62, 30, 16, 6) + sorter(62, 33, 1) + sorter(28, 33, 0) + plate(c, 28, 57, 'waiting', 4.8)
      + S_(way, c('#6f8791'), 5) + S_(way, c('#dfe9e4'), 1.4, ' opacity=".6"') + letter(c, 78, 46, 0.7, '#fbf3df', -14) + letter(c, 81, 60, 0.7, '#cfe0dc', 0) + letter(c, 76, 77.5, 0.7, '#fbf3df', 14)
      + men.map(([x, f, o]) => who(c, x, 92, 0.86, { ...o, top: f, L: '-11 -20', R: '11 -20' })).join('')
      + men.map(([x], i) => B(x - 15, 22, 30, 11, c('#6b4630'), 1) + B(x - 13.5, 23.5, 27, 8, c('#f6eed9')) + T(x, 30.2, 7, i + 1, c('#38424d')) + N(2, (k) => S_(`M${x + (k ? 20 : -20)} 34V68`, c('#e9d9b4'), 1.6))).join('')
      + D('M92 68H230L234 74H88z', c('#c08a55')) + B(90, 74, 142, 21, c('#7d4a2c'), 1) + B(96, 77.5, 130, 13, c('#c08a55'), 1) + N(21, (i) => B(101 + i * 5.8, 74 - (i * 7) % 3, 4.6, 7, c(['#fbf3df', '#cfe0dc', '#f0dfae'][i % 3]), 0.4)) + B(96, 80.5, 130, 11.5, c('#a9683f'), 1) + B(136, 83, 50, 6.8, c('#f6eed9'), 0.8) + T(161, 88.3, 5, 'one drawer', c('#38424d'))
      + men.map(([x], i) => N([2, 3, 2][i], (k) => B(x - 6 + k * 0.8, 67 - k * 1.8, 12, 1.8, c(k % 2 ? '#fbf3df' : '#cfe0dc'), 0.4))).join('');
  } },

  // the edge. At the window copies of the cards many ask for; one door with a porter for the rest; and a board that says who works in which room now.
  { unit: 'sd-u6-edge-gateway', w: 250, lamps: [pend(58, 11, 0.7, '#c8553d'), pend(158, 11, 0.7, '#c8553d')], draw(c, m) {
    const nt = night(m), at = [['letters', '4'], ['parcels', '7'], ['money', '2']];
    return shell(c, 250, { wall: '#5d8f86', low: '#437068', tint: '#6d9f96' })
      + pane(c, m, 8, 16, 34, 40) + B(26, 60, 62, 35, c('#c8553d'), 1.5) + N(6, (i) => B(26 + i * 10.4, 22, 5.2, 11, c('#f6eed9'))) + B(26, 21, 62, 3, c('#8f3222'), 1) + N(6, (i) => D(`M${26 + i * 10.4} 33h5.200a2.600 2.600 0 0 1 -5.200 0z`, c('#f6eed9')) + D(`M${31.2 + i * 10.4} 24h5.200v9a2.600 2.600 0 0 1 -5.200 0z`, c('#c8553d'))) + B(27, 36, 2.6, 26, c('#6b4630')) + B(84.4, 36, 2.6, 26, c('#6b4630'))
      + N(2, (r) => B(30, 47.5 + r * 12, 54, 1.8, c('#6b4630')) + N(4, (i) => G(37 + i * 13.4, 42.6 + r * 12, 1, 0, B(-5.4, -4.4, 10.8, 9, c(['#8fb0c0', '#e0b24a', '#9fc49a', '#d9a0a0'][i]), 0.6) + D('M-5.400 4.600v-3l3.600 -3l2.600 2l3 -3.400l1.600 2v5.400z', c(['#4b6fa5', '#a9683f', '#3f7d78', '#8a4a5e'][i]))))) + plate(c, 57, 78, 'copies', 6.4) + B(24, 60, 66, 3.6, c('#c08a55'), 1)
      + B(104, 22, 38, 73, c('#e9d9b4'), 1.5) + B(108, 26, 30, 69, nt ? '#0d2230' : '#eaf2ea') + D('M108 26l11 6v66l-11 -3z', c('#7d4a2c')) + O(116, 64, 1.2, c('#e0b24a')) + B(106, 11, 34, 9, c('#38424d'), 1) + T(123, 17.8, 6, 'way in', c('#f6eed9')) + letter(c, 130, 55, 0.85, '#fbf3df', -8) + letter(c, 128, 70, 0.7, '#cfe0dc', 8)
      + who(c, 153, 95, 1, { skin: '#c98d62', hair: '#2b2320', style: 'cap', top: '#2f4a68', legs: '#1d2c3c', L: '-14 -24', R: '7 -15', beard: true })
      + slate(c, 170, 20, 60, 52) + T(200, 30.5, 5.6, 'who is where', c('#f0dfae')) + S_('M176 33.500H224', c('#f4ecd8'), 0.6) + at.map(([n, k], i) => say(c, 176, 42.5 + i * 10, n, 5.8, '#f4ecd8') + B(212, 37 + i * 10, 11, 7.4, c(i === 1 ? '#f0c04c' : '#f6eed9'), 0.6) + T(217.5, 42.8 + i * 10, 5.8, k, c('#38424d'))).join('') + S_('M184 72l-5 23M216 72l5 23', c('#6b4630'), 2.6);
  } },

  // rate limiting. The tap gives one token at a time; a full glass runs over, and an empty one means: come back later. Each letter costs a token.
  { unit: 'sd-u7-protect-assemble', w: 250, lamps: [pend(48, 13, 0.75, '#e0a43a'), pend(206, 13, 0.75, '#e0a43a')], draw(c) {
    const coin = (x, y, r = 0) => G(x, y, 1, r, E(0, 0, 4.4, 3, c('#b8842a')) + E(0, -0.9, 4.4, 3, c('#f0c04c')) + E(0, -0.9, 2.6, 1.6, 'none', ` stroke="${c('#b8842a')}" stroke-width=".7"`));
    return shell(c, 250, { wall: '#8a5f78', low: '#6c455d', tint: '#987088' })
      + tube(c, 'M118 -30V8', 7) + B(108, 7, 20, 7, c('#c99a3f'), 1.5) + B(113.5, 13, 9, 7, c('#c99a3f'), 1) + S_('M128 10.500h7M135 6v9', c('#c99a3f'), 2.4) + coin(118, 25, 20) + plate(c, 84, 14, '1 a second', 5.4)
      + D('M96 34h44l-5 41h-34z', c('#dfeeea'), ' opacity=".32"') + N(20, (i) => { const r = Math.floor(i / 4); return coin(105.5 + (i % 4) * 8.2 + (r % 2) * 1.4, 71 - r * 7.6, (i * 37) % 24 - 12); }) + S_('M96 34l5 41h34l5 -41', c('#eef6f2'), 1.8) + S_('M102 40l3 28', c('#ffffff'), 1.6, ' opacity=".6"')
      + coin(143.5, 35, 30) + coin(149, 52, 55) + S_('M146 40q3 3 3.400 7', c('#fff3d2'), 1) + coin(152, 73) + coin(93, 73.5, 8) + counter(c, 76, 84, 75)
      + B(176, 52, 13, 43, c('#4a5863'), 2) + B(178.5, 57, 8, 2.6, c('#1c242b'), 1) + G(182.500, 68, 1, 0, S_('M0 0L22 -7M0 0L20 9M0 0L-11 12', c('#aebbbd'), 3) + O(0, 0, 4, c('#8d9aa1'))) + coin(182.5, 51.4, 0) + plate(c, 194, 44, '1 letter, 1 token', 4.8)
      + who(c, 220, 95, 0.95, { skin: '#a86f48', hair: '#4b6fa5', style: 'scarf', top: '#e0a43a', skirt: '#7a5a2e', L: '-13 -21', R: '9 -20' }) + letter(c, 230, 74, 0.85, '#fbf3df', 10)
      + G(46, 47, 1, -3, sheet(c, -27, -13, 54, 26, '#f6eed9') + pin(c, 0, -11) + T(0, -1.5, 5.4, 'glass empty?', c('#38424d')) + T(0, 7, 5.4, 'come later', c('#a03228')));
  } },

  // cache. Copies stand on the small shelf by the counter, each with its time; the originals are down in the archive, a long way off.
  { unit: 'sd-u8-cache-fundamentals', w: 250, lamps: [pend(122, 12, 0.75, '#3f7d78'), { x: 206, y: 62, r: 0, body: (c) => S_('M206 46v6', c('#c99a3f'), 1.6) + B(203, 52, 6, 9, c('#c99a3f'), 1), flame: () => O(206, 64, 3, '#fff6da') }], draw(c) {
    return shell(c, 250, { wall: '#b7604d', low: '#8e4536', pat: 's', tint: '#c4705c' })
      + B(28, 18, 74, 46, c('#6b4630'), 1.5) + B(30.5, 20.5, 69, 41, c('#4a2b19')) + [33, 47, 61].map((y, r) => B(29, y, 72, 2.4, c('#a9683f'), 0.5) + N(5, (i) => (r === 1 && i === 3 ? '' : letter(c, 38 + i * 13.6, y - 4.8, 0.78, (i + r) % 3 ? '#fbf3df' : '#f0c04c') + (G(41 + i * 13.6, y - 1.6, 1, 5, B(-4.6, -2.8, 9.2, 5.6, c('#c8413a'), 0.6) + T(0, 1.3, 3.9, '5m', c('#f6eed9'))))))).join('') + plate(c, 65, 14, 'copies', 6)
      + counter(c, 14, 116, 70) + S_('M36 70q0 -6 6 -6t6 6', c('#e0b24a'), 1.2) + D('M35 70q0 -7 7 -7t7 7z', c('#f0c04c')) + O(42, 62.4, 1.3, c('#f0c04c')) + letter(c, 74, 67, 1, '#fbf3df', -8)
      + who(c, 114, 95, 0.96, { skin: '#d9a27a', hair: '#2b2320', style: 'long', top: '#4b6fa5', L: '-19 -31', R: '9 -15' }) + G(95, 66, 1, 8, letter(c, 0, 0, 0.8, '#fbf3df'))
      + B(150, 24, 88, 71, c('#e9d9b4'), 2) + B(154, 28, 80, 67, c('#1c2a30')) + N(8, (i) => B(154 + i * 9.6, 52 + i * 5.6, 80 - i * 9.6, 5.8, c(i % 2 ? '#7d6a58' : '#8d7965'))) + S_('M158 42L230 84', c('#c99a3f'), 1.8) + N(6, (i) => S_(`M${164 + i * 12} ${46 + i * 7}v9`, c('#c99a3f'), 1.2))
      + B(162, 30, 64, 11, c('#f6eed9'), 1) + T(194, 38, 7, 'to the archive', c('#38424d')) + letter(c, 172, 46, 0.6, '#fbf3df', 20);
  } },

  // write strategies. One counter, three ways down to the archive: to the shelf and the archive at once; to the shelf, and to the archive later; past the shelf. What lies in the tray can be lost.
  { unit: 'sd-u9-write-strategies', w: 250, lamps: [pend(28, 12, 0.7, '#c8553d'), pend(188, 32, 0.65, '#c8553d')], draw(c) {
    const lane = (y, d) => tube(c, d, 5.6) + O(62, y, 4.6, c('#f6eed9'));
    return shell(c, 250, { wall: '#4f6f93', low: '#3a5677', pat: 'd', tint: '#7492b4' })
      + lane(24, 'M62 24H103M84 24Q90 11 104 11H216') + lane(47, 'M62 47H103') + lane(70, 'M62 70H92Q100 70 100 77T110 84H216')
      + ['1', '2', '3'].map((t, i) => T(62, 26.2 + i * 23, 6.4, t, c('#38424d'))).join('')
      + letter(c, 74, 24, 0.6) + letter(c, 156, 11, 0.6) + letter(c, 78, 47, 0.6, '#cfe0dc') + letter(c, 80, 70, 0.6, '#f0dfae') + letter(c, 168, 84, 0.6, '#f0dfae')
      + B(104, 17, 36, 54, c('#6b4630'), 1.5) + B(106.5, 19.5, 31, 49, c('#4a2b19')) + [32, 48, 65].map((y, r) => B(105, y, 34, 2.2, c('#a9683f'), 0.4) + N(2, (i) => letter(c, 114.5 + i * 14, y - 4.4, 0.72, (i + r) % 2 ? '#fbf3df' : '#cfe0dc'))).join('') + plate(c, 122, 76.500, 'shelf', 5.2)
      + tube(c, 'M140 47H156', 5.6) + D('M154 46h30l-3 12h-24z', c('#a9683f')) + letter(c, 164, 45, 0.7, '#cfe0dc', -10) + letter(c, 174, 44.5, 0.7, '#fbf3df', 8) + plate(c, 169, 55.6, 'later', 5) + S_('M186 52H206', c('#fff3d2'), 1.6, ' stroke-dasharray="2.500 3"') + S_('M203 49l4 3l-4 3', c('#fff3d2'), 1.6)
      + B(208, 4, 36, 91, c('#4a5863'), 1.5) + N(5, (i) => B(211, 15 + i * 15.6, 30, 13, c('#6b7a85'), 0.8) + B(221, 20.5 + i * 15.6, 10, 2.2, c('#c6d0d2'), 1)) + B(208, 4, 36, 9, c('#f6eed9'), 1) + T(226, 10.8, 6, 'archive', c('#38424d'))
      + who(c, 34, 95, 0.96, { skin: '#8d5a3c', hair: '#1f1a18', style: 'bun', top: '#e0a43a', skirt: '#8a4a2e', L: '-9 -16', R: '18 -28' }) + D('M42 70h12v25h-12z', c('#7d4a2c')) + B(39, 68, 18, 4, c('#c08a55'), 1);
  } },

  // eviction and hot keys. When the shelf is full, the copy nobody has asked for the longest goes (its original stays in the archive). Many want the same card: one runs for it, the others wait.
  { unit: 'sd-u10-scaling-caches', w: 250, lamps: [pend(66, 12, 0.75, '#e0a43a'), pend(182, 12, 0.75, '#e0a43a')], draw(c) {
    return shell(c, 250, { wall: '#93a9b5', low: '#6f8895', pat: 'd', tint: '#b4c5ce' })
      + B(46, 16, 70, 50, c('#6b4630'), 1.5) + B(48.5, 18.5, 65, 45, c('#4a2b19')) + [32, 47.5, 63].map((y, r) => B(47, y, 68, 2.2, c('#a9683f'), 0.4) + N(5, (i) => (r === 1 && i === 0 ? '' : B(50.6 + i * 12.8, y - 11, 10.6, 11, c(['#e0b24a', '#8fb0c0', '#9fc49a', '#d9a0a0', '#fbf3df'][(i + r * 2) % 5]), 0.6) + S_(`M${52.6 + i * 12.8} ${y - 7.4}h6.600M${52.6 + i * 12.8} ${y - 4.6}h4.400`, c('#6b5a48'), 0.8)))).join('')
      + who(c, 28, 95, 0.96, { skin: '#c98d62', hair: '#8d9296', style: 'bald', top: '#6f8f5e', legs: '#4a4038', beard: true, L: '-9 -15', R: '16 -39' })
      + G(45, 49, 1, -16, B(-6, -6.5, 12, 13, c('#a79f8c'), 0.6) + S_('M-3.600 -2.400h7M-3.600 1h5', c('#7d776a'), 0.9) + S_('M-6 -6.500L0 0M-6 0L0 -6.500M-6 -3.200a3.400 3.400 0 0 0 3.200 -3.200', c('#e8ece8'), 0.5)) + O(39, 60, 0.8, c('#d8d4c6')) + O(43, 63, 0.6, c('#d8d4c6')) + O(48, 61, 0.7, c('#d8d4c6'))
      + plate(c, 82, 76, 'not asked for since May', 4.6) + B(50, 80, 62, 15, c('#8a5433'), 1) + N(2, (i) => B(53 + i * 29.5, 82.5, 27, 10, c('#a9683f'), 0.8))
      + B(132, 20, 58, 50, c('#e9d9b4'), 1.5) + B(135.5, 23.5, 51, 43, c('#3a4a52')) + N(5, (i) => { const x = 141 + i * 10, h = [23, 28, 25, 30, 22][i], k = ['#d9a27a', '#8d5a3c', '#c98d62', '#e2b591', '#a86f48'][i]; return S_(`M${x} 67L${x + [2, 1, 0, -1, -2][i]} ${67 - h}`, c(['#c8553d', '#4b6fa5', '#e0a43a', '#3f7d78', '#8a4a5e'][i]), 5) + hand(c, x + [2, 1, 0, -1, -2][i], 66 - h, k); }) + B(128, 66, 66, 5, c('#c08a55'), 1) + B(131, 71, 60, 24, c('#7d4a2c'), 1) + B(142, 74, 38, 8, c('#f6eed9'), 0.8) + T(161, 80, 5.4, 'card 7', c('#38424d'))
      + N(7, (i) => B(196 + i * 9, 72 + i * 3.6, 9.2, 23 - i * 3.6, c(i % 2 ? '#8d7965' : '#7d6a58'))) + who(c, 216, 80, 0.8, { skin: '#a86f48', hair: '#1f1a18', style: 'curly', top: '#c8413a', legs: '#2f4a68', L: '-10 -24', R: '11 -21' }) + S_('M200 50h-7M202 57h-8M200 64h-6', c('#ffffff'), 1.1, ' opacity=".7"') + plate(c, 219, 38, 'one runs', 5);
  } },
];
