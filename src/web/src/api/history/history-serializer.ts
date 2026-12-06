import bookPath from '../book-path';

export const serializeRecordHistoryToApi = (id: string, record: string): string => bookPath(id, `records/${encodeURIComponent(record)}/history`);

export const serializePartHistoryToApi = (id: string, part: string): string => bookPath(id, `parts/${encodeURIComponent(part)}/history`);

export const serializeDescriptionHistoryToApi = (id: string): string => bookPath(id, 'description/history');

export const serializeLogToApi = (id: string, before: string | null): string => {
  const query = before === null ? '' : `?before=${encodeURIComponent(before)}`;

  return bookPath(id, `log${query}`);
};
