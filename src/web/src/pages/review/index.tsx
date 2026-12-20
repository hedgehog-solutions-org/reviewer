import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { useApp } from '@contexts/app';
import { BookLogProvider } from '@contexts/book-log';
import { CommitProvider } from '@contexts/commit';
import { DetailsProvider } from '@contexts/details';
import { DiscussionProvider, useDiscussionBadge } from '@contexts/discussion';
import { EditingProvider } from '@contexts/editing';
import { FindProvider } from '@contexts/find';
import { HistoryProvider } from '@contexts/history';
import { IssuesProvider } from '@contexts/issues';
import { LettersProvider } from '@contexts/letters';
import { NoticeProvider } from '@contexts/notice';
import { PublishProvider } from '@contexts/publish';
import { ReviewProvider } from '@contexts/review';
import { SyncProvider } from '@contexts/sync';
import BookLogDialog from './components/book-log-dialog';
import CommitDialog from './components/commit-dialog';
import DetailsDialog from './components/details-dialog';
import DiscussionPane from './components/discussion-pane';
import Divider from './components/divider';
import FindBar from './components/find-bar';
import HistoryDialog from './components/history-dialog';
import LeaveDialog from './components/leave-dialog';
import Notice from './components/notice';
import Panel from './components/panel';
import PublishDialog from './components/publish-dialog';
import Scan from './components/scan';
import Topbar from './components/topbar';
import Transcript from './components/transcript';
import type { ScanCommands } from './types/scan-commands';
import useFocusArrival from './hooks/use-focus-arrival';
import usePageLifecycle from './hooks/use-page-lifecycle';
import useSelectionSlot from './hooks/use-selection-slot';
import useShortcuts from './hooks/use-shortcuts';

// WHY: apart from the frame, so a moved caret does not draw the whole page again.
const Keyboard = ({ scanRef }: { scanRef: RefObject<ScanCommands | null> }) => {
  useShortcuts(scanRef);
  useSelectionSlot();

  return null;
};

const Frame = () => {
  const { split } = useApp().state;
  const [share, setShare] = useState(split);
  const [resizing, setResizing] = useState(false);
  const panesRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);
  const commandsRef = useRef<ScanCommands>(null);
  const discussing = useDiscussionBadge().opened;
  usePageLifecycle();
  useFocusArrival();

  return (
    <div className="review">
      <Topbar />
      <div ref={panesRef} className={resizing ? 'review__panes panes panes--resizing' : 'review__panes panes'}>
        <Scan paneRef={scanRef} share={share} commandsRef={commandsRef} />
        <Divider panesRef={panesRef} scanRef={scanRef} onShare={setShare} onGrab={setResizing} />
        <div className={discussing ? 'panes__text panes__text--discussion' : 'panes__text'}>
          <Panel />
          <Notice />
          <FindBar />
          <Transcript />
          <DiscussionPane />
        </div>
      </div>
      <LeaveDialog />
      <DetailsDialog />
      <PublishDialog />
      <CommitDialog />
      <HistoryDialog />
      <BookLogDialog />
      <Keyboard scanRef={commandsRef} />
    </div>
  );
};

// WHY: each provider reads only those above it, so the order is the order they depend in.
const ReviewPage = () => (
  <NoticeProvider>
    <ReviewProvider>
      <EditingProvider>
        <SyncProvider>
          <DetailsProvider>
            <PublishProvider>
              <CommitProvider>
                <HistoryProvider>
                  <BookLogProvider>
                    <DiscussionProvider>
                      <IssuesProvider>
                        <FindProvider>
                          <LettersProvider>
                            <Frame />
                          </LettersProvider>
                        </FindProvider>
                      </IssuesProvider>
                    </DiscussionProvider>
                  </BookLogProvider>
                </HistoryProvider>
              </CommitProvider>
            </PublishProvider>
          </DetailsProvider>
        </SyncProvider>
      </EditingProvider>
    </ReviewProvider>
  </NoticeProvider>
);

export default ReviewPage;
