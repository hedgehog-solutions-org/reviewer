import type { Repository } from '@domain/repository';
import type { Translator } from '@i18n/translator';

export default class RepositoryLabel {
  constructor(private readonly i18n: Translator) {}

  of(repository: Repository): string {
    const { name, address } = repository;

    return repository.builtIn
      ? this.i18n.t('repositoryLabelBuiltIn', { name })
      : this.i18n.t('repositoryLabel', { name, address });
  }
}
