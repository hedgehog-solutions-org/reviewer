import type { DetailsField } from '@models/details/details-model';
import { getElement } from './elements';
import { dialog } from './mount-details';

// WHY: the form's fields are found by the key they carry (data-field), never by their labels.
export const fieldOf = (name: DetailsField | string, root: ParentNode = dialog()) => (
  getElement(`.details__field[data-field="${name}"]`, root)
);

export const inputOf = (name: DetailsField | string, root: ParentNode = dialog()) => (
  getElement<HTMLInputElement>('.details__input', fieldOf(name, root))
);
