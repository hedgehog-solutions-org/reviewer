export const FOCUSABLE = 'button, input, select, textarea, [tabindex]:not([tabindex="-1"])';

export const hasLayout = (element: HTMLElement): boolean => element.getClientRects().length > 0;

export const focusableControls = (
  root: HTMLElement,
  isRendered: (element: HTMLElement) => boolean = hasLayout,
): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE))
  .filter((element) => !element.matches(':disabled') && isRendered(element));

export const cycleFocus = (
  root: HTMLElement,
  event: KeyboardEvent,
  isRendered = hasLayout,
): void => {
  const controls = focusableControls(root, isRendered);
  const first = controls[0];
  const last = controls[controls.length - 1];
  const active = document.activeElement;
  const inside = active !== null && root.contains(active);

  if (!first || !last) {
    event.preventDefault();
  } else if (event.shiftKey && (!inside || active === first)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (!inside || active === last)) {
    event.preventDefault();
    first.focus();
  }
};
