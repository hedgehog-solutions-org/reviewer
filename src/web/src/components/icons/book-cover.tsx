interface Props {
  className?: string;
}

const BookCoverIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v14H6.5A1.5 1.5 0 0 0 5 18.5z" />
    <path d="M5 18.5A1.5 1.5 0 0 0 6.5 20H19v-3" />
  </svg>
);

export default BookCoverIcon;
