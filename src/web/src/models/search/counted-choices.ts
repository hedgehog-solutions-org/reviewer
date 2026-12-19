import type { Timer } from '@typings/browse-model';
import BrowseModel from './browse-model';

// WHY: a place or an archive as a filter offers it: its text, with how many books have it.
export interface CountedChoice {
  readonly name: string;
  readonly books: number;
}

// WHY: what one place answers; null when it refused, which leaves it out as one that failed.
export type ChoiceAsker = (text: string) => Promise<readonly CountedChoice[] | null>;

// WHY: the places or archives of every place in the search's scope, as one list.
class CountedChoices {
  static readonly PLACES = 20;

  private askers: readonly ChoiceAsker[] = [];

  private typed = '';

  private asked = '';

  private ticket = 0;

  private found: readonly CountedChoice[] = [];

  private waiting = false;

  constructor(
    private readonly limit: number | null,
    private readonly timer: Timer,
    private readonly changed: () => void,
  ) {}

  get choices(): readonly CountedChoice[] {
    return this.found;
  }

  get loading(): boolean {
    return this.waiting;
  }

  get text(): string {
    return this.typed;
  }

  // WHY: the text the shown choices were asked for, which may lag what is being typed.
  get terms(): string {
    return this.asked;
  }

  // WHY: equal texts from several places are one choice, their books added; the most books first.
  static merged(lists: readonly (readonly CountedChoice[])[], limit: number | null) {
    const books = new Map<string, number>();

    lists.flat().forEach((choice) => {
      books.set(choice.name, (books.get(choice.name) ?? 0) + choice.books);
    });

    const merged = [...books].map(([name, count]) => ({ name, books: count }))
      .sort((one, other) => other.books - one.books || one.name.localeCompare(other.name));

    return limit === null ? merged : merged.slice(0, limit);
  }

  open(askers: readonly ChoiceAsker[]): void {
    this.askers = askers;
    this.typed = '';
    this.asked = '';
    this.found = [];
    this.run();
  }

  type(text: string): void {
    this.typed = text;
    this.timer.clear();
    this.timer.set(BrowseModel.DELAY, () => this.run());
    this.changed();
  }

  close(): void {
    this.timer.clear();
    this.ticket += 1;
    this.waiting = false;
  }

  private run(): void {
    this.timer.clear();
    this.ticket += 1;
    const { ticket } = this;
    const text = this.typed.trim();
    this.waiting = true;
    this.changed();

    const asking = this.askers.map((ask) => ask(text).catch(() => null));

    Promise.all(asking).then((lists) => {
      if (ticket !== this.ticket) {
        return;
      }

      const answered = lists.filter((list): list is readonly CountedChoice[] => list !== null);
      this.found = CountedChoices.merged(answered, this.limit);
      this.asked = text;
      this.waiting = false;
      this.changed();
    });
  }
}

export default CountedChoices;
