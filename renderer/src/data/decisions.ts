import type { Message } from './types';

export const optionLetter = (index: number) => String.fromCharCode(65 + index);

export const QUESTION_MAX = 120;

/** "A) Option one; C) Option three", with picks in option order. */
export function formatPicks(options: string[], picks: string[]): string {
  return options
    .map((option, i) => ({ option, letter: optionLetter(i) }))
    .filter(({ option }) => picks.includes(option))
    .map((p) => `${p.letter}) ${p.option}`)
    .join('; ');
}

const plain = (line: string) =>
  line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** The decision's question on one line: its first line with a "?" (else its first line), keeping a leading "N of M:". */
export function decisionQuestion(text: string): string {
  const lines = text.split('\n').map(plain).filter(Boolean);
  let question = lines.find((l) => l.includes('?')) ?? lines[0] ?? '';
  const counter = lines[0]?.match(/^\d+\s+of\s+\d+:/)?.[0];
  if (counter && !question.startsWith(counter)) question = `${counter} ${question}`;
  return question.length > QUESTION_MAX ? `${question.slice(0, QUESTION_MAX - 1).trimEnd()}…` : question;
}

/**
 * Options and Other… stay clickable until answered. Noah's manual marks win: Not addressed reopens an answered
 * card, Mark addressed closes an unanswered one (the app keeps at most one of the two).
 */
export function decisionOpen(decision: Pick<Message, 'status' | 'notAddressed' | 'markedAddressed'>): boolean {
  if (decision.notAddressed === true) return true;
  if (decision.markedAddressed === true) return false;
  return !(decision.status.type === 'decision' && decision.status.answered);
}

/** `Answer to "<question>": B) Label` or `…: Other: <typed text>`, so the answer names its question even as plain text. */
export function decisionAnswerText(decision: Pick<Message, 'text' | 'options'>, picks: string[], other?: string): string {
  const answer = other ? `Other: ${other}` : formatPicks(decision.options ?? [], picks);
  return `Answer to "${decisionQuestion(decision.text)}": ${answer}`;
}
