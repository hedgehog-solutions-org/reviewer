import { useEffect, useState } from 'preact/hooks';
import useDelay from '@hooks/use-delay';

interface Props {
  readonly label?: string | undefined;
  readonly lang?: string | undefined;
  readonly rows?: number;
  readonly lines?: number;
  readonly block?: boolean;
  readonly className?: string | undefined;
}

const DEFAULT_ROWS = 3;

const upTo = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

// WHY: the shape of what is coming holds its place; the label says the wait to who cannot see it.
const Skeleton = ({
  label, lang, rows = DEFAULT_ROWS, lines = 1, block = false, className,
}: Props) => {
  const shown = useDelay();
  const [said, setSaid] = useState(false);

  // WHY: a status that comes with its words already in it is often not read; these come after it.
  useEffect(() => {
    setSaid(true);
  }, []);

  const classes = ['skeleton', !shown && 'skeleton--waiting', className]
    .filter(Boolean).join(' ');

  return (
    <div className={classes} role={label === undefined ? undefined : 'status'}>
      {label !== undefined && <span className="skeleton__label" lang={lang}>{said ? label : ''}</span>}
      <div className="skeleton__rows" aria-hidden="true">
        {upTo(rows).map((row) => (
          <div key={row} className="skeleton__row">
            {upTo(lines).map((line) => <span key={line} className="skeleton__line" />)}
            {block && <span className="skeleton__block" />}
          </div>
        ))}
      </div>
    </div>
  );
};

export default Skeleton;
