import type { Ref, RefObject } from 'preact';
import { useImperativeHandle, useState } from 'preact/hooks';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import type { ScanCommands } from '../../types/scan-commands';
import useScanView from '../../hooks/use-scan-view';
import { transformOf } from '../../models/scan-view';
import { widthOf } from '../../models/split';
import ScanBar from './scan-bar';

interface Props {
  readonly paneRef: RefObject<HTMLDivElement | null>;
  readonly share: number;
  readonly commandsRef?: Ref<ScanCommands>;
}

const Scan = ({ paneRef, share, commandsRef }: Props) => {
  const i18n = useTranslator();

  const {
    record, scanIndex, scanUrl, setScan,
  } = useReview();

  const scans = record?.scans ?? [];
  const index = scanIndex < scans.length ? scanIndex : 0;
  const scan = scans[index];
  const src = scan === undefined ? undefined : scanUrl(scan);
  const [failedSrc, setFailedSrc] = useState<string | undefined>(undefined);
  const failed = src !== undefined && src === failedSrc;
  const shown = src !== undefined && !failed;

  const {
    view, dragging, onImageLoad, onWheel, onPointerDown, onDblClick, zoomBy, fitShown,
  } = useScanView(paneRef, shown, share);

  const has = (at: number) => at >= 0 && at < scans.length;

  const show = (at: number) => {
    if (has(at)) {
      setScan(at);
    }
  };

  useImperativeHandle(commandsRef ?? null, () => ({
    zoomBy, fitShown, has, show, step: (direction) => show(index + direction),
  }));

  return (
    <div
      ref={paneRef}
      className={dragging ? 'panes__scan scan scan--dragging' : 'panes__scan scan'}
      style={{ width: widthOf(share) }}
      onWheel={onWheel}
      onPointerDown={onPointerDown}
      onDblClick={onDblClick}
    >
      <img
        className="scan__image"
        alt=""
        draggable={false}
        hidden={!shown}
        src={src}
        style={{ transform: transformOf(view) }}
        onLoad={(event) => {
          setFailedSrc(undefined);

          onImageLoad({
            width: event.currentTarget.naturalWidth,
            height: event.currentTarget.naturalHeight,
          });
        }}
        onError={(event) => {
          const image = event.currentTarget;

          // WHY: a scan taken away reports its error late; it is not about the one on screen.
          if (!image.getAttribute('src') || (image.complete && image.naturalWidth > 0)) {
            return;
          }

          setFailedSrc(src);
        }}
      />
      <div className="scan__empty" hidden={shown}>{i18n.t('noScan')}</div>
      <ScanBar scans={scans} index={index} onShow={setScan} />
    </div>
  );
};

export default Scan;
