// What a look brings to the lesson desk beside its sheet: its words, its drawings, how its guide stands and flies, how
// a loop is drawn, how one turns into it. This file is the only place that knows which looks there are; a part asks for
// "the look" and gets one of these (the shape is described in app/looks/README.md).
import house from './house/desk.js';
import code from './code/desk.js';

const DESK = { house, code };
export const DESK_LOOKS = Object.keys(DESK).map((id) => ({ id, name: DESK[id].name }));
export const deskLook = (id) => DESK[id] || house;
