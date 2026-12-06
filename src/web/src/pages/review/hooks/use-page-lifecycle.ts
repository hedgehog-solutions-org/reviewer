import { useEffect } from 'preact/hooks';
import { useEditing } from '@contexts/editing';

const usePageLifecycle = (): void => {
  const { saveOnLeaving, pageHidden } = useEditing();

  useEffect(() => {
    const hidden = () => {
      if (document.hidden) {
        pageHidden();
      }
    };

    window.addEventListener('pagehide', saveOnLeaving);
    document.addEventListener('visibilitychange', hidden);

    return () => {
      window.removeEventListener('pagehide', saveOnLeaving);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [saveOnLeaving, pageHidden]);
};

export default usePageLifecycle;
