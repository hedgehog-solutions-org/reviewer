import { labelTip } from '@components/tooltip/tip';
import type { LocalEdge } from '../../../models/local-edges';

interface Props {
  readonly block: string;
  readonly edge: LocalEdge | null;
}

const EdgeMark = ({ block, edge }: Props) => (
  <span
    className={edge ? `${block}__edge ${block}__edge--${edge.kind}` : `${block}__edge`}
    role="img"
    hidden={edge === null}
    {...labelTip(edge?.title)}
  />
);

export default EdgeMark;
