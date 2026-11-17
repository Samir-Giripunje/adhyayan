import { review, retrievability, emptyCard, Rating } from '../app/core/fsrs.js';

export { Rating };
export const generatorParameters = (p = {}) => ({ ...p });
export const createEmptyCard = (now) => ({ ...emptyCard(), due: now ? new Date(now) : null });
export function fsrs(params = {}) {
  return {
    params,
    retrievability: (card, now) => retrievability(card, +now),
    next: (card, now, grade) => ({ card: review(card, +now, grade) }),
  };
}
