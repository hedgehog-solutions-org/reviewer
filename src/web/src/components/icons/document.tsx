interface Props {
  className?: string;
}

const DocumentIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 3.5h7l4 4V20.5H7z" />
    <path d="M14 3.5v4h4M9.5 12h5M9.5 15.5h5" />
  </svg>
);

export default DocumentIcon;
