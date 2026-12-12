import { useEffect, useRef, useState } from 'preact/hooks';
import Spinner from '@components/spinner';
import { tip } from '@components/tooltip/tip';
import { useApp } from '@contexts/app';
import { RowControl, useRepositories } from '@contexts/repositories';
import rulesUrl from '@domain/rules-url';
import { useTranslator } from '@i18n/provider';
import { RepositoryAction, type RepositoryRow } from '@models/search/repositories-model';

const BUTTON_CLASS: Record<RowControl, string> = {
  [RowControl.SignIn]: 'repositories__button--sign-in',
  [RowControl.SignOut]: 'repositories__button--sign-out',
  [RowControl.Remove]: 'repositories__button--remove',
  [RowControl.ConfirmRemove]: 'repositories__button--confirm-remove',
  [RowControl.Keep]: 'repositories__button--keep',
};

interface Props {
  row: RepositoryRow;
}

const RepositoryItem = ({ row }: Props) => {
  const i18n = useTranslator();
  const { openExternal } = useApp();

  const {
    busy, focus, signIn, signOut, remove, confirmRemove, keep,
  } = useRepositories();

  const buttons = useRef(new Map<RowControl, HTMLButtonElement>());

  useEffect(() => {
    if (focus.address !== row.address || !focus.control) {
      return;
    }

    buttons.current.get(focus.control)?.focus();
  }, [focus, row.address]);

  const [remember] = useState(() => {
    const refs = new Map<RowControl, (element: HTMLButtonElement | null) => void>();

    return (control: RowControl) => {
      const made = refs.get(control) ?? ((element: HTMLButtonElement | null) => {
        if (element) {
          buttons.current.set(control, element);
        } else {
          buttons.current.delete(control);
        }
      });

      refs.set(control, made);

      return made;
    };
  });

  const button = (control: RowControl, label: string, act: () => void, acting = false) => (
    <button
      ref={remember(control)}
      className={`dialog__button repositories__button ${BUTTON_CLASS[control]}`}
      type="button"
      disabled={busy}
      onClick={act}
    >
      {acting && <Spinner inline />}
      {i18n.t(label)}
    </button>
  );

  const ref = { address: row.address, name: row.name };
  const signingOut = row.busy === RepositoryAction.SignOut;
  const removing = row.busy === RepositoryAction.Remove;

  return (
    <li
      className={row.added ? 'repositories__item repositories__item--added' : 'repositories__item'}
      data-address={row.address}
    >
      <div className="repositories__head">
        <span className="repositories__name">{row.name}</span>
        {row.builtIn && <span className="repositories__tag">{i18n.t('repositoryBuiltIn')}</span>}
        <span className="repositories__address">{row.address}</span>
        {row.hasRules && (
          <button
            className="repositories__rules"
            type="button"
            {...tip(i18n.t('repositoryRulesTitle'))}
            onClick={() => openExternal(rulesUrl(row.address))}
          >
            {i18n.t('repositoryRules')}
          </button>
        )}
      </div>

      {row.added && <p className="repositories__check">{i18n.t('repositoryAddedCheck')}</p>}

      <div className="repositories__account">
        <span className="repositories__who">{row.account ?? i18n.t('repositoryNotSignedIn')}</span>
        {row.signedIn
          ? button(RowControl.SignOut, signingOut ? 'repositorySigningOut' : 'repositorySignOut', () => signOut(ref), signingOut)
          : button(RowControl.SignIn, 'repositorySignIn', () => signIn(ref))}
        {row.removable && !row.confirming
          && button(RowControl.Remove, 'repositoryRemove', () => confirmRemove(row.address))}
      </div>

      {row.confirming && (
        <div className="repositories__confirm">
          <p className="repositories__question">{i18n.t('repositoryRemoveConfirm')}</p>
          {button(
            RowControl.ConfirmRemove,
            removing ? 'repositoryRemoving' : 'repositoryRemove',
            () => remove(row.address),
            removing,
          )}
          {button(RowControl.Keep, 'repositoryKeep', () => keep(row.address))}
        </div>
      )}

      {row.notice && <p className="repositories__notice">{row.notice}</p>}

      {row.error && <p className="repositories__error">{row.error}</p>}
    </li>
  );
};

export default RepositoryItem;
