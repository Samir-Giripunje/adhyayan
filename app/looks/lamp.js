// Which lamp the look draws for Diya, the tutor (app/views/diya.js).
import { lookName } from './name.js';
import house from './house/lamp.js';
import code from './code/lamp.js';
const LAMPS = { house, code };
export const lampOf = (settings) => LAMPS[lookName(settings)];
