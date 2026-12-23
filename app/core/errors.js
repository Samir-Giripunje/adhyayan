// A program that stopped, said in plain words: which error, on which line of the learner's, and what that line says.
// The words are about what Python saw, never about what the answer should be.
const TYPES = {
  SyntaxError: 'Python could not read the program: something is missing or extra, often a bracket, a quote or a colon',
  IndentationError: 'The spaces at the start of a line don’t match the lines around it',
  TabError: 'Tabs and spaces are mixed at the start of lines',
  NameError: 'It used a name that Python doesn’t know at that point',
  UnboundLocalError: 'A function used a name before giving it a value',
  TypeError: 'A value was of a kind that can’t be used that way',
  ValueError: 'A value was of the right kind but not one that works there',
  IndexError: 'It asked for a position that isn’t in the list',
  KeyError: 'It asked for a key that the dictionary doesn’t have',
  AttributeError: 'It asked a value for something that it doesn’t have',
  ZeroDivisionError: 'It divided by zero',
  RecursionError: 'A function kept calling itself and never reached an end',
  ImportError: 'An import did not work',
  ModuleNotFoundError: 'It imports a module that isn’t here',
  FileNotFoundError: 'It looked for a file that isn’t there',
};
export const ENDLESS = ['Timeout', 'Stopped'];
export const ranTooLong = (error) => ENDLESS.includes(error?.type);

// The line of the learner's program an error names: { line, src }, or null. A syntax error's line is where Python gave
// up, which for an unclosed bracket is the line that opened it.
export function stopLine(error, code) {
  const n = Number(error?.line);
  const lines = String(code ?? '').split('\n');
  return Number.isInteger(n) && n >= 1 && n <= lines.length ? { line: n, src: lines[n - 1].trim() } : null;
}

// { where: "Your program stopped on line 3", why: "It used a name…", python: "NameError: name 'x' is not defined" }.
export function stopWords(error, code) {
  if (!error) return null;
  const at = stopLine(error, code);
  const python = error.message ? `${error.type}: ${error.message}` : String(error.type);
  return {
    where: at ? `Your program stopped on line ${at.line}` : 'Your program stopped',
    why: TYPES[error.type] || '',
    python,
    at,
  };
}

// "NameError: name 'x' is not defined" back into an error, for records that kept only the line of text.
export function readError(text) {
  const m = /^([A-Za-z_]\w*): ?([\s\S]*)$/.exec(String(text || ''));
  return m ? { type: m[1], message: m[2] } : null;
}
