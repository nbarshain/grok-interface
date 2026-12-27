// Run: node scripts/check-message-drafts.mjs
import { draftDestination, draftDiscardText, draftEditBlock, draftPreviewText, draftSendText, parseDrafts, parseSentSlackDraft, resolveDraftThreadUrl, shareCommentAction, unsharedDraftEdits, withDraftAction, withDraftEdit } from '../renderer/src/data/messageDrafts.ts';
import { outboundMessage, previewLines, quoteBlock, replyRef } from '../renderer/src/data/reply.ts';

const one = parseDrafts([
  'Here is the update for the channel:',
  '',
  '```slack-draft',
  'to: @maria',
  'channel: #widget-team',
  'thread: 1712345678.000100',
  '',
  'Hi team, the *export* fix ships Friday.',
  '',
  '- CSV first',
  '- XLSX next week',
  '```',
  '',
  'Want changes?',
].join('\n'));
const d = one.drafts[0];

const fenced = parseDrafts('````slack-draft\nchannel: #eng\n\nRun this:\n```\nnpm ci\n```\n````');
const two = parseDrafts('```slack-draft\nto: @maria\nHi Maria\n```\n\n~~~message-draft\nvia: Email\nto: ops@example.com\n\nHello ops\n~~~');
const none = parseDrafts('Plain text\n```js\nconst a = 1;\n```');
const msg = { text: '```slack-draft\nto: @a\nA\n```\n```slack-draft\nto: @b\nB\n```', notAddressed: true };
const afterOne = withDraftAction(msg, 'd1', { action: 'discard' });
const afterBoth = withDraftAction(afterOne, 'd2', { action: 'send', text: 'B' });
const card = { id: 'b1', threadId: 't1', author: 'bot', text: msg.text };
const edited = withDraftEdit(card, 'd1', 'A, edited');
const shared = withDraftEdit(edited, 'd1', 'A, edited', true);
const autosavedAgain = withDraftEdit(shared, 'd1', 'A, edited');
const reEdited = withDraftEdit(shared, 'd1', 'A, edited twice');
const reverted = withDraftEdit(edited, 'd1', 'A');
const discarded = withDraftAction(edited, 'd1', { action: 'discard' });
const sent = withDraftAction(edited, 'd1', { action: 'send', text: 'A, edited' });
const afterSend = withDraftEdit(sent, 'd1', 'late autosave');
const thread = [edited, { ...withDraftEdit(card, 'd2', 'B2'), id: 'b2' }, { ...edited, id: 'b3', threadId: 't2' }, { ...edited, id: 'm1', author: 'me' }];
const unquote = (text) => text.split('\n\n').slice(1).join('\n\n').split('\n').map((l) => l.replace(/^> ?/, '')).join('\n');

const cases = [
  ['fields parsed', [d.key, d.via, d.to, d.channel, d.thread, d.url], ['d1', 'Slack', '@maria', '#widget-team', '1712345678.000100', undefined]],
  ['url:, link:, and thread_url: parse as url', [
    parseDrafts('```slack-draft\nchannel: #eng\nurl: https://example.slack.com/archives/C01FAKECHAN/p1700000000123456\nHi\n```').drafts[0].url,
    parseDrafts('```slack-draft\nchannel: #eng\nlink: https://example.slack.com/archives/C01FAKECHAN/p1700000000123456\nHi\n```').drafts[0].url,
    parseDrafts('```slack-draft\nchannel: #eng\nthread_url: https://example.slack.com/archives/C01FAKECHAN/p1700000000123456\nHi\n```').drafts[0].url,
  ], [
    'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456',
    'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456',
    'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456',
  ]],
  ['non-http(s) url fields are dropped', [
    parseDrafts('```slack-draft\nchannel: #eng\nurl: javascript:alert(1)\nHi\n```').drafts[0].url,
    parseDrafts('```slack-draft\nchannel: #eng\nlink: ftp://example.slack.com/archives/C01FAKECHAN/p1\nHi\n```').drafts[0].url,
  ], [undefined, undefined]],
  ['resolve: explicit url wins', resolveDraftThreadUrl({ url: 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456', thread: '1700000000.123456' }, []), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['resolve: thread that is already an https URL', resolveDraftThreadUrl({ thread: 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456' }, []), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['resolve: exact p-timestamp match in thread text', resolveDraftThreadUrl(
    { thread: '1700000000.123456' },
    [{ text: 'See https://example.slack.com/archives/C01FAKECHAN/p1700000000123456' }],
  ), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['resolve: thread_ts query param match, normalized', resolveDraftThreadUrl(
    { thread: '1700000000.123456' },
    [{ text: 'Reply https://example.slack.com/archives/C01FAKECHAN/p1700000000999999?thread_ts=1700000000.123456&cid=C01FAKECHAN' }],
  ), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['resolve: same-channel fallback constructs /p from the timestamp', resolveDraftThreadUrl(
    { thread: '1700000000.123456' },
    [{ text: 'Earlier https://example.slack.com/archives/C01FAKECHAN/p1699999999000001' }],
  ), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['resolve: links array is scanned too', resolveDraftThreadUrl(
    { thread: '1700000000.123456' },
    [{ text: 'no url here', links: ['https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'] }],
  ), 'https://example.slack.com/archives/C01FAKECHAN/p1700000000123456'],
  ['resolve: null when no Slack URL exists', resolveDraftThreadUrl({ thread: '1700000000.123456' }, [{ text: 'Just a chat with no permalink.' }]), null],
  ['resolve: javascript url is ignored', resolveDraftThreadUrl({ url: 'javascript:alert(1)', thread: '1700000000.123456' }, [{ text: 'no slack link' }]), null],
  ['body kept exactly (blank lines, list, *bold*)', d.body, 'Hi team, the *export* fix ships Friday.\n\n- CSV first\n- XLSX next week'],
  ['rest drops the block, keeps the prose', one.rest, 'Here is the update for the channel:\n\nWant changes?'],
  ['destination: to in channel, thread', draftDestination(d), '@maria in #widget-team, in thread 1712345678.000100'],
  ['destination: channel only', draftDestination({ channel: '#eng' }), '#eng'],
  ['destination: none given', draftDestination({}), 'an unspecified recipient'],
  ['send text: header then quoted body', draftSendText(d, d.body),
    'Send this exact Slack message to @maria in #widget-team, in thread 1712345678.000100:\n\n> Hi team, the *export* fix ships Friday.\n>\n> - CSV first\n> - XLSX next week'],
  ['quoted body unquotes to the exact text', unquote(draftSendText(d, d.body)), d.body],
  ['sent Slack draft: lead-in and exact body back (multiline, blank lines, list, *bold*)', parseSentSlackDraft(draftSendText(d, d.body)), { lead: 'Send this exact Slack message to @maria in #widget-team, in thread 1712345678.000100:', body: d.body }],
  ['sent Slack draft: links, quotes, indents, blank lines and spaces kept', (() => {
    const body = 'Status:\n\n• <https://example.com/a|Fake A>\n  indented\n> quoted\n\n\nend ';
    return parseSentSlackDraft(draftSendText({ via: 'Slack', channel: '#fake' }, body))?.body === body;
  })(), true],
  ['sent Slack draft: other messages are null', [
    parseSentSlackDraft('Hello there'),
    parseSentSlackDraft('Send this exact Slack message to #fake:\n\nnot quoted'),
    parseSentSlackDraft('Send this exact Slack message to #fake:\n\n> one\nunquoted line'),
    parseSentSlackDraft(draftSendText({ via: 'Email', to: 'ops@example.com' }, 'Fake email')),
    parseSentSlackDraft('Intro\nSend this exact Slack message to #fake:\n\n> x'),
    parseSentSlackDraft('Send this exact Slack message to #fake:'),
  ], [null, null, null, null, null, null]],
  ['edited body is what gets sent', draftSendText(d, 'Edited line 1\nline 2').endsWith('\n\n> Edited line 1\n> line 2'), true],
  ['longer fence allows ``` inside the body', [fenced.drafts[0].channel, fenced.drafts[0].body], ['#eng', 'Run this:\n```\nnpm ci\n```']],
  ['no blank line needed after fields', two.drafts[0].body, 'Hi Maria'],
  ['message-draft with via:, ~~~ fence', [two.drafts[1].key, two.drafts[1].via, two.drafts[1].to, two.drafts[1].body], ['d2', 'Email', 'ops@example.com', 'Hello ops']],
  ['send text uses via', draftSendText(two.drafts[1], 'Hello ops').split('\n')[0], 'Send this exact Email message to ops@example.com:'],
  ['only drafts: rest is empty', two.rest, ''],
  ['other code blocks untouched', [none.drafts.length, none.rest], [0, 'Plain text\n```js\nconst a = 1;\n```']],
  ['discard text, single draft', draftDiscardText(d, 1), 'Discard this draft.'],
  ['discard text names the draft when there are several', draftDiscardText(two.drafts[0], 2), 'Discard this draft (to @maria).'],
  ['acting on one of two keeps the manual flag', [afterOne.draftActions, afterOne.notAddressed], [{ d1: { action: 'discard' } }, true]],
  ['preview of prose + draft is the prose', previewLines('Send it?\n\n```slack-draft\nto: @maria\nHi\n```', 3), ['Send it?']],
  ['preview of a draft-only message names it', draftPreviewText('```slack-draft\nto: @maria\nchannel: #eng\nHi\n```'), 'Slack draft to @maria in #eng'],
  ['draft Send outbound: context quoted, body once, no fence', (() => {
    const source = { id: 'b1', author: 'bot', from: 'Chief of Staff', text: one.rest.replace('Want changes?', '') + '\n\n```slack-draft\nto: @maria\nchannel: #widget-team\n\nHi team, the *export* fix ships Friday.\n\n- CSV first\n```\n\nWant changes?' };
    const out = outboundMessage(draftSendText(parseDrafts(source.text).drafts[0], 'Hi team, the *export* fix ships Friday.\n\n- CSV first'), replyRef(source));
    return [out.split('ships Friday').length - 1, out.includes('slack-draft'), out];
  })(), [1, false, 'Send this exact Slack message to @maria in #widget-team:\n\n> Hi team, the *export* fix ships Friday.\n>\n> - CSV first\n\n---\n> Chief of Staff wrote:\n> Here is the update for the channel:\n>\n> Want changes?']],
  ['draft-only message quotes its one-line summary', quoteBlock({ from: 'Chief of Staff', text: '```slack-draft\nto: @maria\nHi\n```' }), '> Chief of Staff wrote:\n> Slack draft to @maria'],
  ['reply quote skips the fence lines', quoteBlock({ from: 'Chief of Staff', text: 'Send it?\n\n```slack-draft\nto: @maria\nHi\n```' }), '> Chief of Staff wrote:\n> Send it?'],
  ['edit: saved, original body kept', [edited.draftEdits, edited.text === msg.text], [{ d1: { text: 'A, edited' } }, true]],
  ['edit: shared, and an unchanged autosave keeps it shared', [shared.draftEdits.d1.shared, autosavedAgain === shared], [true, true]],
  ['edit: a new change is unshared again', reEdited.draftEdits, { d1: { text: 'A, edited twice' } }],
  ['edit: back to the original body drops it', 'draftEdits' in reverted, false],
  ['edit: survives Discard', discarded.draftEdits, { d1: { text: 'A, edited' } }],
  ['edit: Send clears it and later saves do nothing', ['draftEdits' in sent, afterSend === sent], [false, true]],
  ['unshared: this thread, bot cards, not shared or sent', unsharedDraftEdits(thread, 't1').map((e) => [e.messageId, e.key, e.text]), [['b1', 'd1', 'A, edited'], ['b2', 'd2', 'B2']]],
  ['unshared: shared and sent edits are skipped', [unsharedDraftEdits([shared], 't1').length, unsharedDraftEdits([sent], 't1').length], [0, 0]],
  ['block: header, then the exact text fenced', draftEditBlock('Hi\n\n- one'), 'Current edited version of the draft card, not approved to send yet:\n\n```\nHi\n\n- one\n```'],
  ['block: empty or blank comment stays the edited draft only', [draftEditBlock('Hi', ''), draftEditBlock('Hi', '  \n')], [draftEditBlock('Hi'), draftEditBlock('Hi')]],
  ['block: comment follows as feedback to review and re-present', draftEditBlock('Hi\n\n- one', '  Make it shorter.  '), 'Current edited version of the draft card, not approved to send yet:\n\n```\nHi\n\n- one\n```\n\nReview this edit, incorporate this feedback, and re-present the updated draft card:\nMake it shorter.'],
  ['share keys: Cmd/Ctrl+Enter sends, Escape cancels, Enter alone does nothing', [
    shareCommentAction('Enter', true, false),
    shareCommentAction('Enter', false, true),
    shareCommentAction('Escape', false, false),
    shareCommentAction('Enter', false, false),
  ], ['send', 'send', 'cancel', null]],
  ['block: fence outgrows backticks in the text', draftEditBlock('run:\n```\nnpm ci\n```').split('\n')[2], '````'],
  ['acting on the last clears the manual flag', [Object.keys(afterBoth.draftActions), 'notAddressed' in afterBoth], [['d1', 'd2'], false]],
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(52)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
