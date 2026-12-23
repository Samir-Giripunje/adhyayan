# Contributing to Adhyayan

Thanks for helping. This page covers setting up the app for development, running the tests and the few rules the code
follows. For how the app works inside, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Lesson fixes and new courses
go to the [course repository](https://github.com/Samir-Giripunje/adhyayan-courses) instead.

## Run from source

```bash
git clone https://github.com/Samir-Giripunje/adhyayan.git
git clone https://github.com/Samir-Giripunje/adhyayan-courses.git   # optional: the course content, next to the app
cd adhyayan
npm install                      # once: playwright, ajv, and the two tutor SDKs (pinned)
npm run vendor                   # once: Pyodide into app/vendor and a CPython (~22 MB) into vendor-python/; safe to re-run
npm start                        # app + local bridge; opens http://127.0.0.1:8741/ (--no-open or CI=1 to not open)
npm run desktop                  # the desktop app on this working tree
npm test                         # everything: test:core, test:smoke, test:desktop (about 2.5 min)
npm run test:core                # node --test over tests/core/, files in parallel
npm run test:smoke               # one Playwright smoke test per screen, light and dark, 6 files at a time
npm run test:quick               # the short loop: core without the slow fake-CLI runs, then smoke in dark only
```

**Which course folder development uses.** `npm start` and `npm run desktop` print it. In order: `npm start --
--content <dir>` or `ADHY_CONTENT=<dir>`; else the course repository checkout next to the app
(`../adhyayan-courses`), so lessons you write or generate in development land in that checkout, ready to commit there;
else `~/Adhyayan/library/`, like the installed app. The tests always use a frozen copy of the courses in
`tests/fixtures/content/` (`bridge/paths.mjs` resolves all of this in one place).

**Publishing the catalogue** is done by the course repository's GitHub Action with this app's
`tools/publish.mjs` (validate every course, pack each deterministically, write `catalog.json` with revisions that only
go up and a what's-new line). Authors can also pack one course by hand: `node tools/adhy.mjs pack export --course <id>
[--root <dir>]`. See [Courses and the catalogue](docs/ARCHITECTURE.md#courses-and-the-catalogue) below.


### Tests

`SMOKE_THEMES=light` (or `dark`, or `light,dark`, the default) picks the themes the smoke tests run in; `test:quick` uses
dark unless it is set. The smoke tests load the libraries from `app/vendor`; anything not vendored falls back to its CDN
URL, answered from the local copy or a cache under the system temp folder, so only a first run without `npm run vendor`
needs the network. Tests never touch `~/Adhyayan`: every test that saves progress uses a temp `ADHY_HOME`, and under
`node --test` the default folder is refused.

## Code rules

Keep to plain ES modules (no build step), run `npm test` before sending a change,
and keep learner-facing words plain: the jargon lint (`app/core/jargon.js`) and the style lint
(`tests/core/style.test.js`, design tokens only) run as part of the tests. Course content changes go to the
[course repository](https://github.com/Samir-Giripunje/adhyayan-courses). The build history and design notes are in
[BUILD_LOG.md](BUILD_LOG.md), [DESIGN.md](DESIGN.md) and [AUTHORING.md](AUTHORING.md).

To refresh the screenshots and demo in the README, run `npm run media` (see the header of `tools/readme-media.mjs`).
