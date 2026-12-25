// A guess stays a guess. A lesson can say that a part (a button, a row) or a whole thing (a picture, a table) waits for
// the question on the same screen: `opens: "answered"`. The screen says once whether that question is answered or
// skipped; whatever draws the part asks here. Where no screen says anything (practice, a test, something shown again
// beside later words), nothing waits.
import { html, createContext, useContext, useRef } from './lib.js';
import { phaseOf } from './core/stops.js';

const Scope = createContext(null);

// Has the screen's question been answered (or its answer asked for)? A written answer he is writing again was answered.
export const answeredOf = (turn, guess, rec) => !turn || phaseOf(turn, guess, rec) === 'done' || (turn.form === 'open' && rec?.n > 0);

// The screen: once it is answered it stays so, whatever he presses afterwards.
export function OpensScope({ answered, guess, children }) {
  const was = useRef(false);
  was.current = was.current || answered;
  return html`<${Scope.Provider} value=${{ answered: was.current, guess }}>${children}</${Scope.Provider}>`;
}

// Something shown again beside later words: it was answered when it was first seen.
export const AllOpen = ({ children }) => html`<${Scope.Provider} value=${null}>${children}</${Scope.Provider}>`;

// For whatever has parts that may wait. shut(part): it is asleep now. woke(part): it woke while he was looking, so give
// it data-woke and the eye is drawn to it once. why: the quiet words that say what it waits for.
export function useOpens() {
  const scope = useContext(Scope);
  const open = !scope || scope.answered;
  const was = useRef(open);
  return {
    shut: (part) => !open && part?.opens === 'answered',
    woke: (part) => open && !was.current && part?.opens === 'answered',
    why: scope && !scope.guess ? 'after your answer' : 'after your guess',
  };
}

// The quiet words inside a button that is asleep.
export const Why = ({ why }) => html`<small class="d-why-waits">${why}</small>`;

export const Waiting = ({ name, why }) => html`<p class="d-block d-waits" data-testid="opens-waits">${name && html`<b>${name}</b>`}<span>shown ${why}</span></p>`;

// A whole thing that would give the answer away: until then only its name stands there.
export function Opens({ part, name, children }) {
  const o = useOpens();
  if (o.shut(part)) return html`<${Waiting} name=${name} why=${o.why} />`;
  return o.woke(part) ? html`<div data-woke>${children}</div>` : children;
}
