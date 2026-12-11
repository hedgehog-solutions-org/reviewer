import { authorSlot, useDetails } from '@contexts/details';
import type { DetailsAuthorView } from '@typings/details-context';
import { AuthorRole } from '@domain/details';
import Enums from '@domain/enums';
import { useTranslator } from '@i18n/provider';
import { AuthorKey } from '@models/details/details-model';
import {
  Field, Problem, TextInput, useSaid,
} from './field';

const ROLE_LABELS: Readonly<Record<AuthorRole, string>> = {
  [AuthorRole.None]: 'detailsRoleNone',
  [AuthorRole.Transcriber]: 'detailsRoleTranscriber',
  [AuthorRole.Reviewer]: 'detailsRoleReviewer',
  [AuthorRole.Editor]: 'detailsRoleEditor',
};

interface Props {
  readonly index: number;
  readonly author: DetailsAuthorView;
}

const Role = ({ index, role }: { index: number; role: string }) => {
  const i18n = useTranslator();
  const { setAuthor } = useDetails();
  const slot = authorSlot(index, AuthorKey.Role);
  const { problems } = useSaid(slot);

  return (
    <Field slot={slot} label={i18n.t('detailsLabelAuthorRole')}>
      <select
        className="details__input details__select"
        aria-invalid={problems ? 'true' : undefined}
        value={role}
        onChange={(event) => setAuthor(index, AuthorKey.Role, event.currentTarget.value)}
      >
        {Object.values(AuthorRole).map((value) => (
          <option key={value} value={value}>{i18n.t(ROLE_LABELS[value])}</option>
        ))}
        {Enums.parse(AuthorRole, role) === undefined && <option value={role}>{role}</option>}
      </select>
    </Field>
  );
};

const AuthorRow = ({ index, author }: Props) => {
  const i18n = useTranslator();
  const { setAuthor, moveAuthorUp, removeAuthor } = useDetails();
  const { problems } = useSaid(authorSlot(index));

  const input = (key: AuthorKey) => ({
    slot: authorSlot(index, key),
    value: author[key],
    onValue: (value: string) => setAuthor(index, key, value),
  });

  return (
    <li
      className={problems ? 'details__author details__author--invalid' : 'details__author'}
      data-author={index}
    >
      <div className="details__grid details__grid--author">
        <Field slot={authorSlot(index, AuthorKey.Name)} label={i18n.t('detailsLabelAuthorName')} required>
          <TextInput {...input(AuthorKey.Name)} className="details__input--author-name" />
        </Field>
        <Field slot={authorSlot(index, AuthorKey.Email)} label={i18n.t('detailsLabelAuthorEmail')} required>
          <TextInput
            {...input(AuthorKey.Email)}
            className="details__input--author-email"
            email
            readOnly={author.credited}
          />
        </Field>
        <Field slot={authorSlot(index, AuthorKey.Url)} label={i18n.t('detailsLabelAuthorUrl')}>
          <TextInput {...input(AuthorKey.Url)} className="details__input--author-url" placeholder="https://" />
        </Field>
        <Role index={index} role={author.role} />
      </div>
      <div className="details__author-foot">
        <Problem lines={problems} />
        <span className="details__gap" />
        {author.credited && <span className="details__credited">{i18n.t('detailsAuthorCredited')}</span>}
        <button
          className="details__author-button"
          type="button"
          hidden={index === 0}
          onClick={() => moveAuthorUp(index)}
        >
          {i18n.t('detailsAuthorUp')}
        </button>
        {!author.credited && (
          <button
            className="details__author-button details__author-button--remove"
            type="button"
            onClick={() => removeAuthor(index)}
          >
            {i18n.t('detailsAuthorRemove')}
          </button>
        )}
      </div>
    </li>
  );
};

export default AuthorRow;
