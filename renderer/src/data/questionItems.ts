import type { List, ListItem, Nodes, RootContent } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import type { Message } from './types';

export interface QuestionItem {
  /** Stable per message: `i<n>`, position among all top-level list items; `p<n>` for a trailing question paragraph. */
  key: string;
  /**
   * Number shown for the item when the message renders (list start + position); position for bullets. A trailing
   * paragraph continues after the highest list item's number.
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
const HEADING_MAX = 160;

const QUESTION_END = /\?["')\]]*$/;
const SENTENCE_BREAK = /(?<=[.!?;]["')\]]*)\s+/;

function plainText(node: Nodes): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'inlineCode') return node.value.replace(/\?/g, CODE_MARK);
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

function questionSentences(texts: string[]): string {
  return texts
    .flatMap((t) => t.replace(/\s+/g, ' ').trim().split(SENTENCE_BREAK))
    .filter((s) => QUESTION_END.test(s))
    .join(' ')
    .replace(/\uE000/g, '?');
}

/** "A) Email", "b. SMS", "(c) Both": one lettered choice per line. */
const OPTION_LINE = /^\s*(?:\(([A-Za-z])\)|([A-Za-z])[).])\s+(\S.*)$/;

const restoreCode = (s: string) => s.replace(/\uE000/g, '?');

function choiceOption(line: string): ChoiceOption {
  const [, wrapped, bare, text] = line.match(OPTION_LINE)!;
  return { letter: wrapped ?? bare, text: restoreCode(text.replace(/\s+/g, ' ').trim()) };
}

/**
 * The item's question, or "" when it isn't one:
 * - a "?" anywhere (options included); the heading is its question sentences, options left out;
 * - or two or more lettered option lines, or a first line ending in ":" with at least one;
 *   the heading is then the first line without its colon.
 */
function itemQuestion(texts: string[]): { question: string; options: ChoiceOption[] } {
  const lines = texts.flatMap((t) => t.split('\n'));
  const optionLines = lines.filter((l) => OPTION_LINE.test(l));
  const options = optionLines.length >= 2 ? optionLines.map(choiceOption) : [];
  const prose = texts.map((t) => t.split('\n').filter((l) => !OPTION_LINE.test(l)).join('\n'));
  const question = questionSentences(prose);
  if (question) return { question, options };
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
 * bot writes sub-bullets without indenting them. "?" in code and link URLs doesn't count. Once there's at least
 * one, top-level paragraphs after the last list with a question that ask something too ("Want me to save it?")
 * follow them; without a list question, a message gets none.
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

// Counts and card visibility ask for every message on each change, and a markdown parse is the slow part.
const CACHE_LIMIT = 2000;
const parsed = new Map<string, QuestionItem[]>();

function parseQuestionItems(text: string): QuestionItem[] {
  /** `end`: index of the item's last top-level node (an attached bullet list counts). */
  const items: { key: string; label: string; parts: Nodes[]; end: number }[] = [];
  let attachTo: (typeof items)[number] | null = null;
  const nodes = parser.parse(text).children as RootContent[];

  for (const [i, node] of nodes.entries()) {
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
      items.push({ key: `i${items.length + 1}`, label: String(number), parts: [item], end: i });
    });
    attachTo = list.ordered ? items[items.length - 1] : null;
  }

  const asked = items.flatMap(({ key, label, parts, end }) => {
    const { question, options } = itemQuestion(parts.flatMap(blocks));
    return question ? [{ key, label, question, heading: shorten(question), options, end }] : [];
  });
  if (asked.length === 0) return [];

  let label = Math.max(...items.map((item) => Number(item.label)));
  const trailing = nodes.slice(asked[asked.length - 1].end + 1).flatMap((node) => {
    if (node.type !== 'paragraph') return [];
    const { question, options } = itemQuestion(blocks(node));
    return question ? [{ question, options }] : [];
  });
  return [
    ...asked.map(({ end: _end, ...item }) => item),
    ...trailing.map(({ question, options }, i) => ({ key: `p${i + 1}`, label: String(++label), question, heading: shorten(question), options })),
  ];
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

/** Outbound text for one or more answers, numbered like the bot's list; bold labels, since markdown would renumber a list. */
export function formatAnswers(answers: Answer[]): string {
  const head = answers.length === 1 ? 'Answer to your question:' : 'Answers to your questions:';
  return [head, ...answers.map((a) => (a.choice ? `**${a.label}.** ${a.answer.trim()}` : `**${a.label}.** ${a.question}\n${a.answer.trim()}`))].join('\n\n');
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
