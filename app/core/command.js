// What Run really starts, said the same way by the desktop bridge, the browser's Python and the line over the result:
// a program given to start the learner's file, else a module of a package as one runs it from the folder above
// (`-m stall.receipt`, so that its neighbours' names work), else the file itself. The learner's own file is run as it is.
export const moduleOf = (file) => (/^[A-Za-z_]\w*\/[A-Za-z_]\w*\.py$/.test(file) ? file.slice(0, -3).replace('/', '.') : null);
export const runOf = (file, { starter = null, mine = false } = {}) => starter || (!mine && moduleOf(file) ? `-m ${moduleOf(file)}` : file);
