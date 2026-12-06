import type { RefObject } from 'preact';
import { useEffect } from 'preact/hooks';
import { PublishFocus } from '@contexts/publish';
import type { PublishFocusRequest } from '@typings/publish-context';

export interface PublishControls {
  readonly first: RefObject<HTMLInputElement | null>;
  readonly go: RefObject<HTMLButtonElement | null>;
  readonly again: RefObject<HTMLButtonElement | null>;
}

const usePublishFocus = (focus: PublishFocusRequest, controls: PublishControls) => {
  const { first, go, again } = controls;

  useEffect(() => {
    const targets: Readonly<Record<PublishFocus, HTMLElement | null>> = {
      [PublishFocus.None]: null,
      [PublishFocus.Repository]: first.current,
      [PublishFocus.Go]: go.current,
      [PublishFocus.Again]: again.current,
    };

    targets[focus.target]?.focus();
  }, [focus, first, go, again]);
};

export default usePublishFocus;
