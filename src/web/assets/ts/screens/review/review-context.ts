// What every part of the review screen works with: the server, the screen's elements and
// state, the interface's language, and the ways to tell the reviewer something.
import type ReviewerApi from '../../api/reviewer-api.js';
import type { Translator } from '../../i18n/translator.js';
import type Banner from './banner.js';
import type Messages from './messages.js';
import type ReviewElements from './review-elements.js';
import type ReviewState from './review-state.js';

export default interface ReviewContext {
  readonly api: ReviewerApi;
  readonly els: ReviewElements;
  readonly state: ReviewState;
  readonly i18n: Translator;
  readonly banner: Banner;
  readonly messages: Messages;
}
