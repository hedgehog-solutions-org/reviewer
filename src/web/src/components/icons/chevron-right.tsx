interface Props {
  className?: string;
}

const ChevronRightIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M10 7l5 5-5 5" />
  </svg>
);

export default ChevronRightIcon;
