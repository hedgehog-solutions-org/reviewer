import useDelay from '@hooks/use-delay';

interface Props {
  readonly label?: string | undefined;
  readonly inline?: boolean;
  readonly className?: string | undefined;
}

// WHY: a <progress> with no value is the browser's own word for a wait of unknown length.
const Spinner = ({ label, inline = false, className }: Props) => {
  const shown = useDelay();

  const classes = ['spinner', inline && 'spinner--inline', !shown && 'spinner--waiting', className]
    .filter(Boolean).join(' ');

  // WHY: beside words that say what is awaited it is decoration; alone, its label says it.
  return label === undefined
    ? <progress className={classes} aria-hidden="true" />
    : <progress className={classes} aria-label={label} />;
};

export default Spinner;
