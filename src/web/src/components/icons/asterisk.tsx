interface Props {
  className?: string;
}

const AsteriskIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 4.5v15M5.5 8.25l13 7.5M18.5 8.25l-13 7.5" />
  </svg>
);

export default AsteriskIcon;
