import { reviewsSinceReset } from '../lib/tasteFields';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import LandmarkThumb from '../components/LandmarkThumb';
import { useAuth } from '../lib/AuthContext';
import { landmarkForRating } from '../lib/placeLandmarks';
import { getLandmark } from '../data/regions';
import { distanceMeters } from '../lib/geo';
import { useUnits } from '../lib/UnitsContext';
import { recentTravelMode } from '../lib/travelModes';
import TravelDistance from '../components/TravelDistance';
import { useFriends } from '../lib/FriendsContext';
import { useMyPhotos } from '../lib/MyPhotosContext';
import { useRatings } from '../lib/RatingsContext';
import { useTrip } from '../lib/TripContext';
import { useGeo } from '../lib/GeoContext';
import { effectiveTagScores, pickRegion, GLOBAL_TASTE, hasGlobalTaste } from '../lib/tagScores';
import { useMaprChat } from '../lib/MaprChatContext';
import MaprChatsPanel from '../components/MaprChatsPanel';
import MaprHome from '../components/MaprHome';
import MultiRegionSearch from '../components/MultiRegionSearch';
import DirectionsButton from '../components/DirectionsButton';
import MaprReplyText from '../components/MaprReplyText';
import { asksToPlanTrip, OPENING_PLANNER } from '../lib/maprIntents';
import { reverseLocality, quickLocality } from '../lib/geocode';
import { computeTasteConfidence, hasInsiderMode, votesAsReviews } from '../lib/tasteProfile';
import { readLocalFeedback } from '../lib/pickFeedback';
import { isVisitedReview } from '../lib/ratingFlow';
import { readSeen } from '../lib/maprRank/seenHistory.js';
import { composeTasteIntro, baselineToSyntheticReviews } from '../lib/tasteQuestions';
import { logPlanningEvent } from '../lib/timeSaved';
import DiscoveryStatsCard from '../components/DiscoveryStatsCard';
import TasteProfileCard from '../components/TasteProfileCard';
import GlassSheet from '../components/GlassSheet';
import { useReopenKey } from '../lib/glassMotion';
import { useMaprScore } from '../lib/useMaprScore';
import TasteNudgeCard from '../components/TasteNudgeCard';
import OnboardingBanner from '../components/OnboardingBanner';
import TripPlannerCard from '../components/TripPlannerCard';
import OnScreen from '../components/OnScreen';
import { makeSetId } from '../lib/setId';
import { useShownLogger } from '../lib/useShownLogger';
import { directionsStopFor } from '../lib/directionsStop';
import MaprRateCard from '../components/MaprRateCard';
import MaprGuideDownloads from '../components/MaprGuideDownloads';
import ProEntryRow from '../components/monetization/ProEntryRow';
import MaprTyping from '../components/MaprTyping';
import { markGuideShown, readGuidesShown, splitGuideLine } from '../lib/guideDownload';
import PickVoteButtons from '../components/PickVoteButtons';
import MaprStopRatings from '../components/ratings/MaprStopRatings';
import { useTopRatings } from '../lib/useTopRatings';
import { RATINGS_FLAGS } from '../lib/ratingSources';
import { usePickVotes } from '../lib/usePickVotes';
import { authHeaders } from '../lib/apiAuth';
import { friendlyError } from '../lib/friendlyError';
import { aiAllowed, aiConsent, aiFetchJson, setAiConsent, useAiConsent } from '../lib/aiConsent';
import MaprAiConsentSheet from '../components/MaprAiConsentSheet';
import ComposerLimit, { MAPR_MESSAGE_MAX, TOO_LONG_REPLY } from '../components/ComposerLimit';
import {
  runMaprActions,
  retryMaprAction,
  itinerarySummary,
  registerUndo,
  getUndo,
  forgetUndo,
  registerConversationStops,
  getConversationStops,
} from '../lib/maprActions';
import { listMyGroupTrips } from '../lib/groupTrips';
import { writePersisted } from '../lib/usePersistentState';
import { useToast } from '../lib/ToastContext';
import { API_BASE } from '../lib/apiBase';
import { tasteContextFor, normalizeRequestFor } from '../lib/requestFor';
import { safeHref } from '../lib/safeHref';
import { useListReveal } from '../lib/maskReveal';

// "You haven't told Mapr what you like yet" nudge -- shown once (per
// device/account) until either dismissed outright or satisfied by actually
// talking to Mapr or filling in Settings' taste intro. Per-uid so signing
// into a different account doesn't inherit another account's dismissal.
// How long the app waits for a Mapr reply before showing Try again: past
// the server's ~45 s budget (api/_lib/maprBudget.js), under Vercel's 60 s
// maxDuration, so it never waits on a reply the server already gave up on.
const MAPR_ABORT_MS = 55000;
const TASTE_NUDGE_DISMISSED_PREFIX = 'landmarkhunters.tasteNudgeDismissed.';
function isTasteNudgeDismissed(uid) {
  try {
    return localStorage.getItem(`${TASTE_NUDGE_DISMISSED_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}
function dismissTasteNudge(uid) {
  try {
    localStorage.setItem(`${TASTE_NUDGE_DISMISSED_PREFIX}${uid}`, '1');
  } catch {
    /* storage full/disabled -- non-fatal, nudge just won't stay dismissed */
  }
}

// The app's home screen -- the one thing people open every day. A live
// chat instead of a form: you type what you want in your own words, the AI
// replies conversationally, and it drops in real catalog stops when it has
// enough to go on. Follow-ups ("more nightlife", "skip that one") refine
// the same thread instead of starting over. Reads the same rating history
// (myReviews) and saved interests Mapr Picks does, so it's never guessing
// at a traveler's taste from nothing when it already knows.
// "near me", "nearby", "closest"...: the reply's places open closest first.
const NEAR_ME_ASK = /\b(near me|nearby|near here|around me|around here|close to me|closest|nearest|walking distance)\b/i;
// The ask behind the reply at index i. A general "what's near me?" gets a
// "What kind of place?" question with no places; the tapped answer ("Food")
// still belongs to that near-me ask, so look back past a reply with no stops.
function askedNearMe(messages, i) {
  let userTurns = 0;
  for (let j = i - 1; j >= 0 && userTurns < 2; j--) {
    const x = messages[j];
    if (x.role === 'user') {
      userTurns += 1;
      if (NEAR_ME_ASK.test(x.text || '')) return true;
    } else if (x.stops?.length) {
      return false;
    }
  }
  return false;
}

export default function Mapr() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isGuest } = useAuth();
  const { units } = useUnits();
  const { myProfile, profileFresh, myUsername } = useFriends();
  const toast = useToast();
  const { myPhotos } = useMyPhotos();
  const { myReviews, ratings: communityRatings } = useRatings();
  // How each reply's place cards are ordered: 'closest', 'rated' or 'mapr'
  // (the order Mapr gave). Unset means the default for that reply.
  const [stopSort, setStopSort] = useState({});
  const tripApi = useTrip();
  const { trip } = tripApi;
  // Your group trips, so Mapr can add to / rename / invite people to them.
  const [groupTrips, setGroupTrips] = useState([]);
  const loadGroupTrips = () => {
    if (!user) {
      setGroupTrips([]);
      return Promise.resolve([]);
    }
    return listMyGroupTrips(user.uid)
      .then((g) => {
        setGroupTrips(g);
        return g;
      })
      .catch(() => groupTrips);
  };
  useEffect(() => {
    loadGroupTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);
  // Marks one action result as undone (kept in the saved chat, so it stays
  // marked after leaving and coming back). chatId: the chat the result is
  // in -- an undo or retry can finish after you've switched chats.
  const markUndone = (msgId, idx, chatId = activeChat.id) =>
    setMessagesFor(chatId, (cur) =>
      cur.map((m) =>
        m.id === msgId ? { ...m, actionResults: m.actionResults.map((r, j) => (j === idx ? { ...r, undone: true } : r)) } : m
      )
    );

  const setActionResult = (msgId, idx, next, chatId = activeChat.id) =>
    setMessagesFor(chatId, (cur) =>
      cur.map((m) => (m.id === msgId ? { ...m, actionResults: m.actionResults.map((r, j) => (j === idx ? next : r)) } : m))
    );

  // setId -> how its picks are logged. Planner replies carry
  // { source: 'trip-planner', pickType, rankedIds }; plain chat is null.
  const liveSets = useRef(new Map());
  // A fresh answer's place cards come in, first six, once (maskReveal.js):
  // opacity only, since they sit in a chat bubble no cover could match. A
  // chat restored from before, a re-sort or a re-render never replays it.
  const listReveal = useListReveal();
  const logChat = useShownLogger({ uid: user?.uid, profile: myProfile, surface: 'chat', source: 'chat' });
  const logPlanner = useShownLogger({ uid: user?.uid, profile: myProfile, surface: 'mapr-tab', source: 'trip-planner' });
  const logStopShown = (m, idx, stop) => {
    if (m.role !== 'assistant' || !m.setId || !liveSets.current.has(m.setId)) return;
    const meta = liveSets.current.get(m.setId);
    const telemetry = rankTelemetry.current.get(`${stop.region}/${stop.id}`);
    const stopWithRank = { ...stop, rank: idx + 1, ...(telemetry ? { telemetry } : {}) };
    const requestFor = requestForSet.current.get(m.setId) || m.requestFor || null;
    if (meta) logPlanner(m.setId, [stopWithRank], { source: meta.source, pickType: meta.pickType, rankedIds: meta.rankedIds, requestFor });
    else logChat(m.setId, [stopWithRank], { requestFor });
  };

  // setId -> 'solo' | 'group': who the request behind each reply was for, so
  // the picks logged when its cards are shown carry requestFor.
  const requestForSet = useRef(new Map());
  // "region/id" -> Mapr Phase 1 telemetry the server sent for a chat stop.
  const rankTelemetry = useRef(new Map());
  const [retrying, setRetrying] = useState({});
  // The stops a reply's actions were resolved against. Kept in memory only,
  // so a chat reopened after a reload falls back to the stops saved on its
  // messages up to and including that reply (what the actions first saw).
  const stopsForRetry = (msgId) => {
    const registered = getConversationStops(msgId);
    if (registered.length) return registered;
    const end = messages.findIndex((m) => m.id === msgId);
    return end < 0 ? [] : messages.slice(0, end + 1).flatMap((m) => m.stops || []);
  };
  // Retries exactly the one action that failed -- no retyping the whole
  // request, and no repeating whatever else was in the same reply that
  // already went through.
  const retryAction = async (msgId, idx, { allowCreate = false } = {}) => {
    const key = `${msgId}:${idx}`;
    if (retrying[key]) return;
    const current = messages.find((m) => m.id === msgId)?.actionResults?.[idx];
    if (!current?.action) return;
    const chatId = activeChat.id;
    setRetrying((cur) => ({ ...cur, [key]: true }));
    try {
      const fresh = await retryMaprAction(current.action, {
        trip,
        tripApi,
        groupTrips: user ? await loadGroupTrips() : [],
        user,
        ownerName: myUsername || user?.displayName || 'Explorer',
        coords,
        conversationStops: stopsForRetry(msgId),
        onGroupsChanged: loadGroupTrips,
      }, { allowCreate });
      if (fresh.undo) registerUndo(key, fresh.undo);
      setActionResult(msgId, idx, {
        ok: fresh.ok,
        text: fresh.text,
        link: fresh.link || null,
        action: fresh.action,
        needsConfirm: !!fresh.needsConfirm,
      }, chatId);
    } catch (err) {
      toast.show(friendlyError(err, "That didn't go through. Try again."));
    } finally {
      setRetrying((cur) => {
        const next = { ...cur };
        delete next[key];
        return next;
      });
    }
  };
  const { coords, error: geoError } = useGeo();
  // The town for Mapr's context, looked up ahead of time, so sending a
  // message doesn't wait on it.
  const townKey = coords ? `${coords.lat.toFixed(2)},${coords.lng.toFixed(2)}` : '';
  useEffect(() => {
    if (!townKey) return;
    const [lat, lng] = townKey.split(',').map(Number);
    reverseLocality(lat, lng).catch(() => {});
  }, [townKey]);
  // The three answer buttons on each suggested place (Mapr tab planner and chat).
  const pickVotes = usePickVotes({ uid: user?.uid, origin: coords ? { lat: coords.lat, lng: coords.lng } : null });
  // Chat thread, city picks, planner-open state, cost total and busy all
  // live in MaprChatContext (above the router in App.jsx) instead of here
  // -- this screen unmounts like any other route the moment you tap over
  // to another tab, so anything kept as local state here was silently
  // wiped the moment you stepped away to check a landmark and came back.
  const {
    messages,
    setMessages,
    setMessagesFor,
    activeChat,
    activeProject,
    draft,
    setDraft,
    regions,
    setRegions,
    showPlanner,
    setShowPlanner,
    totalCost,
    setTotalCost,
    busy,
    setBusy,
    restored,
    dismissRestored,
    discardChat,
    synced,
    newChat,
    renameChat,
    chats = [],
    openChat,
  } = useMaprChat();
  // Google's ratings for the Top rated order (owner, 2026-12-15): only the
  // replies whose cards you switched to Top rated, and only their catalog
  // places, so nothing is asked until you tap it (the cards' own Google
  // lines ask as they scroll into view). Each place goes as its full catalog
  // entry, like the cards' lookups, so the server can match one it has no
  // Google ID for by name and spot; the answer is the same shared, memory-only
  // one (landmarkRatings.js). Signed out nothing is asked.
  const stopPlaces = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const m of messages) {
      if (stopSort[m.id] !== 'rated') continue;
      for (const s of m.stops || []) {
        if (s.external || !s.id || !s.region || seen.has(s.id)) continue;
        const lm = getLandmark(s.region, s.id);
        if (!lm) continue;
        seen.add(s.id);
        out.push({ ...lm, regionId: lm.regionId ?? s.region });
      }
    }
    return out;
  }, [messages, stopSort]);
  const stopGoogle = useTopRatings(stopPlaces, !!user && RATINGS_FLAGS.cardLine && stopPlaces.length > 0).live;
  // Arriving from a "shared a project with you" notification opens the list.
  const [chatsOpen, setChatsOpen] = useState(() => !!location.state?.openChats);
  // Used once: drop it from history so Back from a landmark (or a refresh)
  // doesn't pop the list open again, like openTripPlanner and ask below.
  useEffect(() => {
    if (location.state?.openChats) navigate(location.pathname, { replace: true, state: { ...location.state, openChats: false } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [renamingTitle, setRenamingTitle] = useState(null);
  const [editingIndex, setEditingIndex] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  // An edit in progress belongs to the chat it was started in.
  useEffect(() => {
    setEditingIndex(null);
    setEditDraft('');
  }, [activeChat.id]);
  const [regionOpen, setRegionOpen] = useState(false);
  // Pasted or uploaded picture (owner, 2026-12-26): previewed in the
  // composer, sent with the message, Mapr sees it. Downscaled on the
  // device so the request stays small.
  const [pastedImage, setPastedImage] = useState(null);
  const imageInputRef = useRef(null);
  const takeImageFile = async (file) => {
    if (!file || !file.type?.startsWith('image/')) return;
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      setPastedImage(canvas.toDataURL('image/jpeg', 0.72));
    } catch { /* a picture that will not load is simply not attached */ }
  };
  const onComposerPaste = (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
    if (file) { e.preventDefault(); takeImageFile(file); }
  };
  const [nudgeDismissed, setNudgeDismissed] = useState(false);
  const feedEndRef = useRef(null);
  const sendingRef = useRef(new Set());
  const regionBoxRef = useRef(null);

  const hasTasteInfo = !!(myProfile?.tasteIntro || myProfile?.swipeSummary || (myProfile?.tasteBaseline && Object.keys(myProfile.tasteBaseline).length));
  // profileFresh: don't nag "you haven't told Mapr what you like" off the
  // localStorage prefill -- until the real server read lands, the profile
  // can look empty when it isn't.
  const showTasteNudge = !!user && profileFresh && !hasTasteInfo && !nudgeDismissed && !isTasteNudgeDismissed(user.uid);
  const dismissNudge = () => {
    if (user) dismissTasteNudge(user.uid);
    setNudgeDismissed(true);
  };

  // Follow the conversation when a message arrives, the typing dots appear
  // or you switch chats -- not on every in-place update to an older message
  // (a suggested stop finishing its background setup), which used to yank
  // the page to the bottom while you were reading further up.
  useEffect(() => {
    // Instant, not smooth: sends are constant, so the feed just lands at
    // the newest message (frequency of use, §8).
    feedEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
  }, [messages.length, busy, activeChat.id]);

  // Plan Your Trip opened from the chat ("plan my trip for me" or Mapr's
  // open_planner): bring it into view. After the effect above, so the
  // feed's own jump to the newest message doesn't move it away again.
  const plannerRef = useRef(null);
  const [plannerAsk, setPlannerAsk] = useState(0);
  const openPlanner = () => {
    setShowPlanner(true);
    setPlannerAsk((n) => n + 1);
  };
  useEffect(() => {
    if (plannerAsk) plannerRef.current?.scrollIntoView?.({ behavior: 'auto', block: 'start' });
  }, [plannerAsk]);

  // A place Mapr found on the web isn't checkable-into or directions-ready
  // until it's a real landmark -- so the moment one shows up in a reply,
  // silently turn it into one the same way "rate a place you just left"
  // already does (landmarkForRating), instead of waiting for the traveler
  // to ask or tap. Best-effort: signed out, unverified email, or "couldn't
  // find it on the map" all just leave the stop tappable-to-retry with a
  // Source link -- nothing about the chat reply itself should ever break.
  //
  // Keyed by message id (not the message object itself): several stops on
  // the same reply resolve concurrently, and matching by object identity
  // meant whichever one landed last silently overwrote the others' updates
  // -- a message replaced by one update was no longer `===` the reference
  // a second in-flight update still held, so that second update's setState
  // matched nothing and was dropped. Matching by id is safe against that
  // no matter how many resolve out of order.
  //
  // `creatingPromisesRef` holds the in-flight promise per stop (not just a
  // "started" flag) so a tap on a card the background effect already
  // started creating awaits that same request instead of firing a second,
  // duplicate creation.
  const creatingPromisesRef = useRef(new Map());
  const [creatingKeys, setCreatingKeys] = useState(() => new Set());
  const stopKey = (msgId, idx, name) => `${msgId}:${idx}:${name}`;

  const ensureStopCreated = (m, idx, stop) => {
    if (stop.createdId) {
      return Promise.resolve({ id: stop.createdId, region: stop.createdRegion, lat: stop.lat, lng: stop.lng });
    }
    const key = stopKey(m.id, idx, stop.name);
    const existing = creatingPromisesRef.current.get(key);
    if (existing) return existing;

    setCreatingKeys((cur) => new Set(cur).add(key));
    // The AI research + web search behind this can genuinely take a while
    // -- but it must never look stuck forever if a request truly hangs, so
    // this gives up and shows a retryable failure after a bounded wait.
    const withTimeout = (p, ms) =>
      Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error('Timed out setting this up.')), ms))]);
    const promise = withTimeout(
      landmarkForRating({ name: stop.name, address: stop.address || stop.place }, { near: coords, user }),
      30000
    )
      .then((created) => {
        setMessagesFor(activeChat.id, (cur) =>
          cur.map((mm) =>
            mm.id === m.id
              ? {
                  ...mm,
                  stops: mm.stops.map((s, i) =>
                    i === idx
                      ? {
                          ...s,
                          createdId: created.id,
                          createdRegion: created.region || created.regionId,
                          lat: created.lat,
                          lng: created.lng,
                          images: created.images,
                          categories: created.categories,
                          hours: created.hours || null,
                          createFailed: false,
                        }
                      : s
                  ),
                }
              : mm
          )
        );
        return created;
      })
      .catch((err) => {
        setMessagesFor(activeChat.id, (cur) =>
          cur.map((mm) => (mm.id === m.id ? { ...mm, stops: mm.stops.map((s, i) => (i === idx ? { ...s, createFailed: true } : s)) } : mm))
        );
        throw err;
      })
      .finally(() => {
        creatingPromisesRef.current.delete(key);
        setCreatingKeys((cur) => {
          const next = new Set(cur);
          next.delete(key);
          return next;
        });
      });
    creatingPromisesRef.current.set(key, promise);
    return promise;
  };

  // Each stop is tried automatically once per visit to this screen: a stop
  // that fails (createFailed) is left for the traveler to tap, instead of
  // being retried on every message update (each try costs a Places lookup
  // and a Firestore write).
  const autoTriedRef = useRef(new Set());
  useEffect(() => {
    if (!user) return;
    for (const m of messages) {
      if (!m.stops?.length) continue;
      m.stops.forEach((stop, idx) => {
        if (!stop.external || stop.createdId) return;
        const key = stopKey(m.id, idx, stop.name);
        if (creatingPromisesRef.current.has(key) || autoTriedRef.current.has(key)) return;
        autoTriedRef.current.add(key);
        ensureStopCreated(m, idx, stop).catch(() => {});
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, user]);

  // Tapping any stop -- a resolved card or one still "found on the web" --
  // opens its landmark page. If it isn't created yet, waits on (or starts)
  // that creation first, and navigates from the resolved value directly
  // rather than the next render, so this never races the background effect.
  const openStop = async (m, idx, stop) => {
    if (!stop.external) {
      navigate(`/landmarks/${stop.region}/${stop.id}`);
      return;
    }
    if (stop.createdId) {
      navigate(`/landmarks/${stop.createdRegion}/${stop.createdId}`);
      return;
    }
    // Tapping a card that's already mid-creation (background effect or an
    // earlier tap) just awaits the same request below -- this toast is the
    // only feedback that tap needs, since the button itself can't visibly
    // change state twice in a row for the same thing.
    if (creatingKeys.has(stopKey(m.id, idx, stop.name))) {
      toast.show("I'm still setting this up. Hang tight.");
    }
    try {
      const created = await ensureStopCreated(m, idx, stop);
      navigate(`/landmarks/${created.region || created.regionId}/${created.id}`);
    } catch (err) {
      // Couldn't create it (signed out, unverified, not found on the map,
      // or timed out -- already reflected as createFailed) -- stays put,
      // Source link still works, tapping again retries.
      toast.show(friendlyError(err, "I couldn't open that place. Tap it again to retry."));
    }
  };

  // Consume the "open the planner" nav state once so it doesn't reopen on
  // every re-render or if you navigate back to Mapr again later. showPlanner
  // itself now lives in MaprChatContext (so it survives leaving and
  // returning to this tab on its own) -- this effect only ever turns it ON
  // when arriving via that specific nav state, never off, so it doesn't
  // clobber a planner you already had open from before.
  useEffect(() => {
    if (location.state?.openTripPlanner) {
      openPlanner();
      navigate(location.pathname, { replace: true, state: {} });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // "Ask Mapr about …" from a landmark's page: arrives with the question
  // and sends it straight away, once per navigation. If a reply is still
  // coming in, the question waits for it to finish instead of being dropped.
  const pendingAskRef = useRef(location.state?.ask || null);
  useEffect(() => {
    if (pendingAskRef.current) navigate(location.pathname, { replace: true, state: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const ask = pendingAskRef.current;
    if (!ask || busy) return;
    pendingAskRef.current = null;
    send(null, ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  // Mapr always opens on its home (owner, 2026-11-02), even with a chat
  // open; that chat is one tap away in Your recent chats. Arriving with a
  // question ("Ask Mapr about…") goes straight to the chat.
  const [homeOpen, setHomeOpen] = useState(() => !location.state?.ask);
  const [scoreOpen, setScoreOpen] = useState(false);
  // A tap on the orb while the sheet is still sliding out opens a fresh one.
  const [scoreKey, reopenScore] = useReopenKey();
  const maprScore = useMaprScore();
  const hasConversation = messages.some((m) => m.role === 'user');
  // Asking from the home while an older chat is open starts a new chat; the
  // question waits here and goes out once the new chat is up.
  const homeAskRef = useRef(null);
  // Mapr AI consent (src/lib/aiConsent.js): asked the first time Mapr opens,
  // and again whenever someone with it off asks Mapr something.
  const aiConsentAnswer = useAiConsent();
  const [consentOpen, setConsentOpen] = useState(() => aiConsent() === null);
  const pendingAiSendRef = useRef(null);
  useEffect(() => {
    const ask = homeAskRef.current;
    if (!ask || hasConversation || busy) return;
    homeAskRef.current = null;
    send(null, ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChat.id, hasConversation, busy]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (regionBoxRef.current && !regionBoxRef.current.contains(e.target)) setRegionOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const openLink = (link) => {
    if (link.regionId) writePersisted('itinerary.openRegion', link.regionId);
    navigate(link.to);
  };

  const toggleRegion = (r) => {
    setRegions((cur) => (cur.some((c) => c.id === r.id) ? cur.filter((c) => c.id !== r.id) : [...cur, r]));
  };

  // overrideText lets the trip planner card (or anything else) send a
  // message programmatically without going through the composer input.
  // retry resends the text of a failed turn: that user bubble is already in
  // the thread, so only the error bubble under it is swapped back out for
  // the typing indicator -- never a second copy of the same message.
  // Plan Your Trip with nothing changed since its last plan (same answers,
  // same spot within half a mile, same part of the day): show that plan
  // again instead of asking the AI for the same thing. Its itinerary
  // actions already ran the first time, so they aren't repeated.
  const replayPlan = (text, reply, logMeta = null, requestFor = 'solo') => {
    if (busy) return;
    const setId = makeSetId(user?.uid);
    liveSets.current.set(setId, logMeta);
    requestForSet.current.set(setId, requestFor);
    if (showTasteNudge) dismissNudge();
    if (restored) dismissRestored();
    setMessagesFor(activeChat.id, (cur) => [
      ...cur,
      { role: 'user', text, requestFor },
      { ...reply, id: `m${Date.now()}`, role: 'assistant', actionResults: [], fromCache: true, setId, requestFor },
    ]);
  };

  // onReply (optional) gets the finished assistant message, e.g. so the
  // trip planner can cache it and log its picks.
  // "Plan my trip for me" (owner, 2026-12-29): straight to Plan Your Trip,
  // with one Mapr line saying so. The same for Mapr's open_planner action.
  const openPlannerFromChat = (text, requestFor, typed) => {
    if (typed) {
      setDraft('');
      setPastedImage(null);
    }
    setMessagesFor(activeChat.id, (cur) => [
      ...cur,
      { role: 'user', text, requestFor },
      { id: `m${Date.now()}`, role: 'assistant', text: OPENING_PLANNER, raw: OPENING_PLANNER, stops: [], quickReplies: [], actionResults: [], requestFor },
    ]);
    openPlanner();
  };

  const doSend = async (e, overrideText, { retry = false, historyOverride, onReply, beforeSend, requestFor: requestForIn = 'solo', planner = false } = {}) => {
    e?.preventDefault();
    const requestFor = normalizeRequestFor(requestForIn);
    const image = overrideText == null ? pastedImage : null;
    const text = (overrideText ?? draft).trim() || (image ? 'What can you tell me about this picture?' : '');
    // sendingRef covers a second Enter/tap in the same tick, before `busy`
    // has re-rendered.
    if (!text || busy || sendingRef.current.has(activeChat.id)) return;
    beforeSend?.();
    // Plan Your Trip's own message ("Plan a trip for me. ...") comes with
    // planner: true and goes to Mapr as always.
    if (!planner && !retry && !image && asksToPlanTrip(text)) {
      openPlannerFromChat(text, requestFor, overrideText == null);
      return;
    }

    // Actually talking to Mapr about what you're into satisfies the taste
    // nudge just as well as filling in the Settings field does -- that's
    // the whole point of the nudge, so don't ask again once it's happened.
    if (showTasteNudge) dismissNudge();
    if (restored) dismissRestored();

    // The reply belongs to this chat even if you switch to another one
    // while it's coming in.
    const chatId = activeChat.id;
    sendingRef.current.add(chatId);
    const put = (u) => setMessagesFor(chatId, u);
    // historyOverride: editing an earlier message already truncated
    // `messages` in state, but that setState hasn't landed yet by the time
    // this runs in the same tick -- read from the override instead of the
    // (still-stale) `messages` closure so the edit doesn't briefly resurrect
    // the messages it just replaced.
    const startingMessages = historyOverride ?? messages;
    const base = retry && startingMessages.at(-1)?.error ? startingMessages.slice(0, -1) : startingMessages;
    const history = retry ? base : [...base, { role: 'user', text, requestFor, ...(image ? { image } : {}), ...(planner ? { fromPlanner: true } : {}) }];
    setMessages(history);
    // Only a typed message empties the composer; a quick reply or planner
    // message leaves whatever you'd started typing alone.
    if (overrideText == null) { setDraft(''); setPastedImage(null); }
    setBusy(true, chatId);

    try {
      // The AI only needs its own prior replies (not the canned local greeting)
      // plus every turn you typed, to keep following the thread.
      const payload = history
        .filter((m) => m.role === 'user' || m.raw)
        .map((m) => ({ role: m.role, content: m.role === 'assistant' ? m.raw : m.text }));

      // Same rating history Mapr Picks reads (myReviews/savedInterests) --
      // this chat should never have to say "I don't have any record of
      // your interests" when Profile clearly does.
      // Nothing from before "Reset what Mapr learned" (tasteFields.js).
      const reviews = Object.values(reviewsSinceReset(myReviews, myProfile?.tasteResetAt))
        .filter((r) => r.ratingTier)
        .map((r) => ({
          name: r.landmarkName,
          tier: r.ratingTier,
          // "Would you come back?", Mapr's strongest signal.
          wouldReturn: r.wouldReturn || null,
          // "What made it great?" / "What let it down?" in tap order (Mapr's aspect boost).
          lovedOrder: r.lovedOrder || [],
          dislikedOrder: r.dislikedOrder || [],
          categories: r.categories || [],
          highlights: r.highlights || [],
          // Folds in loveNotes -- the "why do you love this place" answers
          // from repeat visits -- alongside the rating's own comment.
          comment: [r.comment, ...(r.loveNotes || [])].filter(Boolean).join('. '),
          // For Mapr's ranking on the server (similar places, skipping visited ones).
          landmarkId: r.landmarkId,
          region: r.region || null,
          visited: isVisitedReview(r),
        }));
      // Insider Mode (src/lib/tasteProfile.js): unlocked once Mapr's own
      // leave-one-out predictions are actually confident about this
      // traveler's taste -- see computeTasteConfidence for what "confident"
      // means here. Recomputed per-send rather than read from a stored
      // value, so it's never stale. Includes the taste baseline picks
      // alongside real ratings, same as TasteProfileCard's own score.
      const confidenceInputs = [
        ...reviews,
        ...baselineToSyntheticReviews(myProfile?.tasteBaseline, myProfile?.tasteBaselineCategoryNotes),
        ...votesAsReviews(
          user ? readLocalFeedback(user.uid) : {},
          new Set([...Object.keys(myReviews), ...Object.values(myReviews).map((r) => r.landmarkId)])
        ),
      ];
      const insiderMode = requestFor === 'group' ? false : hasInsiderMode(computeTasteConfidence(confidenceInputs).confidence);
      // Learned per-category scores for the chat's cities (or wherever the
      // traveler is), plus the local clock, so the server can weigh
      // categories by the time a plan is for (tagScores.js TIME_SLOTS).
      const tagRegions = regions.length
        ? regions.map((reg) => reg.id)
        : [pickRegion({ origin: coords, fallbackRegions: [trip.activeRegion] })].filter(Boolean);
      // One overall taste (tagScores.GLOBAL_TASTE) is the same in every
      // city, so it goes once.
      const tagScoreSummary = Object.fromEntries(
        (hasGlobalTaste(myProfile) ? [GLOBAL_TASTE] : tagRegions)
          .slice(0, 3)
          .map((id) => [
            id,
            Object.fromEntries(
              Object.entries(effectiveTagScores(myProfile, id))
                .map(([tag, v]) => [tag, Math.round(v)])
                .filter(([, v]) => v !== 0)
            ),
          ])
          .filter(([, m]) => Object.keys(m).length)
      );
      // Where the traveler is right now, so "near me" works without asking.
      // The town lookup is best-effort and capped at a few seconds.
      const location = coords
        ? {
            lat: Math.round(coords.lat * 1e4) / 1e4,
            lng: Math.round(coords.lng * 1e4) / 1e4,
            accuracy: Math.round(coords.accuracy || 0),
            // Never holds the message more than a moment (prefetched below).
            label: await quickLocality(coords.lat, coords.lng),
          }
        : null;
      const now = new Date();
      const startedAt = performance.now();
      // Mapr answers inside its own ~45 s budget (api/_lib/maprBudget.js);
      // the app gives up at MAPR_ABORT_MS, still under the server's 60 s.
      const data = await aiFetchJson(`${API_BASE}/api/plan-ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({
          messages: payload,
          ...(image ? { image } : {}),
          // What this app version can show: {{place:N}} links in the reply,
          // and the city guide download buttons (api/_lib/cityGuides.js).
          caps: ['placeLinks', 'guideDownloads'],
          // Cities whose guides this device was already offered, for a
          // request the server can't keep that flag for itself.
          guidesShown: readGuidesShown(),
          regionIds: regions.map((r) => r.id),
          requestFor,
          // A group request sends none of the user's own taste (rating
          // history, interests, intro, tag scores, insider mode).
          ...tasteContextFor(requestFor, {
            reviews,
            interests: trip.savedInterests || [],
            tasteIntro: composeTasteIntro(myProfile),
            insiderMode,
            tagScoreSummary,
            swipeAnswers: myProfile?.swipeAnswers,
            tasteRemovedKinds: myProfile?.tasteRemovedKinds,
          }),
          // Mapr Phase 1 exploration on the server: account age and how often
          // each place has been shown to this user (device history).
          ...(requestFor === 'group' || !user
            ? {}
            : {
                maprContext: {
                  createdAtMs: myProfile?.createdAt?.seconds != null ? myProfile.createdAt.seconds * 1000 : null,
                  seen: Object.fromEntries(
                    Object.entries(readSeen(user.uid))
                      .sort((a, b) => (b[1].lastShownAt || 0) - (a[1].lastShownAt || 0))
                      .slice(0, 300)
                      .map(([id, s]) => [id, s.count || 0])
                  ),
                },
              }),
          itineraries: itinerarySummary(trip, tripApi, groupTrips),
          project: activeProject ? { name: activeProject.name, instructions: activeProject.instructions } : null,
          location,
          locationStatus: coords ? 'ok' : geoError ? 'unavailable' : 'pending',
          // How they're getting around right now and their units, so Mapr's
          // distances match the cards and its times match the mode (owner,
          // 2026-11-23).
          travelMode: recentTravelMode(),
          units,
          localNow: {
            day: now.getDay(),
            hour: now.getHours(),
            label: now.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' }),
          },
        }),
      }, { timeoutMs: MAPR_ABORT_MS });
      const generationMs = performance.now() - startedAt;
      // Time-saved tracking (src/lib/timeSaved.js): real generation time for
      // this reply, logged only when it actually produced stops -- a plain
      // back-and-forth reply with no stops didn't save anyone planning time.
      if (user && data.stops?.length) {
        logPlanningEvent(user.uid, { generationMs, stopsCount: data.stops.length }).catch(() => {});
      }

      let stops = data.stops || [];
      for (const [k, t] of Object.entries(data.ranking || {})) rankTelemetry.current.set(k, t);
      // A directions question answered with no card: look for the place on
      // the device too (it knows the places people added in the app).
      if (!stops.length) {
        const local = await directionsStopFor(text, coords);
        if (local) stops = [local];
      }
      // A compact record of what this reply actually said, fed back as this
      // turn's "content" next time so the AI remembers its own picks.
      // Run anything Mapr was asked to do (add to itinerary, rename, ...)
      // as this user, against everything suggested in the chat so far.
      const msgId = `m${Date.now()}`;
      let actionResults = [];
      // Mapr asked to open Plan Your Trip: the app does it, nothing to run.
      // Never from Plan Your Trip's own request.
      const actionsToRun = (data.actions || []).filter((a) => a?.type !== 'open_planner');
      if (!planner && actionsToRun.length !== (data.actions || []).length) openPlanner();
      if (actionsToRun.length) {
        const conversationStops = [...history.flatMap((m) => m.stops || []), ...stops];
        registerConversationStops(msgId, conversationStops);
        const results = await runMaprActions(actionsToRun, {
          trip,
          tripApi,
          groupTrips: user ? await loadGroupTrips() : [],
          user,
          ownerName: myUsername || user?.displayName || 'Explorer',
          coords,
          conversationStops,
          onGroupsChanged: loadGroupTrips,
        });
        actionResults = results.map((r, idx) => {
          if (r.undo) registerUndo(`${msgId}:${idx}`, r.undo);
          return { ok: r.ok, text: r.text, link: r.link || null, action: r.action, needsConfirm: !!r.needsConfirm };
        });
      }
      const raw =
        data.reply +
        (stops.length ? `\n(Suggested: ${stops.map((s) => s.name).join(', ')})` : '') +
        (actionResults.length
          ? `\n(Done in the app: ${actionResults
              .map((r) => (r.ok ? r.text : r.needsConfirm ? `waiting for the traveler to confirm: ${r.text}` : `failed: ${r.text}`))
              .join(' ')})`
          : '');
      // Short tappable answers to a clarifying question ("Something new" /
      // "Repeat a favorite") -- tapping one just sends that exact text, the
      // same as typing it, so the traveler never has to type a one-word
      // answer by hand.
      // setId ties this reply's stop cards together for recommendation_log;
      // liveSets (not saved with the chat) is what keeps a chat restored from
      // an earlier session from logging its old cards as shown again.
      const setId = makeSetId(user?.uid);
      requestForSet.current.set(setId, requestFor);
      // The one reply that recommends a city's guides carries them, for the
      // download buttons under it; this device remembers the city too.
      const guide = data.guide?.city && Array.isArray(data.guide.items) && data.guide.items.length ? data.guide : null;
      if (guide) markGuideShown(guide.city);
      // The app guides Mapr answered from (api/plan-ai.js), named under the reply.
      const guideSources = Array.isArray(data.guideSources) ? data.guideSources.filter((g) => g && typeof g.title === 'string').slice(0, 6) : [];
      const reply = { id: msgId, role: 'assistant', text: data.reply, stops, raw, quickReplies: data.quickReplies || [], actionResults, rate: data.rate || null, setId, requestFor, ...(guide ? { guide } : {}), ...(guideSources.length ? { guideSources } : {}) };
      let logMeta = null;
      if (onReply) {
        try {
          logMeta = onReply({ text: reply.text, stops, raw, quickReplies: reply.quickReplies, rate: reply.rate, ...(reply.guide ? { guide: reply.guide } : {}) }) || null;
        } catch {
          /* caching is best-effort */
        }
      }
      liveSets.current.set(setId, logMeta);
      put((cur) => [...cur, reply]);
      if (data.cost) setTotalCost((c) => c + data.cost);
    } catch (err) {
      // The user's message stays in the thread; this bubble explains what
      // went wrong in plain words and carries the text to resend. A signed-
      // out traveler gets the server's own "Sign in to use the AI features."
      // plus a way to go do that.
      const signIn = err.status === 401 || err.code === 'sign-in-required';
      // Too long (413): the server's own words are Mapr's answer, a normal
      // reply bubble with no Retry, since sending it again can't work.
      if (err.status === 413) {
        put((cur) => [
          ...cur,
          { role: 'assistant', text: err.userMessage || TOO_LONG_REPLY, stops: [], quickReplies: [], requestFor },
        ]);
        return;
      }
      put((cur) => [
        ...cur,
        {
          role: 'assistant',
          text: friendlyError(err, "I couldn't answer just now. Try again."),
          stops: [],
          error: true,
          retryText: text,
          requestFor,
          signIn,
        },
      ]);
    } finally {
      sendingRef.current.delete(chatId);
      setBusy(false, chatId);
    }
  };

  // Only Plan Your Trip asks "Just me" or "A group" (on its own last step), and
  // its answer arrives here as opts.requestFor. The choice applies to that one
  // request only; retrying a failed turn keeps its earlier answer.
  // Typed messages go straight out (Just me, so your taste is used). Only
  // Plan Your Trip asks "Who is this plan for?", on its own last step, and
  // passes the answer in as opts.requestFor.
  const send = (e, overrideText, opts = {}) => {
    e?.preventDefault();
    // Mapr AI not allowed yet (aiConsent.js): nothing is sent; the question
    // waits for the permission sheet's Allow.
    if (!aiAllowed()) {
      pendingAiSendRef.current = { overrideText, opts };
      setConsentOpen(true);
      return undefined;
    }
    return doSend(null, overrideText, opts);
  };

  // The Mapr AI permission sheet's answers. Allow sends whatever was waiting.
  const allowAi = () => {
    setAiConsent(true, { uid: user?.uid || null });
    setConsentOpen(false);
    const waiting = pendingAiSendRef.current;
    pendingAiSendRef.current = null;
    if (waiting) doSend(null, waiting.overrideText, waiting.opts);
  };
  const declineAi = () => {
    pendingAiSendRef.current = null;
    setConsentOpen(false);
    if (aiConsent() !== 'declined') setAiConsent(false, { uid: user?.uid || null });
  };
  const leaveConsent = () => {
    pendingAiSendRef.current = null;
    setConsentOpen(false);
  };
  const consentSheet = consentOpen ? <MaprAiConsentSheet onAllow={allowAi} onDecline={declineAi} onLeave={leaveConsent} /> : null;
  // Mapr AI turned off: one quiet line saying so, with a way back on.
  const aiOffNote =
    aiConsentAnswer === 'declined' ? (
      <div className="mapr-ai-off" role="status">
        <p style={{ margin: 0 }}>Mapr AI is off, so I can&apos;t answer here. Nothing you do is sent to an AI provider. The map, check-ins, guides and your itinerary still work.</p>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => setConsentOpen(true)}>
          Turn on Mapr AI
        </button>
      </div>
    ) : null;

  // Editing an earlier message discards it and everything that followed
  // (the old reply, and any turns after that), then sends the edited text
  // as a fresh turn -- a real "redo from here", not appending a correction
  // onto a thread that still has the old answer sitting in it.
  const editAndResend = async (idx, newText) => {
    const trimmed = newText.trim();
    if (!trimmed || busy) return;
    const truncated = messages.slice(0, idx);
    send(null, trimmed, {
      historyOverride: truncated,
      // An edited Plan Your Trip message is still the planner's: it goes to
      // Mapr, never back to the planner.
      planner: !!messages[idx]?.fromPlanner,
      beforeSend: () => {
        setMessagesFor(activeChat.id, truncated);
        setEditingIndex(null);
        setEditDraft('');
      },
    });
  };

  // Plan Your Trip sits right under Mapr's greeting, so people can either
  // tap it or just ask Mapr a question in the box below.
  const plannerBlock = (
    <div ref={plannerRef} className="mapr-planner-anchor">
      {showPlanner ? (
        <TripPlannerCard
          regions={regions}
          onSetRegions={setRegions}
          onToggleRegion={toggleRegion}
          onClearRegions={() => setRegions([])}
          onClose={() => setShowPlanner(false)}
          onPlan={(message, { cachedReply, onReply, logMeta, requestFor } = {}) => {
            setShowPlanner(false);
            if (cachedReply) replayPlan(message, cachedReply, logMeta, requestFor);
            else send(null, message, { onReply, requestFor: normalizeRequestFor(requestFor), planner: true });
          }}
        />
      ) : (
        <button type="button" className="btn btn-ghost btn-block" style={{ marginBottom: 12 }} onClick={() => setShowPlanner(true)}>
          {'\u{1F9ED}'} Plan Your Trip
        </button>
      )}
    </div>
  );

  // Mapr's home (owner mockup, 2026-11-02): when the tab opens, and whenever
  // there's no conversation yet (a new chat). Asking anything there starts
  // the chat on this tab.
  const atHome = messages.length <= 1 && !busy && !hasConversation;
  if (homeOpen || atHome) {
    return (
      <div className="mapr-home">
        <OnboardingBanner />
        {aiOffNote}
        {consentSheet}
        {showTasteNudge && <TasteNudgeCard onDone={dismissNudge} onDismiss={dismissNudge} />}
        <MaprHome
          avatarURL={myProfile?.avatarURL || null}
          regions={regions}
          onSetRegions={setRegions}
          draft={draft}
          onDraft={setDraft}
          busy={busy}
          onAsk={(text) => {
            setHomeOpen(false);
            if (hasConversation) {
              homeAskRef.current = text;
              setDraft('');
              newChat();
              return;
            }
            if (text === draft.trim()) send(null);
            else send(null, text);
          }}
          // Signed out, chats aren't synced: the one on this device is the
          // only recent chat. Chats you archived stay out of the list.
          chats={synced ? chats.filter((c) => !(c.archivedUids || []).includes(user?.uid)) : hasConversation ? [{ id: activeChat.id, title: activeChat.title || 'Your chat' }] : []}
          onOpenChat={(id) => {
            setHomeOpen(false);
            if (id !== activeChat.id) openChat(id);
          }}
          onSeeAllChats={
            synced
              ? () => {
                  setChatsOpen(true);
                  setHomeOpen(false);
                }
              : null
          }
          score={maprScore.pct}
          scoreEstimated={maprScore.estimated != null}
          onOrbTap={() => {
            setScoreOpen(true);
            reopenScore();
          }}
        >
          {showPlanner && plannerBlock}
          <DiscoveryStatsCard />
          {/* Mapr Pro (2026-12-31): one quiet row to the same paywall as
              Settings; iPhone app, signed in, not Pro, paywall on. */}
          <ProEntryRow uid={user?.uid || null} isGuest={isGuest} />
        </MaprHome>
        {chatsOpen && <MaprChatsPanel onClose={() => setChatsOpen(false)} />}
        {scoreOpen && (
          // Glass sheet: Close, the backdrop, Escape or a swipe down slide it
          // away; a pull up past the top rubber-bands. In place, not portaled,
          // as before (it sits in the Mapr screen's theme).
          <GlassSheet key={scoreKey} onClose={() => setScoreOpen(false)} className="mapr-score-sheet" portal={false} role="dialog" aria-label="Your Explorer Profile">
            {(dismiss) => (
              <>
                <TasteProfileCard />
                <button type="button" className="btn btn-ghost btn-block" onClick={() => dismiss()}>
                  Close
                </button>
              </>
            )}
          </GlassSheet>
        )}
      </div>
    );
  }

  return (
    <div className="chatlab">
      <OnboardingBanner />
      {aiOffNote}
      {consentSheet}
      <div className="chatlab-header">
        <button type="button" className="chatlab-orb chatlab-orb-home" aria-label="Back to Mapr home" title="Mapr home" onClick={() => setHomeOpen(true)} />
        <div className="chatlab-header-text">
          <h1 className="chatlab-title">
            Mapr <span className="mapr-ai-tag">AI</span>
          </h1>
          <p className="chatlab-tagline">Live trip planning</p>
        </div>
        <div className="chatlab-header-right">
          <div className="chatlab-region" ref={regionBoxRef}>
            <button type="button" className="chatlab-region-pill" onClick={() => setRegionOpen((o) => !o)}>
              {'\u{1F30D}'}{' '}
              {regions.length === 0
                ? 'Any city'
                : regions.length === 1
                ? regions[0].name
                : `${regions[0].name} +${regions.length - 1}`}
            </button>
            {regionOpen && (
              <div className="chatlab-region-popover">
                <MultiRegionSearch
                  selectedIds={regions.map((r) => r.id)}
                  onToggle={toggleRegion}
                  onClearAll={() => setRegions([])}
                  placeholder="Add a city…"
                />
              </div>
            )}
          </div>
          {totalCost > 0 && <span className="chatlab-cost">{'⚡'} ${totalCost.toFixed(4)}</span>}
        </div>
      </div>

      {synced && (
        <div className="mapr-chat-bar">
          <button type="button" className="mapr-chat-bar-btn" aria-label="Your chats" onClick={() => setChatsOpen(true)}>
            {'\u{2630}'}
          </button>
          {renamingTitle !== null ? (
            <form
              className="mapr-chat-bar-title"
              onSubmit={(e) => {
                e.preventDefault();
                renameChat(activeChat.id, renamingTitle).catch(() => {});
                setRenamingTitle(null);
              }}
            >
              <input
                autoFocus
                aria-label="Chat name"
                value={renamingTitle}
                maxLength={80}
                onChange={(e) => setRenamingTitle(e.target.value)}
                onBlur={(e) => e.currentTarget.form.requestSubmit()}
              />
            </form>
          ) : (
            <button
              type="button"
              className="mapr-chat-bar-title"
              title="Rename this chat"
              onClick={() => setRenamingTitle(activeChat.title)}
            >
              {activeProject && <span className="mapr-chat-bar-project">{'\u{1F4C1}'} {activeProject.name} /</span>}
              <span className="mapr-chat-title">{activeChat.title}</span>
              <span aria-hidden="true">{'\u{270F}\u{FE0F}'}</span>
            </button>
          )}
          <button
            type="button"
            className="mapr-chat-bar-btn"
            aria-label="New chat"
            title="New chat"
            onClick={() => newChat(activeChat.projectId)}
          >
            {'\u{2795}'}
          </button>
        </div>
      )}
      {chatsOpen && <MaprChatsPanel onClose={() => setChatsOpen(false)} />}

      {showTasteNudge && <TasteNudgeCard onDone={dismissNudge} onDismiss={dismissNudge} />}

      <DiscoveryStatsCard />
      <TasteProfileCard />

      <div className="chatlab-feed">
        {restored && messages.length > 1 && (
          <p className="draft-restored-note">
            Picked up your last conversation.
            <button type="button" onClick={discardChat}>
              {synced ? 'New chat' : 'Discard'}
            </button>
          </p>
        )}
        {messages.length === 0 && plannerBlock}
        {messages.map((m, i) => (
          <Fragment key={i}>
          <div className={`chatlab-msg ${m.role}`}>
            {m.role === 'assistant' && <div className="chatlab-avatar" />}
            <div className={`chatlab-bubble ${m.error ? 'error' : ''}`}>
              {/* Mapr's own replies are labeled as AI (not the app's local
                  lines or error notes). */}
              {m.role === 'assistant' && m.setId && !m.error && (
                <span className="mapr-ai-byline">
                  Mapr <span className="mapr-ai-tag">AI</span>
                </span>
              )}
              {m.role === 'user' && editingIndex === i ? (
                <form
                  className="chatlab-edit-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    editAndResend(i, editDraft);
                  }}
                >
                  <textarea
                    className="chatlab-edit-input"
                    aria-label="Edit your message"
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        editAndResend(i, editDraft);
                      }
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingIndex(null);
                      }
                    }}
                    autoFocus
                    rows={2}
                  />
                  <div className="chatlab-edit-actions">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingIndex(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={!editDraft.trim() || busy}>
                      Save & resend
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {m.role === 'assistant' && m.guide ? (
                    // The guides' recommendation, its own last paragraph.
                    (() => {
                      const [answer, line] = splitGuideLine(m.text);
                      return (
                        <>
                          <MaprReplyText text={answer} stops={m.stops} near={coords} />
                          {line && <p className="mapr-guide-line">{line}</p>}
                        </>
                      );
                    })()
                  ) : (
                    <>
                      {m.image && <img className="chatlab-msg-image" src={m.image} alt="Picture you sent Mapr" />}
                      {m.role === 'assistant' ? <MaprReplyText text={m.text} stops={m.stops} near={coords} /> : <p>{m.text}</p>}
                    </>
                  )}
                  {m.role === 'user' && !busy && (
                    <button
                      type="button"
                      className="chatlab-edit-btn"
                      title="Edit and resend this message"
                      onClick={() => {
                        setEditingIndex(i);
                        setEditDraft(m.text);
                      }}
                    >
                      {'\u{270F}\u{FE0F}'} Edit
                    </button>
                  )}
                </>
              )}
              {m.stops?.length > 0 && (() => {
                // Closest first by default when they asked for places near
                // them; tap Top rated to order by stars instead.
                const sortBy = stopSort[m.id] || (askedNearMe(messages, i) ? 'closest' : 'mapr');
                // Closest measures from where you are, else from the trip's
                // start (owner, 2026-12-15); with neither it says so below.
                const origin = coords || trip.startingCoords || null;
                const entries = m.stops.map((stop, idx) => {
                  const lm = !stop.external ? getLandmark(stop.region, stop.id) : null;
                  const sLat = stop.lat ?? lm?.lat;
                  const sLng = stop.lng ?? lm?.lng;
                  const meters = origin && Number.isFinite(sLat) && Number.isFinite(sLng) ? distanceMeters(origin.lat, origin.lng, sLat, sLng) : null;
                  const community = communityRatings?.[stop.createdId || stop.id];
                  // Top rated's order only (owner, 2026-12-15): Google's
                  // stars, its review count breaking a tie; a place found on
                  // the web uses the star Mapr found with it. The app's own
                  // average never moves a card. The card shows Google's line
                  // and the Landmark Hunters average, each labeled
                  // (MaprStopRatings).
                  const g = !stop.external ? stopGoogle[stop.id]?.google : null;
                  const google = g?.rating > 0 && g.count > 0 ? g : null;
                  const stars = google ? google.rating : stop.rating > 0 ? stop.rating : null;
                  const reviews = google ? google.count : 0;
                  return { stop, idx, meters, stars, reviews, community };
                });
                const far = (e) => (e.meters == null ? Infinity : e.meters);
                if (sortBy === 'closest') entries.sort((a, b) => far(a) - far(b) || a.idx - b.idx);
                // Rated first, most stars first, then most reviews; unrated
                // last, in Mapr's order.
                if (sortBy === 'rated') entries.sort((a, b) => (b.stars != null) - (a.stars != null) || (b.stars ?? 0) - (a.stars ?? 0) || b.reviews - a.reviews || a.idx - b.idx);
                const canSort = m.stops.length > 1;
                const cardReveal = listReveal(
                  `mapr:${m.setId || m.id}`,
                  entries.map(({ idx }) => `${m.id}-${idx}`),
                  { skip: !m.setId || !liveSets.current.has(m.setId), wait: Infinity, look: 'fade' }
                );
                return (
                <div className="chatlab-stops">
                  {canSort && (
                    <div className="chatlab-stop-sort" role="group" aria-label="Order these places">
                      {[
                        ['closest', 'Closest'],
                        ['rated', 'Top rated'],
                        ['mapr', "Mapr's order"],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={`btn btn-sm ${sortBy === key ? 'btn-primary' : 'btn-ghost'}`}
                          aria-pressed={sortBy === key}
                          onClick={() => setStopSort((cur) => ({ ...cur, [m.id]: key }))}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {canSort && sortBy === 'closest' && !origin && (
                    <p className="chatlab-stop-sort-note" role="status">
                      Turn on location or set a trip start to list the closest first.
                    </p>
                  )}
                  {entries.map(({ stop, idx, community }) => {
                    // Every card is tappable right away, whether it's a
                    // catalog stop, one Mapr already turned into a real
                    // landmark (createdId/createdRegion), or one still
                    // being turned into one -- tapping it starts/awaits
                    // that creation and opens it the moment it's ready
                    // instead of leaving it dead until some other flow
                    // (Directions -> Use Map -> back) happened to refresh it.
                    const key = stopKey(m.id, idx, stop.name);
                    const creating = creatingKeys.has(key);
                    const id = stop.createdId || stop.id;
                    const catalogLm = !stop.external ? getLandmark(stop.region, stop.id) : null;
                    const lat = stop.lat ?? catalogLm?.lat;
                    const lng = stop.lng ?? catalogLm?.lng;
                    const images = stop.images || catalogLm?.images;
                    const categories = stop.categories || catalogLm?.categories;
                    // The route distance by the way you're going, the number
                    // Mapr's own answers give too (TravelDistance).
                    const distance = coords && Number.isFinite(lat) && Number.isFinite(lng) ? <TravelDistance place={{ lat, lng }} origin={coords} /> : null;
                    const resolved = !stop.external || !!stop.createdId;
                    // Not a landmark yet: say so until it is (or fails).
                    const loading = creating || (!resolved && !stop.createFailed && !!user);
                    const voteRegion = stop.createdRegion || stop.region;
                    // "Not for me" takes the card out of the reply.
                    if (id && pickVotes.removed.has(id)) return null;

                    return (
                      <OnScreen
                        key={`${m.id}-${idx}`}
                        className={`chatlab-stop-card ${cardReveal(`${m.id}-${idx}`)?.className || ''}`}
                        style={cardReveal(`${m.id}-${idx}`)?.style}
                        onAnimationEnd={cardReveal(`${m.id}-${idx}`)?.onAnimationEnd}
                        onSeen={() => logStopShown(m, idx, stop)}
                      >
                        <button
                          type="button"
                          className="chatlab-stop-card-main"
                          onClick={() => openStop(m, idx, stop)}
                        >
                          {resolved ? (
                            <LandmarkThumb landmark={{ id, name: stop.name, lat, lng, images, categories, source: stop.source || catalogLm?.source }} size={64} myPhoto={myPhotos[id]?.[0]} />
                          ) : (
                            <div className="chatlab-stop-globe">{loading ? '\u{23F3}' : '\u{1F310}'}</div>
                          )}
                          <div className="chatlab-stop-text">
                            <strong>
                              {stop.name}
                              {!resolved && stop.place ? ` (${stop.place})` : ''}
                            </strong>
                            {stop.address && <span className="chatlab-stop-address">{'\u{1F4CD}'} {stop.address}</span>}
                            {(distance || loading) && (
                              <span className="chatlab-stop-meta">
                                {loading ? <span>Loading card, please wait a moment…</span> : <span>{distance}</span>}
                              </span>
                            )}
                            {/* Google's line (catalog stops) and the Landmark Hunters
                                average, never an unlabeled star (owner, 2026-12-08). */}
                            <MaprStopRatings landmark={catalogLm ? { ...catalogLm, regionId: catalogLm.regionId ?? stop.region } : null} community={community} />
                            <span>{stop.reason}</span>
                            {stop.createFailed && <span className="chatlab-stop-address">I couldn't open this one. Tap to try again, or use Directions below.</span>}
                          </div>
                        </button>
                        <div className="chatlab-stop-links" onClick={(e) => e.stopPropagation()}>
                          <DirectionsButton
                            name={stop.name}
                            lat={Number.isFinite(lat) ? lat : undefined}
                            lng={Number.isFinite(lng) ? lng : undefined}
                            query={!Number.isFinite(lat) || !Number.isFinite(lng) ? [stop.name, stop.address || stop.place].filter(Boolean).join(', ') : undefined}
                            near={coords}
                            className="chatlab-stop-link-btn"
                          >
                            Directions
                          </DirectionsButton>
                          {/* Where a searched place was found, like a web answer's source. */}
                          {stop.external && /^https?:\/\//.test(stop.url || '') && (
                            <a href={safeHref(stop.url)} target="_blank" rel="noopener noreferrer" className="chatlab-stop-link-btn chatlab-stop-source">
                              Source
                            </a>
                          )}
                        </div>
                        {user && resolved && id && voteRegion && (
                          <PickVoteButtons
                            name={stop.name}
                            vote={pickVotes.votes[id]}
                            onVote={(v) =>
                              pickVotes.vote(
                                { id, region: voteRegion, name: stop.name, categories: categories || [] },
                                v,
                                { requestFor: requestForSet.current.get(m.setId) || m.requestFor || null }
                              )
                            }
                            onRetry={() => pickVotes.retry(id)}
                          />
                        )}
                      </OnScreen>
                    );
                  })}
                </div>
                );
              })()}
              {m.rate && <MaprRateCard place={m.rate} />}
              {m.role === 'assistant' && m.guideSources?.length > 0 && (
                <p className="mapr-guide-source">
                  Guides I read for this: {m.guideSources.map((g) => (g.city ? `${g.title} (${g.city})` : g.title)).join(', ')}
                </p>
              )}
              {m.role === 'assistant' && m.guide && <MaprGuideDownloads guide={m.guide} />}
              {m.error && m.retryText && i === messages.length - 1 && !busy && (
                <div className="chatlab-error-actions">
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => send(null, m.retryText, { retry: true, requestFor: m.requestFor })}>
                    {'\u{1F504}'} Try again
                  </button>
                  {m.signIn && !user && (
                    <Link to="/profile" className="btn btn-sm btn-primary">
                      Sign in
                    </Link>
                  )}
                </div>
              )}
              {/* Only on the latest message, and only while nothing else is
                  in flight -- an older question's quick replies would be
                  answering a turn the conversation has already moved past. */}
              {m.actionResults?.length > 0 && (
                <div className="mapr-actions">
                  {m.actionResults.map((r, idx) => {
                    const key = `${m.id}:${idx}`;
                    const canUndo = r.ok && !r.undone && getUndo(key);
                    if (r.needsConfirm) {
                      return (
                        <div key={key} className="mapr-action confirm">
                          <span>
                            {r.declined ? `\u{1F6AB} Not created: ${r.text}` : `\u{1F4DD} ${r.text}`}
                          </span>
                          {!r.declined && (
                            <span className="mapr-action-buttons">
                              <button
                                type="button"
                                disabled={!!retrying[key]}
                                onClick={() => retryAction(m.id, idx, { allowCreate: true })}
                              >
                                {retrying[key] ? 'Creating…' : 'Create it'}
                              </button>
                              <button type="button" disabled={!!retrying[key]} onClick={() => setActionResult(m.id, idx, { ...r, declined: true })}>
                                No thanks
                              </button>
                            </span>
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={key} className={`mapr-action ${r.ok ? 'ok' : 'failed'}`}>
                        <span>
                          {r.ok ? (r.undone ? '\u{21A9}\u{FE0F}' : '\u{2705}') : '\u{26A0}\u{FE0F}'} {r.undone ? `Undone: ${r.text}` : r.text}
                        </span>
                        <span className="mapr-action-buttons">
                          {r.ok && r.link && !r.undone && (
                            <button type="button" onClick={() => openLink(r.link)}>
                              Open
                            </button>
                          )}
                          {!r.ok && r.action && (
                            <button type="button" disabled={!!retrying[key]} onClick={() => retryAction(m.id, idx)}>
                              {retrying[key] ? 'Trying…' : 'Try again'}
                            </button>
                          )}
                          {canUndo && (
                            <button
                              type="button"
                              onClick={async () => {
                                const chatId = activeChat.id;
                                try {
                                  await getUndo(key)();
                                  forgetUndo(key);
                                  markUndone(m.id, idx, chatId);
                                } catch (err) {
                                  toast.show(friendlyError(err, "Couldn't undo that. Try again."));
                                }
                              }}
                            >
                              Undo
                            </button>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
              {m.quickReplies?.length > 0 && i === messages.length - 1 && !busy && (
                <div className="chatlab-quick-replies">
                  {m.quickReplies.map((qr, qi) => (
                    <button key={`${qi}-${qr}`} type="button" onClick={() => send(null, qr)}>
                      {qr}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          {i === 0 && plannerBlock}
          </Fragment>
        ))}
        {busy && (
          <div className="chatlab-msg assistant">
            <div className="chatlab-avatar" />
            <MaprTyping />
          </div>
        )}
      </div>

      <div className="action-bar-spacer" />
      {/* After the spacer, so scrolling to the newest message leaves it above the fixed composer. */}
      <div ref={feedEndRef} style={{ scrollMarginBottom: 70 }} />
      <form className="fixed-action-bar chatlab-composer" onSubmit={send}>
        {pastedImage && (
          <div className="fixed-action-bar-inner chatlab-paste-preview">
            <img src={pastedImage} alt="Picture ready to send to Mapr" />
            <button type="button" onClick={() => setPastedImage(null)} aria-label="Remove picture">Remove</button>
          </div>
        )}
        <div className="fixed-action-bar-inner chatlab-composer-inner">
          <button type="button" className="chatlab-attach" onClick={() => imageInputRef.current?.click()} aria-label="Add a picture">{'\u{1F4F7}'}</button>
          <input ref={imageInputRef} type="file" accept="image/*" hidden aria-label="Upload a picture" onChange={(e) => { takeImageFile(e.target.files?.[0]); e.target.value = ''; }} />
          <input
            type="text"
            name="mapr-message"
            aria-label="Message Mapr"
            enterKeyHint="send"
            value={draft}
            onChange={(e) => setDraft(e.target.value.slice(0, MAPR_MESSAGE_MAX))}
            onPaste={onComposerPaste}
            placeholder="Tell it what you're up for…"
            maxLength={MAPR_MESSAGE_MAX}
            autoComplete="off"
            autoCapitalize="off"
          />
          <button type="submit" className="chatlab-send" disabled={busy || (!draft.trim() && !pastedImage)} aria-label="Send">
            {'\u{27A4}'}
          </button>
        </div>
        <div className="fixed-action-bar-inner">
          <ComposerLimit length={draft.length} />
        </div>
      </form>
    </div>
  );
}
