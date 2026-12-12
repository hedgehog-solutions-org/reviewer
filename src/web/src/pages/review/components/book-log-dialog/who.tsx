import EmailChip from '@components/email-chip';
import { tip } from '@components/tooltip/tip';
import AccountText from '@models/search/account-text';

interface Props {
  readonly name: string;
  readonly email: string;
}

const Who = ({ name, email }: Props) => (
  <span className="book-log__who">
    <span className="book-log__name" {...tip(name)}>{name}</span>
    <EmailChip
      email={email}
      className="book-log__email"
      label={AccountText.of(name, email)}
      tabIndex={-1}
    />
  </span>
);

export default Who;
