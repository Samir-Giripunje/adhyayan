// The one Python colouring, used by the editor and by every read-only block: CodeMirror's Python mode (which also
// indents), with the things a beginner sees mended. Styles (css: .cm-*): keyword, def (a name he makes), call (a name
// followed by a bracket), builtin, string, number, comment, operator, meta (a decorator), variable, property.
export const PY_MODE = 'adhy-python';

// an f-string still open inside its braces: f"… {value
const IN_FIELD = /(^|[^\w])(r?f|fr)("|')(\{\{|\{[^{}]*\}|[^{}])*\{[^{}]*$/i;
const SPEC = /^:[<>=^+\- #\w,.%]*(?=\})/; // :.2f
const SOFT = /^(match|case)$/;

export function ensurePythonMode(CM) {
  if (!CM?.defineMode || !CM.modes?.python) return false;
  if (CM.modes[PY_MODE]) return true;
  CM.defineMode(PY_MODE, (conf) => {
    const base = CM.getMode(conf, { name: 'python', version: 3 });
    return {
      ...base,
      token(stream, state) {
        if (stream.peek() === ':' && IN_FIELD.test(stream.string.slice(0, stream.pos)) && stream.match(SPEC)) return 'string';
        const style = base.token(stream, state);
        if (!style) return style;
        const word = stream.current();
        const called = /^\s*\(/.test(stream.string.slice(stream.pos));
        // match and case are words of the language only where they open a line that ends with a colon
        if (style === 'keyword' && SOFT.test(word) && !(stream.string.slice(0, stream.start).trim() === '' && /:\s*(#.*)?$/.test(stream.string))) return called ? 'call' : 'variable';
        if (called && /^(variable|property|builtin)\b/.test(style)) return 'call';
        return style;
      },
    };
  });
  return true;
}
