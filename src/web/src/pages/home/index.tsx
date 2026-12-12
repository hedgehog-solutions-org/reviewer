import { useRef } from 'preact/hooks';
import { useUpdate } from '@contexts/update';
import Recent from './components/recent';
import UpdateDialog from './components/update-dialog';
import Welcome from './components/welcome';
import useFolderDrop from './hooks/use-folder-drop';

const HomePage = () => {
  const screen = useRef<HTMLDivElement>(null);
  const dropping = useFolderDrop(screen);
  const { shown } = useUpdate();

  return (
    <div ref={screen} className={dropping ? 'home home--dropping' : 'home'}>
      <Recent />
      <Welcome />
      {shown && <UpdateDialog />}
    </div>
  );
};

export default HomePage;
