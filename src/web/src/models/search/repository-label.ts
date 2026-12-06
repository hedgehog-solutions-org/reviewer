import type { Repository } from '@typings/repository';
import type { Translator } from '@i18n/translator';

class RepositoryLabel {
  constructor(private readonly i18n: Translator) {}

  of(repository: Repository): string {
    const { name, address } = repository;

    return repository.builtIn
      ? this.i18n.t('repositoryLabelBuiltIn', { name })
      : this.i18n.t('repositoryLabel', { name, address });
  }
}

export default RepositoryLabel;
