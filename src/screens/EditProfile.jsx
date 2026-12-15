import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import AvatarEditor from '../components/AvatarEditor';
import UserAvatar from '../components/UserAvatar';
import ErrorNotice from '../components/ErrorNotice';
import { removeAvatar, saveAvatar } from '../lib/avatar';
import {
  getUserProfile,
  isUsernameAvailable,
  suggestUsernames,
  normalizeUsername,
  usernameProblem,
  usernameUnlockDate,
  formatUnlockDate,
  USERNAME_COOLDOWN_DAYS,
} from '../lib/friends';
import {
  BIO_MAX,
  DISPLAY_NAME_MAX,
  bioProblem,
  changedDetails,
  displayNameProblem,
  linkProblem,
  profileDetailsFrom,
  saveProfileDetails,
} from '../lib/editProfile';
import { PICKABLE_INTERESTS } from '../data/regions';
import { CITIES, OTHER_CITIES } from './officialOnboardingSteps';
import { onEnterAdvance } from '../lib/useEnterAdvance';
import './EditProfile.css';

// How long the @handle waits after the last keystroke before asking if it's free.
export const HANDLE_CHECK_DELAY_MS = 350;

// Every city the app covers, A to Z (the onboarding hometown list's ids).
const CITY_OPTIONS = [...CITIES, ...OTHER_CITIES].sort((a, b) => a.label.localeCompare(b.label));

// Edit Profile (owner, 2026-12-08): one screen, one Save, and only what
// visitors see on your profile: picture, name, @handle, bio, one link, home
// city and travel preferences. Account things (password, email, alerts,
// privacy, deletion) stay in Settings.
export default function EditProfile() {
  const { user, isGuest } = useAuth();
  const { myProfile, setUsername } = useFriends();
  const navigate = useNavigate();

  const goBack = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/profile', { replace: true });
  };

  if (!user || isGuest) {
    return (
      <div className="ep nav-clear">
        <div className="ep-guest">
          <h1 className="ep-guest-title">Edit profile</h1>
          <p className="ep-guest-text">Sign in to set your picture, name and @handle.</p>
          <button type="button" className="ep-primary" onClick={() => navigate('/profile')}>
            Sign in
          </button>
        </div>
      </div>
    );
  }
  return <EditProfileForm user={user} myProfile={myProfile} setUsername={setUsername} onDone={goBack} />;
}

function EditProfileForm({ user, myProfile, setUsername, onDone }) {
  // The PUBLIC doc: myProfile has the private doc merged over it (its own
  // homeCity among them), and this screen only edits what visitors see.
  // Read once per visit: later profile updates mustn't reset what's being
  // typed. If the read fails, the app's copy stands in (without its home
  // city, which there may be the private one).
  const [pub, setPub] = useState(null);
  const fallback = useRef(myProfile);
  useEffect(() => {
    fallback.current = myProfile;
  }, [myProfile]);
  useEffect(() => {
    let live = true;
    getUserProfile(user.uid)
      .then((p) => live && setPub(p || {}))
      .catch(() => live && setPub({ ...(fallback.current || {}), homeCity: '' }));
    return () => {
      live = false;
    };
  }, [user.uid]);

  if (!pub) {
    return (
      <div className="ep nav-clear" aria-busy="true">
        <TopBar onCancel={onDone} canSave={false} saving={false} />
      </div>
    );
  }
  return <Form user={user} pub={pub} myProfile={myProfile} setUsername={setUsername} onDone={onDone} />;
}

// Save is the form's submit button, so Return on the last field saves too.
function TopBar({ onCancel, canSave, saving }) {
  return (
    <header className="ep-bar">
      <button type="button" className="ep-bar-btn" onClick={onCancel} disabled={saving}>
        Cancel
      </button>
      <h1 className="ep-bar-title">Edit profile</h1>
      <button type="submit" className="ep-bar-btn ep-bar-save" disabled={!canSave}>
        {saving ? 'Saving…' : 'Save'}
      </button>
    </header>
  );
}

function Form({ user, pub, myProfile, setUsername, onDone }) {
  const before = useMemo(() => profileDetailsFrom(pub), [pub]);
  const [details, setDetails] = useState(before);
  const set = (k) => (v) => setDetails((d) => ({ ...d, [k]: v }));

  const oldHandle = pub.username || myProfile?.username || '';
  const [handle, setHandle] = useState(oldHandle);
  const unlock = usernameUnlockDate(pub.usernameChangedAt ? pub : myProfile);
  const handleChanged = !unlock && handle !== oldHandle;
  // The last finished lookup ({ name, status: available | taken | error,
  // suggestions }) and a claim Save was refused ({ name, message }). What
  // the field shows is worked out from these and what's typed now.
  const [lookup, setLookup] = useState(null);
  const [claimError, setClaimError] = useState(null);
  // Bumped by the name check's Try again, to look the same name up again.
  const [checkAttempt, setCheckAttempt] = useState(0);
  const shapeProblem = handleChanged ? usernameProblem(handle) : '';
  let handleState;
  if (!handleChanged) handleState = { status: 'idle', suggestions: [] };
  else if (shapeProblem) handleState = { status: 'invalid', message: shapeProblem, suggestions: [] };
  else if (claimError?.name === handle) handleState = { status: 'invalid', message: claimError.message, suggestions: [] };
  else if (lookup?.name === handle) handleState = lookup;
  else handleState = { status: 'checking', suggestions: [] };

  useEffect(() => {
    if (!handleChanged || shapeProblem) return undefined;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const free = await isUsernameAvailable(handle, user.uid);
        if (!live) return;
        if (free) {
          setLookup({ name: handle, status: 'available', suggestions: [] });
          return;
        }
        setLookup({ name: handle, status: 'taken', suggestions: [] });
        const suggestions = await suggestUsernames(handle, user.uid, 3);
        if (live) setLookup({ name: handle, status: 'taken', suggestions });
      } catch {
        if (live) setLookup({ name: handle, status: 'error', suggestions: [] });
      }
    }, HANDLE_CHECK_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [handle, handleChanged, shapeProblem, user.uid, checkAttempt]);

  // The picture waits for Save like everything else: undefined is no change,
  // null is "remove it", { blob, url } is a new one (url previews it here).
  const [avatarDraft, setAvatarDraft] = useState(undefined);
  const [editingAvatar, setEditingAvatar] = useState(false);
  const currentAvatar = pub.avatarURL || myProfile?.avatarURL || null;
  const avatarURL = avatarDraft === undefined ? currentAvatar : avatarDraft?.url || null;
  const stageAvatar = (blob) => {
    if (blob) setAvatarDraft({ blob, url: URL.createObjectURL(blob) });
    else setAvatarDraft(currentAvatar ? null : undefined);
  };
  // A preview's object URL goes when it's replaced or the screen closes.
  const draftUrl = avatarDraft?.url;
  useEffect(() => () => draftUrl && URL.revokeObjectURL(draftUrl), [draftUrl]);
  const avatarChanged = avatarDraft !== undefined;

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const problems = {
    displayName: displayNameProblem(details.displayName),
    bio: bioProblem(details.bio),
    link: linkProblem(details.link),
  };
  const changes = changedDetails(before, details);
  // A name that was never set may stay empty; one being changed must be valid.
  const detailsOk =
    (!('displayName' in changes) || !problems.displayName) && !problems.bio && !problems.link;
  const hasChanges = handleChanged || avatarChanged || Object.keys(changes).length > 0;
  const canSave = !saving && hasChanges && detailsOk && (!handleChanged || handleState.status === 'available');

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    try {
      if (handleChanged) {
        try {
          await setUsername(handle);
        } catch (e) {
          setClaimError({ name: handle, message: e?.userMessage || "Couldn't save your @handle. Try again." });
          setSaving(false);
          return;
        }
      }
      if (avatarDraft?.blob) await saveAvatar(user.uid, avatarDraft.blob);
      else if (avatarDraft === null) await removeAvatar(user.uid);
      if (Object.keys(changes).length) await saveProfileDetails(user.uid, changes);
      onDone();
    } catch (e) {
      console.error('Edit profile save failed:', e?.code, e?.message);
      setSaveError("Couldn't save your profile. Check your connection and try again.");
      setSaving(false);
    }
  };

  const initial = (handle || details.displayName || user.email || 'E').replace(/^@/, '')[0].toUpperCase();
  const togglePref = (id) =>
    set('travelPrefs')(details.travelPrefs.includes(id) ? details.travelPrefs.filter((x) => x !== id) : [...details.travelPrefs, id]);

  // Return walks name -> @handle -> bio (where it's a new line) -> link ->
  // home city, and on the last one saves (item 18). noValidate: the link's
  // own check (linkProblem) takes a bare "yoursite.com", the browser's
  // type="url" check wouldn't.
  return (
    <form
      className="ep nav-clear"
      noValidate
      onKeyDown={onEnterAdvance}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <TopBar onCancel={onDone} canSave={canSave} saving={saving} />

      <div className="ep-avatar-wrap">
        <button
          type="button"
          className="ep-avatar-btn"
          aria-label={avatarURL ? 'Change your profile picture' : 'Add a profile picture'}
          onClick={() => setEditingAvatar(true)}
        >
          <UserAvatar url={avatarURL} initial={initial} className="ep-avatar" />
        </button>
        <button type="button" className="ep-link-btn" onClick={() => setEditingAvatar(true)}>
          {avatarURL ? 'Change picture' : 'Add picture'}
        </button>
      </div>
      {editingAvatar && (
        <AvatarEditor uid={user.uid} hasPhoto={!!avatarURL} onClose={() => setEditingAvatar(false)} onStage={stageAvatar} />
      )}

      <div className="ep-fields">
        <Field id="ep-name" label="Name" error={'displayName' in changes ? problems.displayName : ''} counter={`${details.displayName.length}/${DISPLAY_NAME_MAX}`}>
          <input
            id="ep-name"
            className="ep-input"
            value={details.displayName}
            maxLength={DISPLAY_NAME_MAX}
            autoComplete="name"
            autoCapitalize="words"
            enterKeyHint="next"
            onChange={(e) => set('displayName')(e.target.value)}
          />
        </Field>

        <HandleField
          handle={handle}
          locked={unlock}
          state={handleState}
          onChange={(v) => setHandle(normalizeUsername(v).replace(/\s/g, ''))}
          onRetryCheck={() => {
            setLookup(null);
            setCheckAttempt((n) => n + 1);
          }}
        />

        <Field id="ep-bio" label="Bio" error={problems.bio} counter={`${details.bio.length}/${BIO_MAX}`}>
          <textarea
            id="ep-bio"
            className="ep-input ep-textarea"
            rows={3}
            value={details.bio}
            maxLength={BIO_MAX}
            placeholder="A line about how you travel"
            onChange={(e) => set('bio')(e.target.value)}
          />
        </Field>

        <Field id="ep-link" label="Link" error={problems.link} hint={problems.link ? '' : "One link. We add https:// if it's missing."}>
          <input
            id="ep-link"
            className="ep-input"
            type="url"
            inputMode="url"
            autoComplete="url"
            enterKeyHint="next"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={details.link}
            placeholder="yoursite.com"
            onChange={(e) => set('link')(e.target.value)}
          />
        </Field>

        <Field id="ep-city" label="Home city" hint="A city, never your address.">
          <select id="ep-city" className="ep-input ep-select" value={details.homeCity} onChange={(e) => set('homeCity')(e.target.value)}>
            <option value="">Not shown</option>
            {CITY_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
            {details.homeCity && !CITY_OPTIONS.some((c) => c.id === details.homeCity) && (
              <option value={details.homeCity}>{details.homeCity}</option>
            )}
          </select>
        </Field>

        <fieldset className="ep-field ep-prefs">
          <legend className="ep-label">Travel preferences</legend>
          <div className="ep-chips">
            {PICKABLE_INTERESTS.map((i) => {
              const on = details.travelPrefs.includes(i.id);
              return (
                <button key={i.id} type="button" className={`ep-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => togglePref(i.id)}>
                  {i.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>

      {saveError && (
        <p className="ep-error ep-save-error" role="alert">
          {saveError}
        </p>
      )}
    </form>
  );
}

function Field({ id, label, error, hint, counter, children }) {
  return (
    <div className="ep-field">
      <label className="ep-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {(error || hint || counter) && (
        <div className="ep-foot">
          {error ? (
            <span className="ep-error" role="alert">
              {error}
            </span>
          ) : (
            <span className="ep-hint">{hint}</span>
          )}
          {counter && (
            <span className="ep-counter" aria-live="polite">
              {counter}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function HandleField({ handle, locked, state, onChange, onRetryCheck }) {
  let note = null;
  if (locked) {
    note = <span className="ep-hint">You can change this again on {formatUnlockDate(locked)}.</span>;
  } else if (state.status === 'checking') {
    note = <span className="ep-hint">Checking…</span>;
  } else if (state.status === 'available') {
    note = <span className="ep-hint">@{handle} is free.</span>;
  } else if (state.status === 'taken') {
    note = (
      <span className="ep-error" role="alert">
        @{handle} is taken.{state.suggestions.length ? ' Try one of these:' : ''}
      </span>
    );
  } else if (state.status === 'invalid') {
    note = (
      <span className="ep-error" role="alert">
        {state.message}
      </span>
    );
  } else if (state.status === 'error') {
    note = <ErrorNotice compact message="Couldn't check that name. Check your connection." onRetry={onRetryCheck} />;
  } else {
    note = <span className="ep-hint">You can change it once every {USERNAME_COOLDOWN_DAYS} days.</span>;
  }
  return (
    <div className={`ep-field${locked ? ' is-locked' : ''}`}>
      <label className="ep-label" htmlFor="ep-handle">
        Username
      </label>
      <div className="ep-handle">
        <span className="ep-handle-at" aria-hidden="true">
          @
        </span>
        <input
          id="ep-handle"
          className="ep-input ep-handle-input"
          value={handle}
          maxLength={30}
          disabled={!!locked}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="username"
          enterKeyHint="next"
          spellCheck={false}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
      <div className="ep-foot">{note}</div>
      {state.status === 'taken' && state.suggestions.length > 0 && (
        <div className="ep-chips ep-suggest">
          {state.suggestions.map((s) => (
            <button key={s} type="button" className="ep-chip" onClick={() => onChange(s)}>
              @{s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
