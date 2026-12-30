// Run: node scripts/check-todos.mjs
import { boldLabelLines, CHATS_LIST, checkProgressText, clampChatsListWidth, clampColumnWidth, parseThreadHref, quickFeedbackPayload } from '../renderer/src/data/todoPane.ts';
import { addComment, deleteComment, dropTodo, dueFlag, editComment, extraLinks, groupTodos, restoreTodo, isOverLimit, isStale, staleCount, STALE_MS, LATER_STALE_MS, localDate, newTodo, parseQuickAdd, parseTodos, priorityForKey, reorder, sourceBadge, threadLink, TODO_TITLE_MAX, todoFromMessage, todoTitleFromText, updateTodo } from '../renderer/src/data/todos.ts';

const at = (min) => new Date(Date.UTC(2026, 11, 10, 12, min)).toISOString();
const todo = (id, priority, min, extra = {}) => ({ id, title: `Fake ${id}`, priority, created_at: at(min), updated_at: at(min), done_at: null, ...extra });
const list = [
  todo('u3', 'urgent', 30), todo('u1', 'urgent', 10), todo('m1', 'medium', 5), todo('u4', 'urgent', 40), todo('u2', 'urgent', 20),
  todo('x1', 'unsorted', 50), todo('l1', 'later', 1), todo('d2', 'medium', 3, { done_at: at(60) }), todo('d1', 'urgent', 2, { done_at: at(61) }),
  todo('bad', 'urgent', 0, { created_at: 'not a date' }),
];
const groups = groupTodos(list);
const ids = (xs) => xs.map((t) => t.id);
const now = new Date(2026, 11, 10, 15, 0);

const cases = [
  ['quick-add: plain text goes to Unsorted', parseQuickAdd('Fake call the vendor'), { title: 'Fake call the vendor', priority: 'unsorted' }],
  ['quick-add: !u / !urgent', [parseQuickAdd('Fake fix login !u')?.priority, parseQuickAdd('!urgent Fake fix login')?.priority], ['urgent', 'urgent']],
  ['quick-add: !m / !medium, !l / !later', [parseQuickAdd('a !m').priority, parseQuickAdd('a !medium').priority, parseQuickAdd('a !l').priority, parseQuickAdd('a !LATER').priority], ['medium', 'medium', 'later', 'later']],
  ['quick-add: token removed from the middle, spaces collapsed', parseQuickAdd('Fake  review !m  the deck'), { title: 'Fake review the deck', priority: 'medium' }],
  ['quick-add: first token wins; all tokens removed', parseQuickAdd('Fake task !l !u'), { title: 'Fake task', priority: 'later' }],
  ['quick-add: tokens only inside words are text', parseQuickAdd('Fake wow!u and e!m'), { title: 'Fake wow!u and e!m', priority: 'unsorted' }],
  ['quick-add: unknown token is text', parseQuickAdd('Fake !x thing'), { title: 'Fake !x thing', priority: 'unsorted' }],
  ['quick-add: empty or token-only adds nothing', [parseQuickAdd(''), parseQuickAdd('   '), parseQuickAdd('!u')], [null, null, null]],
  ['new to-do: open, from noah, created = updated', (({ priority, done_at, source, created_at, updated_at }) => [priority, done_at, source, created_at === updated_at])(newTodo('Fake', 'medium', now, 'id1')), ['medium', null, 'noah', true]],
  ['sections: oldest first within each', [ids(groups.urgent), ids(groups.unsorted), ids(groups.medium), ids(groups.later)], [['u1', 'u2', 'u3', 'u4', 'bad'], ['x1'], ['m1'], ['l1']]],
  ['sections: done items leave their section, oldest first', ids(groups.done), ['d1', 'd2']],
  ['unreadable created_at sorts last', ids(groups.urgent).at(-1), 'bad'],
  ['urgent holds 3: the 4th and later are over the limit', groups.urgent.map((t, i) => isOverLimit('urgent', i)), [false, false, false, true, true]],
  ['other sections never overflow', [isOverLimit('medium', 9), isOverLimit('unsorted', 9), isOverLimit('later', 3)], [false, false, false]],
  ['due: overdue, today, tomorrow', ['2026-12-09', '2026-11-01', '2026-12-10', '2026-12-11'].map((due) => dueFlag({ due, done_at: null }, now)), ['overdue', 'overdue', 'today', 'tomorrow']],
  ['due: later, none, junk, or done have no flag', [dueFlag({ due: '2026-12-12', done_at: null }, now), dueFlag({ done_at: null }, now), dueFlag({ due: 'soon', done_at: null }, now), dueFlag({ due: '2026-12-01', done_at: at(1) }, now)], [null, null, null, null]],
  ['due: tomorrow across a month end', dueFlag({ due: '2027-01-01', done_at: null }, new Date(2026, 11, 31, 23, 30)), 'tomorrow'],
  ['localDate is the local calendar day', localDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05'],
  ['keys: 1/2/3 urgent/medium/later, 0 and U unsorted, others none', ['1', '2', '3', '0', 'u', 'U', '4', 'x'].map(priorityForKey), ['urgent', 'medium', 'later', 'unsorted', 'unsorted', 'unsorted', null, null]],
  ['update: only that item changes, updated_at set, nothing moves sections on its own', (() => { const next = updateTodo(list, 'u1', { title: 'Fake new' }, new Date(at(99))); const u1 = next.find((t) => t.id === 'u1'); return [u1.title, u1.updated_at, u1.priority, next.filter((t) => t !== list[next.indexOf(t)]).length]; })(), ['Fake new', at(99), 'urgent', 1]],
  ['load: file shape or array; bad entries dropped; unknown priority is Unsorted', ids(parseTodos({ items: [todo('a', 'urgent', 1), { title: 'no id' }, null, todo('b', 'someday', 2)] })).concat(parseTodos([todo('c', 'later', 1)]).map((t) => t.priority), parseTodos({ items: [todo('b', 'someday', 2)] })[0].priority), ['a', 'b', 'later', 'unsorted']],
  ['message title: first non-empty line, trimmed', todoTitleFromText('\n\n  Fake: renew the demo domain  \nsecond line'), 'Fake: renew the demo domain'],
  ['message title: markdown markers and code fences dropped', [todoTitleFromText('## **Fake** heading'), todoTitleFromText('- fake `item`'), todoTitleFromText('> fake quote'), todoTitleFromText('```slack\nFake draft text')], ['Fake heading', 'fake item', 'fake quote', 'Fake draft text']],
  ['message title: long line cut at a word, about 80 chars, with …', (() => { const t = todoTitleFromText('Fake '.repeat(30)); return [t.length <= TODO_TITLE_MAX, t.endsWith('Fake…'), t.length > 60]; })(), [true, true, true]],
  ['message title: a long single word is cut hard', todoTitleFromText('x'.repeat(200)).length, TODO_TITLE_MAX],
  ['message title: exactly 80 chars is kept whole', todoTitleFromText('y'.repeat(80)), 'y'.repeat(80)],
  ['from message: Unsorted, by noah, linked back to the message', (({ title, priority, source, links, done_at }) => ({ title, priority, source, links, done_at }))(todoFromMessage({ id: 'msg-1', threadId: 't-1', text: 'Fake: call the sample vendor\nmore', author: 'bot', from: 'Chief of Staff' }, now)), { title: 'Fake: call the sample vendor', priority: 'unsorted', source: 'noah', links: [{ threadId: 't-1', messageId: 'msg-1' }], done_at: null }],
  ['from message: no text falls back to who sent it', [todoFromMessage({ id: 'm', threadId: 't', text: '```\n', author: 'bot', from: 'Chief of Staff' }, now).title, todoFromMessage({ id: 'm', threadId: 't', text: ' ', author: 'me' }, now).title], ['Message from Chief of Staff', 'My message']],
  ['thread link: first thread ref, skipping url links; none without one', [threadLink({ links: [{ label: 'Doc', url: 'https://example.com/fake' }, { threadId: 't-9', messageId: 'm-9' }] }), threadLink({ links: [{ label: 'Doc', url: 'https://example.com/fake' }] }), threadLink({})], [{ threadId: 't-9', messageId: 'm-9' }, null, null]],
  ['stale: 3 days or more untouched nudges; just under does not', [isStale({ updated_at: new Date(now - STALE_MS).toISOString(), done_at: null }, now), isStale({ updated_at: new Date(now - 4 * 864e5).toISOString(), done_at: null }, now), isStale({ updated_at: new Date(now - STALE_MS + 1000).toISOString(), done_at: null }, now)], [true, true, false]],
  ['stale: done or unreadable updated_at never nudges', [isStale({ updated_at: new Date(now - 9 * 864e5).toISOString(), done_at: at(0) }, now), isStale({ updated_at: 'nope', done_at: null }, now)], [false, false]],
  ['stale: Keep (updateTodo) clears it for another 3 days', (() => { const old = [todo('s1', 'urgent', 0, { updated_at: new Date(now - 4 * 864e5).toISOString() })]; const kept = updateTodo(old, 's1', {}, now); return [isStale(old[0], now), isStale(kept[0], now), isStale(kept[0], new Date(+now + STALE_MS))]; })(), [true, false, true]],
  ['stale: count across sections', staleCount([todo('a', 'urgent', 0, { updated_at: new Date(now - 5 * 864e5).toISOString() }), todo('b', 'later', 0, { updated_at: new Date(now - 3 * 864e5).toISOString() }), todo('c', 'medium', 0, { updated_at: now.toISOString() }), todo('d', 'medium', 0, { updated_at: new Date(now - 5 * 864e5).toISOString(), done_at: at(1) })], now), 1],
  ['stale: Later waits 30 days; 3 days is still fresh there', [isStale({ priority: 'later', updated_at: new Date(now - 3 * 864e5).toISOString(), done_at: null }, now), isStale({ priority: 'later', updated_at: new Date(now - LATER_STALE_MS).toISOString(), done_at: null }, now), isStale({ priority: 'later', updated_at: new Date(now - LATER_STALE_MS + 1000).toISOString(), done_at: null }, now), isStale({ priority: 'medium', updated_at: new Date(now - 3 * 864e5).toISOString(), done_at: null }, now)], [false, true, false, true]],
  ['stale: Keep on Later clears it for another 30 days', (() => { const old = [todo('s2', 'later', 0, { updated_at: new Date(now - 31 * 864e5).toISOString() })]; const kept = updateTodo(old, 's2', {}, now); return [isStale(old[0], now), isStale(kept[0], now), isStale(kept[0], new Date(+now + LATER_STALE_MS))]; })(), [true, false, true]],
  ['check progress: title, id, and source link when present', [checkProgressText({ id: 'fake-1', title: 'Fake: renew the demo domain' }), checkProgressText({ id: 'fake-2', title: 'Fake: call the vendor', links: [{ threadId: 't-9', messageId: 'm-9' }] })], ['Check progress on this to-do: "Fake: renew the demo domain" (id: fake-1). Please check whether it\'s completed or what its current status is.', 'Check progress on this to-do: "Fake: call the vendor" (id: fake-2). Source: grok://thread/t-9/m-9. Please check whether it\'s completed or what its current status is.']],
  ['body: standalone "Label:" lines are bolded', boldLabelLines("Ask: Fake yes or no on FAKE-1.\n\nContext:\n- Option A: ship\nWho's waiting:\nFake Person\nLinks:"), "Ask: Fake yes or no on FAKE-1.\n\n**Context:**\n- Option A: ship\n**Who's waiting:**\nFake Person\n**Links:**"],
  ['body: label-like lines inside code fences, bullets, long lines and already bold are left alone', boldLabelLines(['```', 'Note:', '```', '- Item:', 'https:', 'Something much longer than a short heading would ever be:', '**Done:**'].join('\n')), ['```', 'Note:', '```', '- Item:', '**https:**', 'Something much longer than a short heading would ever be:', '**Done:**'].join('\n')],
  ['thread href: thread, thread + message, anything else none', [parseThreadHref('grok://thread/t1'), parseThreadHref('grok://thread/t%201/m2'), parseThreadHref('https://example.com'), parseThreadHref('grok://thread/')], [{ threadId: 't1' }, { threadId: 't 1', messageId: 'm2' }, null, null]],
  ['column widths: list at least 320px, Detail at least 380px, both at most 1400px, whole pixels', [clampColumnWidth('list', 440), clampColumnWidth('list', 100), clampColumnWidth('detail', 100), clampColumnWidth('detail', 5000), clampColumnWidth('detail', 500.4)], [440, 320, 380, 1400, 500]],
  ['chats list width: at least 240px, at most 1400px, whole pixels, and min <= initial <= max', [clampChatsListWidth(300), clampChatsListWidth(100), clampChatsListWidth(5000), clampChatsListWidth(480.4), CHATS_LIST.min <= CHATS_LIST.initial && CHATS_LIST.initial <= CHATS_LIST.max], [300, 240, 1400, 480, true]],
  ['quick: open quick wins only in Quick Wins; done ones stay until answered or skipped', (() => {
    const g = groupTodos([
      { ...newTodo('Fake open quick', 'urgent', new Date(0), 'q-open'), quick: true },
      { ...newTodo('Fake done unasked', 'medium', new Date(1), 'q-ask'), quick: true, done_at: 'x' },
      { ...newTodo('Fake done skipped', 'medium', new Date(2), 'q-skip'), quick: true, done_at: 'x', took_over_10: null },
      { ...newTodo('Fake done answered', 'later', new Date(3), 'q-yes'), quick: true, done_at: 'x', took_over_10: true },
      newTodo('Fake normal', 'urgent', new Date(4), 'n'),
    ]);
    return [g.quick.map((t) => t.id), g.urgent.map((t) => t.id), g.medium.length, g.done.map((t) => t.id)];
  })(), [['q-open', 'q-ask'], ['n'], 0, ['q-skip', 'q-yes']]],
  ['quick feedback payload', quickFeedbackPayload({ id: 'fake-q', title: 'Fake: rename the sample file' }, false), { thread_id: 'todo-chat', message: 'Quick win done: "Fake: rename the sample file". Took more than 10 min: no.', context: { thread_title: 'To-do chat', recent: [] }, topic: 'todo-chat', feedback: { type: 'quick-feedback', todo_id: 'fake-q', title: 'Fake: rename the sample file', took_over_10: false } }],
  ['load: junk is empty', [parseTodos(null), parseTodos('x'), parseTodos({})], [[], [], []]],
  ['source badge: hidden for Noah, Chief of Staff (any case and spacing) and Bot; shown for anyone else', ['noah', 'Chief of Staff', 'chief  of staff', 'CHIEFOFSTAFF', ' Bot ', 'Devin', 'Chief of Staff Bot', undefined].map((source) => sourceBadge({ source })), [null, null, null, null, null, 'Devin', 'Chief of Staff Bot', null]],
  ...(() => {
    // Dragging within a section: apply reorder()'s changes and read the section back.
    const sec = [todo('a', 'medium', 10), todo('b', 'medium', 20), todo('c', 'medium', 30), todo('d', 'medium', 40)];
    const move = (xs, id, index) => { const ch = reorder(xs, id, index); return { ch, order: ids(groupTodos(xs.map((t) => ({ ...t, ...ch.find((c) => c.id === t.id) }))).medium) }; };
    const toEnd = move(sec, 'a', 4);
    const toMiddle = move(sec, 'd', 1);
    const tied = [todo('p', 'later', 5), todo('q', 'later', 5), todo('r', 'later', 5)];
    const tiedMove = move(tied.map((t) => ({ ...t, priority: 'medium' })), 'r', 1);
    const fresh = todo('new', 'medium', 35);
    const withNew = ids(groupTodos([...sec.map((t) => ({ ...t, ...toMiddle.ch.find((c) => c.id === t.id) })), fresh]).medium);
    return [
      ['reorder: to the end moves only that item, after the last', [toEnd.ch.length, toEnd.order], [1, ['b', 'c', 'd', 'a']]],
      ['reorder: into the middle lands halfway between its new neighbours', [toMiddle.ch.length, toMiddle.order, toMiddle.ch[0].order === (Date.parse(at(10)) + Date.parse(at(20))) / 2], [1, ['a', 'd', 'b', 'c'], true]],
      ['reorder: dropping where it already is changes nothing', [reorder(sec, 'b', 1), reorder(sec, 'b', 2), reorder(sec, 'zz', 0)], [[], [], []]],
      ['reorder: tied neighbours renumber the whole section in its new order', [tiedMove.ch.length, tiedMove.order], [3, ['p', 'r', 'q']]],
      ['reorder: an item never dragged (new) still sorts by its creation time', withNew, ['a', 'd', 'b', 'c', 'new']],
      ['done stays oldest first by created_at, whatever its order', ids(groupTodos([todo('x', 'medium', 9, { done_at: at(70), order: 1 }), todo('y', 'medium', 8, { done_at: at(71), order: 2e15 })]).done), ['y', 'x']],
    ];
  })(),
  ...(() => {
    const dropAt = new Date(Date.UTC(2026, 11, 11, 9, 0));
    const dropped = dropTodo(list, 'u2', dropAt);
    const g = groupTodos(dropTodo(dropped, 'd1', new Date(Date.UTC(2026, 11, 11, 10, 0))));
    return [
      ['drop: leaves its section and done for Dropped, newest dropped first', [ids(g.urgent), ids(g.done), ids(g.dropped)], [ids(groups.urgent).filter((id) => id !== 'u2'), ['d2'], ['d1', 'u2']]],
      ['drop: stamps dropped_at, priority and updated_at untouched', (({ dropped_at, priority, updated_at }) => [dropped_at, priority, updated_at])(dropped.find((t) => t.id === 'u2')), [dropAt.toISOString(), 'urgent', at(20)]],
      ['drop → restore round-trip: identical to before, back in its place', [JSON.stringify(restoreTodo(dropped, 'u2')) === JSON.stringify(list), ids(groupTodos(restoreTodo(dropped, 'u2')).urgent)], [true, ids(groups.urgent)]],
      ['dropped: never stale; older data without dropped_at loads as not dropped', [isStale({ ...list[0], dropped_at: dropAt.toISOString() }, new Date(2027, 0, 30)), parseTodos({ items: [todo('old', 'medium', 1)] })[0].dropped_at ?? null, groupTodos(parseTodos({ items: [todo('old', 'medium', 1)] })).medium.length], [false, null, 1]],
    ];
  })(),
  ...(() => {
    const t1 = new Date(Date.UTC(2026, 11, 17, 9, 0));
    const t2 = new Date(Date.UTC(2026, 11, 17, 9, 5));
    const one = addComment(undefined, '  Fake: called the vendor\nno answer  ', t1);
    const two = addComment(one, 'Fake: try again Friday', t2);
    const edited = editComment(two, two[0].id, 'Fake: called the vendor, left a message', t2);
    const withComments = list.map((t) => (t.id === 'u2' ? { ...t, comments: two } : t));
    const doneThenDropped = restoreTodo(dropTodo(updateTodo(withComments, 'u2', { done_at: at(90) }, t2), 'u2', t2), 'u2');
    return [
      ['comments: add trims, keeps line breaks, appends oldest first', [one.length, one[0].text, one[0].created_at, two.map((c) => c.text)], [1, 'Fake: called the vendor\nno answer', t1.toISOString(), ['Fake: called the vendor\nno answer', 'Fake: try again Friday']]],
      ['comments: blank or whitespace-only text is ignored', [addComment(two, '', t2), addComment(two, ' \n\t ', t2)], [null, null]],
      ['comments: edit rewrites one, marks it edited, keeps created_at', [edited.map((c) => c.text), edited[0].created_at, edited[0].edited_at, 'edited_at' in edited[1]], [['Fake: called the vendor, left a message', 'Fake: try again Friday'], t1.toISOString(), t2.toISOString(), false]],
      ['comments: an unchanged or blank edit is no edit', [editComment(two, two[0].id, ' Fake: called the vendor\nno answer ', t2), editComment(two, two[0].id, '  ', t2)], [null, null]],
      ['comments: delete removes only that one', deleteComment(two, two[0].id).map((c) => c.text), ['Fake: try again Friday']],
      ['comments: survive done, drop and restore', [doneThenDropped.find((t) => t.id === 'u2').comments, doneThenDropped.find((t) => t.id === 'u2').done_at], [two, at(90)]],
      ['comments: older data without them loads, with none', [parseTodos({ items: [todo('old', 'medium', 1)] })[0].comments ?? [], addComment(parseTodos({ items: [todo('old', 'medium', 1)] })[0].comments, 'Fake first', t1).length], [[], 1]],
    ];
  })(),
  ...(() => {
    const url = (u, label = 'Fake link') => ({ label, url: u });
    const thread = (threadId, messageId) => ({ label: 'Fake chat', threadId, ...(messageId ? { messageId } : {}) });
    const desc = 'Fake context.\n\nLinks:\n- [Fake doc](https://example.com/doc)\n- [Fake ticket](https://example.com/ticket/42/)\n- [Fake chat](grok://thread/fake-thread-1/fake-msg-9)';
    const labels = (todo) => extraLinks(todo).map((l) => l.label);
    return [
      ['extra links: all already in the description → none (section hidden)', extraLinks({ description: desc, links: [url('https://example.com/doc'), url('https://example.com/ticket/42'), thread('fake-thread-1', 'fake-msg-9')] }), []],
      ['extra links: thread matched by grok://thread/<id>, with or without messageId', [extraLinks({ description: 'See grok://thread/fake-t2 for context', links: [thread('fake-t2', 'fake-m1'), thread('fake-t2')] }), extraLinks({ description: '[chat](grok://thread/fake-t3/fake-m3)', links: [thread('fake-t3')] }), labels({ description: 'grok://thread/fake-t30', links: [thread('fake-t3')] })], [[], [], ['Fake chat']]],
      ['extra links: a trailing slash still matches, a longer URL does not', labels({ description: 'https://example.com/a/ and https://example.com/b.', links: [url('https://example.com/a', 'a'), url('https://example.com/b/', 'b'), url('https://example.com/ab', 'ab')] }), ['ab']],
      ['extra links: no links in the description → all kept', [labels({ description: 'Fake: plain text only.', links: [url('https://example.com/x', 'x'), thread('fake-t4')] }), labels({ links: [url('https://example.com/y', 'y')] }), extraLinks({ description: 'x' })], [['x', 'Fake chat'], ['y'], []]],
      ['extra links: mixed → only the extra one kept', labels({ description: desc, links: [url('https://example.com/doc', 'doc'), url('https://example.com/new', 'new'), thread('fake-thread-1')] }), ['new']],
      ['extra links: repeats within links shown once', labels({ links: [url('https://example.com/r', 'r1'), url('https://example.com/r/', 'r2'), thread('fake-t5', 'm'), thread('fake-t5', 'm'), thread('fake-t5', 'other')] }), ['r1', 'Fake chat', 'Fake chat']],
    ];
  })(),
];

let failures = 0;
for (const [name, actual, expected] of cases) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(60)} → ${JSON.stringify(actual)}${ok ? '' : ` (expected ${JSON.stringify(expected)})`}`);
}
console.log(`\n${cases.length - failures}/${cases.length} passed`);
process.exit(failures ? 1 : 0);
