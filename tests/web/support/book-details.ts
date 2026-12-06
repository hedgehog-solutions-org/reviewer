import { expect } from 'vitest';

import type { BookDetails, DetailsHeader } from '@domain/details';
import type { DetailsProblem } from '@models/details/details-types';

export const details = (more: Partial<BookDetails> = {}): BookDetails => ({
  header: {
    place: 'Домоткань',
    archive: {
      name: 'ДАДнО', fonds: 'Р-6508', inventory: '14', file: '164',
    },
    title: 'Тестова книга',
    description: 'Книга для перевірок.',
    yearFrom: 1946,
    yearTo: 1947,
    language: ['uk', 'ru'],
    authors: [
      { name: 'Olena Example', email: 'olena@example.org' },
      {
        name: 'Bohdan', email: 'bohdan@example.org', url: 'https://example.org/b', role: 'editor',
      },
    ],
    license: 'CC-BY-4.0',
  },
  parts: [
    {
      id: 'births', title: 'Народження', fields: [{ key: 'name', label: { uk: 'Ім’я' } }],
    },
    {
      id: 'deaths', title: 'Смерті', place: 'Шульгівка', yearFrom: 1946, yearTo: 1946, fields: [],
    },
  ],
  readOnly: {
    spec: '1.0', id: 'b1', createdAt: '2026-11-20', updatedAt: '2026-11-21',
  },
  version: 'v1',
  credited: [],
  ...more,
});

export const only = (problems: readonly DetailsProblem[]): DetailsProblem => {
  expect(problems.length, JSON.stringify(problems)).toBe(1);
  const [problem] = problems;

  if (!problem) {
    throw new Error('no problem');
  }

  return problem;
};

export const onDisk = (
  header: Partial<DetailsHeader>,
  more: Partial<BookDetails> = {},
): BookDetails => {
  const base = details();

  return {
    ...base, header: { ...base.header, ...header }, version: 'v2', ...more,
  };
};
