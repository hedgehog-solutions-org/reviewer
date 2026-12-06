import type { Book, Field } from '@typings/book';

const FIELDS: readonly Field[] = [
  { key: 'name', label: { en: 'Name', uk: 'Ім’я' } },
  { key: 'father', label: { en: 'Father' } },
];

export const registers = (name = '__Ivan__ Petrenko'): Book => ({
  title: 'Births 1946',
  parts: [
    {
      id: 'p1',
      title: 'Births',
      place: 'Lviv',
      yearFrom: 1946,
      yearTo: 1946,
      fields: FIELDS,
      records: [
        {
          id: 'r1', no: '1', date: '2 Jan', type: 'birth', scans: ['r1.jpg'], fields: { name, father: 'Petro' },
        },
        {
          id: 'r2', no: '2', type: 'other', scans: ['r2.jpg'], fields: { name: 'Olena ~~Koval~~' },
        },
      ],
    },
    {
      id: 'p2',
      status: 'done',
      fields: FIELDS,
      records: [{
        id: 'r3', no: '3', type: 'death', scans: ['r3.jpg'], fields: { name: 'Taras [unreadable]' },
      }],
    },
    {
      id: 'p3', title: 'Blank pages', fields: [], records: [],
    },
  ],
});

export const noParts = (): Book => ({ title: 'Nothing yet', parts: [] });
