import {
  useCallback, useMemo, useRef, useState,
} from 'preact/hooks';
import useAsk from '@hooks/use-ask';
import type { DetailsChange } from '@typings/details';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import type DetailsModel from '@models/details/details-model';
import type {
  AuthorKey, DetailsField, PartDetail, ScanSourceKey,
} from '@models/details/details-types';
import Messages from '@models/messages';
import type { Details, DetailsForm } from '@typings/details-context';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import { SyncAction, useSync } from '../sync';
import { DetailsOutcome, DetailsPurpose } from './details-context';
import DetailsFormState from './details-form-state';
import detailsSnapshot from './details-snapshot';

const CHANGED_ON_DISK = 'changed on disk';

const useDetailsValue = (): Details => {
  const { books } = useServices();
  const { reread, guarded } = useSync();
  const i18n = useTranslator();
  const { run: readDetails } = useRequest((id: string) => books.getDetails(id));

  const { run: sendDetails } = useRequest((id: string, change: DetailsChange) => (
    books.updateDetails(id, change)
  ));

  const { ask, answer } = useAsk<DetailsOutcome>(DetailsOutcome.Cancelled);
  const aliveRef = useAliveRef();
  // WHY: cleared when the question ends, so an answer for a form already closed is dropped.
  const sessionRef = useRef<DetailsFormState | null>(null);
  const [form, setForm] = useState<DetailsForm | null>(null);

  const show = useCallback((session: DetailsFormState) => {
    if (sessionRef.current === session) {
      setForm(detailsSnapshot(session));
    }
  }, []);

  const finish = useCallback((outcome: DetailsOutcome) => {
    sessionRef.current = null;
    setForm(null);
    answer(outcome);
  }, [answer]);

  const load = useCallback(async (session: DetailsFormState, edited: DetailsModel | null) => {
    const asked = session.beginLoad(edited !== null);
    show(session);
    const current = () => sessionRef.current === session && session.loads === asked;

    try {
      const got = await readDetails(session.bookId);

      if (!current()) {
        return;
      }

      if (!got) {
        session.say(i18n.t('notResponding'));
      } else if (!got.ok) {
        const reason = new Messages(i18n).refusal(got.refusal, got.status);
        session.say(i18n.t('detailsCannotRead', { reason }));
      } else {
        session.loaded(got.data, edited);
      }
    } finally {
      if (current()) {
        session.loadEnded();
        show(session);
      }
    }
  }, [readDetails, i18n, show]);

  const open = useCallback(async (bookId: string, purpose: DetailsPurpose) => {
    if (sessionRef.current) {
      return DetailsOutcome.Cancelled;
    }

    const session = new DetailsFormState(bookId, purpose, i18n);
    sessionRef.current = session;
    const closed = ask();
    load(session, null).catch(reportBug);
    const outcome = await closed;

    if (sessionRef.current === session) {
      sessionRef.current = null;
    }

    if (!aliveRef.current) {
      return DetailsOutcome.Cancelled;
    }

    if (session.stale && !await reread(bookId)) {
      return DetailsOutcome.Cancelled;
    }

    return outcome;
  }, [i18n, ask, load, aliveRef, reread]);

  const send = useCallback(async (session: DetailsFormState, model: DetailsModel) => {
    session.setSaving(true);
    show(session);

    const got = await sendDetails(session.bookId, model.change(session.version)).finally(() => {
      session.setSaving(false);
      show(session);
    });

    if (sessionRef.current !== session) {
      return;
    }

    if (!got) {
      session.say(i18n.t('notResponding'));
    } else if (got.ok) {
      session.wrote(got.data.version);
      finish(DetailsOutcome.Saved);

      return;
    } else if (got.conflict && got.refusal?.error?.endsWith(CHANGED_ON_DISK)) {
      session.changedOnDisk();
    } else if (got.refusal?.problems?.length) {
      session.refusedWith(model.placeProblems(got.refusal.problems));
    } else {
      const reason = new Messages(i18n).refusal(got.refusal, got.status);
      session.say(i18n.t('notSaved', { reason }));
    }

    show(session);
  }, [show, sendDetails, i18n, finish]);

  const act = useCallback((change: (session: DetailsFormState) => void) => {
    const session = sessionRef.current;

    if (!session || session.saving) {
      return;
    }

    change(session);
    show(session);
  }, [show]);

  const save = useCallback(() => act((session) => {
    const { model } = session;

    if (!model || session.outdated || session.blocked()) {
      return;
    }

    if (model.changed) {
      send(session, model).catch(reportBug);
    } else if (session.publishing) {
      finish(DetailsOutcome.Unchanged);
    }
  }), [act, send, finish]);

  const cancel = useCallback(() => act((session) => {
    if (session.asking) {
      session.ask(false);
    } else if (session.model?.changed) {
      session.ask(true);
    } else {
      finish(DetailsOutcome.Cancelled);
    }
  }), [act, finish]);

  const edit = useCallback(() => {
    guarded(SyncAction.Details, async (bookId) => {
      await open(bookId, DetailsPurpose.Edit);
    }).catch(reportBug);
  }, [guarded, open]);

  return useMemo(() => ({
    form,
    open,
    edit,
    setField: (field: DetailsField, value: string) => act((s) => s.setField(field, value)),
    chooseLicense: (value: string) => act((s) => s.chooseLicense(value)),
    setScanSource: (key: ScanSourceKey, value: string) => act((s) => s.setScanSource(key, value)),
    setAuthor: (index: number, key: AuthorKey, value: string) => act((s) => (
      s.setAuthor(index, key, value)
    )),
    setPart: (id: string, key: PartDetail, value: string) => act((s) => s.setPart(id, key, value)),
    addAuthor: () => act((s) => s.addAuthor()),
    removeAuthor: (index: number) => act((s) => s.removeAuthor(index)),
    moveAuthorUp: (index: number) => act((s) => s.moveAuthorUp(index)),
    save,
    reload: () => act((s) => {
      load(s, s.model?.changed ? s.model : null).catch(reportBug);
    }),
    cancel,
    keepEditing: () => act((s) => s.ask(false)),
    discard: () => {
      if (sessionRef.current) {
        finish(DetailsOutcome.Cancelled);
      }
    },
  }), [form, open, edit, act, save, load, cancel, finish]);
};

export default useDetailsValue;
