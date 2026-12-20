interface Props {
  className?: string;
}

const LinkedIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8 4.5v15M4.5 8L8 4.5 11.5 8M16 19.5v-15M12.5 16l3.5 3.5 3.5-3.5" />
  </svg>
);

export default LinkedIcon;
