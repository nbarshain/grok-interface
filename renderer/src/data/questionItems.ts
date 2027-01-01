import type { List, ListItem, Nodes, RootContent } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import type { Message } from './types';

export interface QuestionItem {
  /**
   * Stable per message: `i<n>`, position among all top-level list items; `s<n>`, among numbered sections (`**N. …**`
   * or a `N. …` heading); `p<n>` for a standalone question paragraph (those after the last list or section question
   * first, then earlier ones, each in document order); `n<n>` for a numbered line left inside a paragraph.
   */
  key: string;
  /**
   * Number shown for the item when the message renders (list start + position); position for bullets; a section's
   * own number, or the number written on a paragraph's numbered line. Standalone paragraphs count on from the
   * highest of these, in document order (1, 2, … alone).
   */
  label: string;
  /** The item's question sentences, in full; sent back with the answer. */
  question: string;
  /** The question shortened for the box heading. */
  heading: string;
  /** Lettered choices; two or more make it a multiple-choice question, otherwise it gets a text box. */
  options: ChoiceOption[];
}

export interface ChoiceOption {
  /** As the bot wrote it: "A", "b". */
  letter: string;
  text: string;
}

export interface Answer {
  label: string;
  question: string;
  answer: string;
  /** A multiple-choice pick ("B, Email and SMS" or "Other: …"), sent on one line without the question. */
  choice?: boolean;
}

export interface KeyedAnswer extends Answer {
  key: string;
}

// Same parser as MessageText, so items and numbers match the rendered list.
const parser = unified().use(remarkParse).use(remarkGfm);

/** Stands in for "?" inside inline code so it never counts as a question; the last step turns it back. */
const CODE_MARK = '\uE000';
/** Around inline code, so question cues inside it don't count; dropped by restoreCode. */
const CODE_START = '\uE001';
const CODE_END = '\uE002';
const HEADING_MAX = 160;

const QUESTION_END = /\?["')\]]*$/;
const SENTENCE_BREAK = /(?<=[.!?;]["')\]\uE002]*)\s+/;

/** Clear indirect questions and decision prompts, for items with no "?" and no lettered options. */
const QUESTION_CUES = [
  /\b(?:the\s+)?(?:open\s+)?question\s+is\s+(?:whether|if|what|which|how|when|where|who)\b/i,
  /\b(?:open\s+question|needs?\s+(?:your\s+)?(?:call|decision|input|sign-off)|waiting\s+on\s+(?:your\s+)?(?:call|decision|input))\s*:/i,
  /\b(?:let\s+me\s+know|tell\s+me)\s+(?:whether|if|which|what|how)\b/i,
  /\bplease\s+(?:confirm|decide|pick|choose)\s+(?:whether|if|which|what)\b/i,
];

function plainText(node: Nodes): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'inlineCode') return CODE_START + node.value.replace(/\?/g, CODE_MARK) + CODE_END;
  if (node.type === 'break') return ' ';
  if (node.type === 'image' || node.type === 'html') return '';
  return 'children' in node ? (node.children as Nodes[]).map(plainText).join('') : '';
}

/** Text of each paragraph-like block, nested lists included; code blocks are skipped. */
function blocks(node: Nodes): string[] {
  if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'tableCell') return [plainText(node)];
  if (node.type === 'code' || !('children' in node)) return [];
  return (node.children as Nodes[]).flatMap(blocks);
}

/**
 * A paragraph's text with its line breaks kept. A soft break is a "\n" inside a text node; a hard break (two
 * trailing spaces) is its own node, which plainText turns into a space.
 */
function paragraphLines(node: Nodes): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'inlineCode') return CODE_START + node.value.replace(/\?/g, CODE_MARK) + CODE_END;
  if (node.type === 'break') return '\n';
  if (node.type === 'image' || node.type === 'html') return '';
  return 'children' in node ? (node.children as Nodes[]).map(paragraphLines).join('') : '';
}

/** "3. Should we?" at the start of a line. CommonMark only starts a list there when nothing precedes it. */
const NUMBERED_LINE = /^(\d+)\.\s+(\S.*)$/;

/**
 * Numbered lines inside one paragraph, or null when it has none. The "N. " prefix is dropped; a line that doesn't
 * start with one stays with the item before it, and text before the first number (a bold subheading) is its own
 * piece with an empty label.
 */
function splitNumberedLines(text: string): { label: string; text: string }[] | null {
  const lines = text.split('\n');
  if (!lines.some((line) => NUMBERED_LINE.test(line.trim()))) return null;
  const parts: { label: string; lines: string[] }[] = [{ label: '', lines: [] }];
  for (const line of lines) {
    const match = line.trim().match(NUMBERED_LINE);
    if (match) parts.push({ label: match[1], lines: [match[2]] });
    else parts[parts.length - 1].lines.push(line);
  }
  return parts.map(({ label, lines: partLines }) => ({ label, text: partLines.join('\n').trim() })).filter((part) => part.text);
}

const sentences = (texts: string[]) => texts.flatMap((t) => t.replace(/\s+/g, ' ').trim().split(SENTENCE_BREAK));

function questionSentences(texts: string[]): string {
  return restoreCode(sentences(texts).filter((s) => QUESTION_END.test(s)).join(' '));
}

/** Sentences with a clear indirect-question cue outside inline code ("So the question is whether …"). */
function cuedSentences(texts: string[]): string {
  const withoutCode = (s: string) => s.replace(/\uE001[^\uE002]*\uE002/g, ' ');
  return restoreCode(sentences(texts).filter((s) => QUESTION_CUES.some((cue) => cue.test(withoutCode(s)))).join(' '));
}

/** "A) Email", "b. SMS", "(c) Both": one lettered choice per line. */
const OPTION_LINE = /^\s*(?:\(([A-Za-z])\)|([A-Za-z])[).])\s+(\S.*)$/;

function restoreCode(s: string): string {
  return s.replace(/\uE000/g, '?').replace(/[\uE001\uE002]/g, '');
}

function choiceOption(line: string): ChoiceOption {
  const [, wrapped, bare, text] = line.match(OPTION_LINE)!;
  return { letter: wrapped ?? bare, text: restoreCode(text.replace(/\s+/g, ' ').trim()) };
}

/**
 * The item's question, or "" when it isn't one:
 * - a "?" anywhere (options included); the heading is its question sentences, options left out;
 * - or two or more lettered option lines, or a first line ending in ":" with at least one;
 *   the heading is then the first line without its colon;
 * - or, with neither, a sentence with a clear indirect-question cue (QUESTION_CUES), which is then the question.
 */
function itemQuestion(texts: string[]): { question: string; options: ChoiceOption[] } {
  const lines = texts.flatMap((t) => t.split('\n'));
  const optionLines = lines.filter((l) => OPTION_LINE.test(l));
  const options = optionLines.length >= 2 ? optionLines.map(choiceOption) : [];
  const prose = texts.map((t) => t.split('\n').filter((l) => !OPTION_LINE.test(l)).join('\n'));
  const question = questionSentences(prose);
  if (question) return { question, options };
  if (optionLines.length === 0) {
    const cued = cuedSentences(prose);
    if (cued) return { question: cued, options: [] };
  }
  const firstLine = restoreCode((lines[0] ?? '').replace(/\s+/g, ' ').trim());
  const hasQuestionMark = optionLines.some((l) => l.includes('?'));
  if (hasQuestionMark || optionLines.length >= 2 || (firstLine.endsWith(':') && optionLines.length >= 1)) {
    return { question: firstLine.replace(/\s*:$/, ''), options };
  }
  return { question: '', options: [] };
}

function shorten(text: string): string {
  if (text.length <= HEADING_MAX) return text;
  const cut = text.slice(0, HEADING_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > HEADING_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, '')}…`;
}

/**
 * Top-level list items (ordered or bulleted) that ask something (see itemQuestion), nested bullets included;
 * one per item. A bullet list right after a numbered list belongs to that list's last item, as when the
 * bot writes sub-bullets without indenting them. "?" in code and link URLs doesn't count. Every other top-level
 * paragraph that asks something ("Want me to save it?") is an item too, in place, with or without a list. A
 * numbered line an ordered list couldn't be (one starting above 1 can't interrupt a paragraph, so
 * "**Design details**\n3. …\n4. …" is one paragraph) is its own item, numbered as written. A numbered section
 * (`**N. Title**` opening a paragraph, or a `N. Title` heading) is one item with the paragraphs and bullet lists
 * after it, in place of those bullets' own items.
 */
export function questionItems(text: string): QuestionItem[] {
  let cached = parsed.get(text);
  if (!cached) {
    if (parsed.size >= CACHE_LIMIT) parsed.clear();
    cached = parseQuestionItems(text);
    parsed.set(text, cached);
  }
  return cached;
}

// Counts and card visibility ask for every message on each change, and a markdown parse is the slow part. The limit
// must stay well above the number of bot messages in store.json: a full pass over more texts than it holds clears
// the cache midway and re-parses every message, every time.
const CACHE_LIMIT = 50_000;
const parsed = new Map<string, QuestionItem[]>();

const SECTION_NUMBER = /^(\d+)\.\s+/;
const TITLE_MAX = 80;
/** A section's question this short, or starting like this, gets the section's title in front for context. */
const GENERIC_MAX = 50;
const GENERIC_START = /^(?:which|what should|how should|want me to|should we|do you want)\b/i;

/** `**N. Title**` opening a paragraph (`rest`: the paragraph after it), or a heading `N. Title`. */
function sectionStart(node: RootContent): { label: string; title: string; rest: string } | null {
  const first = node.type === 'heading' ? node : node.type === 'paragraph' && node.children[0]?.type === 'strong' ? node.children[0] : null;
  if (!first) return null;
  const text = plainText(first).trim();
  const m = SECTION_NUMBER.exec(text);
  if (!m) return null;
  const rest = node.type === 'paragraph' ? plainText({ type: 'paragraph', children: node.children.slice(1) }).trim() : '';
  return { label: m[1], title: text.slice(m[0].length), rest };
}

type Found = QuestionItem & { start: number; end: number; seq?: number };

function parseQuestionItems(text: string): QuestionItem[] {
  /** `start`/`end`: index of the item's first and last top-level node (an attached bullet list counts). */
  const items: { key: string; label: string; parts: Nodes[]; start: number; end: number }[] = [];
  const sections: { key: string; label: string; title: string; texts: string[]; hasBody: boolean; start: number; end: number }[] = [];
  let attachTo: (typeof items)[number] | null = null;
  let section: (typeof sections)[number] | null = null;
  const owned = new Set<number>();
  const nodes = parser.parse(text).children as RootContent[];

  for (const [i, node] of nodes.entries()) {
    const start = sectionStart(node);
    if (start) {
      const { label, title, rest } = start;
      section = { key: `s${sections.length + 1}`, label, title, texts: rest ? [title, rest] : [title], hasBody: !!rest, start: i, end: i };
      sections.push(section);
      owned.add(i);
      attachTo = null;
      continue;
    }
    // A section owns the paragraphs and bullet lists after it, up to the next section, ordered list or heading.
    if (section && (node.type === 'paragraph' || (node.type === 'list' && !node.ordered))) {
      section.texts.push(...blocks(node));
      section.hasBody = true;
      section.end = i;
      owned.add(i);
      continue;
    }
    if (node.type === 'heading' || (node.type === 'list' && node.ordered)) section = null;
    if (node.type !== 'list') {
      attachTo = null;
      continue;
    }
    if (!node.ordered && attachTo) {
      attachTo.parts.push(node);
      attachTo.end = i;
      continue;
    }
    const list: List = node;
    list.children.forEach((item: ListItem, index) => {
      const number = list.ordered ? (list.start ?? 1) + index : index + 1;
      items.push({ key: `i${items.length + 1}`, label: String(number), parts: [item], start: i, end: i });
    });
    attachTo = list.ordered ? items[items.length - 1] : null;
  }

  const askedItems = items.flatMap(({ key, label, parts, start, end }): Found[] => {
    const { question, options } = itemQuestion(parts.flatMap(blocks));
    return question ? [{ key, label, question, heading: shorten(question), options, start, end }] : [];
  });
  const askedSections = sections.flatMap(({ key, label, title, texts, hasBody, start, end }): Found[] => {
    const found = itemQuestion(texts);
    if (!found.question) return [];
    const shown = restoreCode(title).replace(/\s+/g, ' ').trim().replace(/[\s.:;,]+$/, '');
    const generic = found.question.length < GENERIC_MAX || GENERIC_START.test(found.question);
    const question =
      hasBody && shown && shown.length <= TITLE_MAX && generic && !found.question.toLowerCase().includes(shown.toLowerCase()) ? `${shown} — ${found.question}` : found.question;
    return [{ key, label, question, heading: shorten(question), options: found.options, start, end }];
  });
  const listed = [...askedItems, ...askedSections];
  const lastEnd = listed.length ? Math.max(...listed.map((item) => item.end)) : -1;
  const inline: Found[] = [];
  const paragraphs = nodes.flatMap((node, i) => {
    if (node.type !== 'paragraph' || owned.has(i)) return [];
    const split = splitNumberedLines(paragraphLines(node));
    if (!split) {
      const { question, options } = itemQuestion(blocks(node));
      return question ? [{ question, options, start: i, trailing: i > lastEnd }] : [];
    }
    return split.flatMap((part) => {
      const { question, options } = itemQuestion([part.text]);
      if (!question) return [];
      // Text before the first number, when it asks something itself, stays a paragraph question.
      if (!part.label) return [{ question, options, start: i, trailing: i > lastEnd }];
      inline.push({ key: `n${inline.length + 1}`, label: part.label, question, heading: shorten(question), options, start: i, end: i, seq: inline.length + 1 });
      return [];
    });
  });
  // Paragraphs after the last list or section question keep the keys they had before earlier ones counted too.
  const keyed = [...paragraphs.filter((p) => p.trailing), ...paragraphs.filter((p) => !p.trailing)].map((p, i) => ({ ...p, key: `p${i + 1}` }));
  const asked: Found[] = [
    ...listed,
    ...inline,
    ...keyed.map(({ key, question, options, start }) => ({ key, label: '', question, heading: shorten(question), options, start, end: start })),
  ];
  asked.sort((a, b) => a.start - b.start || (a.seq ?? 0) - (b.seq ?? 0));

  // List items and sections keep their own numbers, and so does a numbered line inside a paragraph. Other paragraphs
  // count on from the highest of those, in document order, or from 1 when nothing else is numbered.
  const numbers = [...(listed.length ? [...items, ...sections].map((item) => Number(item.label)) : []), ...inline.map((item) => Number(item.label))];
  let label = numbers.length ? Math.max(...numbers) : 0;
  return asked.map(({ start: _start, end: _end, seq: _seq, ...item }) => (item.label ? item : { ...item, label: String(++label) }));
}

/** Question items the message still has open; only bot messages that aren't decision cards get boxes. */
type CardFields = Pick<Message, 'author' | 'kind' | 'text'>;

/** Bot (non-decision) messages whose top-level list items include questions get a question card. */
export function hasQuestionCard(message: CardFields): boolean {
  return message.author === 'bot' && message.kind !== 'decision' && questionItems(message.text).length > 0;
}

export function openQuestions(message: CardFields & Pick<Message, 'answers'>): QuestionItem[] {
  if (message.author !== 'bot' || message.kind === 'decision') return [];
  return questionItems(message.text).filter((q) => !message.answers?.[q.key]);
}

export const OTHER_COMMENTS_KEY = 'other-comments';
export const OTHER_COMMENTS_LABEL = 'Other Comments';

/** Outbound text for one or more answers, numbered like the bot's list; bold labels, since markdown would renumber a list. */
export function formatAnswers(answers: Answer[]): string {
  const questions = answers.filter((a) => a.label !== OTHER_COMMENTS_LABEL);
  const other = answers.find((a) => a.label === OTHER_COMMENTS_LABEL)?.answer.trim();
  const parts: string[] = [];
  if (questions.length) {
    const head = questions.length === 1 ? 'Answer to your question:' : 'Answers to your questions:';
    parts.push([head, ...questions.map((a) => (a.choice ? `**${a.label}.** ${a.answer.trim()}` : `**${a.label}.** ${a.question}\n${a.answer.trim()}`))].join('\n\n'));
  }
  if (other) parts.push(questions.length ? `**${OTHER_COMMENTS_LABEL}.**\n${other}` : `Other comments:\n\n**${OTHER_COMMENTS_LABEL}.**\n${other}`);
  return parts.join('\n\n');
}

/** The stored and sent answer for a multiple-choice item: the typed "Other" wins over a pick. */
export function choiceAnswer(item: Pick<QuestionItem, 'options'>, pick: string | null, other: string): string {
  if (other.trim()) return `Other: ${other.trim()}`;
  const option = item.options.find((o) => o.letter === pick);
  return option ? `${option.letter}, ${option.text}` : '';
}

/** Records answers by item key; answering the last open box also clears a manual flag, as the message is addressed. */
export function withAnswers<M extends CardFields & Pick<Message, 'answers' | 'notAddressed'>>(
  message: M,
  answers: Record<string, string>,
): M {
  const next = { ...message, answers: { ...message.answers, ...answers } };
  if (openQuestions(next).length > 0) return next;
  const { notAddressed: _flag, ...addressed } = next;
  return addressed as M;
}
