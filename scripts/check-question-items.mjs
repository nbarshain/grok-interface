// Run: node scripts/check-question-items.mjs
import { createRequire } from 'node:module';
import { choiceAnswer, formatAnswers, openQuestions, questionItems, showSendAll, withAnswers } from '../renderer/src/data/questionItems.ts';
import { isNotAddressed } from '../renderer/src/data/needsReply.ts';

const require = createRequire(new URL('../renderer/package.json', import.meta.url));
const { unified } = await import(require.resolve('unified'));
const { default: remarkParse } = await import(require.resolve('remark-parse'));
const { default: remarkGfm } = await import(require.resolve('remark-gfm'));
const parser = unified().use(remarkParse).use(remarkGfm);
/** How the answer message renders: whether markdown sees a list, and the bold labels it shows. */
const rendered = (text) => {
  const found = { lists: 0, labels: [] };
  const walk = (n) => {
    if (n.type === 'list') found.lists++;
    if (n.type === 'strong') found.labels.push(n.children.map((c) => c.value).join(''));
    n.children?.forEach(walk);
  };
  walk(parser.parse(text));
  return found;
};

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const qs = (text) => questionItems(text).map((q) => [q.label, q.question]);

const sixItems = [
  'Status of the widget work:',
  '',
  '1. Export to CSV is done and deployed to staging.',
  '2. The archive job runs nightly at 02:00.',
  '3. Sharing is behind a feature flag for now.',
  '4. **Release timing:** the freeze starts Dec 15. Should we ship before the freeze?',
  '5. Docs are updated in the `widgets` space.',
  '6. Which parent should the epic use, EX-100 or EX-200?',
].join('\n');

const rollout = [
  'Plan for the rollout report:',
  '',
  '1. Which team should own the weekly export?',
  '2. The nightly job already writes the raw rows.',
  '3. Filters are saved per user.',
  '4. Ended rows need a rule:',
  '- Keep them visible for 30 days.',
  '- Grey them out in the table.',
  '- Hide them from totals once they end. Agree?',
  "5. Should an ended row show the last day covered (Dec 31) or the day it came off (Jan 1), always in the company's time zone? I'd go with Dec 31 so it matches the alert.",
  '6. Docs will follow next week.',
].join('\n');
const endedRow = "Should an ended row show the last day covered (Dec 31) or the day it came off (Jan 1), always in the company's time zone?";
const indented = (n) => rollout.replaceAll('\n- ', `\n${' '.repeat(n)}- `);
const long = `1. ${'Should the export include every archived widget from the old workspace '.repeat(3)}or only the active ones?`;

const rolloutAnswers = questionItems(rollout).map((q, i) => ({ label: q.label, question: q.question, answer: `Answer ${i + 1}` }));
const rolloutMsg = { author: 'bot', kind: 'chat', text: rollout, status: { type: 'chat' } };
const flaggedRollout = { ...rolloutMsg, notAddressed: true };

const ten = [
  'Launch plan decisions:',
  '',
  '1. Which channel should launch first?',
  'A) Email',
  'B) SMS',
  '2. Who approves the copy?',
  'A) Marketing',
  'B) Legal',
  'C) Both',
  '3. Pick a rollout order:',
  'A) Web first',
  'B) Mobile first',
  '4. Should the banner be dismissible?',
  'A) Yes',
  'B) No, keep it fixed',
  '5. Launch window:',
  'A) Monday',
  'B) Wednesday',
  'C) Friday',
  '6. Default channels for it:',
  'A) Email only',
  'B) Email and SMS',
  'C) All channels',
  '7. Reminder cadence',
  'A) Daily',
  'B) Weekly',
  '8. Do we track opens?',
  'a. Yes',
  'b. No',
  '9. Push to the employee app:',
  'A) Yes, on day one',
  'B) After a week',
  'C) Never',
  '10. Once you answer:',
  'A) I draft the plan',
  'B) You review it first',
  'C) We meet to decide',
].join('\n');

const tenMsg = { author: 'bot', kind: 'chat', text: ten, status: { type: 'chat' } };
const cases = [
  ['10 decisions: boxes 1-10', qs(ten).map(([l]) => l), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']],
  ['option items headed by the prompt', qs(ten).filter(([l]) => ['3', '5', '6', '7', '9', '10'].includes(l)).map(([, q]) => q),
    ['Pick a rollout order', 'Launch window', 'Default channels for it', 'Reminder cadence', 'Push to the employee app', 'Once you answer']],
  ['question items keep the question as heading', qs(ten).filter(([l]) => ['1', '2', '4', '8'].includes(l)).map(([, q]) => q),
    ['Which channel should launch first?', 'Who approves the copy?', 'Should the banner be dismissible?', 'Do we track opens?']],
  // multiple choice
  ['10 decisions: all multiple choice', questionItems(ten).map((q) => q.options.length >= 2), Array(10).fill(true)],
  ['options parsed with letter and text', questionItems(ten)[5].options, [{ letter: 'A', text: 'Email only' }, { letter: 'B', text: 'Email and SMS' }, { letter: 'C', text: 'All channels' }]],
  ['lowercase letters kept as written', questionItems(ten)[7].options.map((o) => o.letter), ['a', 'b']],
  ['(a) style options', questionItems('1. Pick a format\n   - (a) PDF\n   - (b) CSV')[0].options, [{ letter: 'a', text: 'PDF' }, { letter: 'b', text: 'CSV' }]],
  ['1/4/5 example stays free text', questionItems(rollout).map((q) => [q.label, q.options.length]), [['1', 0], ['4', 0], ['5', 0]]],
  ['colon line with one option stays a text box', questionItems('1. Pick a format:\nA) PDF')[0].options, []],
  ['a message can mix both', questionItems('1. Ship it?\n2. Format:\nA) PDF\nB) CSV').map((q) => [q.label, q.options.length]), [['1', 0], ['2', 2]]],
  ['choiceAnswer: a pick', choiceAnswer(questionItems(ten)[5], 'B', ''), 'B, Email and SMS'],
  ['choiceAnswer: Other wins over a pick', choiceAnswer(questionItems(ten)[5], 'B', '  Slack only '), 'Other: Slack only'],
  ['choiceAnswer: nothing chosen', choiceAnswer(questionItems(ten)[5], null, ' '), ''],
  ['choiceAnswer: multi-line Other keeps its lines', choiceAnswer(questionItems(ten)[5], null, ' Slack first\nEmail later \n'), 'Other: Slack first\nEmail later'],
  ['multi-line answers are sent intact', formatAnswers([{ label: '1', question: 'Ship it?', answer: 'Yes\n- after review\n- on Monday' }, { label: '6', question: 'Channels', answer: 'Other: Slack first\nEmail later', choice: true }]),
    'Answers to your questions:\n\n**1.** Ship it?\nYes\n- after review\n- on Monday\n\n**6.** Other: Slack first\nEmail later'],
  ['choice answers are one line each', formatAnswers([{ label: '1', question: 'Which channel should launch first?', answer: 'A, Email', choice: true }, { label: '6', question: 'Default channels for it', answer: 'Other: Slack only', choice: true }]),
    'Answers to your questions:\n\n**1.** A, Email\n\n**6.** Other: Slack only'],
  ['mixed send keeps text answers as before', formatAnswers([{ label: '1', question: 'Ship it?', answer: 'Yes', }, { label: '2', question: 'Format', answer: 'B, CSV', choice: true }]),
    'Answers to your questions:\n\n**1.** Ship it?\nYes\n\n**2.** B, CSV'],
  ['choice send renders 1, 6, 10', rendered(formatAnswers(['1', '6', '10'].map((label) => ({ label, question: 'q', answer: 'A, x', choice: true })))), { lists: 0, labels: ['1.', '6.', '10.'] }],
  ['partial choice answers stay not addressed', isNotAddressed(withAnswers(tenMsg, { i1: 'A, Email' }), false), true],
  ['every choice answered addresses it', isNotAddressed(withAnswers({ ...tenMsg, notAddressed: true }, Object.fromEntries(questionItems(ten).map((q) => [q.key, 'A, x']))), false), false],
  ['options don\'t leak into the heading', questionItems(ten)[1].heading, 'Who approves the copy?'],
  ['bulleted lowercase options', qs('1. Pick a format\n   - (a) PDF\n   - (b) CSV'), [['1', 'Pick a format']]],
  ['"a." options, indented', qs('1. Pick a format\n   a. PDF\n   b. CSV'), [['1', 'Pick a format']]],
  ['colon line with one option', qs('1. Pick a format:\nA) PDF'), [['1', 'Pick a format']]],
  ['one option without a colon is not a question', qs('1. Pick a format\nA) PDF'), []],
  ['"?" only in an option, prompt is the heading', qs('1. Pick one\nA) Ship now?'), [['1', 'Pick one']]],
  ['plain "Done." item', qs('1. Done.\n2. Also done.'), []],
  ['colon intro without options', qs('1. Next steps:\n   - Write the doc\n   - Share it'), []],
  ['colon-ended item alone', qs('1. Notes for later:'), []],

  ['rollout: boxes 1, 4, 5', qs(rollout), [['1', 'Which team should own the weekly export?'], ['4', 'Agree?'], ['5', endedRow]]],
  ['rollout: keys follow top-level items', questionItems(rollout).map((q) => q.key), ['i1', 'i4', 'i5']],
  ['rollout: bullets indented 2 spaces', qs(indented(2)).map(([l]) => l), ['1', '4', '5']],
  ['rollout: bullets nested 3 spaces', qs(indented(3)).map(([l]) => l), ['1', '4', '5']],
  ['list start number is respected', qs('4. Done.\n5. Ready?'), [['5', 'Ready?']]],
  ['rendered numbers, not typed ones', qs('1. One.\n1. Two?\n1. Three?'), [['2', 'Two?'], ['3', 'Three?']]],
  ['one box per item, all question sentences', qs('1. Ship it? Or wait?\n   - Also, tag it?'), [['1', 'Ship it? Or wait? Also, tag it?']]],
  ['"?" in a link URL ignored', qs('1. See [the page](https://example.com/?q=1).'), []],
  ['short heading is the full question', questionItems(rollout)[2].heading, endedRow],
  ['long heading is shortened at a word', (() => { const [q] = questionItems(long); return q.heading.length <= 160 && q.heading.endsWith('…') && !q.heading.includes('  ') && q.question.endsWith('active ones?'); })(), true],

  ['6 items, 2 questions', qs(sixItems), [['4', 'Should we ship before the freeze?'], ['6', 'Which parent should the epic use, EX-100 or EX-200?']]],
  ['keys are item positions', questionItems(sixItems).map((q) => q.key), ['i4', 'i6']],
  ['bullets numbered by position', qs('Notes:\n- Done.\n- Ready to merge?\n- Also done.'), [['2', 'Ready to merge?']]],
  ['bullet numbering restarts per list', qs('- A?\n\nMiddle paragraph.\n\n- B.\n- C?'), [['1', 'A?'], ['2', 'C?']]],
  ['ordered "1)" style', qs('1) Fine.\n2) Ok to proceed?'), [['2', 'Ok to proceed?']]],
  ['"?" mid-item still gets a box', qs('1. What? No, it is fine.'), [['1', 'What?']]],
  ['"?" only in inline code ignored', qs('1. Use the `?debug=1` flag'), []],
  ['item ending in code with "?" ignored', qs('1. The regex is `foo?`'), []],
  ['code inside a question is kept in the label', qs('1. Should I bump `version`?'), [['1', 'Should I bump version?']]],
  ['lists inside fenced code ignored', qs('```\n1. Is this code?\n```\n2. Real one?'), [['2', 'Real one?']]],
  ['nested bullet question belongs to its item', qs('1. Handle reassignments:\n   - Unassign later?\n2. Done.'), [['1', 'Unassign later?']]],
  ['lazy continuation line joins the item', qs('1. First line of the item\ncontinues and asks: ready?'), [['1', 'First line of the item continues and asks: ready?']]],
  ['loose list (blank lines) works', qs('1. One.\n\n2. Two?\n\n3. Three.'), [['2', 'Two?']]],
  ['trailing paragraph inside item not used', qs('1. Should we ship?\n\n   More context here.'), [['1', 'Should we ship?']]],
  ['question in parentheses/quotes', qs('1. Then ask "is it live?"'), [['1', 'Then ask "is it live?"']]],
  ['links reduced to their text', qs('1. Did you read [the spec](https://example.com)?'), [['1', 'Did you read the spec?']]],
  ['plain paragraph question gets a box', qs('Should I ship it?'), [['1', 'Should I ship it?']]],
  ['open questions skip answered keys', openQuestions({ author: 'bot', kind: 'chat', text: sixItems, answers: { i4: 'Yes' } }).map((q) => q.key), ['i6']],
  ['no boxes on Noah\'s messages', openQuestions({ author: 'me', kind: 'chat', text: sixItems }).length, 0],
  ['no boxes on decision cards', openQuestions({ author: 'bot', kind: 'decision', text: sixItems }).length, 0],
  ['format one answer', formatAnswers([{ label: '4', question: 'Ship before the freeze?', answer: ' Yes, Dec 12. ' }]), 'Answer to your question:\n\n**4.** Ship before the freeze?\nYes, Dec 12.'],
  ['Other Comments alone sends like a single reply', formatAnswers([{ label: 'Other Comments', question: 'Other Comments', answer: ' Fake extra note ' }]), 'Other comments:\n\n**Other Comments.**\nFake extra note'],
  ['Send all includes Other Comments and does not count it as a question', formatAnswers([{ label: '1', question: 'A?', answer: 'Yes' }, { label: '2', question: 'B?', answer: 'No' }, { label: 'Other Comments', question: 'Other Comments', answer: 'Also this' }]), 'Answers to your questions:\n\n**1.** A?\nYes\n\n**2.** B?\nNo\n\n**Other Comments.**\nAlso this'],
  ['Other Comments does not change the open-question count', openQuestions({ author: 'bot', kind: 'chat', text: '1. Ship it?\n2. When?' }).length, 2],
  ['Send all shows only when there is more than one question', [showSendAll(1), showSendAll(2), showSendAll(0)], [false, true, false]],
  ['format several answers', formatAnswers([{ label: '4', question: 'A?', answer: 'Yes' }, { label: '6', question: 'B?', answer: 'EX-100\nbecause it is older' }]),
    'Answers to your questions:\n\n**4.** A?\nYes\n\n**6.** B?\nEX-100\nbecause it is older'],
  ['Send all on 1, 4, 5 renders 1, 4, 5', rendered(formatAnswers(rolloutAnswers)), { lists: 0, labels: ['1.', '4.', '5.'] }],
  ['single Send on 4 renders 4', rendered(formatAnswers(rolloutAnswers.slice(1, 2))), { lists: 0, labels: ['4.'] }],
  ['raw text keeps 1, 4, 5', formatAnswers(rolloutAnswers).match(/^\*\*\d+\.\*\*/gm), ['**1.**', '**4.**', '**5.**']],
  // withAnswers: answering every box addresses the message
  ['partial answers keep the manual flag', withAnswers(flaggedRollout, { i4: 'Yes' }).notAddressed, true],
  ['partial answers stay not addressed', isNotAddressed(withAnswers(rolloutMsg, { i4: 'Yes' }), false), true],
  ['last box clears the manual flag', 'notAddressed' in withAnswers(withAnswers(flaggedRollout, { i1: 'Ops' }), { i4: 'Yes', i5: 'Dec 31' }), false],
  ['all answered (mixed sends) is addressed', isNotAddressed(withAnswers(withAnswers(flaggedRollout, { i4: 'Yes' }), { i1: 'Ops', i5: 'Dec 31' }), false), false],
  ['answers are merged', withAnswers(withAnswers(rolloutMsg, { i4: 'Yes' }), { i1: 'Ops' }).answers, { i4: 'Yes', i1: 'Ops' }],
  ['re-flagging later still works', isNotAddressed({ ...withAnswers(flaggedRollout, { i1: 'a', i4: 'b', i5: 'c' }), notAddressed: true }, true), true],
];

const trailing = 'Fake: the banner copy is drafted.\n\n- What should the warning say?\n\nWant me to save the ROWS-7167 rewrite to Linear?';
const keyed = (text) => questionItems(text).map((q) => [q.key, q.label, q.heading]);
const trailingMsg = { author: 'bot', kind: 'chat', text: trailing };
cases.push(
  ['trailing: bullet question + closing question paragraph → 1 and 2, keys i1 and p1', keyed(trailing), [['i1', '1', 'What should the warning say?'], ['p1', '2', 'Want me to save the ROWS-7167 rewrite to Linear?']]],
  ['trailing: only the question sentence of the paragraph', qs('1. Which day works?\n\nThanks for the notes. Should I send the fake invite now? I can wait.'), [['1', 'Which day works?'], ['2', 'Should I send the fake invite now?']]],
  ['standalone: a ? paragraph with no list question gets a box, numbered from 1', [qs('Fake: all done.\n\nWant me to publish the fake draft?'), qs('- Fake note one\n- Fake note two\n\nWant me to publish the fake draft?')], [[['1', 'Want me to publish the fake draft?']], [['1', 'Want me to publish the fake draft?']]]],
  ['trailing: closing paragraph that asks nothing → list question only', qs('- What should the warning say?\n\nI will check back tomorrow.'), [['1', 'What should the warning say?']]],
  ['standalone: a ? paragraph before the list gets a box in place; the trailing one keeps p1', keyed('Quick questions?\n\n- Who owns the fake rollout?\n\nShall I file it?'), [['p2', '2', 'Quick questions?'], ['i1', '1', 'Who owns the fake rollout?'], ['p1', '3', 'Shall I file it?']]],
  ['trailing: several, numbered after the highest list number; ? in code/URLs doesn\'t count', keyed('4. Which region?\n5. Fake note.\n\nRun `ls?` first. See [doc](https://example.com/?a=1).\n\nShould I deploy? Or wait for QA?'), [['i1', '4', 'Which region?'], ['p1', '6', 'Should I deploy? Or wait for QA?']]],
  ['trailing: after a later list without questions still counts', keyed('- Who reviews it?\n\nDone so far:\n\n- Fake step one\n- Fake step two\n\nAnything else?'), [['i1', '1', 'Who reviews it?'], ['p1', '3', 'Anything else?']]],
  ['standalone: a paragraph between two question lists gets a box in place', keyed('- Who reviews it?\n\nAlso, by the way?\n\n1. When does it ship?'), [['i1', '1', 'Who reviews it?'], ['p1', '2', 'Also, by the way?'], ['i2', '1', 'When does it ship?']]],
  ['trailing: list keys unchanged by the paragraph (stored answers still match)', questionItems(trailing).filter((q) => q.key.startsWith('i')).map((q) => q.key), questionItems('Fake: the banner copy is drafted.\n\n- What should the warning say?').map((q) => q.key)],
  ['trailing: answering p1 too addresses the message', [openQuestions(withAnswers(trailingMsg, { i1: 'Fake copy' })).map((q) => q.key), openQuestions(withAnswers(trailingMsg, { i1: 'Fake copy', p1: 'Yes' }))], [['p1'], []]],
);

const sectioned = [
  'Fake: notes on the sample rollout.',
  '',
  '**1. "Sample label"**',
  'We could keep the sample label or rename it. So the question is whether to keep the sample label as is.',
  '',
  '**2. Fake owner**',
  '- Who should own the fake rollout?',
  '',
  '**3. Fake timing**',
  'If the fake vendor ships early, we move the date up.',
  '',
  '**4. The sample lock gap**',
  '- Option one keeps the fake lock.',
  '- Option two drops it.',
  '',
  'Which do you want?',
  '',
  '**7. Okay, the drafts stay unfiled.**',
].join('\n');
const headed = '### 1. Fake rollout date\nLet me know whether Friday works for the fake launch.\n\n### 2. Fake summary\nAll good, nothing to decide.\n\n### 3. Fake banner\n- Short copy\n- Long copy\n\nThoughts?';
cases.push(
  ['sections: bold-numbered, keys s<n>, own numbers; If-prose and confirmations skipped', keyed(sectioned), [
    ['s1', '1', 'So the question is whether to keep the sample label as is.'],
    ['s2', '2', 'Fake owner — Who should own the fake rollout?'],
    ['s4', '4', 'The sample lock gap — Which do you want?'],
  ]],
  ['sections: their bullets and paragraphs are theirs, not list items or trailing paragraphs', questionItems(sectioned).map((q) => q.key[0]), ['s', 's', 's']],
  ['sections: markdown "### N." headings; a long cue sentence keeps no prefix', keyed(headed), [['s1', '1', 'Let me know whether Friday works for the fake launch.'], ['s3', '3', 'Fake banner — Thoughts?']]],
  ['sections: a title that asks is the question, with no prefix', keyed('**5. Who signs off on the fake budget?**\nFake context about the budget.'), [['s1', '5', 'Who signs off on the fake budget?']]],
  ['sections: a long title gets no prefix; one already in the question none either', keyed(`**1. ${'Fake very long section title '.repeat(4).trim()}**\nWhich do you want?\n\n**2. Fake scope**\nWhat is the fake scope?`), [['s1', '1', 'Which do you want?'], ['s2', '2', 'What is the fake scope?']]],
  ['sections: a standalone bold number with no body uses only its own line', keyed('**1. Fake summary only**\n\n**2. Ship the fake build Friday?**'), [['s2', '2', 'Ship the fake build Friday?']]],
  ['sections: an ordered list ends a section; its items keep i<n>', keyed('**1. Fake title**\nSome fake notes.\n\n1. Which day works?'), [['i1', '1', 'Which day works?']]],
  ['sections: mixed with a list before them, in document order', keyed('- Who reviews it?\n\n**2. Fake scope**\nWhat should ship first?'), [['i1', '1', 'Who reviews it?'], ['s1', '2', 'Fake scope — What should ship first?']]],
  ['sections: a heading ends one; a question paragraph after it is trailing', keyed('**3. Fake pick**\n- Which one?\n\n## Fake notes\n\nWant me to file it?'), [['s1', '3', 'Fake pick — Which one?'], ['p1', '4', 'Want me to file it?']]],
  ['sections: bold not starting "N. " is no section', keyed('**Fake note:** all set.\n\n- Who owns it?'), [['i1', '1', 'Who owns it?']]],
  ['cues: let me know / please confirm / needs your call / open question / waiting on', qs('- Let me know whether the fake demo can move.\n- Please confirm which fake region we use.\n- Needs your call: keep the fake flag on or off.\n- Open question: fake vendor or in-house.\n- Still waiting on your decision: the fake name.\n- Tell me how you want the fake report split.'), [
    ['1', 'Let me know whether the fake demo can move.'],
    ['2', 'Please confirm which fake region we use.'],
    ['3', 'Needs your call: keep the fake flag on or off.'],
    ['4', 'Open question: fake vendor or in-house.'],
    ['5', 'Still waiting on your decision: the fake name.'],
    ['6', 'Tell me how you want the fake report split.'],
  ]],
  ['cues: only the cue sentence; "the question is how" works mid-paragraph', qs('1. Fake context here. The open question is how we split the fake budget. More notes.'), [['1', 'The open question is how we split the fake budget.']]],
  ['cues: negatives (If-prose, status, "question" without a cue, cue inside code)', qs('- If it rains, we move the fake picnic indoors.\n- Done.\n- We asked the question last week.\n- Okay, the drafts stay unfiled.\n- The string `let me know whether` is fake copy.\n- Let me know when it lands.\n- Please confirm the fake order.'), []],
  ['cues: a ? still wins over a cue in the same item', qs('- Let me know whether it works. Or should we wait?'), [['1', 'Or should we wait?']]],
  ['cues: inline code in a cue sentence is restored', qs('- Please confirm whether `fake_flag?` stays on.'), [['1', 'Please confirm whether fake_flag? stays on.']]],
  ['cues: a trailing cue paragraph counts after a list question', keyed('- Who reviews it?\n\nLet me know if you want the fake draft too.'), [['i1', '1', 'Who reviews it?'], ['p1', '2', 'Let me know if you want the fake draft too.']]],
  ['cues: a cue paragraph alone gets a box', qs('Fake: all done. Let me know whether that works.'), [['1', 'Let me know whether that works.']]],
);

const stillOpen = [
  'Fake: here is where the sample rollout stands.',
  '',
  '- The fake banner copy is drafted.',
  '- The sample export ships Friday.',
  '- QA signed off on the demo flow.',
  '',
  '**Still open**',
  '',
  'Should the fake banner link to the sample docs or the changelog?',
  '',
  'Do we keep the demo toggle on for everyone after launch?',
  '',
  'Who sends the fake launch note to the sample team?',
].join('\n');
cases.push(
  ['standalone: statement bullets + **Still open** + three ? paragraphs → p1–p3 labeled 1, 2, 3', keyed(stillOpen), [
    ['p1', '1', 'Should the fake banner link to the sample docs or the changelog?'],
    ['p2', '2', 'Do we keep the demo toggle on for everyone after launch?'],
    ['p3', '3', 'Who sends the fake launch note to the sample team?'],
  ]],
  ['standalone: statements, headings and a bold label alone get no box', qs('## Fake status?\n\nFake: all done.\n\n**Still open**\n\n- Fake note'), []],
  ['standalone: ? only in inline code or a link URL gets no box', qs('Run `ls?` first.\n\nSee [the doc](https://example.com/?a=1).'), []],
  ['standalone: numbered after a numbered section without colliding', keyed('**2. Fake owner**\nWho owns it?\n\n### Notes\n\nShould we also ping the sample team?'), [['s1', '2', 'Fake owner — Who owns it?'], ['p1', '3', 'Should we also ping the sample team?']]],
);

// Ordered lines starting above 1 can't interrupt a paragraph, so a bold subheading with no blank line under it
// leaves "3. …\n4. …" inside one paragraph. Each numbered line is its own box, numbered as written.
const inlineNumbered = [
  '1. **First item:** Should we do A?',
  '2. **Second item:** Should we do B?',
  '',
  '**Design details**',
  '3. **Confirm modal:** Context here. Should duplicates reuse that modal?',
  '4. **Resolve modal:** Context here. Should this also reuse that modal?',
  '5. **Preselected option:** Context here. Should the first option be preselected?',
  '',
  '**Post-MVP split**',
  '6. **Follow-up tickets:** Should I draft both a BE and an FE ticket?',
].join('\n');
cases.push(
  ['inline numbers: a real list, then two bold groups of N>1 lines, each its own box', keyed(inlineNumbered), [
    ['i1', '1', 'First item: Should we do A?'],
    ['i2', '2', 'Second item: Should we do B?'],
    ['n1', '3', 'Should duplicates reuse that modal?'],
    ['n2', '4', 'Should this also reuse that modal?'],
    ['n3', '5', 'Should the first option be preselected?'],
    ['n4', '6', 'Follow-up tickets: Should I draft both a BE and an FE ticket?'],
  ]],
  ['inline numbers: the "N. " prefix is not part of the question', qs(inlineNumbered).some(([label, question]) => question.startsWith(`${label}.`) || question.includes('Design details') || question.includes('Post-MVP')), false],
  ['inline numbers: one numbered line under a bold subheading', keyed('**Design details**\n3. Should the fake modal be reused?'), [['n1', '3', 'Should the fake modal be reused?']]],
  ['inline numbers: a continuation line stays with its item; the bold heading is not a box', keyed('**Design details**\n3. Confirm the fake modal.\nShould duplicates reuse it?\n4. Fake note, already decided.'), [['n1', '3', 'Should duplicates reuse it?']]],
  ['inline numbers: a hard break still splits the line', keyed('**Design details**  \n3. Should the fake modal be reused?'), [['n1', '3', 'Should the fake modal be reused?']]],
  ['inline numbers: a question before the first number stays a paragraph box', keyed('Should we keep the fake draft?\n3. Should the fake modal be reused?'), [['p1', '4', 'Should we keep the fake draft?'], ['n1', '3', 'Should the fake modal be reused?']]],
  ['inline numbers: list and paragraph keys are unchanged', keyed('1. Should we do A?\n\n**Later**\n3. Should we do C?\n\nWant me to file the fake draft?'), [['i1', '1', 'Should we do A?'], ['n1', '3', 'Should we do C?'], ['p1', '4', 'Want me to file the fake draft?']]],
);

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = same(actual, expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(42)} → ${JSON.stringify(actual).slice(0, 100)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
