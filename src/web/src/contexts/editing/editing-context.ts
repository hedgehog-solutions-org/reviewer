import { createContext } from 'preact';
import type { Editing } from '@typings/editing-context';

const EditingContext = createContext<Editing | null>(null);

export default EditingContext;
