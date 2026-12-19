interface Props {
  text: string;
  strong: string;
  className?: string;
}

// WHY: a sentence comes whole from the dictionary; the name in it is found again to be set apart.
const Emphasised = ({ text, strong, className }: Props) => {
  const at = strong ? text.indexOf(strong) : -1;

  if (at < 0) {
    return <>{text}</>;
  }

  return (
    <>
      {text.slice(0, at)}
      <strong className={className}>{strong}</strong>
      {text.slice(at + strong.length)}
    </>
  );
};

export default Emphasised;
