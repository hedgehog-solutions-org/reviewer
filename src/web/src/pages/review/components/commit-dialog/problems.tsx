import { useTranslator } from '@i18n/provider';

export const ProblemList = ({ problems }: { problems: readonly string[] }) => (
  <ul className="commit__problem-list">
    {problems.map((problem) => <li key={problem} className="commit__problem">{problem}</li>)}
  </ul>
);

const Problems = ({ problems, titled = false }: {
  problems: readonly string[];
  titled?: boolean;
}) => {
  const i18n = useTranslator();

  if (problems.length === 0) {
    return null;
  }

  if (!titled) {
    return <ProblemList problems={problems} />;
  }

  return (
    <div className="commit__problems">
      <p className="commit__problems-title">{i18n.t('changesProblems')}</p>
      <ProblemList problems={problems} />
    </div>
  );
};

export default Problems;
