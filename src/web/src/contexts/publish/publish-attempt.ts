import type { Answer } from '@api/answer';
import type { BookSummary, Repository, RepositoryRef } from '@typings/repository';
import { RefusalCode } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import PublishSteps, { PublishStep } from '@models/sync/publish-steps';
import refusalSentence from '@models/refusal-sentence';
import type { PublishQuestion } from '@typings/publish-context';
import { PublishFocus } from './publish-context';

export interface StepShown {
  readonly books?: readonly BookSummary[];
  readonly adoptable?: boolean;
  readonly again?: string;
  readonly named?: string;
}

class PublishAttempt {
  readonly steps: PublishSteps;

  private shownStep = PublishSteps.first;

  // WHY: the next request goes here: the one chosen, or one an earlier attempt may have reached.
  private aimed: RepositoryRef | null = null;

  private chosenOne: RepositoryRef | null = null;

  private chosenIndex = 0;

  private waiting = false;

  private question = '';

  // WHY: the repository's name as the question has it, which the dialog sets apart.
  private named = '';

  private books: readonly BookSummary[] = [];

  private adoptable = false;

  private again: string;

  private error = '';

  private problems: readonly string[] = [];

  private focus = { target: PublishFocus.None, tick: 0 };

  constructor(
    readonly bookId: string,
    readonly repositories: readonly Repository[],
    private readonly i18n: Translator,
  ) {
    this.steps = new PublishSteps(repositories.length);
    this.again = i18n.t('publishAgain');
  }

  get step(): PublishStep {
    return this.shownStep;
  }

  get target(): RepositoryRef | null {
    return this.aimed;
  }

  get chosen(): RepositoryRef | null {
    return this.chosenOne;
  }

  get choice(): number {
    return this.chosenIndex;
  }

  get busy(): boolean {
    return this.waiting;
  }

  aimAt(repository: RepositoryRef): void {
    this.aimed = repository;
    this.chosenOne = repository;
  }

  redirect(target: RepositoryRef | null): void {
    this.aimed = target;
  }

  choose(index: number): void {
    this.chosenIndex = index;
  }

  wait(busy: boolean): void {
    this.waiting = busy;
  }

  show(step: PublishStep, question: string, shown: StepShown = {}): void {
    this.shownStep = step;
    this.question = question;
    this.named = shown.named ?? '';
    this.books = shown.books ?? [];
    this.adoptable = shown.adoptable ?? false;
    this.again = shown.again ?? this.i18n.t('publishAgain');
    this.say('');
  }

  say(error: string, problems: readonly string[] = []): void {
    this.error = error;
    this.problems = problems;
  }

  refused(answer: Answer<unknown>): void {
    const refusal = answer.refusal ?? {};

    if (answer.code === RefusalCode.AlreadyPublished) {
      this.say(this.i18n.t('publishAlready', { file: refusal.file ?? '' }));
    } else if (refusal.problems?.length) {
      this.say(this.i18n.t('publishProblems'), refusal.problems);
    } else {
      this.say(refusalSentence(answer, this.i18n));
    }
  }

  focusOn(target: PublishFocus): void {
    this.focus = { target, tick: this.focus.tick + 1 };
  }

  snapshot(): PublishQuestion {
    return {
      step: this.step,
      repositories: this.repositories,
      choice: this.choice,
      question: this.question,
      named: this.named,
      books: this.books,
      adoptable: this.adoptable,
      again: this.again,
      error: this.error,
      problems: this.problems,
      busy: this.busy,
      focus: this.focus,
    };
  }
}

export default PublishAttempt;
