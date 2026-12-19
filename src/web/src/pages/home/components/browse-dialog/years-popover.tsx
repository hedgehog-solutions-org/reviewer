import type { RefObject } from 'preact';
import { useState } from 'preact/hooks';
import { FIRST_YEAR, LAST_YEAR } from '@domain/search';
import Popover, { PopoverRole } from '@components/popover';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import TypedYears, { YearsProblem } from '@models/search/typed-years';

interface Century {
  readonly key: string;
  readonly from: number;
  readonly to: number;
}

const CENTURIES: readonly Century[] = [
  { key: 'searchCentury18', from: 1700, to: 1799 },
  { key: 'searchCentury19', from: 1800, to: 1899 },
  { key: 'searchCentury20', from: 1900, to: 1999 },
];

const YEAR_LENGTH = 4;
const PROBLEM_ID = 'browse-years-problem';

const PROBLEMS: Readonly<Record<YearsProblem, string>> = {
  [YearsProblem.NotAYear]: 'searchYearNotYear',
  [YearsProblem.Reversed]: 'searchYearsReversed',
};

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: the years of the records, and of the books that cover any of them; typed, or a century.
const YearsPopover = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();
  const { filters, filter, filterSoon } = useSearch();
  const [from, setFrom] = useState(filters.yearFrom === null ? '' : String(filters.yearFrom));
  const [to, setTo] = useState(filters.yearTo === null ? '' : String(filters.yearTo));
  const title = i18n.t('searchYearsTitle');
  const years = new TypedYears(from, to);

  const typed = (nextFrom: string, nextTo: string) => {
    const asked = new TypedYears(nextFrom, nextTo);
    setFrom(nextFrom);
    setTo(nextTo);
    filterSoon({ yearFrom: asked.yearFrom, yearTo: asked.yearTo });
  };

  const field = (
    caption: string,
    value: string,
    name: string,
    wrong: boolean,
    onType: (text: string) => void,
  ) => (
    <label className="popover__field" htmlFor={`browse-${name}`}>
      <span className="popover__caption">{caption}</span>

      <input
        id={`browse-${name}`}
        className={`popover__input browse__${name}`}
        type="text"
        inputMode="numeric"
        maxLength={YEAR_LENGTH}
        autoComplete="off"
        aria-invalid={wrong ? 'true' : undefined}
        aria-describedby={wrong ? PROBLEM_ID : undefined}
        value={value}
        onInput={(event) => onType(event.currentTarget.value)}
      />
    </label>
  );

  return (
    <Popover
      anchorRef={anchorRef}
      label={title}
      role={PopoverRole.Dialog}
      className="browse__popover browse__popover--years"
      onClose={onClose}
    >
      <p className="popover__title" aria-hidden="true">{title}</p>

      <div className="popover__pair">
        {field(i18n.t('searchYearFrom'), from, 'year-from', years.fromWrong, (text) => (
          typed(text, to)
        ))}

        {field(i18n.t('searchYearTo'), to, 'year-to', years.toWrong, (text) => typed(from, text))}
      </div>

      {years.problem && (
        <p id={PROBLEM_ID} className="popover__problem browse__years-problem" role="alert">
          {i18n.t(PROBLEMS[years.problem], { first: FIRST_YEAR, last: LAST_YEAR })}
        </p>
      )}

      <div className="popover__presets">
        {CENTURIES.map((century) => (
          <button
            key={century.key}
            className="popover__preset"
            type="button"
            aria-pressed={filters.yearFrom === century.from && filters.yearTo === century.to}
            onClick={() => {
              setFrom(String(century.from));
              setTo(String(century.to));
              filter({ yearFrom: century.from, yearTo: century.to });
            }}
          >
            {i18n.t(century.key)}
          </button>
        ))}
      </div>

      <p className="popover__note">{i18n.t('searchYearsNote')}</p>
    </Popover>
  );
};

export default YearsPopover;
