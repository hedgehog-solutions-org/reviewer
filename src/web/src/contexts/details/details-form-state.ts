import { LICENSES } from '@domain/details';
import type { BookDetails } from '@typings/details';
import type { Translator } from '@i18n/translator';
import DetailsModel from '@models/details/details-model';
import {
  type AuthorKey, DetailsField, PartDetail, type ScanSourceKey,
} from '@models/details/details-types';
import type { DetailsNote, DetailsProblem } from '@typings/details-types';
import type { DetailsFocusRequest } from '@typings/details-context';
import { DetailsFocus, DetailsPurpose } from './details-context';
import {
  authorSlot, fieldSlot, noteSlot, partSlot, scanSlot, whereOf,
} from './details-slots';

const LICENSE_REF = 'LicenseRef-';

class DetailsFormState {
  model: DetailsModel | null = null;

  version = '';

  loads = 0;

  loading = false;

  saving = false;

  outdated = false;

  stale = false;

  attempted = false;

  asking = false;

  message = '';

  notice = false;

  licenseChoice = '';

  otherLicense = '';

  readonly touched = new Set<string>();

  refused: DetailsProblem[] = [];

  notes: DetailsNote[] = [];

  notices: string[] = [];

  focus: DetailsFocusRequest = { target: DetailsFocus.None, author: 0, tick: 0 };

  constructor(
    readonly bookId: string,
    readonly purpose: DetailsPurpose,
    readonly i18n: Translator,
  ) {}

  get publishing(): boolean {
    return this.purpose === DetailsPurpose.Publishing;
  }

  focusOn(target: DetailsFocus, author = 0): void {
    this.focus = { target, author, tick: this.focus.tick + 1 };
  }

  say(message: string, notice = false): void {
    this.message = message;
    this.notice = notice;
  }

  beginLoad(edited: boolean): number {
    this.model = null;
    this.outdated = false;
    this.attempted = false;

    if (!edited) {
      this.touched.clear();
    }

    this.refused = [];
    this.notes = [];
    this.notices = [];
    this.asking = false;
    this.say('');
    this.loading = true;
    this.loads += 1;

    return this.loads;
  }

  loaded(details: BookDetails, edited: DetailsModel | null): void {
    const { i18n } = this;
    this.version = details.version;

    if (edited) {
      const rebased = edited.rebase(details);
      this.model = rebased.model;
      this.notes = [...rebased.notes];

      if (rebased.authorsKept) {
        this.notices.push(i18n.t('detailsAuthorsKept'));
      }

      const titles = rebased.lostParts.map((id) => edited.partValue(id, PartDetail.Title) || id);

      if (titles.length > 0) {
        this.notices.push(i18n.t('detailsPartsLost', { parts: titles.join(', ') }));
      }

      this.say(i18n.t('detailsReloaded'), true);
    } else {
      this.model = new DetailsModel(details);
      const found = details.problems ?? [];

      if (found.length > 0) {
        this.say(i18n.t('detailsBookProblems', { problems: found.join(' · ') }), true);
      }
    }

    const license = this.model.value(DetailsField.License);
    const listed = LICENSES.includes(license);
    this.licenseChoice = listed ? license : '';
    this.otherLicense = listed ? '' : license;
    this.focusOn(DetailsFocus.Title);
  }

  setField(field: DetailsField, value: string): void {
    if (field === DetailsField.License) {
      this.otherLicense = value;
      this.model?.set(field, this.licenseChoice || value);
    } else {
      this.model?.set(field, value);
    }

    this.typed(fieldSlot(field), fieldSlot(field));
  }

  chooseLicense(value: string): void {
    this.licenseChoice = value;

    if (value === '') {
      if (!this.otherLicense) {
        this.otherLicense = LICENSE_REF;
      }

      this.focusOn(DetailsFocus.OtherLicense);
    }

    this.model?.set(DetailsField.License, value || this.otherLicense);
    this.touched.add(fieldSlot(DetailsField.License));
  }

  setScanSource(key: ScanSourceKey, value: string): void {
    this.model?.setScanSource(key, value);
    this.typed(fieldSlot(DetailsField.ScanSource), scanSlot(key));
  }

  setAuthor(index: number, key: AuthorKey, value: string): void {
    this.model?.setAuthor(index, key, value);
    this.typed(authorSlot(index), authorSlot(index, key));
  }

  setPart(id: string, key: PartDetail, value: string): void {
    this.model?.setPart(id, key, value);
    this.typed(partSlot(id), partSlot(id, key));
  }

  addAuthor(): void {
    this.model?.addAuthor();
    this.focusOn(DetailsFocus.NewAuthor, (this.model?.authors.length ?? 1) - 1);
  }

  removeAuthor(index: number): void {
    this.model?.removeAuthor(index);
    this.forgetAuthors();
    this.touched.add(fieldSlot(DetailsField.Authors));
    this.focusOn(DetailsFocus.AddAuthor);
  }

  moveAuthorUp(index: number): void {
    this.model?.moveAuthorUp(index);
    this.forgetAuthors();
    this.focusOn(DetailsFocus.MovedAuthor, index - 1);
  }

  loadEnded(): void {
    this.loading = false;
  }

  setSaving(saving: boolean): void {
    this.saving = saving;
  }

  wrote(version: string): void {
    this.version = version;
    this.stale = true;
  }

  changedOnDisk(): void {
    this.outdated = true;
    this.stale = true;
    this.say(this.i18n.t('detailsChangedOnDisk'));
    this.focusOn(DetailsFocus.Reload);
  }

  refusedWith(problems: DetailsProblem[]): void {
    this.refused = problems;
    this.say(this.i18n.t('detailsInvalid'));
    this.focusOn(DetailsFocus.Problem);
  }

  // WHY: once Save is pressed every problem the form knows is shown, not only those typed into.
  blocked(): boolean {
    this.attempted = true;

    if ((this.model?.problems().length ?? 0) === 0) {
      return false;
    }

    this.say(this.i18n.t('detailsFix'));
    this.focusOn(DetailsFocus.Problem);

    return true;
  }

  ask(asking: boolean): void {
    this.asking = asking;
    this.focusOn(asking ? DetailsFocus.Keep : DetailsFocus.Back);
  }

  private typed(where: string, slot: string): void {
    this.touched.add(where);
    this.refused = this.refused.filter((problem) => whereOf(problem) !== where);
    this.notes = this.notes.filter((note) => noteSlot(note) !== slot);
  }

  // WHY: the authors moved, so what was said of one by place is not left under another person.
  private forgetAuthors(): void {
    [...this.touched].filter((where) => where.startsWith('author:'))
      .forEach((where) => this.touched.delete(where));

    this.refused = this.refused.filter((problem) => problem.author === null);
    this.notes = this.notes.filter((note) => note.author === null);
  }
}

export default DetailsFormState;
