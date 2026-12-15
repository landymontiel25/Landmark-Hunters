import { useEffect, useState } from 'react';
import { NOTIFICATION_SECTIONS, NOTIFICATION_TYPES, alertOn } from '../lib/alerts';
import { getAlertPrefs, setAlertPref } from '../lib/alertPrefs';
import { SettingsGroup, SwitchRow } from './settings/SettingsList';

// Settings → Notifications: one switch per notification type
// (NOTIFICATION_TYPES), grouped by what it's about (NOTIFICATION_SECTIONS).
// Off stops that type's push (the server checks it in sendPushToUser); it
// still shows in Notifications in the app. Pushes also need Push
// Notifications on.
const SWITCHES_FOOTER = "Off stops the push. You'll still find it in Notifications, except Helpful marks and your streak partner, which turn off completely.";

export default function AlertSettings({ uid, toast = null }) {
  const [prefs, setPrefs] = useState(null);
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
      toast?.show?.("Couldn't save that. Try again.");
    }
  };
  return NOTIFICATION_SECTIONS.map((s, i) => (
    <SettingsGroup key={s.label} label={s.label} footer={i === NOTIFICATION_SECTIONS.length - 1 ? <p>{SWITCHES_FOOTER}</p> : null}>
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
