// electron-builder configuration for `npm run dist` (and dist:mac, dist:win, dist:linux). Installers go to dist/.
//
// What ships: the app's code (index.html, app/ with app/vendor and Pyodide, bridge/, electron/, tools/, schemas/,
// topic-schema.json), the built-in course library (courses/, atlas/, framework/, sheets/, topics/, and the two sample
// courses in tests/golden/ the catalogue points at), the skills tools/adhy.mjs reads (desk/.agents/skills/), and the
// production dependencies. Left out: tests, desk/ jobs and records, the simulator, docs, and the two CLI binaries the
// agent SDKs bundle (@anthropic-ai/claude-agent-sdk-<platform>, @openai/codex-<platform>, over 300 MB each): the app
// uses the learner's own `claude` and `codex` instead (bridge/cli-env.mjs). Should they ever be shipped, asarUnpack
// already puts them where they can be run.
//
// Course files: `.adhy` is registered as the app's document type (fileAssociations), so double-clicking one opens it
// in Adhyayan (electron/main.mjs handles open-file and the command line). The app's own four courses ship as course
// files too (packs/, made by `adhy pack builtins` in npm run dist), so the Library can add back one the learner removed.
//
// Not code-signed (identity: null). Updates: set ADHY_RELEASE_REPO=<owner>/<repo> when building to point the app at that
// repository's GitHub Releases (electron/updater.mjs); without it the app has no update feed and never checks.
const [owner, repo] = (process.env.ADHY_RELEASE_REPO || '').split('/');

module.exports = {
  appId: 'app.adhyayan.desktop',
  productName: 'Adhyayan',
  copyright: 'Adhyayan',
  directories: { output: 'dist', buildResources: 'electron/build' },
  asar: true,
  asarUnpack: [
    'node_modules/@anthropic-ai/claude-agent-sdk-*/**',
    'node_modules/@openai/codex-darwin-*/**',
    'node_modules/@openai/codex-linux-*/**',
    'node_modules/@openai/codex-win32-*/**',
  ],
  npmRebuild: false,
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
    'tools/*.py',
    'tools/vendor-manifest.json',
    'tools/migrate/**',
    'schemas/**',
    'courses/**',
    'atlas/**',
    'framework/**',
    'sheets/**',
    'topics/**',
    'tests/golden/**',
    'packs/*.adhy',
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
  mac: {
    target: [{ target: 'dmg' }, { target: 'zip' }],
    category: 'public.app-category.education',
    icon: 'electron/build/icon.icns',
    identity: null,
    hardenedRuntime: false,
    gatekeeperAssess: false,
    darkModeSupport: true,
  },
  dmg: { title: 'Adhyayan ${version}', writeUpdateInfo: false },
  win: { target: [{ target: 'nsis', arch: ['x64'] }], icon: 'electron/build/icon.ico' },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, shortcutName: 'Adhyayan' },
  linux: { target: [{ target: 'AppImage', arch: ['x64'] }], icon: 'electron/build/icons', category: 'Education', synopsis: 'A local-first study platform' },
  publish: owner && repo ? [{ provider: 'github', owner, repo, releaseType: 'release' }] : null,
};
