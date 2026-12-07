import { useState } from 'react';
import { useGeo } from '../lib/GeoContext';
import { BackHome, Hometown } from './HometownTransition';
import { CITIES, OTHER_CITIES } from './officialOnboardingSteps';

// Test tab "Hometown Transition" (owner, 2026-12-02): the Hometown
// Transition on its own, moved out of Official Onboarding. BackHome (the one
// back-home notification) -> Hometown (the transition screen itself), in
// that order, reusing the same pieces unchanged (HometownTransition.jsx).
// Official Onboarding already asks where home is, so this starts at the
// notification (owner, 2026-12-07); the city picker in the controls only
// previews another hometown. A simulation only: nothing here is saved, no
// account, no Firestore write; a Restart starts it over.

const STEP_IDS = ['notify', 'hometown'];
const ALL_CITIES = [...CITIES, ...OTHER_CITIES];

const empty = (home = 'miami') => ({
  home,
  homeSaved: null,
  homePicks: [],
  cats: null,
  chips: null,
});

export default function HometownTransitionLab() {
  const { coords } = useGeo();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [data, setData] = useState(empty);
  const [log, setLog] = useState([]);
  const set = (patch) => setData((d) => ({ ...d, ...patch }));
  const note = (text) => setLog((l) => [...l, `${new Date().toLocaleTimeString()}: ${text}`]);
  const restart = (home = data.home) => {
    setData(empty(home));
    setLog([]);
    setDone(false);
    setStep(0);
  };
  const advance = (why) => {
    note(why);
    if (step + 1 >= STEP_IDS.length) setDone(true);
    else setStep(step + 1);
  };

  const id = done ? 'done' : STEP_IDS[step];

  return (
    <div>
      <div className="card section lab-controls">
        <div className="lab-controls-head">
          <strong>{'\u{1F9EA}'} Hometown Transition test</strong>
          <span className="tag">A simulation: nothing here is saved</span>
        </div>
        <div className="lab-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => restart()}>
            {'\u{21BA}'} Restart
          </button>
          <label className="oo-home-city">
            Hometown
            <select className="oo-select" aria-label="Preview hometown" value={data.home} onChange={(e) => restart(e.target.value)}>
              {ALL_CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {id === 'notify' && <BackHome data={data} note={note} onOpen={() => advance('Opened the back-home notification')} />}
      {id === 'hometown' && (
        <Hometown data={data} set={set} coords={coords} note={note} onDone={() => advance('Finished the Hometown Transition preview')} labTitle="Hometown Transition" />
      )}
      {id === 'done' && (
        <div className="tut nav-clear">
          <h2 className="oo-section-title">Preview finished</h2>
          <p className="tut-small">Nothing in this preview was saved.</p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => restart()}>
            {'\u{21BA}'} Restart
          </button>
        </div>
      )}
    </div>
  );
}
