import { useMemo } from 'preact/hooks';
import { useApp } from '@contexts/app';
import type { Span } from '../../types/release-notes';
import ReleaseNotesModel, { NoteKind, SpanKind } from '../../models/release-notes';

interface Props {
  readonly markdown: string;
}

const Spans = ({ spans }: { spans: readonly Span[] }) => {
  const { openExternal } = useApp();

  return (
    <>
      {spans.map((span, index) => {
        const key = `${span.kind}-${index}`;

        if (span.kind === SpanKind.Code) {
          return <code key={key} className="release-notes__code">{span.text}</code>;
        }

        if (span.kind === SpanKind.Strong) {
          return <strong key={key}><Spans spans={span.spans} /></strong>;
        }

        if (span.kind === SpanKind.Link) {
          return (
            <a
              key={key}
              className="release-notes__link"
              href={span.href}
              onClick={(event) => {
                event.preventDefault();
                openExternal(span.href);
              }}
            >
              <Spans spans={span.spans} />
            </a>
          );
        }

        return span.text;
      })}
    </>
  );
};

// WHY: drawn as elements from a model, never as HTML: the notes are text from the network.
const ReleaseNotes = ({ markdown }: Props) => {
  const notes = useMemo(() => ReleaseNotesModel.parse(markdown), [markdown]);

  return (
    <div className="release-notes">
      {notes.map((note, index) => {
        const key = `${note.kind}-${index}`;

        if (note.kind === NoteKind.Heading) {
          return <h4 key={key} className="release-notes__heading"><Spans spans={note.spans} /></h4>;
        }

        if (note.kind === NoteKind.List) {
          return (
            <ul key={key} className="release-notes__list">
              {note.items.map((item, at) => (
                // eslint-disable-next-line react/no-array-index-key
                <li key={at} className="release-notes__item"><Spans spans={item} /></li>
              ))}
            </ul>
          );
        }

        return <p key={key} className="release-notes__paragraph"><Spans spans={note.spans} /></p>;
      })}
    </div>
  );
};

export default ReleaseNotes;
