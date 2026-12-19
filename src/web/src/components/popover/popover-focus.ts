const ROLES = ['menuitemradio', 'menuitemcheckbox', 'menuitem'];
const ITEM = ROLES.map((role) => `[role="${role}"]`).join(', ');
const CHOSEN = ROLES.map((role) => `[role="${role}"][aria-checked="true"]`).join(', ');
const FIELD = 'input';

// WHY: where the focus goes when a popover opens: its field, the item chosen, its first item.
const FIRST = [FIELD, CHOSEN, ITEM, 'button'];

const items = (root: HTMLElement): HTMLElement[] => (
  Array.from(root.querySelectorAll<HTMLElement>(ITEM)).filter((item) => !item.matches(':disabled'))
);

export const firstFocus = (root: HTMLElement): HTMLElement | null => FIRST
  .map((selector) => root.querySelector<HTMLElement>(selector))
  .find((found) => found !== null) ?? null;

const step = (list: readonly HTMLElement[], at: number, key: string): HTMLElement | undefined => {
  if (key === 'Home') {
    return list[0];
  }

  if (key === 'End') {
    return list[list.length - 1];
  }

  const by = key === 'ArrowDown' ? 1 : -1;

  return list[(at + by + list.length) % list.length];
};

// WHY: the arrows go from item to item, round; from a field typed in, Down goes to the first.
export const moveFocus = (root: HTMLElement, event: KeyboardEvent): void => {
  const { key } = event;
  const list = items(root);
  const active = document.activeElement;
  const inField = active instanceof HTMLInputElement && root.contains(active);

  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key) || list.length === 0) {
    return;
  }

  if (inField && key !== 'ArrowDown') {
    return;
  }

  const at = list.findIndex((item) => item === active);
  const next = inField ? list[0] : step(list, at < 0 && key === 'ArrowUp' ? 0 : at, key);
  event.preventDefault();
  next?.focus({ preventScroll: true });
  // WHY: in a list that scrolls, the item reached comes into sight, moved no more than needed.
  next?.scrollIntoView({ block: 'nearest' });
};
