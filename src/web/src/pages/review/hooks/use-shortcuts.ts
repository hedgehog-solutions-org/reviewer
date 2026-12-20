import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { useEditing } from '@contexts/editing';
import { useFind } from '@contexts/find';
import { useIssues } from '@contexts/issues';
import { useLetters } from '@contexts/letters';
import { useReview } from '@contexts/review';
import type { Issues } from '@typings/issues-context';
import Direction from '@domain/direction';
import { MarkKind } from '@domain/marked-text';
import composing from '@platform/composing';
import ModKey from '@platform/mod-key';
import type { ScanCommands } from '../types/scan-commands';
import useNotReviewed from './use-not-reviewed';
import useRepositoryBar from './use-repository-bar';

export enum Keys {
  Own = 'own',
  Scan = 'scan',
  Review = 'review',
  Alt = 'alt',
  Find = 'find',
  Bare = 'bare',
  Letters = 'letters',
}

interface RepositoryCommands {
  pull(): void;
  push(): void;
  notReviewed(): void;
}

interface FindCommands {
  readonly shown: boolean;
  open(): void;
  close(): void;
  step(direction: Direction): void;
}

interface LetterCommands {
  readonly ready: boolean;
  toggle(): void;
}

interface Commands {
  readonly issues: Issues;
  readonly find: FindCommands;
  readonly letters: LetterCommands;
  readonly scan: ScanCommands | null;
  readonly repository: RepositoryCommands;
}

type Run = (commands: Commands, event: KeyboardEvent) => void;

export interface Shortcut {
  readonly keys: Keys;
  readonly name: string;
  matches(event: KeyboardEvent, commands: Commands): boolean;
  readonly run: Run;
}

const ZOOM_OUT = 0.8;
const ZOOM_IN = 1.25;

const code = (wanted: string) => (event: KeyboardEvent) => event.code === wanted;

const unshifted = (wanted: string) => (event: KeyboardEvent) => (
  event.code === wanted && !event.shiftKey
);

// WHY: by the character first, so that + and - work where a layout puts them on other keys.
const zoomOut = (event: KeyboardEvent) => (
  ['-', '_'].includes(event.key) || ['NumpadSubtract', 'Minus'].includes(event.code)
);

const zoomIn = (event: KeyboardEvent) => (
  ['+', '='].includes(event.key) || ['NumpadAdd', 'Equal'].includes(event.code)
);

const fit = (event: KeyboardEvent) => ['Digit0', 'Numpad0'].includes(event.code);

const digit = (event: KeyboardEvent): number => {
  const found = /^Digit([1-9])$/.exec(event.code);

  return found ? Number(found[1]) - 1 : -1;
};

const markAs = (kind: MarkKind): Run => ({ issues }) => issues.mark(kind);
const step = (direction: Direction): Run => ({ scan }) => scan?.step(direction);
const zoom = (factor: number): Run => ({ scan }) => scan?.zoomBy(factor);
const gotoIssue = (direction: Direction): Run => ({ issues }) => issues.goto(direction);

// WHY: the find keys come first: while the find bar is shown, G goes on to the next match.
export const SHORTCUTS: readonly Shortcut[] = [
  {
    keys: Keys.Find, name: 'F', matches: unshifted('KeyF'), run: ({ find }) => find.open(),
  },
  {
    keys: Keys.Find,
    name: 'G',
    matches: (event, { find }) => event.code === 'KeyG' && find.shown,
    run: ({ find }, event) => find.step(event.shiftKey ? Direction.Back : Direction.Forward),
  },
  {
    keys: Keys.Bare,
    name: 'Esc',
    matches: (event, { find }) => event.key === 'Escape' && find.shown && !composing(event),
    run: ({ find }) => find.close(),
  },
  {
    keys: Keys.Letters,
    name: 'L',
    matches: (event, { letters }) => event.code === 'KeyL' && letters.ready,
    run: ({ letters }) => letters.toggle(),
  },
  {
    keys: Keys.Own, name: 'D', matches: code('KeyD'), run: ({ issues }) => issues.dismiss(),
  },
  {
    keys: Keys.Own, name: 'U', matches: code('KeyU'), run: markAs(MarkKind.Uncertain),
  },
  {
    keys: Keys.Own, name: 'G', matches: code('KeyG'), run: markAs(MarkKind.Guess),
  },
  {
    keys: Keys.Own, name: 'R', matches: code('KeyR'), run: markAs(MarkKind.Unreadable),
  },
  {
    keys: Keys.Own, name: 'K', matches: code('KeyK'), run: ({ repository }) => repository.push(),
  },
  {
    keys: Keys.Own, name: 'P', matches: code('KeyP'), run: ({ repository }) => repository.pull(),
  },
  {
    keys: Keys.Scan, name: '←', matches: unshifted('ArrowLeft'), run: step(Direction.Back),
  },
  {
    keys: Keys.Scan, name: '→', matches: unshifted('ArrowRight'), run: step(Direction.Forward),
  },
  {
    keys: Keys.Scan, name: '-', matches: zoomOut, run: zoom(ZOOM_OUT),
  },
  {
    keys: Keys.Scan, name: '+', matches: zoomIn, run: zoom(ZOOM_IN),
  },
  {
    keys: Keys.Scan, name: '0', matches: fit, run: ({ scan }) => scan?.fitShown(),
  },
  {
    keys: Keys.Review,
    name: 'F7',
    matches: (event) => event.key === 'F7',
    run: ({ issues }, event) => issues.goto(event.shiftKey ? Direction.Back : Direction.Forward),
  },
  {
    keys: Keys.Alt, name: '↓', matches: code('ArrowDown'), run: gotoIssue(Direction.Forward),
  },
  {
    keys: Keys.Alt, name: '↑', matches: code('ArrowUp'), run: gotoIssue(Direction.Back),
  },
  {
    keys: Keys.Alt,
    name: 'N',
    matches: code('KeyN'),
    run: ({ repository }) => repository.notReviewed(),
  },
  {
    keys: Keys.Alt,
    name: '1-9',
    matches: (event, { scan }) => scan?.has(digit(event)) ?? false,
    run: ({ scan }, event) => scan?.show(digit(event)),
  },
];

const scanHeld = (event: KeyboardEvent): boolean => (
  (event.ctrlKey || event.metaKey) && !event.altKey
);

const HELD: Readonly<Record<Keys, (event: KeyboardEvent) => boolean>> = {
  [Keys.Own]: (event) => ModKey.held(event),
  [Keys.Scan]: scanHeld,
  [Keys.Review]: (event) => !scanHeld(event),
  [Keys.Alt]: (event) => event.altKey && !event.metaKey && !event.ctrlKey,
  [Keys.Find]: (event) => ModKey.own(event),
  [Keys.Bare]: (event) => !(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey),
  [Keys.Letters]: (event) => ModKey.held(event),
};

const REPEATED: ReadonlySet<Keys> = new Set([Keys.Scan, Keys.Find]);

// WHY: the letters are wanted most where one types: in the find field and the discussion too.
const IN_OWN_KEYS: ReadonlySet<Keys> = new Set([Keys.Letters]);

export const press = (event: KeyboardEvent, commands: Commands, ownKeys = false): void => {
  const found = SHORTCUTS.find((shortcut) => (
    (!ownKeys || IN_OWN_KEYS.has(shortcut.keys))
    && HELD[shortcut.keys](event) && shortcut.matches(event, commands)
  ));

  if (!found) {
    return;
  }

  event.preventDefault();

  // WHY: Escape closes one thing at a time: the value the caret is in keeps what was typed.
  if (found.keys === Keys.Bare) {
    event.stopPropagation();
  }

  // WHY: a held key repeats a scan step, a zoom or a match, but must not dismiss issue after issue.
  if (!event.repeat || REPEATED.has(found.keys)) {
    found.run(commands, event);
  }
};

const useShortcuts = (scanRef: RefObject<ScanCommands | null>): void => {
  const issues = useIssues();
  const find = useFind();
  const { toggle } = useLetters();
  const ready = useReview().document !== null;
  const { leaving } = useEditing();
  const { pull, push } = useRepositoryBar();
  const notReviewed = useNotReviewed();
  const issuesRef = useRef(issues);
  const findRef = useRef<FindCommands>(find);
  const lettersRef = useRef<LetterCommands>({ ready, toggle });
  const repositoryRef = useRef<RepositoryCommands>({ pull, push, notReviewed });

  useLayoutEffect(() => {
    issuesRef.current = issues;
    findRef.current = find;
    lettersRef.current = { ready, toggle };
    repositoryRef.current = { pull, push, notReviewed };
  });

  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (leaving()) {
        return;
      }

      // WHY: a pane with keys of its own (the discussion) is typed in, not reviewed
      const { target } = event;
      const ownKeys = target instanceof Element && target.closest('[data-own-keys]') !== null;

      press(event, {
        issues: issuesRef.current,
        find: findRef.current,
        letters: lettersRef.current,
        scan: scanRef.current,
        repository: repositoryRef.current,
      }, ownKeys);
    };

    // WHY: heard before anything else, so they work wherever the caret is; a dialog stops keys.
    document.addEventListener('keydown', onKeyDown, true);

    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [scanRef, leaving]);
};

export default useShortcuts;
