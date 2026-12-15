import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { goBack } from '../lib/goBack';
import { useAuth } from '../lib/AuthContext';
import { CONTACT_EMAIL, supportMailto } from '../lib/support';
import { version as APP_VERSION } from '../../package.json';
import { SettingsSection, SettingsGroup, LinkRow } from '../components/settings/SettingsList';
import { HELP_FAQ } from './helpFaq';
import './Settings.css';
import './Help.css';

const platformName = () => {
  try {
    return Capacitor.getPlatform?.() || 'web';
  } catch {
    return 'web';
  }
};

// One common question: the question is a button that opens its answer
// below it (aria-expanded, aria-controls). Several can be open at once.
function FaqRow({ item, open, onToggle }) {
  const panelId = `help-a-${item.id}`;
  return (
    <div className="help-faq">
      <button
        type="button"
        className="st-row st-row-tap help-q"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span className="st-row-text">
          <span className="st-row-title">{item.q}</span>
        </span>
        <span className="st-chevron help-chevron" aria-hidden="true">
          {'\u{203A}'}
        </span>
      </button>
      <div id={panelId} className="help-a" hidden={!open}>
        {item.a.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    </div>
  );
}

// Help (Settings > Help and about > Help): common questions with real
// answers (helpFaq.js), then ways to reach a person or Mapr. Contact support
// is a mailto to the support inbox with the app version, platform and the
// account's uid filled in; nothing else personal goes in it.
export default function Help() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(() => new Set());

  const toggle = (id) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const mailto = supportMailto({ version: APP_VERSION, platform: platformName(), uid: user?.uid });

  return (
    <div className="st help">
      <h1 className="screen-title">Help</h1>
      <button type="button" className="btn btn-ghost btn-block back-sticky" style={{ marginBottom: 24 }} onClick={() => goBack(navigate, location, '/settings')}>
        {'\u{2190}'} Back
      </button>

      <SettingsSection id="faq" title="Common questions">
        <SettingsGroup>
          {HELP_FAQ.map((item) => (
            <FaqRow key={item.id} item={item} open={open.has(item.id)} onToggle={() => toggle(item.id)} />
          ))}
        </SettingsGroup>
      </SettingsSection>

      <SettingsSection id="contact" title="Still need help?">
        <SettingsGroup
          footer={
            <p>
              Opens your email app with a message to {CONTACT_EMAIL}. It includes the app version, the platform you're
              on and, if you're signed in, your account ID, so we can find the problem faster. Never your email or anything
              else unless you type it.
            </p>
          }
        >
          <a className="st-row st-row-tap" href={mailto} data-testid="help-contact">
            <span className="st-row-text">
              <span className="st-row-title">Contact support</span>
              <span className="st-row-detail">Email the Landmark Hunters team.</span>
            </span>
            <span className="st-chevron" aria-hidden="true">
              {'\u{203A}'}
            </span>
          </a>
          <LinkRow to="/report-bug" title="Report a Bug" detail="Tell us what's broken." />
          <LinkRow to="/mapr" title="Ask Mapr" detail="Ask Mapr how anything in the app works." />
        </SettingsGroup>
      </SettingsSection>
    </div>
  );
}
