interface Props {
  className?: string;
}

const ApproxIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 9.5c2.3-2.3 4.7-2.3 7 0s4.7 2.3 7 0M5 15c2.3-2.3 4.7-2.3 7 0s4.7 2.3 7 0" />
  </svg>
);

export default ApproxIcon;
