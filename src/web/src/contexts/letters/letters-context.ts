import { createContext } from 'preact';
import type { Letters } from '@typings/letters-context';

const LettersContext = createContext<Letters | null>(null);

export default LettersContext;
