// core@1 XP rules (FINAL_PLAN §8.2), one module so a rules change is one diff.
export const VERSION = 'core@1';
export const RATE = 5;
export const BONUS = 2;
export const EST = { mcq: 0.75, predict: 1.0, code: 12, explain: 5 };
export const B = I => Math.min(2, 1 + 0.25 * Math.log2(1 + I));

// Assessment modes (FINAL_PLAN §5.4). nKc = knowledge components on the node.
export const MODES = {
  code: {
    quizKinds: ['predict', 'predict', 'mcq'],
    reviewKind: 'predict',
    practiceItems: () => 0,
    practiceKind: 'code',
    checkEst: nKc => EST.code + nKc * EST.predict,
    retainedEst: () => EST.code,
  },
  prediction: {
    quizKinds: ['predict', 'predict', 'mcq'],
    reviewKind: 'predict',
    practiceItems: nKc => nKc + 1,
    practiceKind: 'predict',
    checkEst: nKc => (nKc + 1) * EST.predict,
    retainedEst: nKc => (nKc + 1) * EST.predict,
  },
  quiz: {
    quizKinds: ['mcq', 'mcq', 'mcq'],
    reviewKind: 'mcq',
    practiceItems: nKc => nKc + 1,
    practiceKind: 'mcq',
    checkEst: nKc => 2 * nKc * EST.mcq,
    retainedEst: nKc => 2 * nKc * EST.mcq,
  },
};

export const award = {
  quizSlot: kind => Math.round(RATE * EST[kind]),
  practice: (mode, nKc) => mode === 'code' ? RATE * EST.code
    : Math.round(RATE * MODES[mode].practiceItems(nKc) * EST[MODES[mode].practiceKind]),
  proof: (mode, nKc) => Math.round((RATE + BONUS) * MODES[mode].checkEst(nKc)),
  retained: (mode, nKc, I) => {
    const est = MODES[mode].retainedEst(nKc);
    return Math.round(RATE * est * B(I) + BONUS * est);
  },
  review: (kind, I) => Math.round(RATE * EST[kind] * B(I)),
  explain: score => Math.round(RATE * EST.explain * score),
  boss: (est, I) => Math.round(RATE * est * B(I) + BONUS * est),
};

export const level = xp => { let L = 1; while (60 * Math.pow(L, 1.8) <= xp) L++; return L; };
export const levelFloor = L => 60 * Math.pow(L - 1, 1.8);
