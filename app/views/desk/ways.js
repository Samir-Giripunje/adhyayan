// The way on from a page of the desk, as words and an address.
import { go, onwardFrom } from '../../learner.js';

// after: the lessons just finished
export function nextWay(courseId, after) {
  const { n, ahead } = courseId ? onwardFrom(courseId, after) : { n: null, ahead: null };
  return {
    n, ahead,
    label: ahead ? ahead.label : n ? (n.item ? `Next: ${n.copy.title}` : n.unwritten ? 'Next lesson' : n.later ? `Next time: ${n.later.title}` : 'Back to your course') : 'Home',
    href: ahead ? ahead.href : courseId ? `#/next/${courseId}` : '#/',
  };
}
export const wayTo = (courseId, words, href, testid, before) => ({ words, href, testid, onClick: (e) => { e?.preventDefault?.(); before?.(); go(courseId, href); } });
