// Something to listen to while you work. It starts only from a tap here.
import { Volume2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Segmented } from '../components/ui';
import { onScape, play, scape, setVolume, volume, type Scape } from './sound';

export function SoundPicker() {
  const [kind, setKind] = useState<Scape>(scape());
  const [vol, setVol] = useState(volume());
  useEffect(() => onScape(setKind), []);
  return (
    <div className="sound">
      <Segmented<Scape> small label="Sound" value={kind} onChange={play}
        options={[{ value: 'off', label: 'Silent' }, { value: 'rain', label: 'Rain' }, { value: 'waves', label: 'Waves' }, { value: 'brown', label: 'Brown' }]} />
      <label className="sound__vol" data-off={kind === 'off' || undefined}>
        <Volume2 size={14} />
        <input type="range" min={0} max={1} step={0.05} value={vol} disabled={kind === 'off'} aria-label="Volume"
          style={{ ['--fill' as string]: `${vol * 100}%` }} onChange={(e) => (setVol(Number(e.target.value)), setVolume(Number(e.target.value)))} />
      </label>
    </div>
  );
}
