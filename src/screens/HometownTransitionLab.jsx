import { useState } from 'react';
import { useGeo } from '../lib/GeoContext';
import { HomeAsk, BackHome, Hometown } from './HometownTransition';

// Test tab "Hometown Transition" (owner, 2026-12-02): the Hometown
// Transition on its own, moved out of Official Onboarding. HomeAsk ("Where's
// home?") -> BackHome (the one back-home notification) -> Hometown (the
// transition screen itself), in that order, reusing the same pieces
// unchanged (HometownTransition.jsx). A simulation only: nothing here is
// saved, no account, no Firestore write; a Restart starts it over.

const STEP_IDS = ['home', 'notify', 'hometown'];

const empty = () => ({
  home: 'miami',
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
  const restart = () => {
    setData(empty());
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
          <button type="button" className="btn btn-ghost btn-sm" onClick={restart}>
            {'\u{21BA}'} Restart
          </button>
        </div>
      </div>

      {id === 'home' && <HomeAsk data={data} set={set} note={note} onNext={() => advance('Picked the hometown')} />}
      {id === 'notify' && <BackHome data={data} note={note} onOpen={() => advance('Opened the back-home notification')} />}
      {id === 'hometown' && (
        <Hometown data={data} set={set} coords={coords} note={note} onDone={() => advance('Finished the Hometown Transition preview')} labTitle="Hometown Transition" />
      )}
      {id === 'done' && (
        <div className="tut nav-clear">
          <h2 className="oo-section-title">Preview finished</h2>
          <p className="tut-small">Nothing in this preview was saved.</p>
          <button type="button" className="btn btn-primary btn-block" onClick={restart}>
            {'\u{21BA}'} Restart
          </button>
        </div>
      )}
    </div>
  );
}
