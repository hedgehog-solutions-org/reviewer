interface Props {
  className?: string;
}

const WarningIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 4.5l8.5 15h-17z" />
    <path d="M12 10.5v4M12 17h.01" />
  </svg>
);

export default WarningIcon;
