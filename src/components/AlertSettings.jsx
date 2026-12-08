import { useEffect, useState } from 'react';
import { ALERT_GROUPS, alertOn } from '../lib/alerts';
import { getAlertPrefs, setAlertPref } from '../lib/alertPrefs';
import { SettingsGroup, SwitchRow } from './settings/SettingsList';

// Settings → Notifications (Phase 5 discovery alerts): one switch per group,
// split into what other people do (Social) and what you do (Game). Pushes
// also need Push Notifications on; in-app alerts show in Notifications
// either way.
const ALERT_SECTIONS = [
  { label: 'Social', groups: ['newFollower', 'followTip', 'tipWent', 'tipHelpful'] },
  { label: 'Game', groups: ['nearbyFind', 'levelUp'] },
];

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
  return ALERT_SECTIONS.map((s) => (
    <SettingsGroup key={s.label} label={s.label}>
      {s.groups.map((g) => (
        <SwitchRow
          key={g}
          title={ALERT_GROUPS[g].label}
          detail={ALERT_GROUPS[g].help}
          checked={alertOn(prefs, g)}
          onChange={() => toggle(g)}
        />
      ))}
    </SettingsGroup>
  ));
}
