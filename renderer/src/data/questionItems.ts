import type { Message } from './types';

export interface QuestionItem {
  /** Stable per message: position among all top-level list items. */
  key: string;
  /** Number as written for ordered items, position in the list for bullets. */
  label: string;
  question: string;
}

export interface Answer {
  label: string;
  question: string;
  answer: string;
}

export interface KeyedAnswer extends Answer {
  key: string;
}

const TOP_ITEM = /^(?:(\d{1,9})[.)]|[-*+])\s+(.*)$/;
const NESTED_ITEM = /^\s+(?:\d{1,9}[.)]|[-*+])\s/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

const stripMarkdown = (s: string) =>
  s
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*|__|~~|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const endsWithQuestion = (s: string) => /\?["')\]]*$/.test(s);

/** Question sentence of an item: its last sentence, which must end in "?". */
function lastSentence(text: string): string {
  const sentences = text.split(/(?<=[.!?:;])\s+/);
  return sentences[sentences.length - 1];
}

/** Top-level list items (ordered or bulleted) whose own text ends in a question; code is ignored. */
export function questionItems(text: string): QuestionItem[] {
  const items: { key: string; label: string; lines: string[] }[] = [];
  let current: (typeof items)[number] | null = null;
  let inFirstParagraph = false;
  let fence: string | null = null;
  let ordinal = 0;
  let listPosition = 0;

  for (const line of text.split('\n')) {
    const f = line.match(FENCE);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      continue;
    }
    if (f) {
      fence = f[1];
      inFirstParagraph = false;
      continue;
    }
    const item = line.match(TOP_ITEM);
    if (item) {
      ordinal += 1;
      listPosition += 1;
      current = { key: `i${ordinal}`, label: item[1] ?? String(listPosition), lines: [item[2]] };
      items.push(current);
      inFirstParagraph = true;
    } else if (!line.trim() || NESTED_ITEM.test(line)) {
      inFirstParagraph = false;
    } else if (current && inFirstParagraph) {
      current.lines.push(line.trim());
    } else if (!/^\s/.test(line)) {
      current = null;
      listPosition = 0;
    }
  }

  return items.flatMap(({ key, label, lines }) => {
    const prose = stripMarkdown(lines.join(' ').replace(/`[^`\n]*`/g, ''));
    if (!endsWithQuestion(prose)) return [];
    return [{ key, label, question: lastSentence(stripMarkdown(lines.join(' '))) }];
  });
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

/** Outbound text for one or more answers, numbered like the bot's list. */
export function formatAnswers(answers: Answer[]): string {
  const head = answers.length === 1 ? 'Answer to your question:' : 'Answers to your questions:';
  return [head, ...answers.map((a) => `${a.label}. ${a.question}\n${a.answer.trim()}`)].join('\n\n');
}
