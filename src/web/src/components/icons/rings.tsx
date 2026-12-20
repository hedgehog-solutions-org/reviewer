interface Props {
  className?: string;
}

const RingsIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="8" cy="12" r="5.5" />
    <circle cx="16" cy="12" r="5.5" />
  </svg>
);

export default RingsIcon;
