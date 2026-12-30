// Run: node scripts/check-slack-mentions.mjs
import { createRequire } from 'node:module';
import { draftEditBlock, draftSendText } from '../renderer/src/data/messageDrafts.ts';
import { slackMentionLabel, splitSlackMentions } from '../renderer/src/data/slackMentions.ts';
import { parseInline } from '../renderer/src/data/slackMrkdwn.ts';

const { mergeBotSlackUsers, readSlackUsers, setAppSlackUser, slackUserNames } = createRequire(import.meta.url)('../electron/slackUsers.js');

const users = { U0FAKE123: 'Alex Example' };
const draft = { via: 'Slack', to: '@sample', body: '' };
const raw = 'Hi <@U0FAKE123> and <@W0FAKE999>';

const cases = [
  ['<@U..> parses as a mention', parseInline('Hi <@U0FAKE123>'), [{ type: 'text', text: 'Hi ' }, { type: 'mention', id: 'U0FAKE123' }]],
  ['<@U..|label> keeps the label', parseInline('Hi <@U0FAKE123|alex>'), [{ type: 'text', text: 'Hi ' }, { type: 'mention', id: 'U0FAKE123', label: 'alex' }]],
  ['message text splits the same tags', splitSlackMentions('Ask <@W0FAKE999|Blake> please'), ['Ask ', { id: 'W0FAKE999', label: 'Blake', raw: '<@W0FAKE999|Blake>' }, ' please']],
  ['known id shows the stored name', slackMentionLabel('U0FAKE123', 'alex', users), { text: '@Alex Example', known: true }],
  ['unknown id with a label uses the label', slackMentionLabel('U0FAKE999', 'Blake Sample', users), { text: '@Blake Sample', known: false }],
  ['unknown id without a label is a muted marker', slackMentionLabel('U0FAKE999', undefined, users), { text: '@unknown user (U0FA…)', known: false }],
  ['bot merge keeps valid names and skips bad entries',
    slackUserNames(mergeBotSlackUsers({}, { U0FAKE123: 'Alex Example', nope: 'No', U0FAKE999: '', U1: 'Short', W0FAKE888: 'Blake Sample' }).users),
    { U0FAKE123: 'Alex Example', W0FAKE888: 'Blake Sample' }],
  ['a name Noah set wins over a later bot name',
    slackUserNames(mergeBotSlackUsers(setAppSlackUser({}, 'U0FAKE123', 'Alex Example'), { U0FAKE123: 'Bot Name' }).users),
    { U0FAKE123: 'Alex Example' }],
  ['a plain saved name is treated as Noah\'s',
    slackUserNames(mergeBotSlackUsers(readSlackUsers({ U0FAKE123: 'Alex Example' }), { U0FAKE123: 'Bot Name' }).users),
    { U0FAKE123: 'Alex Example' }],
  ['Send keeps the raw mention tags', draftSendText(draft, raw).includes(raw) && !draftSendText(draft, raw).includes('@Alex'), true],
  ['Share edit keeps the raw mention tags', draftEditBlock(raw).includes('<@U0FAKE123>') && draftEditBlock(raw).includes('<@W0FAKE999>'), true],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
