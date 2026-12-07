#!/usr/bin/env node
// Release notes for a build: node .github/scripts/release-notes.mjs <version> <dist folder> > release-notes.md
// docs/release-notes/<version>.md (optional, what is new in plain words) comes first, then the standard sections.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const [version, dist = 'dist'] = process.argv.slice(2);
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('usage: release-notes.mjs <version> <dist folder>'); process.exit(2); }
const names = [`Adhyayan-${version}-arm64.dmg`, `Adhyayan-${version}.dmg`, `Adhyayan-${version}-arm64-mac.zip`, `Adhyayan-${version}-mac.zip`, `Adhyayan-${version}-arm64-mac.zip.blockmap`, `Adhyayan-${version}-mac.zip.blockmap`, 'latest-mac.yml'];
const sums = names.map((n) => `${createHash('sha256').update(readFileSync(join(dist, n))).digest('hex')}  ${n}`);
const own = join('docs', 'release-notes', `${version}.md`);
const intro = existsSync(own) ? readFileSync(own, 'utf8').trim() : `Adhyayan ${version}.`;

process.stdout.write(`${intro}

## Which file to download

Not sure which Mac you have? Open the Apple menu → **About This Mac**. Next to **Chip** you'll see **Apple M1/M2/M3/M4…** (that's Apple silicon), or next to **Processor** you'll see **Intel**.

| Your Mac | Download |
| --- | --- |
| Apple silicon (M1, M2, M3, M4 …) | **Adhyayan-${version}-arm64.dmg** |
| Intel | **Adhyayan-${version}.dmg** |

The \`.zip\` files, \`.blockmap\` files and \`latest-mac.yml\` are used by the app's own updates. You don't need them.

## Install and first open

1. Open the \`.dmg\` and drag **Adhyayan** onto **Applications** (over the old one, if you have it). Your progress stays where it is, in the \`Adhyayan\` folder in your home folder.
2. The app isn't signed by Apple yet, so the first time you open it, macOS says it can't check it. In **Applications**, right-click (or Control-click) **Adhyayan** → **Open**, then click **Open** again. After that it opens normally.
3. If macOS says *"Adhyayan is damaged and can't be opened"*, open Terminal and run this once, then open the app again:

   \`\`\`
   xattr -dr com.apple.quarantine /Applications/Adhyayan.app
   \`\`\`

On recent macOS versions, if right-click → Open doesn't offer an Open button, try to open the app once, then go to System Settings → Privacy & Security and click **Open Anyway**.

## Windows and Linux

There are no installers yet. For now, run Adhyayan from source: see [Run from source](https://github.com/Samir-Giripunje/adhyayan#run-from-source) in the README.

## SHA-256 checksums

\`\`\`
${sums.join('\n')}
\`\`\`

Check a download with \`shasum -a 256 ~/Downloads/Adhyayan-${version}-arm64.dmg\`.
`);
