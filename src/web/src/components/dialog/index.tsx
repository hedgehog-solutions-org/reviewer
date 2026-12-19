import { type ComponentChildren, createPortal } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import dialogStack from '@hooks/dialog-stack';
import useExitCopy from '@hooks/use-exit-copy';
import { cycleFocus } from './focus-cycle';

export enum Box {
  Div = 'div',
  Form = 'form',
}

interface Props {
  title: string;
  onCancel(): void;
  onEscape?(): void;
  onShade?(): void;
  onKey?(event: KeyboardEvent): void;
  children?: ComponentChildren;
  className?: string;
  boxClassName?: string;
  titleClassName?: string;
  hideTitle?: boolean;
  mayCancel?: boolean;
  keepsFocus?: boolean;
  busy?: boolean;
  as?: Box;
  onSubmit?(event: SubmitEvent): void;
}

const classes = (...names: (string | undefined)[]): string => names.filter(Boolean).join(' ');

const Dialog = ({
  title, onCancel, onEscape, onShade, onKey, children, className, boxClassName, titleClassName,
  hideTitle = false, mayCancel = true, keepsFocus = false, busy, as = Box.Div, onSubmit,
}: Props) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [returnTo] = useState(() => document.activeElement);
  // WHY: before the stack is left, so the copy is taken while the dialog is as the person saw it.
  useExitCopy(rootRef);

  const latestRef = useRef({
    onCancel, onEscape, onShade, onKey, mayCancel,
  });

  useLayoutEffect(() => {
    latestRef.current = {
      onCancel, onEscape, onShade, onKey, mayCancel,
    };
  });

  useLayoutEffect(() => {
    const leave = dialogStack.join({
      root: () => rootRef.current,
      cancel: () => {
        const latest = latestRef.current;

        if (latest.onEscape) {
          latest.onEscape();
        } else if (latest.mayCancel) {
          latest.onCancel();
        }
      },
      forceCancel: () => latestRef.current.onCancel(),
      cycle: (event) => {
        if (rootRef.current) {
          cycleFocus(rootRef.current, event);
        }
      },
      // WHY: the stack takes every key before the page hears it, so a dialog's own keys come here.
      key: (event) => latestRef.current.onKey?.(event),
    });

    return () => {
      leave();

      if (returnTo instanceof HTMLElement && returnTo.isConnected) {
        returnTo.focus({ preventScroll: true });
      }
    };
  }, [returnTo]);

  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!keepsFocus || !root) {
      return undefined;
    }

    const keep = (event: Event) => event.preventDefault();
    // WHY: the role is "dialog", which the lint rules do not let take a mouse handler as a prop.
    root.addEventListener('mousedown', keep);

    return () => root.removeEventListener('mousedown', keep);
  }, [keepsFocus]);

  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!root) {
      return undefined;
    }

    // WHY: a press on the shade itself, not one that began in the box and ended outside it.
    const pressed = (event: MouseEvent) => {
      if (event.target === root) {
        latestRef.current.onShade?.();
      }
    };

    root.addEventListener('mousedown', pressed);

    return () => root.removeEventListener('mousedown', pressed);
  }, []);

  const boxClass = classes('dialog__box', boxClassName);

  const heading = hideTitle ? null : (
    <h3 className={classes('dialog__title', titleClassName)}>{title}</h3>
  );

  // WHY: as the old page's dialogs, it sits in <body> and inherits no style from its opener.
  return createPortal(
    <div
      ref={rootRef}
      className={classes('dialog', className)}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      aria-busy={busy}
    >
      {as === Box.Form ? (
        <form className={boxClass} noValidate onSubmit={onSubmit}>
          {heading}
          {children}
        </form>
      ) : (
        <div className={boxClass}>
          {heading}
          {children}
        </div>
      )}
    </div>,
    document.body,
  );
};

export default Dialog;
