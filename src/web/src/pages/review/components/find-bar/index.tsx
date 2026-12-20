import type { ComponentType } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import ChevronDownIcon from '@components/icons/chevron-down';
import ChevronUpIcon from '@components/icons/chevron-up';
import CrossIcon from '@components/icons/cross';
import PLAIN_TEXT from '@components/plain-text';
import { useFind } from '@contexts/find';
import Direction from '@domain/direction';
import { useTranslator } from '@i18n/provider';
import FindModel from '@models/find/find-model';
import { labelTip } from '@components/tooltip/tip';
import useFindKeys from './use-find-keys';
import useFindMarks from './use-find-marks';

// WHY: a button pressed must not take the focus from the field, where Enter goes on.
const keepFocus = (event: MouseEvent) => event.preventDefault();

const FindBar = () => {
  const i18n = useTranslator();

  const {
    shown, query, count, position, asked, setQuery, step,
  } = useFind();

  const fieldRef = useRef<HTMLInputElement>(null);
  const cameFromRef = useRef<Element | null>(null);
  const currentRange = useFindMarks();
  const { leave, onKey, onFieldKey } = useFindKeys({ fieldRef, cameFromRef, currentRange });

  useLayoutEffect(() => {
    const field = fieldRef.current;

    if (!shown || !field) {
      return;
    }

    if (document.activeElement !== field) {
      cameFromRef.current = document.activeElement;
    }

    field.focus({ preventScroll: true });
    field.select();
  }, [shown, asked]);

  if (!shown) {
    return null;
  }

  const none = query !== '' && count === 0;
  const said = none ? i18n.t('findNone') : i18n.t('findCount', { at: position, count });

  const button = (
    kind: string,
    name: string,
    Icon: ComponentType<{ className?: string }>,
    press: () => void,
    disabled = false,
  ) => (
    <button
      className={`find__button find__button--${kind}`}
      type="button"
      {...labelTip(i18n.t(name))}
      disabled={disabled}
      onMouseDown={keepFocus}
      onKeyDown={onKey}
      onClick={press}
    >
      <Icon className="find__icon" />
    </button>
  );

  return (
    <div className={none ? 'find find--none' : 'find'} role="search" data-own-keys>
      <input
        ref={fieldRef}
        className="find__field"
        type="text"
        maxLength={FindModel.MAX_QUERY}
        {...PLAIN_TEXT}
        autoComplete="off"
        placeholder={i18n.t('findPlaceholder')}
        aria-label={i18n.t('findPlaceholder')}
        value={query}
        onInput={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={onFieldKey}
      />
      <span className="find__count" role="status">{query === '' ? '' : said}</span>
      {button('prev', 'findPrev', ChevronUpIcon, () => step(Direction.Back), count === 0)}
      {button('next', 'findNext', ChevronDownIcon, () => step(Direction.Forward), count === 0)}
      {button('close', 'findClose', CrossIcon, leave)}
    </div>
  );
};

export default FindBar;
