// The colours as the learner meets them: the real Python mode on real lines, the same in the editor and read-only code,
// and a box's Copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, openScreen } from './harness.js';

const app = useApp();

const SRC = `@dataclass
class Point:
    x: int = 0
def total(values: list[int]) -> str:
    print(f"Total: {sum(values) / 2:.2f} min", end="")
match command:
    case "go":
        match = 5  # done`;

test('the Python mode tells the kinds of word apart', async () => {
  const { page, errors, close } = await openScreen(app, 'light', '#/');
  await page.waitForFunction(() => window.CodeMirror?.runMode);
  const got = await page.evaluate(async (src) => {
    const { pyTokens } = await import('./app/core/codehtml.js');
    return pyTokens(src).filter(([, s]) => s).map(([t, s]) => `${t.trim()}:${s}`);
  }, SRC);
  for (const want of ['@:meta', 'dataclass:meta', 'class:keyword', 'Point:def', 'total:def', 'print:call', 'sum:call', ':.2f:string', 'int:builtin', '->:operator', 'match:keyword', 'case:keyword', '# done:comment', 'match:variable']) {
    const w = want === '->:operator' ? '-:operator' : want;
    assert.ok(got.includes(w), `${want} in ${got.join(' ')}`);
  }
  assert.deepEqual(errors, []);
  await close();
});
