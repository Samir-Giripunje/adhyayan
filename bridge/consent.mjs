// One yes for everything that runs on this computer at the page's asking: a terminal (electron/terminal.mjs) and the
// real Python (bridge/server.mjs /py/*). Once the app has shown anything that is not official (bridge/trust.mjs), a
// script hidden in it could be doing the asking, so the learner is asked, in a dialog of the system that no page can
// answer. Held in the desktop app's main process; without a dialog (`ask`: npm start) nothing is asked.
//
// ask(why) → { yes, remember } | null. null: it could not be asked (no window); nothing is decided.
//   no             closed until the app is started again, never asked a second time
//   yes            holds until the app is closed, unless another course is opened from outside
//   yes, remember  also on later starts, for exactly what is there now: anything new or changed asks again
export function createConsent({ trust, ask = null, log = () => {} }) {
  let no = false;
  let yes = null;       // what had been opened from outside when the yes was given
  let asking = null;

  const covered = () => !!yes && trust.outside().every((x) => yes.has(x));

  // Is a question still to be answered (or already answered no)?
  function needed() {
    if (!ask || !trust?.exposed() || covered()) return false;
    if (no || asking) return true;
    if (!trust.approved()) return true;
    yes = new Set(trust.outside()); // remembered, and nothing has been added or changed since
    return false;
  }

  return {
    needed,
    refused: () => no,
    // → may programs run? Asks, once, if that is still open.
    allow() {
      if (!needed()) return Promise.resolve(true);
      if (no) return Promise.resolve(false);
      if (asking) return asking;
      const seen = new Set(trust.outside());
      const there = trust.present(); // what the question is about: later arrivals are not part of the answer
      asking = Promise.resolve().then(() => ask(trust.exposed())).then((a) => {
        if (!a) return false;
        if (!a.yes) { no = true; return false; }
        yes = seen;
        if (a.remember) trust.approve(there);
        return true;
      }, (e) => { log(`[consent] asking: ${e?.message || e}`); return false; })
        .finally(() => { asking = null; });
      return asking;
    },
  };
}

// The words of the dialog. `why`: what the app saw.
export function consentBox(why) {
  const saw = why.kind === 'file' ? 'a course file that was opened by hand'
    : why.kind === 'catalogue' ? 'courses from another catalogue address'
      : 'course files that did not come, as they are, from its own catalogue (a course from a file, one built or rewritten here, or a file changed on this computer)';
  return {
    type: 'warning', buttons: ['Don’t run programs', 'Let programs run'], defaultId: 0, cancelId: 0, noLink: true,
    message: 'May programs run on this computer?',
    detail: `${why.before ? 'At an earlier start, this' : 'This'} app showed ${saw}.\n\nA program or a terminal here can do anything on this computer that you can, and a course made by someone else could hold hidden instructions that start one. Say yes only if you trust where your courses came from.\n\nIf you say no, your files stay as they are and Run uses the Python inside the app’s page, which can do less. The terminal stays closed. You will be asked again the next time you start Adhyayan.`,
    checkboxLabel: 'Don’t ask again until I open another course from outside', checkboxChecked: false,
  };
}
