import { useRef, useState } from 'preact/hooks';
import type { Rejection } from '@models/messages';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import type { HitRow } from '@models/search/record-search-model';
import refusalSentence from '@models/refusal-sentence';
import type RepositoryPlace from '@models/search/repository-place';
import { useApp, useDesktop } from '../app';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

export interface Downloads {
  readonly busy: boolean;
  readonly desktopNeeded: boolean;
  readonly openFailure: string | null;
  download(place: RepositoryPlace, book: string): void;
  downloadHit(place: RepositoryPlace, row: HitRow): void;
  openHeld(place: RepositoryPlace, book: string, record?: string): void;
  openLocal(folder: string, name: string, record?: string): void;
}

const useDownloads = (
  places: readonly RepositoryPlace[],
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

  const openOwn = useRequest((folder: string, name: string, record?: string) => (
    search.openLocal(folder, name, record)
  ));

  const [waiting, setWaiting] = useState(false);
  const [desktopNeeded, setDesktopNeeded] = useState(false);
  const [openFailure, setOpenFailure] = useState<string | null>(null);
  // WHY: two clicks may come before a render shows the first one's busy state.
  const waitingRef = useRef(false);
  const downloading = places.some((place) => place.downloading);
  const busyNow = () => waitingRef.current || places.some((place) => place.downloading);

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

  const fetchInto = async (place: RepositoryPlace, key: string, book: string, record?: string) => {
    const folder = await pickFolder();
    const { books, records } = place;
    const model = record === undefined ? books : records;

    if (!folder || !model.beginDownload(key)) {
      return;
    }

    const failed = (answer: Rejection | null) => (record === undefined
      ? books.downloadFailed(key, answer)
      : records.downloadFailed(key, answer && books.refusalOf(answer)));

    const fetching = fetchBook.run(place.address, book, folder, record);

    const answer = await fetching.catch((error: unknown) => {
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

  const opening = async (ask: () => ReturnType<typeof openBook.run>) => {
    setOpenFailure(null);
    const answer = await wait(ask);

    if (!aliveRef.current) {
      return;
    }

    if (answer?.ok) {
      openDownloaded(answer.data);
    } else {
      setOpenFailure(answer ? refusalSentence(answer, i18n) : i18n.t('notResponding'));
    }
  };

  const whenFree = (work: () => Promise<void>) => {
    if (!busyNow()) {
      work().catch(reportBug);
    }
  };

  return {
    busy: waiting || downloading,
    desktopNeeded,
    openFailure,
    download: (place, book) => whenFree(() => fetchInto(place, book, book)),
    downloadHit: (place, row) => whenFree(() => (
      fetchInto(place, row.key, row.hit.book.id, row.hit.record.id)
    )),
    openHeld: (place, book, record) => whenFree(() => (
      opening(() => openBook.run(place.address, book, record))
    )),
    openLocal: (folder, name, record) => whenFree(() => (
      opening(() => openOwn.run(folder, name, record))
    )),
  };
};

export default useDownloads;
