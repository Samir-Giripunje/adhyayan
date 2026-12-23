// #/dev/terminal: the terminal in one plain page, to try lessons in it. Not a learner's page. Nothing comes from the
// address: what is opened is chosen here.
import { html, useState, useEffect } from '../lib.js';
import { getContent } from '../store.js';
import { hasPrograms } from '../core/py-course.js';
import * as term from '../term.js';
import { TerminalDock } from './terminal.js';
import { FilesPane, screenTabs } from './files.js';
import { openCourse, pyReady } from '../py-open.js';
import { folderList } from '../core/files.js';
import { Button } from './kit.js';

export const NO_DESKTOP = 'A terminal inside the app needs the desktop app. In a browser, use your own computer’s terminal (Terminal on a Mac or Linux, Command Prompt on Windows): the commands in the lesson are the same.';

export function DevTermPage() {
  const shelf = getContent().courses;
  const courses = shelf.ids.filter((id) => hasPrograms(shelf, id));
  const [course, setCourse] = useState(courses.includes('python') ? 'python' : courses[0] || '');
  const [ok, setOk] = useState(null);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('reports');
  const [line, setLine] = useState('python3 -V');
  const [said, setSaid] = useState('');
  const [files, setFiles] = useState('');       // a screen's `files`, as JSON, to try
  const [, setEngine] = useState(0);
  useEffect(() => { term.offered(course).then(setOk); }, [course]);
  // the computer's own Python for Run, as a lesson of this course would have it
  // (a tick later: the app itself settles the page's course first, app/main.js)
  useEffect(() => {
    const t = setTimeout(() => { openCourse(shelf, course || null); pyReady().then(() => setEngine((n) => n + 1)); });
    return () => { clearTimeout(t); openCourse(shelf, null); };
  }, [course]);
  let lesson = [];
  try { lesson = screenTabs(files.trim() ? JSON.parse(files) : [], [folder]); } catch { /* not JSON yet */ }
  let shown = null;
  try { shown = folderList(folder).join('/'); } catch { /* not a folder of files */ }

  const where = () => ({ name: name || undefined, folder });
  const openIt = async () => { setSaid(''); try { await term.open(course, where()); } catch (e) { if (e.code !== 'closed_by_you') setSaid(e.message); } };
  const send = async () => { setSaid(''); try { await term.sendLine(course, where(), line); } catch (e) { if (e.code !== 'closed_by_you') setSaid(e.message); } };

  if (ok === null) return html`<div class="page term-dev"></div>`;
  if (!ok) return html`<div class="page term-dev"><h1>Terminal</h1><p data-testid="term-none">${term.available() ? 'This course has no terminal here: it is offered for a course from the app’s own catalogue, on a computer with the app’s Python.' : NO_DESKTOP}</p></div>`;
  return html`<div class="page term-dev">
    <h1>Terminal</h1>
    <p class="term-row">
      <label>Course <select value=${course} onChange=${(e) => setCourse(e.target.value)}>${courses.map((c) => html`<option value=${c} key=${c}>${c}</option>`)}</select></label>
      <label>Folder <input data-testid="term-folder" value=${folder} onInput=${(e) => setFolder(e.target.value)} /></label>
      <label>Name <input data-testid="term-name" value=${name} placeholder="the folder’s" onInput=${(e) => setName(e.target.value)} /></label>
      <${Button} data-testid="term-open" onClick=${openIt}>Open<//>
    </p>
    <p class="term-row">
      <label class="term-line">A line from a lesson <input data-testid="term-line" value=${line} onInput=${(e) => setLine(e.target.value)} /></label>
      <${Button} data-testid="term-send" onClick=${send}>Put it on the line<//>
    </p>
    ${said && html`<p data-testid="term-said">${said}</p>`}
    <p class="term-row"><label class="term-line">A screen’s files (JSON) <input data-testid="term-files" value=${files} onInput=${(e) => setFiles(e.target.value)} placeholder=${'[{"path":"dbwork/serve.py","code":"","open":true}]'} /></label></p>
    ${shown && html`<${FilesPane} key=${shown} course=${course} folder=${shown} lesson=${lesson} />`}
    <${TerminalDock} course=${course} />
  </div>`;
}
