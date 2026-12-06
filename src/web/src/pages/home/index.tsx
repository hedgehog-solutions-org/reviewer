import { useRef } from 'preact/hooks';
import Recent from './components/recent';
import Welcome from './components/welcome';
import useFolderDrop from './hooks/use-folder-drop';

const HomePage = () => {
  const screen = useRef<HTMLDivElement>(null);
  const dropping = useFolderDrop(screen);

  return (
    <div ref={screen} className={dropping ? 'home home--dropping' : 'home'}>
      <Recent />
      <Welcome />
    </div>
  );
};

export default HomePage;
