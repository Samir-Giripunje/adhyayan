// A speaker's name that opens a paragraph ("**INTERVIEWER.** So, …") is drawn small and spaced, in both looks. Only the
// names listed here: any other bold opening ("**SQL.**") stays bold. Pure; tests/core/speakers.test.js.
export const SPEAKERS = ['INTERVIEWER', 'CANDIDATE', 'THE OTHER CANDIDATE', 'YOU', 'SAM', 'NOOR', 'MIRELA', 'TEO', 'VIGGO', 'LOTTE', 'FEMI', 'DOV'];
const OPENING = new RegExp(`(^|\\n[ \\t]*\\n)\\*\\*(${SPEAKERS.join('|')})\\.\\*\\*`, 'g');

export const speakers = (md) => (Array.isArray(md) ? md.join('\n') : String(md ?? '')).replace(OPENING, '$1<b class="d-speaker">$2.</b>');
