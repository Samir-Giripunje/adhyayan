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

<img src="docs/media/demo.gif" width="900" alt="A short tour of Adhyayan: open a course, guess before a lesson, go through it one step at a time, answer a small question inside it, and ask the tutor a doubt">

</div>

<br>

*Adhyayan* (अध्ययन) means "study" in Hindi and Sanskrit.

## Why Adhyayan

- **You always know what to do next.** Open the app and press **Continue**. It picks the next lesson, practice or
  review for you, so you never waste time deciding.
- **Lessons in small steps.** Each lesson starts with a question to guess at (never marked), gives the answer in one
  line, then goes one step at a time, each with a picture, an example or something to try. Small questions inside the
  steps tell you *why* you were right or wrong, and the lesson ends with the points to remember.
- **You remember what you learn.** Earlier questions come back just as you're about to forget them (spaced recall),
  so the course sticks long after you finish it.
- **Learn by doing.** Hands-on tasks run real Python inside the app and check your code as you go.
- **A tutor on every page.** Stuck? Ask Diya. She knows which lesson you're on and answers in plain words.
- **Yours, on your computer.** No account, no ads, no tracking. Your progress is a folder of files you own, and
  everything except the tutor works offline.

## A quick tour

<table>
<tr>
<td width="50%" valign="top">

**Home: one button to keep going**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/home-dark.png">
  <img src="docs/media/home-light.png" alt="Home screen showing the course in progress, the next step and a Continue button">
</picture>

</td>
<td width="50%" valign="top">

**Pick a course and press Get**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/explore-dark.png">
  <img src="docs/media/explore-light.png" alt="Explore courses: the course catalogue with a Get button on each course">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**See your whole path**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/course-map-dark.png">
  <img src="docs/media/course-map-light.png" alt="Course map showing finished lessons, the current lesson and what comes next">
</picture>

</td>
<td valign="top">

**Lessons one step at a time**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/lesson-dark.png">
  <img src="docs/media/lesson-light.png" alt="A lesson about HTTP part-way through: your guess beside the answer, the answer in one line, and the first step with an example request and response">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**Try it inside the lesson**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/lesson-turn-dark.png">
  <img src="docs/media/lesson-turn-light.png" alt="A small exercise inside the lesson: sort HTTP requests into two groups, with the reason shown for the one in the wrong group">
</picture>

</td>
<td valign="top">

**Quick recall that explains every answer**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/recall-dark.png">
  <img src="docs/media/recall-light.png" alt="A recall question marked correct, with the reason for the answer">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**Ask Diya about the lesson you're on**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/ask-diya-dark.png">
  <img src="docs/media/ask-diya-light.png" alt="The Ask Diya tutor panel answering a question next to the lesson">
</picture>

</td>
<td valign="top">

**Write and run real Python**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/python-dark.png">
  <img src="docs/media/python-light.png" alt="A hands-on Python task with code, test results and a hint on the failing check">
</picture>

</td>
</tr>
<tr>
<td valign="top">

**Courses keep getting better**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/library-dark.png">
  <img src="docs/media/library-light.png" alt="The Library showing one course up to date and one with an update available">
</picture>

</td>
<td></td>
</tr>
</table>

<sub>Every screen comes in light and dark. GitHub shows the one that matches your theme.</sub>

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

Then open **Settings → AI tutor** in Adhyayan and pick one. Diya is switched off during tests, so a test always
measures you.

## Courses

Courses download inside the app from a free, open catalogue. You don't need to visit any website.

| Course | What you'll learn |
|---|---|
| **System Design for Interviews** | How real systems are built, from a single web request to millions of users: caching, databases, queues and reliability, then case studies and timed mock interviews. |
| **AWS Certified Cloud Practitioner (CLF-C02)** | Get ready for the exam: cloud basics, the core AWS services, security, pricing and support, with practice for each exam domain and timed mock exams. |
| **Python Decorators** | What `@` really does, how to write your own, decorators with arguments, class decorators, and how `@property` works underneath. |
| **Embeddings and semantic search** | How text becomes numbers that capture meaning, and how to build, tune and test semantic search with them. |

Every course has a full plan from day one, and new lessons are added over time. When a lesson isn't written yet,
**Generate** can write it for you with your own AI login. When a course gets new lessons, the Library shows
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
