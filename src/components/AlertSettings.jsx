import { useEffect, useRef, useState } from 'react';
import { NOTIFICATION_SECTIONS, NOTIFICATION_TYPES, alertOn } from '../lib/alerts';
import { getAlertPrefs, setAlertPref } from '../lib/alertPrefs';
import { SettingsGroup, SwitchRow } from './settings/SettingsList';

// Settings → Notifications: one switch per notification type
// (NOTIFICATION_TYPES), grouped by what it's about (NOTIFICATION_SECTIONS).
// Off means no push and no row in Notifications (the server checks it).
// Pushes also need Push Notifications on.
const SWITCHES_FOOTER = "Turn a type off and you won't get it as a push or in Notifications.";
// Said under the first group when Push Notifications is off: a switch here
// can't send a push on its own, and turning one on never asks iOS.
export const PUSH_OFF_NOTE = 'Push Notifications is off, so these show in the app only.';

export default function AlertSettings({ uid, toast = null, pushOn = true }) {
  const [prefs, setPrefs] = useState(null);
  // The latest prefs and toggle, for the failure toast's Try again.
  const latestRef = useRef(null);
  useEffect(() => {
    let cancelled = false;
    getAlertPrefs(uid)
      .then((p) => !cancelled && setPrefs(p))
      .catch(() => !cancelled && setPrefs({}));
    return () => {
      cancelled = true;
    };
  }, [uid]);
  if (!prefs) return null;
  // The switch shows what you chose at once; if the save fails it goes
  // back to what it was before this tap.
  const toggle = async (group) => {
    const before = alertOn(prefs, group);
    const next = !before;
    setPrefs((p) => ({ ...p, [group]: next }));
    try {
      await setAlertPref(uid, group, next);
    } catch {
      setPrefs((p) => (p[group] === next ? { ...p, [group]: before } : p));
      toast?.show?.("Couldn't save that.", {
        actionLabel: 'Try again',
        // Only if the switch is still back where it was: it re-sends the same change.
        onAction: () => latestRef.current && alertOn(latestRef.current.prefs, group) === before && latestRef.current.toggle(group),
      });
    }
  };
  latestRef.current = { prefs, toggle };
  return NOTIFICATION_SECTIONS.map((s, i) => (
    <SettingsGroup
      key={s.label}
      label={s.label}
      footer={
        i === 0 && !pushOn ? <p>{PUSH_OFF_NOTE}</p> : i === NOTIFICATION_SECTIONS.length - 1 ? <p>{SWITCHES_FOOTER}</p> : null
      }
    >
      {s.types.map((g) => (
        <SwitchRow
          key={g}
          title={NOTIFICATION_TYPES[g].label}
          detail={NOTIFICATION_TYPES[g].help}
          checked={alertOn(prefs, g)}
          onChange={() => toggle(g)}
        />
      ))}
    </SettingsGroup>
  ));
}
