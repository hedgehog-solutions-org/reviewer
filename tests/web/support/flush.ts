import { act } from '@testing-library/preact';

// WHY: lets every answer already given, and the renders it causes, land before asserting.
const flush = (): Promise<void> => act(() => new Promise<void>((resolve) => {
  setTimeout(resolve, 0);
}));

export default flush;
