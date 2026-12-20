interface Props {
  className?: string;
}

const ChatIcon = ({ className }: Props) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 5.5h16v10.5h-9l-4.5 3.5V16H4z" />
    <path d="M8 9.5h8M8 12.5h5" />
  </svg>
);

export default ChatIcon;
