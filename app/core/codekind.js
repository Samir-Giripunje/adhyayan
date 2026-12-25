// What a block of code IS, so that each kind looks and copies like itself (app/views/codebox.js). Pure.
//
//   python   Python to read
//   printed  what the computer printed
//   error    what it printed when it stopped: the last line is the error
//   session  typed lines and what came back, with their prompts (>>>, $)
//   shell    lines to type into a terminal
//   file     another file or literal text (csv, json, toml, sql, html, plain), its name on top when known
//
// An author may state it: `kind` on a code block (with `name` for a file), or the word after ``` in markdown
// (```output, ```error, ```session, ```console, ```csv prices.csv). Otherwise it is read from the text, the caption
// and the block before. `sure: false` marks a guess an author should read once.

export const KINDS = ['python', 'printed', 'error', 'session', 'shell', 'file'];

const FORMATS = ['csv', 'json', 'toml', 'sql', 'html', 'http', 'js', 'ini', 'yaml', 'text'];
// a fence word, or a block's lang, that says the kind by itself
const WORDS = {
  python: ['python'], py: ['python'], python3: ['python'],
  output: ['printed'], printed: ['printed'], error: ['error'], traceback: ['error'],
  session: ['session'], console: ['session'], pycon: ['session'],
  javascript: ['file', 'js'],
  bash: ['shell'], sh: ['shell'], shell: ['shell'], powershell: ['shell'], cmd: ['shell'],
  ...Object.fromEntries(FORMATS.filter((f) => f !== 'text').map((f) => [f, ['file', f]])),
};

const PROMPT = /^(>>>( |$)|\$ |PS [^>\n]*> |[A-Z]:\\[^>\n]*> ?|\(\.venv\) ?(\$ |%|PS )?)/;
const COMMAND_WORD = /^(python(3(\.\d+)?)?|py|pip3?|cd|mkdir|git|curl|dig|source|deactivate|ruff|pytest|uv|ls|dir|pwd|ipconfig|ifconfig|cat|type|rm|del|mv|cp|sqlite3|brew|sudo|winget|apt(-get)?|ip|ping|ssh|nslookup|chmod|npm|where|which|cls|clear|echo|tracert|traceroute|openssl|netstat|whoami|copy|copy-item|Copy-Item|Remove-Item|Get-Content|Get-ChildItem|rmdir|flask|move|ren)(?=$| (?!=))|^(\.\\|\.\/|\.venv[\\/])/;
const ERROR_LINE = /^([A-Za-z_][\w.]*(Error|Exception|Warning|Interrupt|Exit|Iteration)\b(:.*)?|[a-z]+(\.[a-z_]+)*: (can't|error:|command not found|No module named|Error while).*|.*: command not found|zsh: .*|bash: .*|error: .*|[\w./\\-]+:\d+: error: .*)$/;
const TRACE = /^\s*(Traceback \(most recent call last\)|File "[^"]+", line \d)/m;
const SAYS_RUN = /\breal\b|\brun(s)?\b.*\b(output|printed)\b|\b(what|which)\b.{0,60}\b(prints?|printed|see|saw|got|shows?|comes?)\b|\bprints? (this|these)\b|\byou (should )?see\b|\bit prints\b|\bthe output\b|\boutput\b|\bprinted\b|\bthat run\b|\bthis run\b|\bfrom (a|the) run\b|^ours\b|\bon (the )?screen\b|\breply\b|\banswers?\b|\bwindow\b|\bscreen\b|\bwith [`\w ,]+ typed\b/i;
// lines only a run writes: the course's report, a labelled result, a test run, a server's log
const PRINTED_LINE = /^([\w./\\-]+:\d+(:\d+)?: |Help on |Obtaining |Successfully |Ticket time report|Day by day:|Day \d+ \(|[A-Z][\w' ()]{0,38}:( |$)|=+ .* =+$|collected \d+ item|[\d.]+ - - \[|<[\w ].*>$|[({[].*[)}\]]$)/;
// the words above a fence or a block that end in "prints:", "shows this:", "Run it: `python3 x.py`."
const LEAD_RUN = /(\bprints?\b|\bshows?\b|\brun it\b|\btells you\b)[^\n]{0,80}(:|\)\.|`\.)\s*$/i;
const TYPE_AT = /\btype (this|these|it|them)\b.{0,60}>>>|\bat `?>>>`?/i;
const NAMED = /^\s*(the (file )?)?`?([\w./-]+\.(py|csv|json|txt|toml|cfg|ini|md|html|log|sql|yaml|yml))`?( \([^)]*\))?[.:]?\s*$|^\s*`?([\w./-]+\.(csv|json|txt|toml|md|html|log|sql|yaml|yml))`?[,:]? (as (it|they) arrived|holds|looks like this|in full).*$/i;
const ARRIVED = /\bas (it|they) arrived\b/i;
const LISTING = /^[\w. -]+\/[ \t]*\r?\n|^[ \t]*[├└│]/m;

const nonBlank = (code) => String(code ?? '').split('\n').map((l) => l.replace(/\s+$/, '')).filter((l) => l.trim());
export const lastLine = (code) => nonBlank(code).at(-1) || '';

const isCommandLine = (l) => COMMAND_WORD.test(l.trim());
function commandsOnly(ls) {
  const real = ls.filter((l) => !/^\s*(#|::)/.test(l));
  return real.length > 0 && real.every(isCommandLine);
}

function formatOf(code, ls) {
  const t = String(code).trim();
  if (/^<(!doctype|html|head|body|div|p|ul|h\d)\b/i.test(t)) return 'html';
  if (/^\[[\w.-]+\]\s*$/m.test(ls[0] || '') && ls.slice(1).some((l) => /^[\w."-]+\s*=\s*\S/.test(l))) return 'toml';
  if (/^[{[]/.test(t)) { try { JSON.parse(t); return 'json'; } catch { /* not JSON */ } }
  if (/^(SELECT|INSERT INTO|UPDATE|DELETE FROM|CREATE (TABLE|INDEX))\b/.test(t)) return 'sql';
  // a table of comma values: a header of bare words, every line with the same number of commas
  const commas = (l) => l.replace(/"(""|[^"])*"/g, 'x').split(',').length - 1;
  if (ls.length > 1 && commas(ls[0]) > 0 && /^[\w ]+(,[\w ]+)+$/.test(ls[0].trim()) && ls.every((l) => commas(l) === commas(ls[0]))) return 'csv';
  return null;
}

const PY_LINE = /^\s*(def \w+\(|class \w+|import [\w.]+|from [\w.]+ import|for \w.* in .*:$|while .*:$|if .*:$|elif .*:$|else:$|try:$|except\b.*:$|with .*:$|@\w|return\b|print\(|[A-Za-z_][\w.[\]"']*(\s*(\+|-|\*|\/)?=\s*)\S|[A-Za-z_][\w.]*\(.*\)$)/;
const looksPython = (ls) => ls.length > 0 && ls.filter((l) => PY_LINE.test(l) || /^\s+\S|^\s*#/.test(l)).length >= Math.ceil(ls.length * 0.8) && ls.some((l) => PY_LINE.test(l));

const made = (kind, why, more = {}) => ({ kind, format: kind === 'file' ? 'text' : null, name: null, sure: true, why, ...more });

/**
 * block: { lang, code, caption_md, kind, name }.
 * before: the kind of the code block right above (null: none). lead: the words right above, when there is no caption.
 */
export function kindOf(block, { before = null, lead = '' } = {}) {
  const code = String(block?.code ?? '');
  const caption = String(Array.isArray(block?.caption_md) ? block.caption_md.join(' ') : block?.caption_md || '');
  const ls = nonBlank(code);
  const name = block?.name || null;
  const named = NAMED.exec(caption);
  const fileName = name || named?.[3] || named?.[6] || null;
  const lang = String(block?.lang || '').toLowerCase();
  if (KINDS.includes(block?.kind)) {
    const format = block.kind === 'file' ? (FORMATS.includes(lang) && lang !== 'text' ? lang : formatOf(code, ls) || 'text') : null;
    return made(block.kind, 'stated', { format, name: fileName });
  }
  const bash = WORDS[lang]?.[0] === 'shell';
  if (bash) {
    if (PROMPT.test(ls[0] || '')) return made('session', 'a prompt');
    return made('shell', 'bash');
  }
  if (WORDS[lang]) {
    // a `python` block that is a session with its prompts
    if (lang.startsWith('py') && /^>>>( |$)/.test(ls[0] || '')) return made('session', 'a prompt');
    return made(WORDS[lang][0], 'the lang', { format: WORDS[lang][1] || null, name: fileName });
  }
  // from here on: text, or no word at all
  if (PROMPT.test(ls[0] || '')) return made('session', 'a prompt');
  if (commandsOnly(ls)) return made('shell', 'commands only');
  const format = formatOf(code, ls);
  if (fileName || LISTING.test(code) || ARRIVED.test(caption)) {
    const ext = fileName?.split('.').pop().toLowerCase();
    if (ext === 'py') return made('python', 'a .py file, named by its caption', { name: fileName });
    return made('file', 'named or a listing', { format: FORMATS.includes(ext) ? ext : format || 'text', name: fileName });
  }
  if (/\b[\w-]+\.toml\b/.test(caption)) return made('file', 'the words name a .toml file', { format: 'toml' });
  if (TYPE_AT.test(caption) || TYPE_AT.test(lead)) return made('python', 'to type at >>>');
  const follows = ['python', 'shell', 'session', 'printed', 'error'].includes(before);
  const says = SAYS_RUN.test(caption) || (!caption && (SAYS_RUN.test(lead) || LEAD_RUN.test(lead)));
  if (ERROR_LINE.test(lastLine(code))) return made('error', 'ends with an error');
  if (TRACE.test(code)) return made(follows || says ? 'error' : 'printed', 'holds a traceback', { sure: follows || says });
  if (follows) return made('printed', 'follows a program');
  if (format && format !== 'csv') return made('file', `looks like ${format}`, { format });
  if (says) return made('printed', 'the words say it was printed');
  if (format) return made('file', 'looks like csv', { format });
  if (/^\s*type (this|these)\b/i.test(caption)) return made(looksPython(ls) ? 'python' : 'file', 'to type', { sure: false });
  if (looksPython(ls)) return made('python', 'looks like Python', { sure: false });
  const printedLines = ls.filter((l) => PRINTED_LINE.test(l)).length;
  if (PRINTED_LINE.test(ls[0] || '') || printedLines * 2 > ls.length) {
    return made('printed', 'reads as output', { sure: /^(Ticket time report|Day by day:|Day \d+ \()/.test(ls[0] || '') || printedLines > 1 });
  }
  return made('file', 'nothing says: plain text', { sure: false });
}

// What stands above block i of a list of lesson blocks, as kindOf reads it.
const isCodeBlock = (b) => b?.type === 'code' || b?.type === 'code_cell';
export function blockKind(list, i) {
  const block = list?.[i];
  if (!isCodeBlock(block)) return null;
  const prev = list[i - 1];
  const before = prev?.type === 'code_cell' ? 'python' : prev?.type === 'code' ? blockKind(list, i - 1).kind : null;
  const lead = prev && !isCodeBlock(prev) ? String(Array.isArray(prev.md) ? prev.md.join('\n') : prev.md || '').trim().split(/\n\s*\n/).at(-1) : '';
  return kindOf(block, { before, lead });
}
// Output stands right under what printed it: the two are drawn as one.
export const joinsAbove = (list, i) => ['printed', 'error'].includes(blockKind(list, i)?.kind)
  && list[i - 1]?.type === 'code' && ['python', 'shell', 'session', 'printed'].includes(blockKind(list, i - 1)?.kind);

// The label over a box; a file says its name.
export const KIND_LABEL = { python: 'Python', printed: 'Printed', error: 'Error', session: 'Terminal', shell: 'Commands', file: 'Text' };
const FORMAT_LABEL = { csv: 'CSV', json: 'JSON', toml: 'TOML', sql: 'SQL', html: 'HTML', http: 'HTTP', js: 'JavaScript', ini: 'INI', yaml: 'YAML', text: 'Text' };
export function kindLabel(k, code = '') {
  if (k.name) return k.name;
  if (k.kind === 'file') return FORMAT_LABEL[k.format] || 'Text';
  if (k.kind === 'session' && /^>>>/.test(nonBlank(code)[0] || '')) return '>>>';
  return KIND_LABEL[k.kind];
}

// What Copy gives: only what one would type. null: there is nothing to type (printed, error), so no Copy.
export function copyText(code, kind) {
  const text = String(code);
  if (kind === 'printed' || kind === 'error') return null;
  if (kind === 'shell') return text.split('\n').map((l) => l.replace(PROMPT, '')).join('\n');
  if (kind !== 'session') return text;
  const ls = text.split('\n');
  const typed = ls.filter((l) => PROMPT.test(l) || /^\.\.\.( |$)/.test(l));
  return typed.length ? typed.map((l) => l.replace(PROMPT, '').replace(/^\.\.\.( |$)/, '')).join('\n') : text;
}
export { PROMPT, ERROR_LINE };

// ── code inside a sentence ──
// 'python' gets Python colours, 'plain' the plain chip. An author overrules with a mark straight after the closing
// tick: `2 h 25 min`<!--text--> or `len`<!--py-->.
const KEYWORDS = /^(False|None|True|and|as|assert|async|await|break|class|continue|def|del|elif|else|except|finally|for|from|global|if|import|in|is|lambda|nonlocal|not|or|pass|raise|return|try|while|with|yield)$/;
const FILE_NAME = /^[\w./\\~-]*\.(py|csv|json|txt|toml|md|log|cfg|ini|html|yaml|yml|db|sqlite|sh|bat|ps1|pyc|lock|whl|exe|zip|png|jpg|pdf)$/i;
const OPERAND = String.raw`(?:[A-Za-z_][\w.]*(?:\[[^\]]*\]|\([^()]*\))?|\d[\d_.]*|"[^"]*"|'[^']*'|\([^()]*\)|\[[^\]]*\])`;
const PYTHONISH = [
  /^[A-Za-z_][\w.]*\(.*\)$/s, // a call
  /^\.[a-z_]\w*(\(.*\))?$/, // .split()
  /^[rbfRBF]{0,2}("[^"]*"|'[^']*'|"""[\s\S]*""")$/, // a string
  /^-?\d[\d_]*(\.\d+)?(e-?\d+)?$/, // a number
  /^[[({].*[\])}]$/s, // a list, tuple, dict
  /(^|[^=<>!])(==|!=|<=|>=|\+=|-=|\*=|\/=|\/\/|\*\*|:=|->)/,
  /^[A-Za-z_][\w.[\]"']*\s*=(?!=)\s*\S/, // an assignment
  new RegExp(String.raw`^-?${OPERAND}(\s+([-+*/%<>|&^@]|in|not in|is|is not|and|or)\s+-?${OPERAND})+$`),
  /^(if|elif|while|for|def|class|return|import|from|with|not|assert|raise|del|global|lambda|yield|await|async)\s+\S/,
  /^(else|try|finally):/, /^except\b.*:?$/,
  /^@[A-Za-z_][\w.]*(\(.*\))?$/,
  /\w\[[^\]]*\]/, // indexing
  /[A-Za-z_]\w*\([^)]*\)/, // a call somewhere in it
  /^#/,
  /^[a-z_]\w*=$/, // a keyword argument: sep=
  /^[a-z_]\w*: [A-Za-z_][\w.]*(\[[\w, \[\]]*\])?( = .*)?$/, // paid: bool = False
  /^\*{1,2}[A-Za-z_]\w*$/, /^("""|''')$/,
];
const PLAIN = [
  /^>>>?/, /^\$( |$)/, /^\.\.\.$/,
  /^(python3?|py|pip3?|git|cd|ls|mkdir|curl|uv|ruff|pytest|sqlite3|brew|cat|rm|dir|type nul|source|deactivate)( |$)/,
  /^[A-Z]\w*(Error|Exception|Warning)(:.*)?$/, // the name of an error, as printed
  /^\d+(\.\d+)?\s?(h|min|s|ms|KB|MB|GB|TB|%|px)\b/, // 2 h 25 min
  /^-{1,2}[A-Za-z]/, // --verbose
  /^[A-Z][\w ']*:( .*)?$/, // a line a program printed: Longest day: none
  /^<.*>$/, // <class 'int'>
  /^\\[a-z](\\[a-z])*$/, /^\\u\w+$/, /^\^[A-Z]$/, /^[A-Z]:\\/, // escapes, ^C, a Windows folder
  /^Ctrl\+\S$/, /^[@$&|;>*]$/, /^\*\.\w+$/,
];
export function inlineKind(text) {
  const t = String(text ?? '').trim();
  const say = (kind, sure = true) => ({ kind, sure });
  if (!t) return say('plain');
  if (FILE_NAME.test(t) || PLAIN.some((re) => re.test(t))) return say('plain');
  if (KEYWORDS.test(t)) return say('python');
  // a bare name or dotted name looks the same either way: names are ink
  if (/^[A-Za-z_]\w*(\.[A-Za-z_]\w*)*$/.test(t)) return say('python');
  if (PYTHONISH.some((re) => re.test(t))) return say('python');
  // words with spaces and no sign of Python are words; signs without a shape we know are a doubt
  if (/^[\p{L}\p{N}_'’ ,.:;!?…+-]+$/u.test(t)) return say('plain');
  if (/^[-+*/%=<>!&|^~()[\]{}:,.]{1,4}$/.test(t)) return say('python'); // an operator or bracket
  if (/^[\p{L}\p{N}_'’ ,.:!?…()/≤≥×÷#%-]+$/u.test(t)) return say('plain');
  return say('plain', false);
}

// What stands after ``` in a text: the language, then a file's name, or, for commands, what they are for:
//   ```bash send              each line can be put into the page's terminal (a project's task; a lesson says it with fields)
//   ```bash send "dbwork 2"   … into a second one of that name, in the same folder
//   ```bash send mac-linux    … on that system; the box right after it, ```bash windows, is the same work on another
export const SYSTEM_WORDS = ['mac', 'linux', 'mac-linux', 'windows', 'windows-cmd', 'windows-ps'];
export function fenceWords(info) {
  const [lang = '', ...rest] = String(info || '').trim().split(/\s+/).filter(Boolean);
  const after = rest.join(' ');
  if (lang !== 'bash') return { lang, name: after };
  const send = rest[0] === 'send';
  const system = SYSTEM_WORDS.find((w) => rest[send ? 1 : 0] === w) || null;
  if (!send && !system) return { lang, name: after };
  const tab = send ? /"([^"]+)"\s*$/.exec(after)?.[1] || null : null;
  return { lang, name: '', ...(send ? { send } : {}), ...(system ? { system } : {}), ...(tab ? { tab } : {}) };
}
