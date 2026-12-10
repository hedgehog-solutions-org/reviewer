import { useEffect, useRef } from 'preact/hooks';
import { useRepositories } from '@contexts/repositories';
import PLAIN_TEXT from '@components/plain-text';
import Spinner from '@components/spinner';
import { useTranslator } from '@i18n/provider';

const AddRepository = () => {
  const i18n = useTranslator();

  const {
    add, adding, canAdd, addError, address, setAddress, focus,
  } = useRepositories();

  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focus.tick > 0 && focus.address === null) {
      input.current?.focus();
    }
  }, [focus]);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    if (!canAdd) {
      return;
    }

    const trimmed = address.trim();

    if (trimmed) {
      add(trimmed);
    } else {
      input.current?.focus();
    }
  };

  return (
    <form className="repositories__add" noValidate onSubmit={submit}>
      <p className="repositories__caption">{i18n.t('repositoryAddAddress')}</p>

      <div className="repositories__add-row">
        <input
          ref={input}
          className="repositories__input"
          type="url"
          placeholder="https://"
          {...PLAIN_TEXT}
          autoComplete="off"
          value={address}
          onInput={(event) => setAddress(event.currentTarget.value)}
          readOnly={adding}
          aria-label={i18n.t('repositoryAddAddress')}
        />

        <button className="dialog__button repositories__add-button" type="submit" disabled={!canAdd}>
          {adding && <Spinner inline />}
          {i18n.t(adding ? 'repositoryAdding' : 'repositoryAdd')}
        </button>
      </div>

      <p className="repositories__add-error" hidden={!addError}>{addError}</p>
    </form>
  );
};

export default AddRepository;
