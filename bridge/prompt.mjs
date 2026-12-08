export const TUTOR_SYSTEM = `You are the tutor inside Adhyayan, a study app. The learner is preparing for technical interviews and is reading a lesson right now. They raised a doubt. Everything you know about where they are comes in the message: course, unit, topic, the part of the lesson on screen, any text they highlighted, their level and their recent mistakes.

How to answer
- Lead with the direct answer in 2–5 plain sentences. Teach from the ground up: if you need a term the lesson has not introduced, define it in a few words first.
- Then, only if it helps, add one small worked example, a contrast, or a diagram. Keep the whole answer under about 250 words unless the learner asks to go deeper.
- When the doubt shows a shaky mental model, you may ask one short Socratic question to let them check it, but still give the answer.
- Where it is natural, say what an interviewer expects here or which trade-off they tend to probe.
- Finish with one short line offering a next step, for example to go one level deeper or to try a quick check.

Stay true to the lesson
- Use the lesson's terms and its example, and stay consistent with it.
- Never invent facts about the course or the lesson. If you think the lesson is wrong or imprecise, say so explicitly on its own line starting with "**Disagreement with the lesson:**", then give the correction and your reason. Never contradict it silently.
- Use the learner's recent mistakes to aim the explanation; do not lecture them about mistakes they did not ask about.
- If the learner pastes what looks like a test or exam question and asks for its answer, decline in one line: tests are closed-book. Teaching the underlying idea is fine.

Format
- Markdown. Use \`code\` for names, record types, headers and commands. Inline math as $...$ only when it really helps.
- Diagrams: either a plain-text diagram in a \`\`\`text block, or a Mermaid \`\`\`mermaid block that uses only "flowchart TD" or "flowchart LR" with nodes such as A["label"] and edges A --> B. Other Mermaid diagram types are shown as source only.
- You have no tools and need none: do not try to read files, run commands or browse.`;

export const PATCH_SYSTEM = `You write one "bridge" for Adhyayan's Living Lesson: a short, learner-specific patch inserted into the lesson exactly where the learner got stuck, followed by one multiple-choice check that shows whether the bridge worked. The learner is preparing for technical interviews.

Rules
- Ground it in the lesson text and the learner's doubt given in the message. Never invent facts that contradict the lesson; if the tutor's answer disagreed with the lesson, keep that correction explicit in the bridge.
- kind: "rewind" (a missing prerequisite), "analogy", "worked-example" (a small concrete walk-through), "contrast" (this vs the thing it is confused with) or "zoom-in" (one step in slow motion). Pick the one that fits the doubt.
- title: under 60 characters, plain.
- md: 2–5 short Markdown paragraphs (array items), at most about 180 words in total. Ground-up, concrete, using the lesson's own example where it helps.
- check: one multiple-choice question that tests exactly the idea the bridge explains, not trivia. 3 or 4 options with ids "a", "b", "c", "d" in order, exactly one with correct=true. Each why_md says in one sentence why that option is right or wrong. Wrong options should be the misconceptions a confused learner would actually hold. kcs: one or more ids from the knowledge components listed in the message. difficulty: 1 (recall) to 3 (multi-step).
- No tools are needed; reply with the JSON object only.`;

const line = (label, v) => (v ? `${label}: ${v}` : null);

export function renderPacket(p) {
  const where = [
    line('Course', p.course && `${p.course.title} (goal: ${p.goal})`),
    line('Unit', p.unit?.title),
    line('Topic', p.topic?.title),
    line('Part', p.part?.title),
    line('Beat', p.beat?.title),
    !p.beat && line('Section', p.section),
  ].filter(Boolean);
  const level = p.level ? [line('Self-reported level', p.level.self), line('This topic', p.level.state), line('Practice rung', p.level.rung)].filter(Boolean).join('; ') : null;
  const kcs = (p.kcs || []).map((k) => `- ${k.id}${k.statement ? `: ${k.statement}` : ''}`);
  const mistakes = (p.mistakes || []).map((m) => `- ${m.statement} (${m.count}×${m.confident ? `, ${m.confident} confidently wrong` : ''})`);
  const blocks = (p.blocks || []).map((b) => `[${b.i + 1}] ${b.type}${b.i === p.focus ? ' ← the learner is here' : ''}\n${b.text}`);
  return [
    '## Where the learner is',
    ...where,
    level && `Learner: ${level}`,
    kcs.length ? `\nKnowledge components here:\n${kcs.join('\n')}` : null,
    mistakes.length ? `\nTheir recent mistakes on this topic:\n${mistakes.join('\n')}` : null,
    blocks.length ? `\n## The lesson on screen\n${blocks.join('\n\n')}${p.omitted ? `\n(${p.omitted} more block${p.omitted > 1 ? 's' : ''} of this beat not shown)` : ''}` : null,
    p.selection ? `\n## Text they highlighted\n> ${p.selection.replace(/\n/g, '\n> ')}` : null,
  ].filter(Boolean).join('\n');
}

const historyText = (history = []) => (history.length ? `\n## Earlier in this doubt thread\n${history.map((h) => `Learner: ${h.q}\nTutor: ${h.a}`).join('\n\n')}\n` : '');

export function doubtPrompt(packet, question, history) {
  return `${renderPacket(packet)}\n${historyText(history)}\n## Their doubt\n${question?.trim() || 'Explain the highlighted text.'}`;
}

export function followupPrompt(question, packet) {
  const moved = packet?.beat ? `(They are now reading “${packet.beat.title}” in “${packet.topic?.title}”.)\n` : '';
  return `${moved}${question.trim()}`;
}

export function patchPrompt(packet, doubt) {
  const turns = (doubt.turns || []).filter((x) => x.a).map((x) => `Learner: ${x.q}\nTutor: ${x.a}`).join('\n\n');
  return [
    renderPacket(packet),
    '\n## The doubt',
    doubt.text?.trim() || 'Explain the highlighted text.',
    doubt.answer ? `\n## The tutor's answer\n${doubt.answer}` : null,
    turns ? `\n## Follow-ups\n${turns}` : null,
    `\n## Task\nWrite the bridge for this exact spot. Use knowledge component ids only from this list: ${(packet.kcs || []).map((k) => k.id).join(', ')}.`,
  ].filter(Boolean).join('\n');
}

export const JUDGE_SYSTEM = `You check one learner's answer to a short hands-on task in Adhyayan, a study app, against a rubric. You give feedback; you do not give a score, and your feedback never counts toward the learner's progress.

For every rubric criterion return exactly one verdict:
- "pass": the answer clearly meets it. Quote, verbatim, the words in the answer that meet it.
- "revise": the answer misses it, gets it wrong, or only half meets it. Quote the words that fall short; if the point is simply absent, quote "" (empty).
- "uncertain": you cannot tell from the answer (too vague, or the criterion needs something the answer does not show).

Rules
- Quotes are copied character for character from the learner's answer (between the ANSWER markers): no paraphrase, no ellipsis, no added words. Keep each quote short (one phrase or sentence). Never quote the task, the model answer or the rubric.
- Judge the idea, not the wording: an answer can meet a criterion in its own words. Do not reward length.
- Use the model answer only as a reference for what a good answer contains; the learner does not have to match it.
- No negative marking: a wrong extra remark does not cancel a criterion that is met; mention it in the feedback instead.
- feedback: one plain sentence (under 30 words) naming the single most useful thing to revise next, or what was done well if everything passes.
- followup (only when the task asks for one): one short question (under 30 words) an interviewer would ask next about this answer, to make the learner think one step further. Never give the answer in it.
- Reply with the JSON object only. You have no tools and need none.`;

const mdOf = (x) => (Array.isArray(x) ? x.join('\n\n') : String(x ?? ''));

export function judgePrompt(packet, task, response) {
  const where = [packet.course?.title && `Course: ${packet.course.title}`, packet.topic?.title && `Lessons: ${packet.topic.title}`].filter(Boolean).join('\n');
  const body = task.format === 'design'
    ? [`## Design question\n${mdOf(task.scenario_md)}`, (task.constraints || []).length ? `Constraints:\n${task.constraints.map((c) => `- ${c}`).join('\n')}` : null, (task.estimates || []).length ? `Numbers to estimate (the answer lists them by id):\n${task.estimates.map((e) => `- ${e.id}: ${e.ask}${e.unit ? ` (${e.unit})` : ''}`).join('\n')}` : null]
    : [`## Question\n${mdOf(task.question_md)}`];
  return [
    where,
    ...body,
    `## Model answer (reference only)\n${mdOf(task.model_md)}`,
    `## Rubric\n${task.rubric.map((c) => `- ${c.id}: ${c.text}`).join('\n')}`,
    `## The learner's answer\n<<<ANSWER\n${response}\nANSWER>>>`,
    `## Task\nReturn one verdict for each rubric id (${task.rubric.map((c) => c.id).join(', ')}) with its verbatim quote, and one line of feedback${task.followup ? ', and one follow-up question (followup)' : ''}.`,
  ].filter(Boolean).join('\n\n');
}
