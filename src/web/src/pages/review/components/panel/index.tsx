import FindButton from './find-button';
import IssueButtons from './issue-buttons';
import LettersButton from './letters-button';
import MarkButtons from './mark-buttons';
import Progress from './progress';

// WHY: a button pressed must not take the focus and the selection away from the transcript.
const keepFocus = (event: MouseEvent) => {
  if (event.target instanceof Element && event.target.closest('button')) {
    event.preventDefault();
  }
};

const Panel = () => (
  <div className="panel" onMouseDown={keepFocus} role="presentation">
    <Progress />
    <span className="panel__separator" aria-hidden="true" />
    <IssueButtons />
    <MarkButtons />
    <span className="panel__end">
      <LettersButton />
      <FindButton />
    </span>
  </div>
);

export default Panel;
