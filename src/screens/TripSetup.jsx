import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTrip } from '../lib/TripContext';
import { usePersistentState } from '../lib/usePersistentState';
import { friendlyError } from '../lib/friendlyError';
import { useToast } from '../lib/ToastContext';
import ErrorNotice from '../components/ErrorNotice';
import { Skeleton, SkeletonList } from '../components/Skeleton';
import { useGpsStartLocation } from '../lib/useGpsStartLocation';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import NoFriendsYet from '../components/NoFriendsYet';
import { PICKABLE_INTERESTS, getRegion } from '../data/regions';
import { nearestRegionId } from '../lib/geo';
import { classifyInterest } from '../lib/interestClassifier';
import { listFriends } from '../lib/friends';
import { matchesSearch } from '../lib/search';
import { createGroupTrip, MAX_GROUP_MEMBERS } from '../lib/groupTrips';
import { celebrateItinerary } from '../lib/achievements';
import { autoTripName } from '../lib/tripNames';
import AddMemberSheet from '../components/AddMemberSheet';
import { showTopLandmarks } from '../lib/landmarksSort';
import { useReopenKey } from '../lib/glassMotion';
import LocationAutocomplete, { HomeStartPrefill } from '../components/LocationAutocomplete';
import AddInterestChip from '../components/AddInterestChip';
import RegionSearch from '../components/RegionSearch';

const isEmptyList = (v) => !v?.length;

// Friend multi-select shown once "Group" is picked as the trip type -- lets
// you invite friends to the group trip right at creation instead of adding
// them one at a time after, from GroupTrip's own member list.
function GroupFriendPicker({ friends, loading, error, onRetry, query, onQueryChange, selected, onToggle }) {
  const q = query.trim();
  const filtered = q ? friends.filter((f) => matchesSearch(f.friendName, q)) : friends;

  return (
    <div className="card section" style={{ marginTop: 10 }}>
      <p className="screen-subtitle" style={{ marginTop: 0 }}>
        Add friends to build this trip together. Everyone added can see and edit the shared landmark list.
      </p>
      {/* A failed load isn't "no friends yet" -- say so and offer a retry. */}
      {loading ? (
        <SkeletonList count={3} label="Loading your friends" />
      ) : error ? (
        <ErrorNotice error={error} message={friendlyError(error, "Couldn't load your friends. Try again.")} onRetry={onRetry} compact />
      ) : friends.length === 0 ? (
        <NoFriendsYet>
          Add some from your <Link to="/profile">Profile</Link> and build this trip together.
        </NoFriendsYet>
      ) : (
        <>
          <input
            type="search"
            name="friend-search"
            aria-label="Search friends"
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Search friends…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            style={{ marginBottom: 10 }}
          />
          {selected.size >= MAX_GROUP_MEMBERS - 1 && (
            <p className="screen-subtitle">A Family Sharing trip fits up to {MAX_GROUP_MEMBERS} people, including you, so that's everyone you can add.</p>
          )}
          {filtered.length === 0 && <p className="screen-subtitle">No friends match "{query}".</p>}
          {filtered.map((f) => (
            <label key={f.friend} className="friend-row" style={{ cursor: 'pointer' }}>
              <span>{f.friendName || 'A traveler'}</span>
              <input
                type="checkbox"
                checked={selected.has(f.friend)}
                disabled={!selected.has(f.friend) && selected.size >= MAX_GROUP_MEMBERS - 1}
                onChange={() => onToggle(f.friend)}
                style={{ width: 20, height: 20 }}
              />
            </label>
          ))}
        </>
      )}
    </div>
  );
}

// No longer its own bottom-nav tab -- opened as the "Create New Trip" modal
// from Itinerary instead. Unchanged otherwise: still a full region/interests/
// trip-type form, its own lazy chunk, navigating away (Map, Choose Landmarks,
// a new group trip) closes the modal the same way leaving any route would.
export default function TripSetup() {
  const { trip, updateTrip, setCustomInterestMatches, setCustomInterestEmoji, removeCustomInterest } = useTrip();
  const { useCurrentLocation, locating, locateError, usingGps } = useGpsStartLocation();
  const { user } = useAuth();
  const toast = useToast();
  const { myUsername, friendsKnown, friendUids } = useFriends();
  const navigate = useNavigate();
  // Custom interests (e.g. "nightlife", "racing") aren't tagged on any landmark,
  // so the AI has to figure out which ones fit while this stays showing "finding
  // matches…" on the chip. Not persisted -- it's re-derived from the trip's own
  // pending state (a custom interest with no matches entry yet).
  const [classifying, setClassifying] = useState(() => new Set());
  // Play (the default) goes straight to every landmark, top ones first; Plan
  // opens the itinerary form below (owner, 2026-10-27).
  const [planning, setPlanning] = useState(false);
  // The Top Landmarks chip: Choose Landmarks then opens on the Top Landmarks sort.
  const [topFirst, setTopFirst] = useState(false);
  // The form opens with no interest picked (owner, 2026-10-21): last
  // time's picks no longer carry over.
  useEffect(() => {
    updateTrip({ interests: [], customInterests: [] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Trip type is a required, explicit choice -- starts at null (neither
  // picked) rather than defaulting to 'solo', so Setup can't be continued
  // without deciding. Previously the only way into a group trip was way at
  // the end of the solo flow (Itinerary's "Start a Group Trip" button,
  // after building your own landmark list); this makes it a choice up
  // front instead.
  // Saved with the rest of the half-built trip (region, start and
  // interests already persist in TripContext), so closing the modal or the
  // app mid-setup doesn't lose the Solo/Group pick or the friends ticked.
  const draftKey = user ? `tripsetup.${user.uid}` : null;
  const [tripMode, setTripMode] = usePersistentState(draftKey && `${draftKey}.mode`, null); // null | 'solo' | 'group'
  const [friends, setFriends] = useState([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendsError, setFriendsError] = useState(null);
  const [friendQuery, setFriendQuery] = useState('');
  const [selectedFriendList, setSelectedFriendList] = usePersistentState(draftKey && `${draftKey}.friends`, [], {
    isEmpty: isEmptyList,
  });
  const selectedFriendUids = new Set(selectedFriendList);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [groupError, setGroupError] = useState(null);
  // Family Sharing (owner, 2026-11-16): people added by username, on top of
  // the friends ticked above. The trip needs at least one person besides you.
  const [extraPeople, setExtraPeople] = useState([]);
  const [addingPerson, setAddingPerson] = useState(false);
  // A fresh sheet on every open, so a tap during the last one's slide-out
  // opens it instead of being lost (lib/glassMotion.js).
  const [addSheetKey, reopenAddSheet] = useReopenKey();

  const loadFriends = () => {
    if (!user) return;
    setFriendsLoading(true);
    setFriendsError(null);
    listFriends(user.uid)
      .then(setFriends)
      .catch(setFriendsError)
      .finally(() => setFriendsLoading(false));
  };
  useEffect(() => {
    loadFriends();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const toggleFriendSelected = (uid) => {
    setSelectedFriendList((cur) => (cur.includes(uid) ? cur.filter((u) => u !== uid) : [...cur, uid]));
  };


  const toggleInterest = (id) => {
    const has = trip.interests.includes(id);
    updateTrip({
      interests: has ? trip.interests.filter((i) => i !== id) : [...trip.interests, id],
    });
  };

  const addCustomInterest = (text) => {
    if (trip.customInterests.includes(text)) return;
    updateTrip({ customInterests: [...trip.customInterests, text] });
    setClassifying((cur) => new Set(cur).add(text));
    classifyInterest(text).then(({ matches, emoji, failed }) => {
      if (!failed) {
        setCustomInterestMatches(text, matches);
        setCustomInterestEmoji(text, emoji);
      }
      setClassifying((cur) => {
        const next = new Set(cur);
        next.delete(text);
        return next;
      });
    });
  };

  const selectRegion = (region) => {
    if (region.id === trip.activeRegion) return;
    updateTrip({ activeRegion: region.id, startingLocation: '', startingCoords: null, startingSource: null });
  };

  const activeRegion = getRegion(trip.activeRegion) || { name: '' };

  // Everyone the Family Sharing trip starts with besides you: ticked friends
  // (once the list has loaded) and people added by username.
  const sharedWith = [
    ...friends.filter((f) => selectedFriendUids.has(f.friend)).map((f) => ({ uid: f.friend, name: f.friendName })),
    ...extraPeople.filter((p) => !selectedFriendUids.has(p.uid)),
  ];
  const needsPerson = tripMode === 'group' && !!user && sharedWith.length === 0;
  // A region and an explicit Solo / Family Sharing choice are both required;
  // Family Sharing also needs you signed in (the trip needs an owner) and at
  // least one other person (owner, 2026-11-16).
  const canContinue = !!trip.activeRegion && !!tripMode && (tripMode === 'solo' || (!!user && !needsPerson));

  const startGroupTrip = async () => {
    if (!user || !trip.activeRegion) return;
    setCreatingGroup(true);
    setGroupError(null);
    const notInvited = [];
    try {
      const id = await createGroupTrip({
        ownerUid: user.uid,
        ownerName: myUsername || user.displayName || 'Explorer',
        // Named for its city (lib/tripNames.js); the Itinerary tells two apart.
        name: autoTripName(activeRegion),
        regionId: trip.activeRegion,
        initialMembers: sharedWith,
        // The trip is made; an invite after the first can still be refused
        // (the day's 20 used up, say). Said once, after.
        onInviteError: (m, e) => notInvited.push({ name: m.name, e }),
      });
      if (notInvited.length) {
        const why = notInvited[0].e?.userMessage || "Couldn't send every invite.";
        toast.show(`${why} Not invited yet: ${notInvited.map((m) => m.name || 'a friend').join(', ')}.`, { tone: 'error', durationMs: 6000 });
      }
      // Submitted: the saved Solo/Group pick and friend ticks are done with.
      setTripMode(null);
      setSelectedFriendList([]);
      setExtraPeople([]);
      navigate(`/group/${id}`);
      // The new group itinerary's celebration and share card (item 20).
      celebrateItinerary({ kind: 'group', regionId: trip.activeRegion, cityName: activeRegion.name || null });
    } catch (e) {
      // Everything picked stays as it was, ready for Try again.
      setGroupError(e);
    } finally {
      setCreatingGroup(false);
    }
  };

  const play = () => {
    showTopLandmarks();
    navigate('/landmarks');
  };

  return (
    <div>
      <h1 className="screen-title">
        <span>{'\u{1F9ED}'}</span> Plan Your Trip
      </h1>
      <p className="screen-subtitle">Tell us where you're starting and what you're into, and we'll build the route.</p>

      <button type="button" className="btn btn-ghost btn-block" style={{ marginBottom: 24 }} onClick={() => navigate('/')}>
        {'\u{1F310}'} Just Browse the Map First
      </button>

      <div className="field">
        <label htmlFor="start">
          Starting Location <span style={{ fontWeight: 400, color: 'var(--color-parchment-dim)' }}>(optional)</span>
        </label>
        <button
          type="button"
          className={`btn btn-sm ${usingGps ? 'btn-primary' : 'btn-ghost'}`}
          style={{ marginBottom: 10 }}
          onClick={useCurrentLocation}
          disabled={locating}
        >
          {'\u{1F4CD}'} {locating ? 'Locating…' : usingGps ? 'Using Your Current Location' : 'Use My Current Location'}
        </button>
        <LocationAutocomplete
          name="start-location"
          id="start"
          placeholder="Or type an address, hotel, etc."
          value={trip.startingLocation}
          onChange={(text) => updateTrip({ startingLocation: text, startingCoords: null, startingSource: 'entered' })}
          onSelect={(s) =>
            updateTrip({
              startingLocation: s.primary,
              startingCoords: { lat: s.lat, lng: s.lng },
              startingSource: 'entered',
              activeRegion: nearestRegionId(s.lat, s.lng),
            })
          }
        />
        {locateError && (
          <p className="tag tag-error" style={{ marginTop: 6 }}>
            {locateError}
          </p>
        )}
        <HomeStartPrefill />
        {!trip.startingLocation && (
          <p style={{ fontSize: '0.78rem', color: 'var(--color-parchment-dim)', marginTop: 6 }}>
            No starting point set. The itinerary will route from wherever you are.
          </p>
        )}
      </div>

      <div className="field">
        <label>Region</label>
        <RegionSearch region={activeRegion} onSelect={selectRegion} placeholder="Search for a region…" />
      </div>

      <div className="tabs" style={{ justifyContent: 'center', marginBottom: 8 }}>
        <button type="button" className={`tab-btn ${planning ? '' : 'active'}`} aria-pressed={!planning} onClick={play}>
          {'\u{1F3AF}'} Play
        </button>
        <button type="button" className={`tab-btn ${planning ? 'active' : ''}`} aria-pressed={planning} onClick={() => setPlanning(true)}>
          {'\u{1F5D3}\u{FE0F}'} Plan
        </button>
      </div>
      {!planning && (
        <p style={{ fontSize: '0.78rem', color: 'var(--color-parchment-dim)', margin: '0 0 16px', textAlign: 'center' }}>
          Play shows every landmark, top ones first. Plan builds an itinerary.
        </p>
      )}

      {planning && (
      <>
      <div className="field">
        <label>What are you interested in?</label>
        <div className="chip-grid">
          <button
            type="button"
            className={`chip ${topFirst ? 'selected' : ''}`}
            aria-pressed={topFirst}
            onClick={() => setTopFirst((v) => !v)}
          >
            <span className="chip-icon">{'\u{2B50}'}</span>
            <span>Popular Landmarks</span>
          </button>
          {PICKABLE_INTERESTS.map((i) => (
            <button
              key={i.id}
              type="button"
              className={`chip ${trip.interests.includes(i.id) ? 'selected' : ''}`} aria-pressed={!!(trip.interests.includes(i.id))}
              onClick={() => toggleInterest(i.id)}
            >
              <span className="chip-icon">{i.icon}</span>
              <span>{i.label}</span>
            </button>
          ))}
          {trip.customInterests.map((text) => (
            <div
              key={text}
              className="chip selected"
              style={{ cursor: 'default' }}
               aria-busy={classifying.has(text)}
            title={classifying.has(text) ? 'Finding matching landmarks…' : undefined}
            >
              <span className="chip-icon">
                {classifying.has(text) ? (
                  <Skeleton width={16} height={16} radius={16} />
                ) : (
                  trip.customInterestEmoji[text] || '\u{2728}'
                )}
              </span>
              <span>{text}</span>
              <button
                type="button"
                className="chip-remove"
                aria-label={`Remove ${text}`}
                onClick={() => removeCustomInterest(text)}
              >
                {'\u{1F5D1}\u{FE0F}'}
              </button>
            </div>
          ))}
          <AddInterestChip existing={trip.customInterests} onAdd={addCustomInterest} />
        </div>
      </div>

      <div className="field">
        <label>Trip Type</label>
        <div className="tabs" style={{ justifyContent: 'center' }}>
          <button type="button" className={`tab-btn ${tripMode === 'solo' ? 'active' : ''}`} aria-pressed={!!(tripMode === 'solo')} onClick={() => setTripMode('solo')}>
            {'\u{1F464}'} Solo
          </button>
          <button type="button" className={`tab-btn ${tripMode === 'group' ? 'active' : ''}`} aria-pressed={!!(tripMode === 'group')} onClick={() => setTripMode('group')}>
            {'\u{1F465}'} Family Sharing
          </button>
        </div>
        {tripMode === null && (
          <p style={{ fontSize: '0.78rem', color: 'var(--color-parchment-dim)', marginTop: 6 }}>
            Choose one to continue.
          </p>
        )}
        {tripMode === 'group' && !user && (
          <p className="screen-subtitle" style={{ marginTop: 8, marginBottom: 0 }}>
            <Link to="/profile">Sign in</Link> to start a Family Sharing trip.
          </p>
        )}
        {tripMode === 'group' && user && (
          <GroupFriendPicker
            friends={friends}
            loading={friendsLoading && !(friendsKnown && friendUids.size === 0)}
            error={friendsError}
            onRetry={loadFriends}
            query={friendQuery}
            onQueryChange={setFriendQuery}
            selected={selectedFriendUids}
            onToggle={toggleFriendSelected}
          />
        )}
        {tripMode === 'group' && user && (
          <div className="family-people">
            {extraPeople.map((p) => (
              <div key={p.uid} className="friend-row">
                <span>{p.name || 'A traveler'}</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExtraPeople((cur) => cur.filter((x) => x.uid !== p.uid))} aria-label={`Remove ${p.name || 'this person'}`}>
                  Remove
                </button>
              </div>
            ))}
            <button
              type="button"
              className="btn btn-ghost btn-block"
              onClick={() => {
                setAddingPerson(true);
                reopenAddSheet();
              }}
              disabled={sharedWith.length >= MAX_GROUP_MEMBERS - 1}
            >
              {'\u{2795}'} Add a person
            </button>
            {needsPerson && (
              <p className="family-need" role="status">
                Add at least one person to share this trip with.
              </p>
            )}
          </div>
        )}
        {addingPerson && (
          <AddMemberSheet
            key={addSheetKey}
            title="Add someone to share this trip with"
            excludeUids={[user?.uid, ...sharedWith.map((p) => p.uid)].filter(Boolean)}
            alreadyText="They're already on this trip."
            onPick={async ({ uid, name }) => {
              setExtraPeople((cur) => (cur.some((p) => p.uid === uid) ? cur : [...cur, { uid, name }]));
              setAddingPerson(false);
            }}
            onClose={() => setAddingPerson(false)}
          />
        )}
      </div>

      {groupError && !creatingGroup && (
        <ErrorNotice
          message={friendlyError(groupError, "Couldn't start the Family Sharing trip. Try again.")}
          onRetry={startGroupTrip}
          compact
        />
      )}
      <button
        type="button"
        className="btn btn-primary btn-block"
        // Ticked friends are only sent once the friends list has loaded;
        // starting before that would make the trip without them.
        disabled={!canContinue || creatingGroup || (tripMode === 'group' && friendsLoading && selectedFriendList.length > 0)}
        onClick={
          tripMode === 'group'
            ? startGroupTrip
            : () => {
                setTripMode(null);
                if (topFirst) showTopLandmarks();
                navigate('/landmarks');
              }
        }
      >
        {tripMode === 'group'
          ? creatingGroup
            ? 'Starting…'
            : `${'\u{1F465}'} Start Family Sharing Trip ${'\u{2192}'}`
          : `Choose Landmarks ${'\u{2192}'}`}
      </button>
      </>
      )}
    </div>
  );
}
