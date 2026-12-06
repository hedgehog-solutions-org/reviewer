import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import { EditingProvider, useEditing } from '@contexts/editing';
import type { Editing } from '@typings/editing-context';
import type { ValueHandle } from '@typings/value-handle';

interface Props {
  readonly handles: readonly ValueHandle[];
  onEditing(editing: Editing): void;
}

const Registered = ({ handles, onEditing }: Props) => {
  const editing = useEditing();
  // WHY: flow tests drive the context directly, as the value fields and the page's hooks do.
  useLayoutEffect(() => onEditing(editing), [onEditing, editing]);
  const { register } = editing;

  useEffect(() => {
    const leave = handles.map((handle) => register(handle));

    return () => leave.forEach((off) => off());
  }, [handles, register]);

  return <p>{`question: ${editing.leaveQuestion ?? '-'}`}</p>;
};

const EditingProbe = (props: Props) => {
  const [shown, setShown] = useState(true);

  return (
    <div>
      {shown && <EditingProvider><Registered {...props} /></EditingProvider>}
      <button type="button" onClick={() => setShown(false)}>end editing</button>
    </div>
  );
};

export default EditingProbe;
