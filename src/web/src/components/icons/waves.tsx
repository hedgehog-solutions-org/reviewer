interface Props {
  className?: string;
}

const WavesIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 10c2.5-3 5-3 8 0s5.5 3 8 0" />
    <path d="M4 16c2.5-3 5-3 8 0s5.5 3 8 0" />
  </svg>
);

export default WavesIcon;
