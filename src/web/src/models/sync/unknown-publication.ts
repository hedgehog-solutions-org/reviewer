import type { Refusal } from '@typings/app';
import type { BookSummary, Repository, RepositoryRef } from '@typings/repository';
import type { Translator } from '@i18n/translator';
import RepositoryLabel from '../search/repository-label';

class UnknownPublication {
  private constructor(
    readonly listed: boolean,
    readonly question: string,
    readonly target: RepositoryRef | null,
    readonly again: string,
    readonly books: readonly BookSummary[],
    readonly none: string | null,
    readonly named: string,
  ) {}

  static of(
    refusal: Refusal,
    repositories: readonly Repository[],
    chosen: RepositoryRef | null,
    i18n: Translator,
  ): UnknownPublication {
    const address = refusal.address ?? chosen?.address ?? '';
    const known = repositories.find((repository) => repository.address === address);
    const listed = refusal.listed ?? known !== undefined;

    if (!listed) {
      const question = i18n.t('publishUnknownUnlisted', { repository: address });
      const target = chosen && { address: chosen.address, name: chosen.name };

      return new UnknownPublication(false, question, target, '', [], null, address);
    }

    const name = refusal.name ?? known?.name ?? null;
    let label = address;

    if (known) {
      label = new RepositoryLabel(i18n).of(known);
    } else if (name) {
      label = i18n.t('repositoryLabel', { name, address });
    }

    const target = { address, name: name ?? address };

    const again = chosen && chosen.address !== address
      ? i18n.t('publishAgainTo', { repository: label })
      : i18n.t('publishAgain');

    const books = refusal.books ?? [];

    return new UnknownPublication(
      true,
      i18n.t('publishUnknown', { repository: label }),
      target,
      again,
      books,
      books.length === 0 ? i18n.t('publishNoneFound') : null,
      label,
    );
  }
}

export default UnknownPublication;
