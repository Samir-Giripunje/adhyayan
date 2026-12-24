// What the next step is called, wherever a course says it.
import { nextLessonLine } from '../../core/genstate.js';

export function nextLine(n, state = 'none') {
  if (n.finished && !['activity', 'project'].includes(n.item?.kind)) return 'You have finished every topic. Reviews keep it fresh.';
  if (n.unwritten) return nextLessonLine(state, !!n.practice);
  if (!n.item) return n.later ? `Done for today. Next time: ${n.later.title}` : 'Done for today.';
  return `Next: ${n.copy.title}${n.copy.min ? ` · ${n.copy.min} min` : ''}`;
}

export const nextButton = (n) => (n.item ? 'Continue' : n.practice ? 'Practice' : n.unwritten ? 'Continue' : n.later ? 'Keep going' : 'Open course');
