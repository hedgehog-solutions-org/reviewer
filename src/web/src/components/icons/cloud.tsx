interface Props {
  className?: string;
}

const CloudIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7.5 18.5a4 4 0 0 1-.6-7.96A5.5 5.5 0 0 1 17.6 9.1 4.7 4.7 0 0 1 17 18.5z" />
  </svg>
);

export default CloudIcon;
