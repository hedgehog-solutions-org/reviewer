import FindButton from './find-button';
import IssueButtons from './issue-buttons';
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
    <FindButton />
  </div>
);

export default Panel;
