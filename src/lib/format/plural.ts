/**
 * "1 set", "3 sets". Use this wherever a count sits next to a word that has a plural, so the screen never says "1 sets". The
 * plural defaults to adding an "s"; give it for the irregular ones (`plural(n, "entry", "entries")`). A test scans the source for
 * a count followed by a bare plural word, so a new one cannot slip in.
 */
export function plural(n: number, singular: string, pluralForm: string = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

/** Just the word, for when the number is shown another way: `pluralWord(n, "set")` is "set" or "sets". */
export function pluralWord(n: number, singular: string, pluralForm: string = `${singular}s`): string {
  return n === 1 ? singular : pluralForm;
}
