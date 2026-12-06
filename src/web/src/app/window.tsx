import { useEffect } from 'preact/hooks';
import { Page, useApp } from '@contexts/app';
import { useServices } from '@contexts/services';
import { WindowMode } from '@platform/desktop-bridge';

const TITLE = 'Reviewer';

const DesktopWindow = () => {
  const { state, page } = useApp();
  const { desktop } = useServices();
  const reviewing = page === Page.Review;
  const title = reviewing ? `${state.name ?? ''} — ${TITLE}` : TITLE;

  useEffect(() => {
    document.title = title;
  }, [title]);

  useEffect(() => {
    desktop.setWindowMode(reviewing ? WindowMode.Review : WindowMode.Home);
  }, [desktop, reviewing]);

  useEffect(() => {
    document.documentElement.dataset.theme = state.theme;
  }, [state.theme]);

  return null;
};

export default DesktopWindow;
