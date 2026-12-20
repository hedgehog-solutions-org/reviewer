interface Props {
  className?: string;
}

const GravestoneIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 20V9.5a5 5 0 0 1 10 0V20" />
    <path d="M4.5 20h15M10 11h4M10 14.5h4" />
  </svg>
);

export default GravestoneIcon;
