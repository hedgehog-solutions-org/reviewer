import { AUTHORS_SLOT, useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';
import AuthorRow from './author-row';
import { Problem, Required, useSaid } from './field';

const Authors = () => {
  const i18n = useTranslator();
  const { form, addAuthor } = useDetails();
  const { problems } = useSaid(AUTHORS_SLOT);

  return (
    <section className="details__section" data-field="authors">
      <h4 className="details__heading">
        <span>{i18n.t('detailsSectionAuthors')}</span>
        <Required />
      </h4>
      <ol className="details__authors">
        {form?.authors.map((author, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <AuthorRow key={index} index={index} author={author} />
        ))}
      </ol>
      <Problem lines={problems} />
      <button
        className="dialog__button details__add-author"
        type="button"
        disabled={!form?.ready || form.saving}
        onClick={addAuthor}
      >
        {i18n.t('detailsAuthorAdd')}
      </button>
    </section>
  );
};

export default Authors;
