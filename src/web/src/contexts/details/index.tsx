import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Details } from '@typings/details-context';
import DetailsContext from './details-context';
import useDetailsValue from './use-details-value';

export { DetailsFocus, DetailsOutcome, DetailsPurpose } from './details-context';
export {
  AUTHORS_SLOT, SCAN_SOURCE_SLOT, authorSlot, fieldSlot, partSlot, scanSlot,
} from './details-slots';

export const DetailsProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useDetailsValue();

  return <DetailsContext.Provider value={value}>{children}</DetailsContext.Provider>;
};

export const useDetails = (): Details => {
  const value = useContext(DetailsContext);

  if (!value) {
    throw new Error('useDetails needs a DetailsProvider above it');
  }

  return value;
};
