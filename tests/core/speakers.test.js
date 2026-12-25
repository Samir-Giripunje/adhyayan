import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speakers } from '../../app/core/speakers.js';

test('only a speaker who is listed, at the start of a paragraph, is drawn as one', () => {
  assert.equal(speakers('**INTERVIEWER.** So?'), '<b class="d-speaker">INTERVIEWER.</b> So?');
  assert.equal(speakers('Words.\n\n**THE OTHER CANDIDATE.** No.'), 'Words.\n\n<b class="d-speaker">THE OTHER CANDIDATE.</b> No.');
  for (const s of ['**SQL.** A language.', 'He said **NOOR.**', '**Interviewer.** x', 'a\n**NOOR.** b']) assert.equal(speakers(s), s);
});
