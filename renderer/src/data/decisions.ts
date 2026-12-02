export const optionLetter = (index: number) => String.fromCharCode(65 + index);

/** "A, C: Option one; Option three", with picks in option order. */
export function formatMultiAnswer(options: string[], picks: string[]): string {
  const picked = options.map((option, i) => ({ option, letter: optionLetter(i) })).filter(({ option }) => picks.includes(option));
  return `${picked.map((p) => p.letter).join(', ')}: ${picked.map((p) => p.option).join('; ')}`;
}
