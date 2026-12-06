import type { RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

export interface BannerHeight {
  readonly text: RefObject<HTMLDivElement | null>;
  readonly height: string | undefined;
}

const useBannerHeight = (shown: boolean, message: string): BannerHeight => {
  const text = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<string | undefined>(undefined);

  // WHY: the style sheet animates height, so an open banner is given its text's height.
  useLayoutEffect(() => {
    const words = text.current;

    if (!shown || !words) {
      setHeight(undefined);

      return undefined;
    }

    const fit = () => setHeight(`${words.offsetHeight}px`);
    fit();
    const resized = new ResizeObserver(fit);
    resized.observe(words);

    return () => resized.disconnect();
  }, [shown, message]);

  return { text, height };
};

export default useBannerHeight;
