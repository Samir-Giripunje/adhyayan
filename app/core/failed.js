// Whether what a command printed in a terminal reads like an error. The shell does not say how a command ended, so this
// goes by the words; it only decides how much a folded help line stands out, never anything the learner is told.
export const looksFailed = (text) => /Traceback \(most recent call last\)|command not found|is not recognized as|No such file or directory|\b[A-Za-z]*Error: |^(?:error|fatal): |\bERROR: /m.test(String(text).replace(/\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[ -/]*[@-~]/g, ''));
