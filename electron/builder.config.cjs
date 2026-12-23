// electron-builder configuration for `npm run dist` (and dist:mac, dist:win, dist:linux). Installers go to dist/.
//
// What ships: the app's code (index.html, app/ with app/vendor and Pyodide, bridge/, electron/, tools/, schemas/,
// topic-schema.json), framework/ (the engine's kind profiles, archetypes, admission and visual fallback), topics/ (the
// old Strata pages the dev screens read), the skills tools/adhy.mjs reads (desk/.agents/skills/), and the production
// dependencies. No courses: the app downloads them from the course catalogue (bridge/catalog.mjs) into
// ~/Adhyayan/library. Left out: tests, desk/ jobs and records, the simulator, docs, and the two CLI binaries the agent
// SDKs bundle (@anthropic-ai/claude-agent-sdk-<platform>, @openai/codex-<platform>, over 300 MB each): the app uses
// the learner's own `claude` and `codex` instead (bridge/cli-env.mjs). Should they ever be shipped, asarUnpack already
// puts them where they can be run.
//
// Course files: `.adhy` is registered as the app's document type (fileAssociations), so double-clicking one opens its
// preview in Adhyayan (electron/main.mjs handles open-file and the command line); nothing is installed until the
// learner confirms.
//
// Not code-signed (identity: null). Updates: the app's update feed is this repository's GitHub Releases
// (Samir-Giripunje/adhyayan; electron/updater.mjs), so a build writes app-update.yml into the app and latest-mac.yml
// (latest.yml on Windows) next to the installers. ADHY_RELEASE_REPO=<owner>/<repo> points a build at another
// repository; ADHY_RELEASE_REPO=none builds without a feed (the app then never checks). The Mac app updates itself
// from the release's zip (electron/mac-update.mjs: Squirrel.Mac would need a signed app), so the `zip` target and
// latest-mac.yml must be uploaded with every release; its integrity rests on https and the sha512 in latest-mac.yml.
// The Python inside the app (bridge/python-home.mjs): vendor-python/<platform>-<arch>/cpython.tar.gz, fetched by
// `npm run vendor`, goes beside app.asar as python-runtime/, only the one for the system being built. A build for a
// system whose archive is pinned but not fetched stops here, rather than shipping an app without it.
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const PLATFORMS = { mac: 'darwin', windows: 'win32', linux: 'linux' };
const ARCHS = { 0: 'ia32', 1: 'x64', 3: 'arm64' }; // electron-builder's Arch
function pythonThere(context) {
  const target = `${PLATFORMS[context.packager.platform.name] || context.electronPlatformName}-${ARCHS[context.arch]}`;
  const pinned = JSON.parse(readFileSync(join(__dirname, '..', 'tools', 'vendor-manifest.json'), 'utf8')).python?.targets?.[target];
  if (pinned && !existsSync(join(__dirname, '..', 'vendor-python', target, 'cpython.tar.gz'))) throw new Error(`Python for ${target} is missing: run  node tools/vendor.mjs --python ${target}`);
}

const [owner, repo] = (process.env.ADHY_RELEASE_REPO || 'Samir-Giripunje/adhyayan').split('/');

module.exports = {
  appId: 'app.adhyayan.desktop',
  productName: 'Adhyayan',
  copyright: 'Copyright (c) 2026 Samir Giripunje',
  directories: { output: 'dist', buildResources: 'electron/build' },
  asar: true,
  asarUnpack: [
    'node_modules/@anthropic-ai/claude-agent-sdk-*/**',
    'node_modules/@openai/codex-darwin-*/**',
    'node_modules/@openai/codex-linux-*/**',
    'node_modules/@openai/codex-win32-*/**',
  ],
  npmRebuild: false,
  beforePack: pythonThere,
  extraResources: [{ from: 'electron/python-licences.txt', to: 'python-runtime/LICENCES.txt' }],
  electronLanguages: ['en', 'en-GB', 'en-US'],
  files: [
    'package.json',
    'index.html',
    'topic-schema.json',
    'tutor-bridge.json',
    'app/**',
    '!app/vendor/**/*.tmp',
    'bridge/**',
    'electron/*.mjs',
    'electron/preload.cjs',
    'tools/*.mjs',
    '!tools/readme-media.mjs',
    'tools/*.py',
    'tools/vendor-manifest.json',
    'tools/migrate/**',
    'schemas/**',
    'framework/**',
    'topics/**',
    'desk/.agents/skills/**',
    '!**/.DS_Store',
    '!**/*.md',
    'desk/.agents/skills/**/*.md',
    '!node_modules/@anthropic-ai/claude-agent-sdk-*/**',
    '!node_modules/@openai/codex-darwin-*/**',
    '!node_modules/@openai/codex-linux-*/**',
    '!node_modules/@openai/codex-win32-*/**',
    '!node_modules/**/*.d.ts',
    '!node_modules/**/*.map',
    '!node_modules/**/{test,tests,__tests__,docs,example,examples}/**',
  ],
  extraMetadata: { main: 'electron/main.mjs' },
  fileAssociations: [{ ext: 'adhy', name: 'Adhyayan course', description: 'Adhyayan course file', mimeType: 'application/x-adhyayan-course', role: 'Viewer', icon: 'icon' }],
  mac: { extraResources: [{ from: 'vendor-python/darwin-${arch}', to: 'python-runtime' }],
    target: [{ target: 'dmg' }, { target: 'zip' }],
    category: 'public.app-category.education',
    icon: 'electron/build/icon.icns',
    identity: null,
    hardenedRuntime: false,
    gatekeeperAssess: false,
    darkModeSupport: true,
  },
  dmg: { title: 'Adhyayan ${version}', writeUpdateInfo: false },
  win: { extraResources: [{ from: 'vendor-python/win32-${arch}', to: 'python-runtime' }], target: [{ target: 'nsis', arch: ['x64'] }], icon: 'electron/build/icon.ico' },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, shortcutName: 'Adhyayan' },
  linux: { extraResources: [{ from: 'vendor-python/linux-${arch}', to: 'python-runtime' }], target: [{ target: 'AppImage', arch: ['x64'] }], icon: 'electron/build/icons', category: 'Education', synopsis: 'A local-first study platform' },
  publish: owner && repo ? [{ provider: 'github', owner, repo, releaseType: 'release' }] : null,
};
