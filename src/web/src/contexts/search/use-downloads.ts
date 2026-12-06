import { useRef, useState } from 'preact/hooks';
import type { Rejection } from '@models/messages';
import type { Repository } from '@typings/repository';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import type { HitRow } from '@models/search/record-search-model';
import refusalSentence from '@models/refusal-sentence';
import { useApp, useDesktop } from '../app';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import type { SearchModels } from './use-search-models';

export interface Downloads {
  readonly busy: boolean;
  readonly desktopNeeded: boolean;
  readonly openFailure: string | null;
  download(book: string): void;
  downloadHit(row: HitRow): void;
  openHeld(book: string, record?: string): void;
}

const useDownloads = (
  { books, records }: SearchModels,
  chosen: Repository | null,
  aliveRef: AliveRef,
): Downloads => {
  const { search, desktop } = useServices();
  const { isDesktop } = useDesktop();
  const { openDownloaded } = useApp();
  const i18n = useTranslator();

  const fetchBook = useRequest(
    (repository: string, book: string, folder: string, record?: string) => (
      search.download(repository, book, folder, record)
    ),
  );

  const openBook = useRequest((repository: string, book: string, record?: string) => (
    search.open(repository, book, record)
  ));

  const [waiting, setWaiting] = useState(false);
  const [desktopNeeded, setDesktopNeeded] = useState(false);
  const [openFailure, setOpenFailure] = useState<string | null>(null);
  // WHY: two clicks may come before a render shows the first one's busy state.
  const waitingRef = useRef(false);
  const busyNow = () => waitingRef.current || books.downloading || records.downloading;

  const wait = async <T>(work: () => Promise<T>): Promise<T> => {
    waitingRef.current = true;
    setWaiting(true);

    try {
      return await work();
    } finally {
      waitingRef.current = false;

      if (aliveRef.current) {
        setWaiting(false);
      }
    }
  };

  const pickFolder = async (): Promise<string | null> => {
    if (!isDesktop) {
      setDesktopNeeded(true);

      return null;
    }

    setDesktopNeeded(false);
    const folder = await wait(() => desktop.pickFolder());

    return folder && aliveRef.current ? folder : null;
  };

  const fetchInto = async (repository: string, key: string, book: string, record?: string) => {
    const folder = await pickFolder();
    const model = record === undefined ? books : records;

    if (!folder || !model.beginDownload(key)) {
      return;
    }

    const failed = (answer: Rejection | null) => (record === undefined
      ? books.downloadFailed(key, answer)
      : records.downloadFailed(key, answer && books.refusalOf(answer)));

    const answer = await fetchBook.run(repository, book, folder, record).catch((error: unknown) => {
      failed(null);
      throw error;
    });

    if (!aliveRef.current) {
      return;
    }

    if (answer?.ok) {
      model.downloadDone();
      openDownloaded(answer.data);
    } else {
      failed(answer);
    }
  };

  const openThere = async (repository: string, book: string, record?: string) => {
    setOpenFailure(null);
    const answer = await wait(() => openBook.run(repository, book, record));

    if (!aliveRef.current) {
      return;
    }

    if (answer?.ok) {
      openDownloaded(answer.data);
    } else {
      setOpenFailure(answer ? refusalSentence(answer, i18n) : i18n.t('notResponding'));
    }
  };

  const whenFree = (work: (repository: string) => Promise<void>) => {
    if (busyNow() || !chosen) {
      return;
    }

    work(chosen.address).catch(reportBug);
  };

  return {
    busy: waiting || books.downloading || records.downloading,
    desktopNeeded,
    openFailure,
    download: (book) => whenFree((repository) => fetchInto(repository, book, book)),
    downloadHit: (row) => whenFree((repository) => (
      fetchInto(repository, row.key, row.hit.book.id, row.hit.record.id)
    )),
    openHeld: (book, record) => whenFree((repository) => openThere(repository, book, record)),
  };
};

export default useDownloads;
