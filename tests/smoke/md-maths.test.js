// Inline maths in learner text: $…$ typesets, \$ is a dollar sign, and prices ("from $20 to $15") stay text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { useApp, isolateDesk, WAIT_MS } from './harness.js';

const app = useApp();

test('inline maths typesets, while prices with a dollar sign stay plain text', async () => {
  const context = await app.browser.newContext();
  await isolateDesk(context);
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT_MS);
  try {
    await page.goto(`${app.base}/index.html#/`);
    await page.waitForFunction(() => window.katex && window.marked);
    const out = await page.evaluate(async () => {
      const { mdToHtml } = await import('./app/lib.js');
      return Object.fromEntries(Object.entries({
        maths: 'The ratio is $2^{24} \\div 2^{20} = 2^{4} = $ **16**.',
        prices: 'A shop cuts the price from $20 to $15. The cache still says $20.',
        spot: 'On-Demand is $0.20/hour and Spot is $0.05/hour.',
        escaped: 'It costs \\$5 and \\$7.',
      }).map(([k, v]) => [k, mdToHtml(v, false, false)]));
    });
    assert.match(out.maths, /class="katex/);
    for (const k of ['prices', 'spot', 'escaped']) assert.doesNotMatch(out[k], /katex/, `${k}: ${out[k]}`);
    assert.match(out.prices, /from \$20 to \$15\. The cache still says \$20\./);
    assert.match(out.spot, /\$0\.20\/hour and Spot is \$0\.05\/hour/);
    assert.match(out.escaped, /costs \$5 and \$7/);
  } finally { await context.close(); }
});
