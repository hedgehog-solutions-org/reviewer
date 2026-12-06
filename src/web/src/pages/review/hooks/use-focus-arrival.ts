import { useEffect } from 'preact/hooks';
import { useEditing } from '@contexts/editing';

const useFocusArrival = (): void => {
  const { focusArrived } = useEditing();

  useEffect(() => {
    const arrived = (event: FocusEvent) => {
      if (event.target instanceof Element) {
        focusArrived(event.target);
      }
    };

    document.addEventListener('focusin', arrived);

    return () => document.removeEventListener('focusin', arrived);
  }, [focusArrived]);
};

export default useFocusArrival;
