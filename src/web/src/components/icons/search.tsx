interface Props {
  className?: string;
}

const SearchIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="6.5" />
    <path d="M20 20l-4.4-4.4" />
  </svg>
);

export default SearchIcon;
