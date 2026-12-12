import Enums from '@domain/enums';
import speaksRules from '@domain/protocol';
import AccountRole from '@domain/repository';
import type { Account, Repository, RepositoryList } from '@typings/repository';
import type { Translator } from '@i18n/translator';
import Messages, { type Rejection } from '../messages';

export enum RepositoryAction {
  Add = 'add',
  SignIn = 'sign-in',
  SignOut = 'sign-out',
  Remove = 'remove',
}

export interface RepositoryRow {
  readonly address: string;
  readonly name: string;
  readonly builtIn: boolean;
  readonly removable: boolean;
  readonly signedIn: boolean;
  readonly hasRules: boolean;
  readonly account: string | null;
  readonly confirming: boolean;
  readonly busy: RepositoryAction | null;
  readonly error: string | null;
  readonly added: boolean;
  readonly notice: string | null;
}

class RepositoriesModel {
  private static readonly ROLES: Readonly<Record<AccountRole, string>> = {
    [AccountRole.Contributor]: 'roleContributor',
    [AccountRole.Moderator]: 'roleModerator',
    [AccountRole.Admin]: 'roleAdmin',
  };

  private messages: Messages;

  private repositories: readonly Repository[] = [];

  private running: { action: RepositoryAction; address: string | null } | null = null;

  private confirming: string | null = null;

  private newest: string | null = null;

  private readonly errors = new Map<string, string>();

  private readonly notices = new Map<string, string>();

  private loaded = false;

  private addRefusal: string | null = null;

  private orphan: string | null = null;

  constructor(private i18n: Translator) {
    this.messages = new Messages(i18n);
  }

  translate(i18n: Translator): void {
    this.i18n = i18n;
    this.messages = new Messages(i18n);
  }

  get rows(): RepositoryRow[] {
    return this.repositories.map((repository) => ({
      address: repository.address,
      name: repository.name,
      builtIn: repository.builtIn,
      removable: !repository.builtIn,
      signedIn: repository.account !== null,
      hasRules: speaksRules(repository.protocol),
      account: repository.account ? this.signedInAs(repository.account) : null,
      confirming: repository.address === this.confirming,
      busy: this.running?.address === repository.address ? this.running.action : null,
      error: this.errors.get(repository.address) ?? null,
      added: repository.address === this.newest,
      notice: this.notices.get(repository.address) ?? null,
    }));
  }

  get canAdd(): boolean {
    return this.loaded && !this.running;
  }

  get busy(): boolean {
    return this.running !== null;
  }

  get addError(): string | null {
    return this.addRefusal;
  }

  get error(): string | null {
    return this.orphan;
  }

  take(list: RepositoryList): void {
    this.repositories = list.repositories;
    this.loaded = true;
    const addresses = new Set(list.repositories.map((repository) => repository.address));
    const gone = Array.from(this.errors.keys()).filter((address) => !addresses.has(address));

    gone.forEach((address) => {
      this.orphan = this.errors.get(address) ?? null;
      this.errors.delete(address);
    });

    if (this.confirming && !addresses.has(this.confirming)) {
      this.confirming = null;
    }
  }

  added(list: RepositoryList): void {
    const before = new Set(this.repositories.map((repository) => repository.address));
    const fresh = list.repositories.find((repository) => !before.has(repository.address));
    this.newest = this.loaded ? fresh?.address ?? null : null;
    this.take(list);
  }

  begin(action: RepositoryAction, address: string | null): boolean {
    if (this.running || (address === null && !this.loaded)) {
      return false;
    }

    this.running = { action, address };
    this.notices.clear();
    this.orphan = null;

    if (address === null) {
      this.addRefusal = null;
    } else {
      this.errors.delete(address);
    }

    if (action !== RepositoryAction.Remove) {
      this.confirming = null;
    }

    return true;
  }

  end(): void {
    this.running = null;
  }

  confirm(address: string): void {
    const repository = this.repositories.find((item) => item.address === address);

    if (repository && !repository.builtIn) {
      this.confirming = address;
    }
  }

  keep(address: string): void {
    if (this.confirming === address) {
      this.confirming = null;
    }
  }

  fail(address: string | null, answer: Rejection | null): void {
    const text = answer
      ? Messages.asSentence(this.messages.refusal(answer.refusal, answer.status))
      : `${this.i18n.t('notRespondingShort')}.`;

    if (address === null) {
      this.addRefusal = text;
    } else {
      this.errors.set(address, text);
    }
  }

  signedOut(address: string, ended: boolean): void {
    if (!ended) {
      this.notices.set(address, this.i18n.t('repositorySignedOutHere'));
    }
  }

  private signedInAs(account: Account): string {
    const role = Enums.parse(AccountRole, account.role);

    return this.i18n.t('repositorySignedIn', {
      name: account.name,
      role: role ? this.i18n.t(RepositoriesModel.ROLES[role]) : account.role,
    });
  }
}

export default RepositoriesModel;
