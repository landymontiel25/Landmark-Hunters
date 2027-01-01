import { useEffect, useRef, useState } from 'react';
import AlertSettings from '../components/AlertSettings';
import { useLocation, useNavigate } from 'react-router-dom';
import { goBack } from '../lib/goBack';
import { createPortal } from 'react-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useTheme } from '../lib/useTheme';
import { useUnits, countryName } from '../lib/UnitsContext';
import {
  setProfileVisibility,
  getUserProfile,
  saveHomeLocation,
  saveTasteIntro,
  setHabitTrackingEnabled,
  setBackgroundLocationEnabled,
  setPushNotificationsEnabled,
  savePushToken,
} from '../lib/friends';
import { requestAlwaysPermission } from '../lib/backgroundLocation';
import { ALWAYS_LOCATION_ON } from '../lib/featureFlags';
import { requestPushPermission, getPushToken, hasPushPermission } from '../lib/pushNotifications';
import { authHeaders } from '../lib/apiAuth';
import { useAdminMode } from '../lib/AdminModeContext';
import { authErrorMessage } from '../lib/authErrors';
import PreferenceChips from '../components/PreferenceChips';
import SafetyList from '../components/SafetyList';
import LocationAutocomplete from '../components/LocationAutocomplete';
import ErrorNotice from '../components/ErrorNotice';
import { useToast, runOptimistic } from '../lib/ToastContext';
import { friendlyError } from '../lib/friendlyError';
import { usePersistentState, readPersisted } from '../lib/usePersistentState';
import { API_BASE } from '../lib/apiBase';
import { getAppVersion, initialAppVersion, formatAppVersion } from '../lib/appVersion';
import { SettingsSection, SettingsGroup, LinkRow, ButtonRow, ValueRow, SwitchRow, BlockRow } from '../components/settings/SettingsList';
import { EDIT_PROFILE_PATH } from '../lib/routes';
import { Capacitor } from '@capacitor/core';
import { useHapticsSetting } from '../lib/haptics';
import { setAiConsent, useAiConsent } from '../lib/aiConsent';
import { exportMyData } from '../lib/exportData';
import { cooldownRemaining } from '../lib/resendCooldown';
import { useResendCooldown } from '../lib/useResendCooldown';
import ProSettings from '../components/monetization/ProSettings';
import './Settings.css';

// The App Store's own subscriptions page (cancel Mapr Pro there).
const MANAGE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions';

const PROVIDER_NAMES = { password: 'Email and password', 'google.com': 'Google', 'apple.com': 'Apple' };

// How this account signs in, in words: "Google", "Email and password", or
// both. Never anything secret.
function signInMethod(user, isGuest) {
  if (isGuest || user?.isAnonymous) return 'Guest, no account yet';
  const names = (user?.providerData || []).map((p) => PROVIDER_NAMES[p.providerId]).filter(Boolean);
  return [...new Set(names)].join(' and ') || 'Email and password';
}

const isNull = (v) => v == null;

// A Settings text field whose unsaved edits survive leaving the screen.
// The server copy (`saved`, from myProfile) is what shows until you type;
// from then on your draft wins -- including over a profile read that lands
// late -- until it's saved (or discarded). `restored` is true when a draft
// from an earlier visit was brought back and still differs from the
// server copy, so the screen can say so.
function useDraft(key, saved, same = (a, b) => a === b) {
  const [draft, setDraft] = usePersistentState(key, null, { isEmpty: isNull });
  const [hadDraft, setHadDraft] = useState(() => (key ? readPersisted(key) != null : false));
  const value = draft ?? saved;
  const restored = hadDraft && draft != null && !same(draft, saved);
  const discard = () => {
    setDraft(null);
    setHadDraft(false);
  };
  // Only drops the draft if it's still exactly what was saved -- anything
  // typed while the save was in flight stays.
  const settle = (sent) => setDraft((cur) => (cur != null && same(cur, sent) ? null : cur));
  return { value, setDraft, restored, discard, settle };
}

function DraftRestoredNote({ onDiscard }) {
  return (
    <p className="draft-restored-note">
      Unsaved changes restored {'\u{00B7}'}{' '}
      <button type="button" onClick={onDiscard}>
        Discard
      </button>
    </p>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isGuest, firebaseEnabled, signOutUser, signOutEverywhere, resendVerification, resetPassword, refreshUser, changePassword, deleteAccount } =
    useAuth();
  const { myProfile, reload: reloadFriends } = useFriends();
  const { pref: themePref, theme, setPref: setThemePref } = useTheme();
  // The real build's version: the installed bundle in the app, the build-time
  // values on the web (src/lib/appVersion.js).
  const [appVersion, setAppVersion] = useState(initialAppVersion);
  useEffect(() => {
    let live = true;
    getAppVersion().then((v) => live && setAppVersion(v));
    return () => {
      live = false;
    };
  }, []);
  const { units, mode, setMode, autoCountry } = useUnits();
  // Only the iOS app can vibrate, so the switch shows only there.
  const [hapticsOn, setHapticsOn] = useHapticsSetting();
  // Mapr AI on or off (src/lib/aiConsent.js); not asked yet reads as off.
  const aiConsentAnswer = useAiConsent();
  const showHaptics = Capacitor.isNativePlatform();
  const { canUseAdminMode } = useAdminMode();
  const toast = useToast();
  const uid = user?.uid;
  // Privacy flips instantly; visOverride holds the new value until the
  // server confirms (then myProfile carries it) or it's rolled back.
  const [visOverride, setVisOverride] = useState(null);
  const visInFlightRef = useRef(false);
  const isPublic = visOverride ?? !!myProfile?.public;
  const [habitOverride, setHabitOverride] = useState(null);
  const habitInFlightRef = useRef(false);
  const habitTrackingEnabled = habitOverride ?? myProfile?.habitTrackingEnabled !== false;
  const [bgLocationOverride, setBgLocationOverride] = useState(null);
  const bgLocationInFlightRef = useRef(false);
  const [bgLocationErr, setBgLocationErr] = useState(null);
  // Opt-in (unlike habit tracking above), since turning this on means asking
  // iOS for "Always" location -- absence of the field means off.
  const backgroundLocationEnabled = bgLocationOverride ?? !!myProfile?.backgroundLocationEnabled;
  const [pushOverride, setPushOverride] = useState(null);
  const pushInFlightRef = useRef(false);
  const [pushErr, setPushErr] = useState(null);
  const [pushTestMsg, setPushTestMsg] = useState(null);
  // Opt-in, off by default -- turning this on asks for the OS notification
  // permission, same reasoning as background location above.
  const pushNotificationsEnabled = pushOverride ?? !!myProfile?.pushNotificationsEnabled;
  // On for the account but not allowed on this phone (a new phone, or
  // turned off in iOS Settings). The app never asks iOS on its own
  // (usePushNotificationsSync.js), so this offers the ask as a row: on a
  // tap, never on load, and a refusal just says where to turn it on.
  const [devicePushOff, setDevicePushOff] = useState(false);
  useEffect(() => {
    if (!pushNotificationsEnabled || !Capacitor.isNativePlatform()) {
      setDevicePushOff(false);
      return undefined;
    }
    let live = true;
    hasPushPermission()
      .then((ok) => live && setDevicePushOff(!ok))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pushNotificationsEnabled]);
  // Drafts are per account (uid in the key). myProfile loads asynchronously
  // (FriendsContext); until you type, each field simply shows the server copy
  // whenever it lands. The taste-intro key is shared with onboarding's
  // onboarding's notes step, so text typed there but never saved shows up here.
  const home = useDraft(uid ? `homeAddress.${uid}` : null, myProfile?.homeAddress || '');
  // Shown as "Saved: …" right away after picking an address, before the
  // server write (and profile reload) confirm it.
  const [homePending, setHomePending] = useState(null);
  const taste = useDraft(uid ? `tasteIntro.${uid}` : null, myProfile?.tasteIntro || '');
  const [tasteMsg, setTasteMsg] = useState(null);
  const homeAddress = home.value;
  const tasteIntro = taste.value;
  const [verifyMsg, setVerifyMsg] = useState(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState(null);
  const [resetBusy, setResetBusy] = useState(false);
  // Both email buttons wait a growing time between sends, per account or
  // address and per device (lib/resendCooldown.js; "Forgot password?" on
  // the sign-in form shares the reset one).
  const verifyCooldown = useResendCooldown('verify-email', user?.uid, 'email');
  const resetCooldown = useResendCooldown('password-reset', user?.email, 'email');
  const verifyWaitMsg = verifyCooldown.waiting ? verifyCooldown.message : '';
  const resetWaitMsg = resetCooldown.waiting ? resetCooldown.message : '';
  const [signingOut, setSigningOut] = useState(false);
  const passwordTimerRef = useRef(null);
  // Google/Apple-only accounts have no password to change (Firebase would
  // reject the re-auth with a confusing error), so the button is hidden.
  const hasPasswordLogin = (user?.providerData || []).some((p) => p.providerId === 'password');

  useEffect(() => () => clearTimeout(passwordTimerRef.current), []);

  // Export my data (api/account-export.js): one file of this account's own
  // data, downloaded on the web and shared from the iPhone app.
  const [exportBusy, setExportBusy] = useState(false);
  const [exportErr, setExportErr] = useState(null);
  const [exportDone, setExportDone] = useState(null);
  const runExport = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportErr(null);
    setExportDone(null);
    try {
      const { filename, via } = await exportMyData();
      if (via === 'download') setExportDone(`Downloaded ${filename}.`);
      else if (via === 'share') setExportDone('Your file is ready.');
    } catch (e) {
      setExportErr(e?.userMessage || "Couldn't export your data. Try again.");
    } finally {
      setExportBusy(false);
    }
  };

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteMsg, setDeleteMsg] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const canDelete = deleteText === 'DELETE' && (!hasPasswordLogin || deletePassword.length > 0) && !deleteBusy;

  const closeDelete = () => {
    if (deleteBusy) return;
    setDeleteOpen(false);
    setDeleteText('');
    setDeletePassword('');
    setDeleteMsg(null);
  };

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (!canDelete) return;
    setDeleteMsg(null);
    setDeleteBusy(true);
    try {
      await deleteAccount(hasPasswordLogin ? deletePassword : undefined);
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteMsg(err?.userMessage || authErrorMessage(err) || 'Could not delete your account.');
      setDeleteBusy(false);
    }
  };

  // "Sign out of all devices" (security audit attack 15): a confirm step,
  // then every sign-in ends, this one's too (AuthContext signOutEverywhere).
  const [everywhereOpen, setEverywhereOpen] = useState(false);
  const [everywhereBusy, setEverywhereBusy] = useState(false);
  const [everywhereMsg, setEverywhereMsg] = useState(null);
  const closeEverywhere = () => {
    if (everywhereBusy) return;
    setEverywhereOpen(false);
    setEverywhereMsg(null);
  };
  const handleSignOutEverywhere = async () => {
    if (everywhereBusy) return;
    setEverywhereBusy(true);
    setEverywhereMsg(null);
    try {
      await signOutEverywhere();
      setEverywhereOpen(false);
      navigate('/', { replace: true });
    } catch (err) {
      setEverywhereMsg(err?.userMessage || "Couldn't sign out of all devices. Try again.");
    } finally {
      setEverywhereBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOutUser();
    } catch (err) {
      console.error('Sign out failed:', err?.code, err?.message);
    } finally {
      setSigningOut(false);
    }
  };

  // Catches "verified in another tab, then came back to Settings" without
  // requiring a full sign-out/sign-in.
  useEffect(() => {
    if (user && !user.emailVerified) refreshUser().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Saves below are optimistic: "Saved." shows (and the field stays
  // editable) right away; the draft is only dropped once the write lands,
  // so a failure loses nothing -- it just says so, with Retry.
  const saveTaste = () => {
    const text = tasteIntro;
    runOptimistic({
      apply: () => setTasteMsg('Saved.'),
      commit: async () => {
        await saveTasteIntro(user.uid, text);
        await reloadFriends();
        taste.settle(text);
      },
      rollback: () => setTasteMsg(null),
      toast,
      errorMessage: friendlyError(null, "Couldn't save what you love. Your text is still here."),
      retry: saveTaste,
    });
  };

  const pickHome = (s) => {
    home.setDraft(s.primary);
    runOptimistic({
      apply: () => setHomePending(s.primary),
      commit: async () => {
        await saveHomeLocation(user.uid, { address: s.primary, lat: s.lat, lng: s.lng });
        await reloadFriends();
        home.settle(s.primary);
        setHomePending(null);
      },
      rollback: () => setHomePending(null),
      toast,
      errorMessage: friendlyError(null, "Couldn't save your home address. It's still typed in."),
      retry: () => pickHome(s),
    });
  };

  const toggleVisibility = () => {
    // One write at a time -- a second tap mid-flight would race the
    // read-back check below.
    if (visInFlightRef.current) return;
    visInFlightRef.current = true;
    const next = !isPublic;
    runOptimistic({
      apply: () => setVisOverride(next),
      commit: async () => {
        await setProfileVisibility(user.uid, next);
        // Read straight back from the server (not the cache) to confirm the
        // write actually stuck -- surfaces a rules/permission problem right
        // away instead of only discovering it on the next reload.
        const fresh = await getUserProfile(user.uid);
        if (!fresh || !!fresh.public !== next) throw new Error('Visibility did not persist');
        await reloadFriends();
      },
      rollback: () => setVisOverride(null),
      toast,
      errorMessage: friendlyError(null, `Couldn't make your profile ${next ? 'public' : 'private'}, so it's back to ${next ? 'private' : 'public'}.`),
      retry: toggleVisibility,
    }).finally(() => {
      visInFlightRef.current = false;
      // Server truth (myProfile) takes over again either way.
      setVisOverride(null);
    });
  };

  const toggleHabitTracking = () => {
    if (habitInFlightRef.current) return;
    habitInFlightRef.current = true;
    const next = !habitTrackingEnabled;
    runOptimistic({
      apply: () => setHabitOverride(next),
      commit: async () => {
        await setHabitTrackingEnabled(user.uid, next);
        await reloadFriends();
      },
      rollback: () => setHabitOverride(null),
      toast,
      errorMessage: friendlyError(null, `Couldn't turn ${next ? 'on' : 'off'} habit tracking.`),
      retry: toggleHabitTracking,
    }).finally(() => {
      habitInFlightRef.current = false;
      setHabitOverride(null);
    });
  };

  const toggleBackgroundLocation = async () => {
    if (bgLocationInFlightRef.current) return;
    bgLocationInFlightRef.current = true;
    setBgLocationErr(null);
    const next = !backgroundLocationEnabled;
    try {
      if (next) {
        // Turning it ON needs iOS's "Always" permission dialog, which can
        // genuinely be declined -- that's not a network failure to retry,
        // so this skips runOptimistic's apply-then-rollback dance and just
        // asks first.
        const authorized = await requestAlwaysPermission();
        if (!authorized) {
          setBgLocationErr('Location access is off for Landmark Hunters. Turn it on in iOS Settings, then try again here.');
          return;
        }
      }
      setBgLocationOverride(next);
      await setBackgroundLocationEnabled(user.uid, next);
      await reloadFriends();
    } catch (e) {
      setBgLocationErr(friendlyError(e, `Couldn't turn ${next ? 'on' : 'off'} background location.`));
    } finally {
      bgLocationInFlightRef.current = false;
      setBgLocationOverride(null);
    }
  };

  const togglePushNotifications = async () => {
    if (pushInFlightRef.current) return;
    pushInFlightRef.current = true;
    setPushErr(null);
    setPushTestMsg(null);
    const next = !pushNotificationsEnabled;
    try {
      if (next) {
        // Same reasoning as background location: a genuine "no" at the OS
        // prompt isn't a network failure to retry, so ask first.
        const granted = await requestPushPermission();
        if (!granted) {
          setPushErr('Notifications are off for Landmark Hunters. Turn them on in iOS Settings, then try again here.');
          return;
        }
        const token = await getPushToken();
        if (token) await savePushToken(user.uid, token, 'ios');
      }
      setPushOverride(next);
      await setPushNotificationsEnabled(user.uid, next);
      await reloadFriends();
    } catch (e) {
      setPushErr(friendlyError(e, `Couldn't turn ${next ? 'on' : 'off'} notifications.`));
    } finally {
      pushInFlightRef.current = false;
      setPushOverride(null);
    }
  };

  const allowPushOnDevice = async () => {
    if (pushInFlightRef.current) return;
    pushInFlightRef.current = true;
    setPushErr(null);
    try {
      const granted = await requestPushPermission();
      if (!granted) {
        setPushErr('Notifications are off for Landmark Hunters. Turn them on in iOS Settings, then try again here.');
        return;
      }
      const token = await getPushToken();
      if (token) await savePushToken(user.uid, token, 'ios');
      setDevicePushOff(false);
    } catch (e) {
      setPushErr(friendlyError(e, "Couldn't turn on notifications on this phone."));
    } finally {
      pushInFlightRef.current = false;
    }
  };

  const sendTestPush = async () => {
    if (pushTestMsg === 'Sending…') return;
    setPushTestMsg('Sending…');
    try {
      const r = await fetch(`${API_BASE}/api/push-test`, { method: 'POST', headers: await authHeaders() });
      const data = await r.json().catch(() => null);
      if (!r.ok || data?.error) throw new Error(data?.error || `HTTP ${r.status}`);
      setPushTestMsg("Sent -- it should arrive any moment.");
    } catch (e) {
      setPushTestMsg(friendlyError(e, "Couldn't send a test notification."));
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordMsg(null);
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordMsg('Please fill in all fields.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg("New passwords don't match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordMsg('New password must be different from current password.');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordMsg('New password must be at least 6 characters.');
      return;
    }
    setPasswordBusy(true);
    try {
      const out = await changePassword(currentPassword, newPassword);
      // Every other device is signed out after a new password (attack 15).
      setPasswordMsg(
        out?.othersSignedOut === false
          ? 'Password changed successfully. To be sure no other device is still signed in, use Sign out of all devices.'
          : 'Password changed successfully. Every other device is signed out.'
      );
      passwordTimerRef.current = setTimeout(() => {
        setChangePasswordOpen(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPasswordMsg(null);
      }, 1500);
    } catch (e) {
      setPasswordMsg(authErrorMessage(e) || 'Could not change password.');
    } finally {
      setPasswordBusy(false);
    }
  };

  // Closing (Cancel or tapping outside) forgets anything typed, so no
  // password stays in memory once the dialog is gone.
  const closeChangePassword = () => {
    if (passwordBusy) return;
    clearTimeout(passwordTimerRef.current);
    setChangePasswordOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordMsg(null);
  };

  // The other way to change it: Firebase emails a one-time link, and the
  // new password is set on Firebase's own page. Handy when you've forgotten
  // the current one.
  const sendResetLink = async () => {
    if (resetBusy || !user?.email) return;
    if (cooldownRemaining('password-reset', user.email) > 0) return;
    setResetBusy(true);
    setResetMsg(null);
    try {
      await resetPassword(user.email);
      resetCooldown.markSent(user.email);
      setResetMsg(`We sent a reset link to ${user.email}. It can take a few minutes, so check your spam folder too.`);
    } catch (e) {
      setResetMsg(`Couldn't send it right now: ${authErrorMessage(e)}`);
    } finally {
      setResetBusy(false);
    }
  };

  const resendVerificationEmail = async () => {
    if (cooldownRemaining('verify-email', user?.uid) > 0) return;
    setVerifyBusy(true);
    setVerifyMsg(null);
    try {
      await resendVerification();
      verifyCooldown.markSent(user?.uid);
      setVerifyMsg('Verification email sent — check your inbox (and spam folder).');
    } catch (e) {
      setVerifyMsg(`Could not send it right now: ${authErrorMessage(e)}`);
    } finally {
      setVerifyBusy(false);
    }
  };

  const signedIn = firebaseEnabled && user;
  const hasEmail = !!user?.email && !isGuest;
  const joined = user?.metadata?.creationTime
    ? new Date(user.metadata.creationTime).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : null;

  // Grouped like iOS Settings (owner, December 2026): Account, Privacy,
  // Notifications, Game and travel, Your taste, Help and about. Sign Out is
  // always the last row on the page.
  return (
    <div className="st">
      <h1 className="screen-title">Settings</h1>
      <button type="button" className="btn btn-ghost btn-block back-sticky" style={{ marginBottom: 24 }} onClick={() => goBack(navigate, location, '/profile')}>
        {'\u{2190}'} Back
      </button>

      {signedIn && (
        <SettingsSection id="account" title="Account">
          {!isGuest && (
            <SettingsGroup>
              <LinkRow to={EDIT_PROFILE_PATH} title="Edit Profile" />
            </SettingsGroup>
          )}
          <SettingsGroup
            label="Sign-in"
            footer={
              (verifyMsg || resetMsg || verifyWaitMsg || resetWaitMsg) && (
                <>
                  {verifyMsg && <p>{verifyMsg}</p>}
                  {verifyWaitMsg && <p role="status">{verifyWaitMsg}</p>}
                  {resetMsg && <p role="status">{resetMsg}</p>}
                  {resetWaitMsg && <p role="status">{resetWaitMsg}</p>}
                </>
              )
            }
          >
            <ValueRow title="Signed in with" value={signInMethod(user, isGuest)} />
            {hasEmail && (
              <ValueRow
                title="Email"
                value={user.email}
                detail={user.emailVerified ? 'Your email has been verified.' : "Your email isn't verified yet."}
              />
            )}
            {hasEmail && !user.emailVerified && (
              <ButtonRow
                title={verifyBusy ? 'Sending…' : 'Resend Verification Email'}
                detail="Some actions (like adding a landmark) need a verified email."
                disabled={verifyBusy || verifyCooldown.waiting}
                onClick={resendVerificationEmail}
              />
            )}
            {hasPasswordLogin && <ButtonRow title="Change Password" chevron onClick={() => setChangePasswordOpen(true)} />}
            {hasPasswordLogin && hasEmail && (
              <ButtonRow
                title={resetBusy ? 'Sending…' : 'Email me a reset link'}
                detail="Change it from a link we email you instead."
                disabled={resetBusy || resetCooldown.waiting}
                onClick={sendResetLink}
              />
            )}
            {!isGuest && (
              <ButtonRow
                title="Sign out of all devices"
                detail="Every phone, tablet and computer, this one too. Use it if a device was lost or someone else might be signed in as you."
                onClick={() => setEverywhereOpen(true)}
              />
            )}
          </SettingsGroup>
          <SettingsGroup
            label="Home Address"
            footer={
              <>
                <p>Helps Mapr learn your taste around where you actually live. Only you can see it.</p>
                {(homePending || myProfile?.homeCoords) && <p>Saved: {homePending || myProfile.homeAddress}</p>}
              </>
            }
          >
            <BlockRow>
              {home.restored && !homePending && <DraftRestoredNote onDiscard={home.discard} />}
              <LocationAutocomplete
                id="home-address"
                placeholder="Enter your home address"
                value={homeAddress}
                onChange={home.setDraft}
                onSelect={pickHome}
              />
            </BlockRow>
          </SettingsGroup>
          <SettingsGroup
            footer={
              <>
                <p>
                  A file with your profile, check-ins, ratings, trips, Mapr chats and points. Other people only appear as a
                  username, except what they added to things you own, like a shared trip or Mapr chat.
                </p>
                {exportDone && <p role="status">{exportDone}</p>}
                {exportErr && <ErrorNotice compact message={exportErr} onRetry={runExport} retryLabel="Retry" />}
              </>
            }
          >
            <ButtonRow
              title={exportBusy ? 'Preparing your file…' : 'Export my data'}
              disabled={exportBusy}
              onClick={runExport}
            />
          </SettingsGroup>
          <SettingsGroup>
            {joined && <ValueRow title="Joined" value={joined} />}
            <ButtonRow title="Delete Account" destructive onClick={() => setDeleteOpen(true)} />
          </SettingsGroup>

        </SettingsSection>
      )}

      {/* Mapr Pro (2026-12-31): status, Subscribe, Manage, Restore. Off
          with the paywall (featureFlags PAYWALL_ON) and for guests. */}
      {signedIn && <ProSettings uid={user.uid} isGuest={isGuest} />}

      {signedIn && (
        <SettingsSection id="privacy" title="Privacy">
          <SettingsGroup
            footer={
              <p>
                {isPublic
                  ? 'Your reviews and check-in photos are visible to everyone.'
                  : 'Your reviews and check-in photos are only visible to friends.'}
              </p>
            }
          >
            <SwitchRow title="Public profile" checked={isPublic} onChange={toggleVisibility} />
          </SettingsGroup>
          <SettingsGroup
            footer={
              <p>
                {habitTrackingEnabled
                  ? "Mapr notices places you keep visiting (like a coffee shop every morning) and asks if you'd like to add them to an itinerary. Only happens while the app is open, and nothing leaves your device until a spot is worth asking about."
                  : "Mapr won't learn or suggest places from where you go."}
              </p>
            }
          >
            <SwitchRow title="Habit Tracking" checked={habitTrackingEnabled} onChange={toggleHabitTracking} />
          </SettingsGroup>
          <SettingsGroup
            footer={
              <p>
                {aiConsentAnswer === 'granted'
                  ? 'Mapr chat, trip plans, pick reasons, smart search and photo checks send what they need (your messages, location, taste, trips or photo) to Meta (Muse Spark) and Anthropic (Claude), which may also search the web. Turn this off and nothing is sent to them.'
                  : 'Off: nothing is sent to an AI provider. Mapr chat, AI pick reasons, smart search and photo bonuses stay off; the map, check-ins, guides and your itinerary work the same.'}
              </p>
            }
          >
            <SwitchRow title="Mapr AI" checked={aiConsentAnswer === 'granted'} onChange={(on) => setAiConsent(on, { uid: user?.uid || null })} />
          </SettingsGroup>
          {ALWAYS_LOCATION_ON && (
            <SettingsGroup
              footer={
                <>
                  {bgLocationErr && <ErrorNotice compact message={bgLocationErr} onRetry={toggleBackgroundLocation} />}
                  <p>
                    {backgroundLocationEnabled
                      ? "Mapr keeps learning your location even with the app closed, so it's already building picks for a new city the moment you land there, not just once you open the app. Uses iOS's \"Always\" location permission and some extra battery."
                      : "Mapr only knows your location while the app is open. Turn this on and it keeps learning even when it's closed -- useful the moment you land in a new city."}
                  </p>
                </>
              }
            >
              <SwitchRow title="Background Location" checked={backgroundLocationEnabled} onChange={toggleBackgroundLocation} />
            </SettingsGroup>
          )}
          <div className="st-embed">
            <SafetyList />
          </div>
        </SettingsSection>
      )}

      {signedIn && (
        <SettingsSection id="notifications" title="Notifications">
          <SettingsGroup
            footer={
              <>
                {pushErr && <ErrorNotice compact message={pushErr} onRetry={togglePushNotifications} />}
                <p>
                  {pushNotificationsEnabled
                    ? 'Landmark Hunters can notify you even when the app is closed.'
                    : "Off means you'll only see updates while the app is open. Turn this on to get notified even when it's closed."}
                </p>
                {pushTestMsg && <p>{pushTestMsg}</p>}
              </>
            }
          >
            <SwitchRow title="Push Notifications" checked={pushNotificationsEnabled} onChange={togglePushNotifications} />
            {pushNotificationsEnabled && devicePushOff && (
              <ButtonRow
                title="Allow on this phone"
                detail="Notifications are on for your account but not allowed on this phone yet."
                onClick={allowPushOnDevice}
              />
            )}
            {/* A check of the push pipeline, for the admin only (pre-launch
                sweep, 2026-12-31): not a row anyone else needs. */}
            {pushNotificationsEnabled && canUseAdminMode && <ButtonRow title="Send test notification" onClick={sendTestPush} />}
          </SettingsGroup>
          <AlertSettings uid={user.uid} toast={toast} pushOn={pushNotificationsEnabled} />
        </SettingsSection>
      )}

      <SettingsSection id="game" title="Game and travel">
        <SettingsGroup
          label="Units"
          footer={
            <p>
              {units === 'imperial' ? 'Distances show in feet and miles.' : 'Distances show in meters and kilometers.'}
              {mode === 'auto' && (
                <>
                  {' '}
                  {autoCountry
                    ? `Picked for ${countryName(autoCountry)}, where you are now.`
                    : 'Picked from your device’s region until we have your location.'}
                </>
              )}
            </p>
          }
        >
          <BlockRow>
            <div className="st-seg" role="group" aria-label="Units">
              {[
                ['auto', 'Automatic'],
                ['imperial', 'Imperial (mi)'],
                ['metric', 'Metric (km)'],
              ].map(([m, label]) => (
                <button key={m} type="button" className="st-seg-btn" aria-pressed={mode === m} onClick={() => setMode(m)}>
                  {label}
                </button>
              ))}
            </div>
          </BlockRow>
        </SettingsGroup>
        <SettingsGroup
          label="Appearance"
          footer={
            <p>
              {themePref === 'system'
                ? `Follows your phone's Light or Dark setting, now ${theme === 'dark' ? 'Dark' : 'Light'}.`
                : `Always ${themePref === 'dark' ? 'Dark' : 'Light'}, whatever your phone uses.`}
            </p>
          }
        >
          <BlockRow>
            <div className="st-seg" role="group" aria-label="Appearance">
              {[
                ['system', 'Match Phone'],
                ['light', 'Light'],
                ['dark', 'Dark'],
              ].map(([p, label]) => (
                <button key={p} type="button" className="st-seg-btn" aria-pressed={themePref === p} onClick={() => setThemePref(p)}>
                  {label}
                </button>
              ))}
            </div>
          </BlockRow>
        </SettingsGroup>
        {showHaptics && (
          <SettingsGroup label="Feel">
            <SwitchRow title="Haptics" detail="Light taps when you press buttons" checked={hapticsOn} onChange={setHapticsOn} />
          </SettingsGroup>
        )}
      </SettingsSection>

      <SettingsSection id="taste" title="Your taste">
        <SettingsGroup label="My Preferences" footer={<p>Save what you're usually into — Setup can fill it in for you with one tap.</p>}>
          <BlockRow>
            <PreferenceChips />
          </BlockRow>
        </SettingsGroup>
        {signedIn && (
          <SettingsGroup
            label="Tell Mapr What You Love"
            footer={
              <>
                <p>
                  In your own words -- categories, specific places, or brands, whatever comes to mind: "I love racing,
                  steak, pickleball, the boat, Dunkin' Donuts, sushi, arepa places, marinas, Carrot Express... I like
                  fancy, luxurious things." Mapr reads this directly, no rating required.
                </p>
                {tasteMsg && <p>{tasteMsg}</p>}
              </>
            }
          >
            <BlockRow>
              {taste.restored && <DraftRestoredNote onDiscard={taste.discard} />}
              <textarea
                className="rating-comment"
                name="taste-intro"
                aria-label="What you love"
                autoComplete="off"
                autoCapitalize="sentences"
                rows={3}
                maxLength={2000}
                placeholder="What are you already into?"
                value={tasteIntro}
                onChange={(e) => {
                  setTasteMsg(null);
                  taste.setDraft(e.target.value);
                }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-block"
                style={{ marginTop: 10 }}
                disabled={!tasteIntro.trim()}
                onClick={saveTaste}
              >
                Save
              </button>
            </BlockRow>
          </SettingsGroup>
        )}
      </SettingsSection>

      <SettingsSection id="help" title="Help and about">
        {/* Help and Report a Bug show signed out too: someone who can't sign
            in needs them most. Request a Feature stays signed-in only. */}
        <SettingsGroup>
          <LinkRow to="/help" title="Help" detail="Common questions, contact support and Ask Mapr." />
          {signedIn && <LinkRow to="/request-feature" title="Request a Feature" />}
          <LinkRow to="/report-bug" title="Report a Bug" />
        </SettingsGroup>
        <SettingsGroup>
          <LinkRow to="/legal?section=terms" title="Terms of Service" />
          <LinkRow to="/legal?section=privacy" title="Privacy Policy" />
          <ValueRow title="Version" value={appVersion ? formatAppVersion(appVersion) : '…'} />
        </SettingsGroup>
        {canUseAdminMode && (
          <SettingsGroup
            footer={
              <p>
                Only visible to your account. Its switch turns on the edit tools, your check-in radius bypass, a test
                notification, previewing as a new user and the announcement banner.
              </p>
            }
          >
            {/* Admin Mode is the full-screen admin panel (owner, 2026-11-23). */}
            <LinkRow to="/admin" title="Open Admin Mode" />
          </SettingsGroup>
        )}
        {signedIn && (
          <SettingsGroup>
            <ButtonRow title={signingOut ? 'Signing out…' : 'Sign Out'} disabled={signingOut} onClick={handleSignOut} />
          </SettingsGroup>
        )}
      </SettingsSection>

      {changePasswordOpen &&
        createPortal(
          <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && closeChangePassword()}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Change Password</h3>
              {/* The password fields are uncontrolled (no value prop), so
                  what's typed never lands in the page's HTML; it's only
                  ever in the masked fields and this screen's state. */}
              <form onSubmit={handleChangePassword}>
                <div className="field">
                  <label htmlFor="current-password">Current Password</label>
                  <input
                    id="current-password"
                    type="password"
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    disabled={passwordBusy}
                    autoComplete="current-password"
                  />
                </div>
                <div className="field">
                  <label htmlFor="new-password">New Password</label>
                  <input
                    id="new-password"
                    type="password"
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    disabled={passwordBusy}
                    autoComplete="new-password"
                  />
                </div>
                <div className="field">
                  <label htmlFor="confirm-password">Confirm New Password</label>
                  <input
                    id="confirm-password"
                    type="password"
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    disabled={passwordBusy}
                    autoComplete="new-password"
                  />
                </div>
                {passwordMsg && (
                  <p
                    className={`tag ${passwordMsg.includes('successfully') ? 'tag-free' : 'tag-error'}`}
                    style={{ display: 'block', marginBottom: 12 }}
                  >
                    {passwordMsg}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn btn-primary btn-block" disabled={passwordBusy}>
                    {passwordBusy ? 'Changing…' : 'Change Password'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-block" onClick={closeChangePassword} disabled={passwordBusy}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
      {everywhereOpen &&
        createPortal(
          <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && closeEverywhere()}>
            <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="everywhere-title" onClick={(e) => e.stopPropagation()}>
              <h3 id="everywhere-title" style={{ marginTop: 0 }}>
                Sign out of all devices?
              </h3>
              <p className="screen-subtitle">
                You'll be signed out on every phone, tablet and computer, this one too. To use the app again, sign in with
                your password, Google or Apple.
              </p>
              {everywhereMsg && (
                <p className="tag tag-error" role="alert" style={{ display: 'block', marginBottom: 12 }}>
                  {everywhereMsg}
                </p>
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-primary btn-block" onClick={handleSignOutEverywhere} disabled={everywhereBusy}>
                  {everywhereBusy ? 'Signing out…' : 'Sign out everywhere'}
                </button>
                <button type="button" className="btn btn-ghost btn-block" onClick={closeEverywhere} disabled={everywhereBusy}>
                  Cancel
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {deleteOpen &&
        createPortal(
          <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && closeDelete()}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>Delete Account</h3>
              {isGuest ? (
                // A guest (before sign-up): no password or Google account to
                // confirm with, and nothing of it was ever public.
                <p className="screen-subtitle">
                  This permanently deletes everything saved so far: your check-ins, ratings, photos, saved places and
                  Mapr chats. It cannot be undone.
                </p>
              ) : (
                <p className="screen-subtitle">
                  This permanently deletes your account and cannot be undone. We will erase your profile and username,
                  reviews and photos, friends, requests and blocks, streaks, Mapr chats and projects, group trips you own,
                  landmarks you submitted, notifications and saved preferences. Your check-ins stay on the leaderboard for
                  scoring integrity, but your name and photos are removed from them.
                </p>
              )}
              {/* Deleting the account never cancels an App Store
                  subscription (owner, 2026-12-31): Apple bills until it's
                  cancelled there, and Pro or a Trip Pass ends with the
                  account. The link opens the App Store's subscriptions page. */}
              <p className="screen-subtitle" data-testid="delete-billing-note">
                Deleting your account doesn't cancel a Mapr Pro subscription. If you bought one in the App Store, Apple
                keeps billing you until you cancel it there. Your Mapr Pro and any Trip Pass end when your account is
                deleted.
                <br />
                {/* Not gold (design-language.md: gold is for Mapr, the main
                    action and progress); a 44 pt tap target (HIG). */}
                <a
                  href={MANAGE_SUBSCRIPTIONS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'inherit', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
                >
                  Manage subscriptions
                </a>
              </p>
              <form onSubmit={handleDeleteAccount}>
                <div className="field">
                  <label htmlFor="delete-confirm">Type DELETE to confirm</label>
                  <input
                    id="delete-confirm"
                    type="text"
                    value={deleteText}
                    onChange={(e) => setDeleteText(e.target.value)}
                    placeholder="DELETE"
                    disabled={deleteBusy}
                    autoComplete="off"
                    autoCapitalize="characters"
                  />
                </div>
                {isGuest ? null : hasPasswordLogin ? (
                  <div className="field">
                    <label htmlFor="delete-password">Password</label>
                    <input
                      id="delete-password"
                      type="password"
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Enter your password"
                      disabled={deleteBusy}
                      autoComplete="current-password"
                    />
                  </div>
                ) : (
                  <p className="screen-subtitle">You will be asked to confirm with Google when you continue.</p>
                )}
                {deleteMsg && (
                  <p className="tag tag-error" role="alert" style={{ display: 'block', marginBottom: 12 }}>
                    {deleteMsg}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="submit"
                    className="btn btn-primary btn-block"
                    style={{ background: 'var(--color-error, #d9534f)' }}
                    disabled={!canDelete}
                  >
                    {deleteBusy ? 'Deleting your account…' : 'Delete My Account'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-block" onClick={closeDelete} disabled={deleteBusy}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
