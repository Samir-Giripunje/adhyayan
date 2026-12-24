<div align="center">

<img src="electron/build/icon.png" width="96" alt="Adhyayan logo">

# Adhyayan

**Learn anything, one small step at a time.**

A free study app for your computer. Short lessons, questions that explain themselves,<br>
reviews that come back at the right time, and a tutor you can ask anything.

[![Latest release](https://img.shields.io/github/v/release/Samir-Giripunje/adhyayan?label=download&color=f5a524)](https://github.com/Samir-Giripunje/adhyayan/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-Apple%20silicon%20%7C%20Intel-555)](#get-started)
[![License: MIT](https://img.shields.io/badge/app-MIT-3b82f6)](LICENSE)
[![Courses: CC BY-SA 4.0](https://img.shields.io/badge/courses-CC%20BY--SA%204.0-16a34a)](https://github.com/Samir-Giripunje/adhyayan-courses)

[**Download for Mac**](https://github.com/Samir-Giripunje/adhyayan/releases/latest) ·
[Courses](#courses) ·
[How it works](#how-it-works) ·
[Run from source](#run-from-source)

<br>

<img src="docs/media/demo.gif" width="900" alt="A short tour of Adhyayan: the course as a house at night, the room of a unit, a lesson where a loop is written and run, the same screen in the Code look, and a doubt answered by the tutor">

</div>

<br>

*Adhyayan* (अध्ययन) means "study" in Hindi and Sanskrit.

## Why Adhyayan

- **You always know what to do next.** Open the app and press **Continue**. It picks the next lesson, practice or
  review for you, so you never waste time deciding.
- **Lessons that explain.** Each lesson says why an idea exists, shows how it works with an example and a picture, and
  asks you to try it where trying is how you learn it. It ends with the points to remember.
- **You remember what you learn.** Earlier questions come back just as you're about to forget them (spaced recall),
  so the course sticks long after you finish it.
- **Learn by doing.** Read, write, run and save real Python inside the app, see what went wrong, and build a small
  project at the end of a unit. An endless loop has a Stop button.
- **Two looks, one app.** In **House** a course is a house at night: a room for every unit, a lamp for every lesson you
  finish. In **Code** it is a program that runs from top to bottom. Change it any time, by day or by night.
- **A tutor on every page.** Stuck? Ask Diya. She knows which lesson you're on and answers in plain words.
- **Yours, on your computer.** No account, no ads, no tracking. Your progress is a folder of files you own, and
  everything except the tutor works offline.

## A quick tour

<table>
<tr>
<td width="50%" valign="top">

**Your course is a house: every lesson lights a lamp**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/home-dark.png">
  <img src="docs/media/home-light.png" alt="Home in the House look: the course drawn as a house with a room for each unit, and the next step with a Continue button">
</picture>

</td>
<td width="50%" valign="top">

**The same course in the Code look**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/home-code-dark.png">
  <img src="docs/media/home-code-light.png" alt="Home in the Code look: the course as a program, its units listed in order, with the next step on top">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**A room for every unit**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/unit-dark.png">
  <img src="docs/media/unit-light.png" alt="A unit in the House look: its lessons, practice, project and test, beside the room they light">
</picture>

</td>
<td valign="top">

**Write it, run it, see what came**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/lesson-dark.png">
  <img src="docs/media/lesson-light.png" alt="A Python lesson: the explanation on the left, a loop written and run on the right, with what it printed and the check that passed">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**The same lesson in Code**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/lesson-code-dark.png">
  <img src="docs/media/lesson-code-light.png" alt="The same Python lesson in the Code look">
</picture>

</td>
<td valign="top">

**Ask Diya about what is on your screen**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/ask-diya-dark.png">
  <img src="docs/media/ask-diya-light.png" alt="The Ask Diya panel answering a question about the loop on the screen">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**See your whole path**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/path-dark.png">
  <img src="docs/media/path-light.png" alt="The whole course in the Code look: every unit with its lessons, what is done and what comes next">
</picture>

</td>
<td valign="top">

**Quick recall, just before you forget**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/recall-dark.png">
  <img src="docs/media/recall-light.png" alt="A quick recall question from an earlier lesson">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**Pick a course and press Get**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/explore-dark.png">
  <img src="docs/media/explore-light.png" alt="Explore courses: the catalogue with a Get button on each course">
</picture>

</td>
<td valign="top">

**Courses keep getting better**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/library-dark.png">
  <img src="docs/media/library-light.png" alt="The Library: one course up to date and one with an update available">
</picture>

</td>
</tr>
</table>

<sub>Both looks come by day and by night. GitHub shows the one that matches your theme.</sub>

## Get started

1. **Download** the app from the [latest release](https://github.com/Samir-Giripunje/adhyayan/releases/latest).

   | Your Mac | File to download |
   |---|---|
   | Apple silicon (M1, M2, M3, M4…) | `Adhyayan-<version>-arm64.dmg` |
   | Intel | `Adhyayan-<version>.dmg` |

   Not sure which you have? Apple menu → **About This Mac**. If it says *Chip: Apple…*, you have Apple silicon.

2. **Open it the first time.** Drag Adhyayan into Applications. The app isn't signed by Apple yet, so the first time,
   right-click it → **Open** → **Open**. (On newer macOS: System Settings → Privacy & Security → **Open Anyway**.)

3. **Get a course.** Choose **Explore courses**, press **Get** on one you like, then **Start**. That's it.

**Updates.** When a new version is out, Adhyayan shows **Update to x.y.z** at the bottom right. Press it, keep
learning while it downloads, then choose **Restart to update** (or just quit: it installs then). Your progress stays
where it is. The app is still not signed by Apple; it checks each download against the release's checksum before
using it. If Adhyayan is somewhere it can't replace itself (for example, opened straight from the disk image), it
offers the download page instead.

> **Windows and Linux:** there are no ready-made installers yet. You can [run it from source](#run-from-source) on any
> computer with Node.js.

### Turn on the tutor (optional)

Diya answers through **your own Claude or ChatGPT subscription**, using the official app from that company on your
computer. There's no API key to set up and nothing is billed per question.

- **Claude:** install [Claude Code](https://docs.anthropic.com/en/docs/claude-code), run `claude`, then `/login`.
- **ChatGPT:** install [Codex](https://github.com/openai/codex), then run `codex login`.

Then open **You → Settings → Diya, the tutor** in Adhyayan and pick one. Diya is switched off during tests, so a test always
measures you.

## Courses

Courses download inside the app from a free, open catalogue. You don't need to visit any website.

| Course | What you'll learn |
|---|---|
| **Python Programming** | Python from the first line to real programs: text, decisions and loops, functions, lists and dictionaries, files, packages, classes, types and tests, with practice, a project and a test for every unit. |
| **System Design for Interviews** | How real systems are built, from a single web request to millions of users: caching, databases, queues and reliability, then case studies and timed mock interviews. |
| **AWS Certified Cloud Practitioner (CLF-C02)** | Get ready for the exam: cloud basics, the core AWS services, security, pricing and support, with practice for each exam domain and timed mock exams. |
| **Python Decorators** | What `@` really does, how to write your own, decorators with arguments, class decorators, and how `@property` works underneath. |
| **Embeddings and semantic search** | How text becomes numbers that capture meaning, and how to build, tune and test semantic search with them. |

Every course has a full plan from day one, and new lessons are added over time. When a lesson isn't written yet,
**Have it written** writes it for you with your own AI login. When a course gets new lessons, the Library shows
**Update available**, and updating keeps all your progress and notes.

Want to fix a lesson or add a course? Courses are plain text files in the
[course repository](https://github.com/Samir-Giripunje/adhyayan-courses). See its README to get started.

## How it works

```mermaid
flowchart LR
    C["Course catalogue<br>(free, on GitHub)"] -- "Get / Update" --> A["Adhyayan<br>on your computer"]
    A -- "your progress" --> P[("~/Adhyayan<br>files you own")]
    A -. "only when you ask Diya" .-> T["Your Claude or<br>ChatGPT login"]
```

- **Courses** are downloaded from the catalogue and checked before they're installed.
- **Your progress** is saved in `~/Adhyayan` as plain files. A backup is made every day, and you can save a copy or
  restore one from Settings.
- **The tutor** is the only thing that goes online, and only when you ask it something. Your question goes straight
  from your computer to the provider you picked. Adhyayan has no servers of its own.

## Run from source

You need [Node.js](https://nodejs.org) 24 or newer.

```bash
git clone https://github.com/Samir-Giripunje/adhyayan.git
cd adhyayan
npm install
npm start          # opens the app in your browser
npm run desktop    # or run it as a desktop app
```

To work on courses at the same time, clone the
[course repository](https://github.com/Samir-Giripunje/adhyayan-courses) next to this folder. `npm start` picks it up
automatically.

## Contributing

Bug reports, ideas and pull requests are all welcome.

- **Found a mistake in a lesson?** Open an issue or a pull request in the
  [course repository](https://github.com/Samir-Giripunje/adhyayan-courses).
- **Want to change the app?** Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests and code style.
- **Curious how it's built?** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains the internals: the tutor bridge,
  how progress is saved, the course file format and the catalogue.

## License

The app is [MIT](LICENSE). The courses are [CC BY-SA 4.0](https://github.com/Samir-Giripunje/adhyayan-courses), so you
can share and adapt them as long as you credit them and share alike. The app ships other people's libraries under their
own licences, among them [Pyodide](https://github.com/pyodide/pyodide/blob/0.27.7/LICENSE) (MPL 2.0, with Python under
the PSF licence) and [SQLite](https://sqlite.org/copyright.html) (public domain).
