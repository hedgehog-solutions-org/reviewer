import { MarkedText } from '@domain/marked-text';
import ShownText from '../../../models/shown-text';
import drawMarks from './draw-marks';

export const textOf = (element: HTMLElement): string => (
  new ShownText(MarkedText.fromDom(element)).text
);

export const savedOf = (element: HTMLElement): string => element.dataset.saved ?? '';

export const drawSaved = (element: HTMLElement, text: string): void => {
  // WHY: `data-saved` holds the text as the server last stored it, as the old page kept it.
  element.setAttribute('data-saved', text);
  drawMarks(element, text);
};

export const takeText = (element: HTMLElement, text: string): void => {
  if (textOf(element) === text) {
    element.setAttribute('data-saved', text);

    return;
  }

  // WHY: a text already saved, coming back from a save or a re-read, keeps what was typed after it.
  if (savedOf(element) !== text) {
    drawSaved(element, text);
  }
};
