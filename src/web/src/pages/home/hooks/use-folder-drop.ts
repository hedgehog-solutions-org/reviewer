import { type RefObject } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { useApp } from '@contexts/app';
import DragDepth from '../models/drag-depth';

const useFolderDrop = (target: RefObject<HTMLElement | null>): boolean => {
  const { drops } = useApp();
  const [depth, setDepth] = useState(DragDepth.end());

  useEffect(() => {
    setDepth(DragDepth.end());
  }, [drops]);

  useEffect(() => {
    const element = target.current;

    if (!element) {
      return undefined;
    }

    const enter = () => setDepth(DragDepth.enter);
    const leave = () => setDepth(DragDepth.leave);
    const end = () => setDepth(DragDepth.end());
    element.addEventListener('dragenter', enter);
    element.addEventListener('dragleave', leave);
    element.addEventListener('drop', end);

    return () => {
      element.removeEventListener('dragenter', enter);
      element.removeEventListener('dragleave', leave);
      element.removeEventListener('drop', end);
    };
  }, [target]);

  return DragDepth.isOver(depth);
};

export default useFolderDrop;
