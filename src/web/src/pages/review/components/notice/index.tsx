import { useLayoutEffect, useState } from 'preact/hooks';
import { type NoticeText, useNotice } from '@contexts/notice';
import useBannerHeight from '../../hooks/use-banner-height';

const Notice = () => {
  const { notice } = useNotice();
  // WHY: a closing banner keeps its words and colour while it fades out.
  const [last, setLast] = useState<NoticeText | null>(null);

  useLayoutEffect(() => {
    if (notice) {
      setLast(notice);
    }
  }, [notice]);

  const said = notice ?? last;
  const { text, height } = useBannerHeight(notice !== null, said?.message ?? '');

  const className = [
    'banner',
    notice ? 'banner--shown' : '',
    said?.isError ? 'banner--error' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={className} style={height === undefined ? undefined : { height }}>
      <div ref={text} className="banner__text">{said?.message}</div>
    </div>
  );
};

export default Notice;
