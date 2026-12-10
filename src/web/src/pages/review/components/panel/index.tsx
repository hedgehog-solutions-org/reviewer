import BookList from './book-list';
import DetailsButton from './details-button';
import FindButton from './find-button';
import IssueButtons from './issue-buttons';
import Progress from './progress';

// WHY: a button pressed must not take the focus and the selection away from the transcript.
const keepFocus = (event: MouseEvent) => {
  if (event.target instanceof Element && event.target.closest('button')) {
    event.preventDefault();
  }
};

const Panel = () => (
  <div className="panel" onMouseDown={keepFocus} role="presentation">
    <div className="panel__row">
      <BookList />
      <DetailsButton />
    </div>
    <div className="panel__row">
      <Progress />
      <IssueButtons />
      <FindButton />
    </div>
  </div>
);

export default Panel;
