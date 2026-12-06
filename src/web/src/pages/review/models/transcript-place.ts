export interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly height: number;
}

export interface Spot {
  readonly record: string | null;
  readonly part: string;
  readonly control: string | null;
  readonly key: string | null;
}

export interface Anchor {
  readonly spot: Spot;
  readonly top: number;
}

class TranscriptPlace {
  static shows(box: Box, top: number): boolean {
    return box.height > 0 && box.bottom > top;
  }

  static scrollTop(kept: number, anchor: Anchor | null, found: Box | null, top: number): number {
    if (!anchor || !found || found.height <= 0) {
      return kept;
    }

    return kept + found.top - top - anchor.top;
  }

  static point(lengths: readonly number[], offset: number): readonly [number, number] | null {
    let left = offset;

    const index = lengths.findIndex((length) => {
      if (left <= length) {
        return true;
      }

      left -= length;

      return false;
    });

    if (index !== -1) {
      return [index, left];
    }

    return lengths.length ? [lengths.length - 1, lengths[lengths.length - 1] ?? 0] : null;
  }
}

export default TranscriptPlace;
