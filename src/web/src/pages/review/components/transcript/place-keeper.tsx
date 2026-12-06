import { Component, type ComponentChildren, type RefObject } from 'preact';
import type BookDocument from '@domain/book';
import KeptPlace from './kept-place';

interface Props {
  readonly transcriptRef: RefObject<HTMLDivElement | null>;
  readonly landing: number;
  readonly bookId: string;
  readonly document: BookDocument | null;
  readonly children: ComponentChildren;
}

class PlaceKeeper extends Component<Props> {
  getSnapshotBeforeUpdate(before: Props): KeptPlace | null {
    const { transcriptRef, landing, bookId } = this.props;
    const transcript = transcriptRef.current;
    const reread = before.document !== null && before.bookId === bookId;

    if (before.landing === landing || !reread || !transcript) {
      return null;
    }

    return KeptPlace.take(transcript, before.document);
  }

  componentDidUpdate(before: Props, _state: unknown, kept: KeptPlace | null): void {
    const { transcriptRef, landing, document } = this.props;
    const transcript = transcriptRef.current;

    if (before.landing === landing || !transcript) {
      return;
    }

    transcript.scrollTop = 0;

    if (!kept || !document) {
      return;
    }

    transcript.scrollTop = kept.scrollTop;
    transcript.scrollTop = kept.scrollTopIn(transcript, document);
    kept.refocus(transcript, document);
  }

  render() {
    const { children } = this.props;

    return children;
  }
}

export default PlaceKeeper;
