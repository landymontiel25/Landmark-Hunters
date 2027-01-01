import { queueCheckinPhoto, PHOTO_QUEUED_MESSAGE, RATING_PHOTO_QUEUED_MESSAGE } from '../lib/photoQueue';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { goBack } from '../lib/goBack';
import { bulletText } from '../lib/factBullets';
import { canonicalLandmarkId, getLandmark, getRegion, INTERESTS, legacyLandmarkIds } from '../data/regions';
import { getCustomLandmark, reportCustomLandmark, deleteCustomLandmark } from '../lib/customLandmarks';
import { ensurePlacePacks, isPlacePackId, usePlacePacksVersion } from '../lib/placePacks';
import { useAdminMode } from '../lib/AdminModeContext';
import { useLandmarkEdits } from '../lib/LandmarkEditsContext';
import { isAdmin } from '../lib/admins';
import AdminEditLandmarkPanel from '../components/AdminEditLandmarkPanel';
import AdminEditBuiltInPanel from '../components/AdminEditBuiltInPanel';
import { blockUser, listBlockedUsers } from '../lib/blocks';
import { useTrip } from '../lib/TripContext';
import { useCheckIn } from '../lib/useCheckIn';
import { useRatings } from '../lib/RatingsContext';
import { useMyPhotos } from '../lib/MyPhotosContext';
import { useFriends } from '../lib/FriendsContext';
import {
  submitReview,
  getMyReview,
  getLandmarkReviews,
  reportReview,
  deleteMyReview,
  ratingDraftKey,
  MAX_REVIEW_PHOTOS,
} from '../lib/reviews';
import { isRateable, tierById } from '../lib/ratingFlow';
import {
  getMyCheckin,
  getVisitCount,
  addCheckinPhoto,
  removeCheckinPhoto,
  updateCheckinTimestamp,
  MAX_CHECKIN_PHOTOS,
} from '../lib/leaderboard';
import { getLandmarkPhotos, addLandmarkPhoto, removeLandmarkPhoto } from '../lib/landmarkPhotos';
import { regionTimezone, tzAbbrev, toZonedInputValue, fromZonedInputValue } from '../lib/timezones';
import RatingFlow from '../components/RatingFlow';
import { RATING_QUEUED_MESSAGE, RATING_QUEUED_PHOTOS_MESSAGE, RATING_QUEUED_WITH_PHOTOS_MESSAGE } from '../lib/ratingQueue';
import MyCommentEditor from '../components/MyCommentEditor';
import LandmarkPostcard from '../components/LandmarkPostcard';
import { useHeroName } from '../lib/viewTransition';
import Lightbox from '../components/Lightbox';
import { commonsCreditFor } from '../components/CommonsCredit';
import ReviewReplies from '../components/ReviewReplies';
import CheckInButton from '../components/CheckInButton';
import RatingsSection from '../components/ratings/RatingsSection';
import HeaderRating from '../components/ratings/HeaderRating';
import VerifiedVisitBadge from '../components/ratings/VerifiedVisitBadge';
import { sortReviewsVerifiedFirst } from '../lib/verifiedVisitSort';
import { useLandmarkRatings } from '../lib/useLandmarkRatings';
import { RATING_PRIORITY } from '../lib/landmarkRatings';
import TipsSection from '../components/tips/TipsSection';
import { MallStoresSection } from '../components/MallStores';

// "From people who went" (tips from other visitors) is hidden on a landmark's
// page (owner, 2026-11-18): there aren't enough tips yet. Nothing takes its
// place. Tips are still written after a verified check-in.
const SHOW_TIPS_SECTION = false;
import DirectionsButton from '../components/DirectionsButton';
import { success as hapticSuccess } from '../lib/haptics';
import { usePulseOnChange } from '../lib/pulse';
import ShareLandmarkButton from '../components/ShareLandmarkButton';
import ShareHuntCardButton from '../components/ShareHuntCardButton';
import PlaceGlance from '../components/PlaceGlance';
import { addRecentlyViewed } from '../lib/recentlyViewed';
import LandmarkQuizButton from '../components/LandmarkQuizButton';
import SaveLandmarkButton, { ItinerarySheet } from '../components/SaveLandmarkButton';
import { useReopenKey } from '../lib/glassMotion';
import PhotoOfferCard from '../components/PhotoOfferCard';
import FavoriteNoteCard from '../components/FavoriteNoteCard';
import { useConfirm } from '../components/ConfirmSheet';
import { logMyReport } from '../lib/myReports';
import { loadHiddenPeople, reportContent } from '../lib/safetyApi';
import { HELD_MESSAGE } from '../lib/textFilter';
import { missionOf } from '../lib/missions';
import { communityPhotoId, getCommunityPhoto, isSharablePhotoUrl, photoOfferDeclined, removeCommunityPhotoIfMine } from '../lib/communityPhotos';
import { forgetPlacePhoto, loadPlacePhoto } from '../lib/placePhoto';
import AdmissionTag from '../components/AdmissionTag';
import { isPermanentlyClosed } from '../lib/closedPlace';
import { pickPhoto } from '../lib/imageUtils';
import { LandmarkDetailSkeleton, Skeleton, SkeletonList } from '../components/Skeleton';
import ErrorNotice from '../components/ErrorNotice';
import { friendlyError } from '../lib/friendlyError';
import { useToast, runOptimistic } from '../lib/ToastContext';
import { claimPhotoBonusAndTell, photoButtonLabel, usePhotoBonusOpen } from '../lib/photoBonus';
import { claimLandmarkBonusAndTell } from '../lib/landmarkBonus';
import MissionPanel from '../components/MissionPanel';
import { isRealCheckin } from '../lib/realCheckin';
import { clearPersisted } from '../lib/usePersistentState';
import { useDisagreementAsk } from '../lib/useDisagreementAsk';
import { safeHref } from '../lib/safeHref';
import { scrollBehavior } from '../lib/scrollMotion';

const CATEGORY_LABEL = Object.fromEntries(INTERESTS.map((i) => [i.id, i.label]));

// Newest-added check-in photo first: photoURLs is stored oldest->newest
// (each add appends via arrayUnion), so this reverses it before it ever
// gets prepended onto myPhotos -- the photo you most recently added stays
// the landmark's lead photo, not whichever you added first. Folds in the
// legacy single photoURL field too, if it isn't already among photoURLs.
function checkinPhotosNewestFirst(checkin) {
  const photos = [...(checkin?.photoURLs || [])].reverse();
  if (checkin?.photoURL && !photos.includes(checkin.photoURL)) photos.push(checkin.photoURL);
  return photos;
}

// "Tuesday, Sep 15 at 3:47 PM"
function fmtCheckinTime(seconds) {
  const d = new Date(seconds * 1000);
  const day = d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `${day} at ${time}`;
}

const FACTS_PREVIEW = 5;

// History entries whose "open at the Stores list" (a mall's "{n} stores" line
// on the map) has been done, and how long before it checks the list is still
// at the top.
const STORES_FOCUSED = new Set();
const STORES_RECHECK_MS = 600;

// "miamiherald.com" for a fact's source link.
function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

// Keyed by landmark so stepping between landmarks (the check-in gallery's
// ‹ › buttons navigate with `replace`, which keeps this same screen mounted)
// starts every one fresh. Without it the previous landmark's rating, photos,
// check-in and reviews lingered on the next one -- loadMyReview() returns
// early when there's no review, leaving the old state in place.
export default function LandmarkDetail() {
  const { region, id } = useParams();
  const location = useLocation();
  // A link shared before a landmark was renamed (washington-square-park ->
  // washington-square-park-sf) opens the landmark, not "couldn't find".
  const canonical = canonicalLandmarkId(id, region);
  if (canonical !== id) {
    return <Navigate replace to={`/landmarks/${region}/${canonical}`} state={location.state} />;
  }
  return <LandmarkDetailBody key={`${region}/${id}`} />;
}

function LandmarkDetailBody() {
  const { region: regionId, id } = useParams();
  const navigate = useNavigate();
  // A card's photo that was tapped grows into this one (viewTransition.js).
  const heroName = useHeroName();
  // Set when you arrived from a check-ins gallery: the gallery's full order
  // plus this landmark's position in it, so the header can offer ‹ › to
  // step through your check-ins one by one.
  const location = useLocation();
  const checkinNav = location.state?.checkinNav || null;
  // Set when you arrived from a "tagged you in their rating" notification:
  // the rating to scroll to and highlight once the comments load.
  const focusReviewId = location.state?.focusReviewId || null;
  // Set when you arrived from a mall's "{n} stores" line on the map: the
  // page opens scrolled to its Stores section.
  const focusStores = location.state?.focus === 'stores';
  const navPrev = checkinNav && checkinNav.index > 0 ? checkinNav.sequence[checkinNav.index - 1] : null;
  const navNext =
    checkinNav && checkinNav.index < checkinNav.sequence.length - 1 ? checkinNav.sequence[checkinNav.index + 1] : null;
  const stepCheckin = (delta) => {
    const index = checkinNav.index + delta;
    const target = checkinNav.sequence[index];
    if (!target) return;
    window.scrollTo(0, 0);
    navigate(`/landmarks/${target.regionId}/${target.landmarkId}`, {
      replace: true,
      state: { checkinNav: { ...checkinNav, index } },
    });
  };
  const { trip, removeLandmark, getRegionSelection, updateTrip, setMapFocus, setMapFocusPoint } = useTrip();
  const { user, firebaseEnabled, claimedMap, checkinTick = 0, checkingIn, checkIn, presenceResult } = useCheckIn();
  const { adminMode } = useAdminMode();
  const { applyEdit, reload: reloadLandmarkEdits } = useLandmarkEdits();
  const region = getRegion(regionId);
  const packsVersion = usePlacePacksVersion();
  const staticLandmark = getLandmark(regionId, id);
  // Not in the built-in catalog -- might be a user-submitted one from
  // "Add Landmark" on the map, so fetch it from Firestore by the same id.
  const [customLandmark, setCustomLandmark] = useState(null);
  const [customLoading, setCustomLoading] = useState(!staticLandmark);
  // A failed fetch (offline, server hiccup) is NOT the same as "no such
  // landmark" -- it gets its own Try again state instead of a dead end.
  const [customError, setCustomError] = useState(null);
  const [customAttempt, setCustomAttempt] = useState(0);

  useEffect(() => {
    if (staticLandmark) {
      setCustomLoading(false);
      return;
    }
    let cancelled = false;
    setCustomLoading(true);
    setCustomError(null);
    if (isPlacePackId(id)) {
      // An imported place: it arrives with the place chunks, not Firestore.
      ensurePlacePacks().then((ok) => {
        if (cancelled) return;
        if (!ok && !getLandmark(regionId, id)) setCustomError(new Error('Could not load this place.'));
        setCustomLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }
    getCustomLandmark(id)
      .then((l) => {
        if (cancelled) return;
        setCustomLandmark(l);
        setCustomLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setCustomError(e);
        setCustomLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, regionId, staticLandmark, customAttempt, packsVersion]);

  // A custom landmark that's gone (its owner deleted it) must not linger as an
  // invisible stop in this device's itinerary for that city.
  const customGone = !staticLandmark && !customLoading && !customError && !customLandmark;
  useEffect(() => {
    if (customGone && id && getRegionSelection(regionId).includes(id)) removeLandmark(id, regionId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customGone, id, regionId]);

  // Memoized so it's referentially stable across renders once resolved --
  // several effects below key off "landmark changed" (e.g. the one-shot map
  // focus point on first open), which would misfire on every render otherwise
  // since the custom-landmark branch would build a brand-new object each time.
  const landmark = useMemo(
    () =>
      (staticLandmark && applyEdit(staticLandmark)) ||
      (customLandmark && {
        ...customLandmark,
        regionId: customLandmark.region,
        categories: customLandmark.categories || [],
        images: customLandmark.images || [],
        facts: customLandmark.facts || [],
        free: customLandmark.free ?? true,
        typicalMinutes: customLandmark.typicalMinutes ?? 15,
      }),
    [staticLandmark, customLandmark, applyEdit]
  );
  const { ratings, myReviews, reload: reloadRatings } = useRatings();
  // Your own photos across the app (MyPhotosContext): what CheckInReview
  // reloads once a check-in photo is up, so the hero picks it up here too.
  const { myPhotos: contextPhotos, reload: reloadMyPhotos } = useMyPhotos();
  const { myUsername, friendUids, reload: reloadFriends } = useFriends();
  const toast = useToast();
  const { confirm, node: confirmNode } = useConfirm();
  // For the one-time place bonus asked from the check-in loader below,
  // without making the loader re-run when the toast functions change.
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const { ask: askDisagreement, node: disagreementNode } = useDisagreementAsk();
  // myRating: live RatingFlow payload (null until a tier's picked).
  // savedRating: what's already on file, to pre-fill on an edit.
  const [myRating, setMyRating] = useState(null);
  const [savedRating, setSavedRating] = useState(null);
  // Your review doc's server-written verifiedVisit (true only), for the
  // badge on "Your rating". Kept apart from savedRating, which pre-fills
  // the rating flow and must not carry it.
  const [myVerifiedVisit, setMyVerifiedVisit] = useState(false);
  // Your own check-in doc here (for "Checked in: Tuesday, Sep 15 at 3:47 PM").
  const [myCheckin, setMyCheckin] = useState(null);
  const [visitCount, setVisitCount] = useState(0);
  // Admin Mode: editing this check-in's date/time, same as editing the
  // landmark's own fields above.
  const [editingCheckinDate, setEditingCheckinDate] = useState(false);
  const [checkinDateValue, setCheckinDateValue] = useState('');
  const [checkinDateSaving, setCheckinDateSaving] = useState(false);
  const [checkinDateError, setCheckinDateError] = useState('');
  const [myPhotos, setMyPhotos] = useState([]);
  // Photos you just removed here: hidden from the hero until
  // MyPhotosContext's reload (which still lists them) catches up.
  const [goneUrls, setGoneUrls] = useState([]);
  const myCheckinRef = useRef(myCheckin);
  myCheckinRef.current = myCheckin;
  // "My Photos" panel -- your own check-in gallery, addable/removable
  // anytime after checking in, independent of the star rating below.
  const [checkinPhotoBusy, setCheckinPhotoBusy] = useState(false);
  const [savedPhotos, setSavedPhotos] = useState([]);
  const [checkinPhotoError, setCheckinPhotoError] = useState(null);
  // The photo whose upload just failed, kept so Try again doesn't make you
  // pick it all over again.
  const [failedCheckinPhoto, setFailedCheckinPhoto] = useState(null);
  const [photoFiles, setPhotoFiles] = useState([]);
  // Photos already saved on my review: new ones append, 3 total at most.
  const [reviewPhotoCount, setReviewPhotoCount] = useState(0);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  // Release whatever preview blob URLs are still showing when the page
  // unmounts (each holds the full photo in memory until revoked).
  const photoPreviewsRef = useRef(photoPreviews);
  useEffect(() => {
    photoPreviewsRef.current = photoPreviews;
  }, [photoPreviews]);
  useEffect(() => () => photoPreviewsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState(null);
  const [saveError, setSaveError] = useState(null);
  // True right after a successful save: the button itself reads "Rating
  // submitted!" until the user changes something in the flow again.
  const [submitted, setSubmitted] = useState(false);
  // That button pulses once as it turns to "Rating submitted!" (full width,
  // so a smaller scale). The buzz fires in handleSubmitReview.
  const submitBtnRef = useRef(null);
  usePulseOnChange(submitBtnRef, submitted, { scale: 1.04 });
  // Whether that save was an edit of an existing rating vs. a first-time
  // one -- captured at save time since savedRating itself flips true
  // immediately after ANY save, first-time included.
  const [justEdited, setJustEdited] = useState(false);
  const [reviews, setReviews] = useState([]);
  // Your own comment on this place (with or without a rating), for the
  // editor at the top of Comments. null until loaded.
  const [myComment, setMyComment] = useState(null);
  // You left a rating or comment here (possibly via Rate a Landmark, with
  // no check-in) -- that's yours to edit too.
  const [hasMyReview, setHasMyReview] = useState(false);
  // Bumped when the comment is edited on its own, so the rating flow below
  // remounts with it instead of later saving its older copy back.
  const [commentRev, setCommentRev] = useState(0);
  // 'loading' only for the first fetch (skeleton); later refreshes after a
  // save/delete happen quietly behind the list that's already showing.
  const [reviewsStatus, setReviewsStatus] = useState('loading'); // loading | ready | error
  const [reviewsError, setReviewsError] = useState(null);
  const [reportedNow, setReportedNow] = useState(() => new Set());
  const [blockedNow, setBlockedNow] = useState(() => new Set());
  const [landmarkReported, setLandmarkReported] = useState(false);
  const [factsExpanded, setFactsExpanded] = useState(false);
  const [lightboxSrc, setLightboxSrc] = useState(null);
  // The thumbnail it was opened from: the photo grows out of it and flies
  // back into it (Lightbox).
  const [lightboxOrigin, setLightboxOrigin] = useState(null);
  const openPhoto = (url, el) => {
    setLightboxOrigin(el || null);
    setLightboxSrc(url);
  };
  const [deletingCustom, setDeletingCustom] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [itineraryPickerOpen, setItineraryPickerOpen] = useState(false);
  // A tap while the picker is still sliding out opens a fresh one.
  const [pickerKey, reopenPicker] = useReopenKey();
  const [aiQuestion, setAiQuestion] = useState('');

  // Questions go to Mapr (the app's one assistant): it opens the chat with
  // this landmark named and asks there.
  const askAI = (e, preset) => {
    e?.preventDefault?.();
    const q = (preset ?? aiQuestion).trim();
    if (!q) return;
    navigate('/mapr', { state: { ask: `About ${landmark.name}${region?.name ? ` in ${region.name}` : ''}: ${q}` } });
  };

  // Remember which city this landmark belongs to, so tapping Back returns to
  // that city's list (not whatever the popularity sort floats to the top).
  useEffect(() => {
    if (regionId && region) {
      updateTrip({ activeRegion: regionId });
      setMapFocus(regionId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionId]);

  // Open every landmark at the TOP (its photo), not wherever the previous page
  // was scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0);
    document.querySelector('.app-main')?.scrollTo?.(0, 0);
  }, [id]);

  // After viewing a landmark, the map should open zoomed right onto IT (via the
  // Map tab or the "See it on the Map" button) so you can see exactly where you
  // are, then pinch out. One-shot: the map consumes and clears it.
  useEffect(() => {
    if (landmark) setMapFocusPoint({ lat: landmark.lat, lng: landmark.lng, name: landmark.name, regionId, id });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, landmark]);

  // The landmark id your review / check-in doc is actually stored under:
  // landmark.id, or a pre-rename id (washington-square-park for
  // washington-square-park-sf) for one written before the rename. Deletes
  // and photo edits must target that doc, not a missing one.
  const reviewDocIdRef = useRef(null);
  const checkinDocIdRef = useRef(null);
  const [photoBonusOpen, markPhotoBonusPaid] = usePhotoBonusOpen(user?.uid, landmark?.id);

  const loadMyReview = useCallback(async () => {
    if (!firebaseEnabled || !user || !landmark) return;
    // Best-effort pre-fill: if this read fails the card still works, it
    // just starts blank (and saving overwrites correctly either way).
    let failed = false;
    const read = (lid) =>
      getMyReview(user.uid, lid).catch(() => {
        failed = true;
        return null;
      });
    let r = await read(landmark.id);
    let docLandmarkId = landmark.id;
    for (const old of (r || failed) ? [] : legacyLandmarkIds(landmark.id, regionId)) {
      const legacy = await read(old);
      if (failed) break;
      if (legacy) {
        r = legacy;
        docLandmarkId = old;
        break;
      }
    }
    // A failed read is not "no review": keep what's on screen (the photo
    // count would otherwise reset to 0 and let a 4th photo be added).
    if (failed) return;
    reviewDocIdRef.current = docLandmarkId;
    setMyComment(r?.comment || '');
    setHasMyReview(!!r);
    setMyVerifiedVisit(r?.verifiedVisit === true);
    setReviewPhotoCount(r ? r.photoURLs?.length || (r.photoURL ? 1 : 0) : 0);
    if (!r) return;
    // Pre-fills the tier flow on an edit. A legacy star-only review (from
    // before there was only ever the tier flow) has no tier to pre-fill --
    // .stars is kept here only so "Your rating" below has something to
    // show, not to feed back into the (now tier-only) rating flow.
    setSavedRating(
      r.ratingTier
        ? {
            tier: r.ratingTier,
            highlights: r.highlights || [],
            lovedOrder: r.lovedOrder || [],
            dislikedOrder: r.dislikedOrder || [],
            comment: r.comment || '',
            visitFrequency: r.visitFrequency || null,
            wouldReturn: r.wouldReturn || null,
          }
        : r.stars
        ? { stars: r.stars, comment: r.comment || '' }
        : null
    );
    // Check-in photos stay in the lead: before, this replaced the list with
    // the review's photos alone and a check-in photo vanished from the hero.
    const reviewPhotos = r.photoURLs?.length ? r.photoURLs : r.photoURL ? [r.photoURL] : [];
    setMyPhotos([...new Set([...checkinPhotosNewestFirst(myCheckinRef.current), ...reviewPhotos])]);
  }, [firebaseEnabled, user, landmark, regionId]);

  useEffect(() => {
    loadMyReview();
  }, [loadMyReview]);

  // The check-in popup (CheckInReview) saves a rating from outside this page.
  // Without this, checking in here and rating in the popup left this page
  // saying "Not rated yet" and showing the rating form as an unsaved draft.
  // RatingsContext reloads once that save lands, so pick the new review up
  // from there. Skipped while this page's own save is running -- that path
  // refreshes itself and must keep its "Rating submitted!" state.
  const contextTier = landmark ? myReviews?.[landmark.id]?.ratingTier : null;
  useEffect(() => {
    if (!contextTier || contextTier === savedRating?.tier || saving || submitted) return;
    loadMyReview().then(() => setCommentRev((n) => n + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contextTier]);

  const checkedInHere = !!(landmark && claimedMap[landmark.id]);
  useEffect(() => {
    if (!firebaseEnabled || !user || !landmark || !checkedInHere) {
      setMyCheckin(null);
      setVisitCount(0);
      return;
    }
    let cancelled = false;
    const ids = [landmark.id, ...legacyLandmarkIds(landmark.id, regionId)];
    Promise.all(ids.map((lid) => getVisitCount(user.uid, lid)))
      .then((counts) => {
        if (!cancelled) setVisitCount(counts.reduce((a, b) => a + b, 0));
      })
      .catch(() => {});
    (async () => {
      for (const lid of ids) {
        const c = await getMyCheckin(user.uid, lid);
        if (c) return [c, lid];
      }
      return [null, landmark.id];
    })()
      .then(([c, lid]) => {
        if (cancelled) return;
        checkinDocIdRef.current = lid;
        setMyCheckin(c);
        // Checked in here before a place got its own bonus (the Alhambra
        // Water Tower's 1,000)? Paid now, once; the server checks the visit.
        if (c && landmark.landmarkBonus) claimLandmarkBonusAndTell({ ...landmark, regionId }, toastRef.current);
        // Prepended ahead of whatever's already here (review photos), so a
        // photo you added after checking in stays the landmark's lead photo
        // even on a fresh page load, not just right after adding it.
        const checkinPhotos = checkinPhotosNewestFirst(c);
        if (checkinPhotos.length) {
          setMyPhotos((prev) => {
            const fresh = checkinPhotos.filter((u) => !prev.includes(u));
            return fresh.length ? [...fresh, ...prev] : prev;
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [firebaseEnabled, user, landmark, checkedInHere, regionId, checkinTick]);

  // A photo added somewhere else (the check-in popup uploads after the
  // check-in itself, so the read above ran before it was there) reloads
  // MyPhotosContext: read this check-in again so "My Photos" has it too.
  const contextKey = landmark ? (contextPhotos?.[landmark.id] || []).join('\n') : '';
  const lastContextKey = useRef(contextKey);
  useEffect(() => {
    if (contextKey === lastContextKey.current) return undefined;
    lastContextKey.current = contextKey;
    if (!firebaseEnabled || !user || !landmark || !checkedInHere) return undefined;
    // Only once the read above has found this place's check-in doc.
    if (![landmark.id, ...legacyLandmarkIds(landmark.id, regionId)].includes(checkinDocIdRef.current)) return undefined;
    let cancelled = false;
    getMyCheckin(user.uid, checkinDocIdRef.current)
      .then((c) => {
        if (cancelled || !c) return;
        setMyCheckin(c);
        const checkinPhotos = checkinPhotosNewestFirst(c);
        if (checkinPhotos.length) {
          setMyPhotos((prev) => {
            const fresh = checkinPhotos.filter((u) => !prev.includes(u));
            return fresh.length ? [...fresh, ...prev] : prev;
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [contextKey, firebaseEnabled, user, landmark, checkedInHere, regionId]);

  // Photos saved just to save them, no check-in needed (owner, 2026-12-28).
  useEffect(() => {
    if (!firebaseEnabled || !user || !landmark) return;
    let cancelled = false;
    getLandmarkPhotos(user.uid, landmark.id).then((urls) => { if (!cancelled) setSavedPhotos(urls || []); }).catch(() => {});
    return () => { cancelled = true; };
  }, [firebaseEnabled, user, landmark]);

  // quiet: a refresh after your own save/delete keeps the current list on
  // screen (and a failure there leaves it as-is) rather than flashing a
  // skeleton or an error over reviews that are already showing.
  const loadReviews = useCallback(
    async ({ quiet = false } = {}) => {
      if (!firebaseEnabled || !landmark) return;
      if (!quiet) {
        setReviewsStatus('loading');
        setReviewsError(null);
      }
      try {
        const list = await getLandmarkReviews(landmark.id, { uid: user?.uid, friendUids });
        // Lists can't check blocks server-side (see firestore.rules), so
        // anyone on the other side of a block, either way, is dropped here:
        // your own blocks, and the server's list of both directions.
        const [blocked, hidden] = user
          ? await Promise.all([listBlockedUsers(user.uid).catch(() => []), loadHiddenPeople()])
          : [[], new Set()];
        const blockedIds = new Set([...blocked.map((b) => b.blockedUid), ...hidden]);
        // Reviews from a verified visit first, the rest in the order they came.
        setReviews(sortReviewsVerifiedFirst(list.filter((r) => !blockedIds.has(r.userId))));
        setReviewsStatus('ready');
      } catch (e) {
        if (quiet) return;
        setReviewsError(e);
        setReviewsStatus('error');
      }
    },
    // friendUids by value, so a fresh-but-identical array doesn't refetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [firebaseEnabled, landmark, user?.uid, [...friendUids].join(',')]
  );

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    if (!focusReviewId || reviewsStatus !== 'ready') return;
    document.getElementById(`review-${focusReviewId}`)?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
  }, [focusReviewId, reviewsStatus]);

  // Once per visit: keyed on the history entry, so a late landmark edit or
  // coming Back to this page doesn't scroll again. Photos and ratings above
  // can load after the first scroll and push the list down, so it looks once
  // more a moment later and lines it up again if it moved.
  const storesRecheck = useRef(null);
  useEffect(() => {
    if (!focusStores || !landmark || STORES_FOCUSED.has(location.key)) return;
    const el = document.getElementById('mall-stores');
    if (!el) return;
    STORES_FOCUSED.add(location.key);
    el.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
    storesRecheck.current = setTimeout(() => {
      if (!el.isConnected) return;
      const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      if (Math.abs(el.getBoundingClientRect().top - margin) > 24) el.scrollIntoView({ block: 'start' });
    }, STORES_RECHECK_MS);
  }, [focusStores, landmark, location.key]);
  useEffect(() => () => clearTimeout(storesRecheck.current), []);

  // Google rating and reviews (api/landmark-ratings.js): one call, shared by
  // the rating under the title and the Ratings section. The page you opened
  // goes ahead of any list's lookups still waiting (RATING_PRIORITY.page).
  const outside = useLandmarkRatings(landmark, { detail: true, lazy: false, enabled: !!landmark, priority: RATING_PRIORITY.page });

  // The first photo someone submits for a place with no public picture
  // earns a "can we use it?" prompt (communityPhotos.js). Only when the place
  // has no stored image and nothing (a shared photo, Google) turned one up.
  const [photoRev, setPhotoRev] = useState(0);
  const [offerDismissed, setOfferDismissed] = useState(false);
  const [placeHasNoPhoto, setPlaceHasNoPhoto] = useState(false);
  const noOwnImage = !!landmark && !landmark.images?.length;
  // Every photo of yours here, for the hero: this page's own list (check-in
  // photos first, then your rating's), then whatever MyPhotosContext has
  // (filled in as soon as a photo from the check-in popup is up), then
  // photos saved without a check-in. Each URL once.
  const heroPhotos = useMemo(() => {
    const fromContext = landmark ? contextPhotos?.[landmark.id] || [] : [];
    return [...new Set([...myPhotos, ...fromContext, ...savedPhotos])].filter((u) => u && !goneUrls.includes(u));
  }, [landmark, contextPhotos, myPhotos, savedPhotos, goneUrls]);
  const sharable = user ? heroPhotos.find((u) => isSharablePhotoUrl(u, user.uid)) || null : null;
  useEffect(() => {
    if (!firebaseEnabled || !user || !landmark || !noOwnImage || !regionId || !sharable) {
      setPlaceHasNoPhoto(false);
      return undefined;
    }
    if (photoOfferDeclined(user.uid, regionId, landmark.id)) return undefined;
    let cancelled = false;
    loadPlacePhoto({ ...landmark, region: regionId }).then((p) => !cancelled && setPlaceHasNoPhoto(!p));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseEnabled, user?.uid, landmark?.id, noOwnImage, regionId, !!sharable, photoRev]);
  const offerUrl = placeHasNoPhoto && !offerDismissed ? sharable : null;

  // The place's shared picture, when someone's photo is it: it can be
  // reported like any other photo (docs/moderation.md).
  const [communityPhoto, setCommunityPhoto] = useState(null);
  useEffect(() => {
    const id = communityPhotoId(regionId, landmark?.id);
    if (!firebaseEnabled || !user || !id || landmark?.images?.length) {
      setCommunityPhoto(null);
      return undefined;
    }
    let cancelled = false;
    getCommunityPhoto(regionId, landmark.id).then((c) => !cancelled && setCommunityPhoto(c ? { ...c, id } : null));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseEnabled, user?.uid, landmark?.id, regionId, photoRev]);
  // Recently viewed (recentlyViewed.js): this place goes to the top of the
  // list for this account on this device.
  useEffect(() => {
    if (!landmark?.id || !landmark?.name || !regionId) return;
    addRecentlyViewed(user?.uid, { regionId, id: landmark.id, name: landmark.name });
  }, [landmark?.id, landmark?.name, regionId, user?.uid]);

  if (!landmark && customLoading) {
    return <LandmarkDetailSkeleton />;
  }

  if (!landmark && customError) {
    return (
      <div className="empty-state">
        <ErrorNotice
          error={customError}
          message={friendlyError(customError, "We couldn't load this landmark. Try again.")}
          onRetry={() => setCustomAttempt((n) => n + 1)}
        />
        <button className="btn btn-ghost" onClick={() => navigate('/landmarks')}>
          Back to List
        </button>
      </div>
    );
  }

  // A custom landmark added far from every curated city has no region
  // (shows as "Custom pin"), so its URL carries "null" -- that's still a
  // real landmark, not a 404.
  if (!landmark || (!region && !customLandmark)) {
    return (
      <div className="empty-state landmark-not-found">
        <p className="landmark-not-found-icon" aria-hidden="true">
          {'\u{1F9ED}'}
        </p>
        <h2 style={{ margin: '0 0 6px' }}>We couldn't find that landmark</h2>
        <p className="screen-subtitle" style={{ marginTop: 0 }}>
          It may have been removed, or the link is out of date.
        </p>
        <button className="btn btn-primary" onClick={() => navigate('/landmarks')}>
          Back to List
        </button>
      </div>
    );
  }

  const isSelected = getRegionSelection(regionId).includes(landmark.id);
  const asPlaceId = `lm:${regionId}:${landmark.id}`;
  const onAnyItinerary =
    isSelected || Object.values(trip?.placesByRegion || {}).some((list) => (list || []).some((p) => p.id === asPlaceId));
  const agg = ratings[landmark.id];
  const draftKey = ratingDraftKey(user?.uid, landmark.id);

  const photoRoom = Math.max(0, MAX_REVIEW_PHOTOS - reviewPhotoCount);
  const onPhotoChange = async () => {
    let f;
    try {
      f = await pickPhoto();
    } catch (e) {
      setSaveMsg(friendlyError(e, "Couldn't use that photo. Try another one."));
      return;
    }
    if (f && photoFiles.length >= photoRoom) {
      setSaveMsg(`A rating holds up to ${MAX_REVIEW_PHOTOS} photos in total.`);
      return;
    }
    if (f) {
      setSaveMsg(null);
      // A new photo is something left to save: without this the button kept
      // reading "Rating updated!" (disabled) after a save, so a photo that
      // failed to upload could never be retried from here.
      setSubmitted(false);
      setPhotoFiles((prev) => [...prev, f]);
      setPhotoPreviews((prev) => [...prev, URL.createObjectURL(f)]);
    }
  };
  const removePhoto = (i) => {
    if (photoPreviews[i]) URL.revokeObjectURL(photoPreviews[i]);
    setSaveError(null);
    setPhotoFiles((prev) => prev.filter((_, idx) => idx !== i));
    setPhotoPreviews((prev) => prev.filter((_, idx) => idx !== i));
  };

  const handleSubmitReview = async () => {
    if (!myRating) {
      setSaveMsg('Pick one of the three first.');
      return;
    }
    // Captured before the save (and its loadMyReview reload below, which
    // would otherwise make savedRating true either way) so the button can
    // still tell "submitted" from "updated" after this specific save.
    const wasEdit = !!savedRating;
    setSaving(true);
    setSaveMsg(null);
    setSaveError(null);
    let res;
    try {
      // Two levels from your own earlier answer on this place: asks what happened first.
      const disagreement = await askDisagreement({ userId: user.uid, landmark, tier: myRating.tier, comment: myRating.comment });
      res = await submitReview({
        userId: user.uid,
        userName: myUsername || user.displayName || 'Explorer',
        landmark,
        rating: myRating,
        photoFiles,
        disagreement,
      }, { source: 'landmark' });
    } catch (e) {
      // Your tier/chips/comment and photos all stay put -- Try again
      // resubmits exactly what's on screen.
      setSaveError(e);
      setSaving(false);
      return;
    }
    if (res?.queued) {
      // Kept on this phone and sent again on its own (ratingQueue.js). The
      // form and draft stay as they are until it lands.
      setSaving(false);
      hapticSuccess();
      setSaveMsg(res.photoQueued ? RATING_QUEUED_WITH_PHOTOS_MESSAGE : res.photosDropped ? RATING_QUEUED_PHOTOS_MESSAGE : RATING_QUEUED_MESSAGE);
      return;
    }
    clearPersisted(draftKey);
    photoPreviews.forEach((u) => URL.revokeObjectURL(u));
    setPhotoFiles([]);
    setPhotoPreviews([]);
    setJustEdited(wasEdit);
    setSubmitted(true);
    hapticSuccess();
    // A photo that didn't upload waits on this phone and goes up on its own
    // (photoQueue.js): nothing to try again.
    setSaveMsg(res?.photoQueued ? RATING_PHOTO_QUEUED_MESSAGE : res?.photoFailed ? "Rating saved, but your photo couldn't upload. Photos must be under 3 MB." : res?.held ? HELD_MESSAGE : null);
    // Paid only if you really checked in here (the server checks).
    if (photoFiles.length && !res?.photoFailed) {
      claimPhotoBonusAndTell(landmark.id, toast, { uid: user?.uid, landmark, onRetake: retakeBonusPhoto }).then(markPhotoBonusPaid);
    }
    setSaving(false);
    // The rating is saved; these only refresh what's shown, so a hiccup
    // here must never read as "your rating failed".
    Promise.all([reloadRatings(), loadReviews({ quiet: true }), loadMyReview(), reloadMyPhotos()]).catch(() => {});
  };

  // Optimistic: your review disappears the moment you tap Delete; if the
  // server says no, it's put back with a Retry.
  const handleDeleteMine = () => {
    const before = { reviews, savedRating, myVerifiedVisit, myPhotos, reviewPhotoCount, myComment, hasMyReview };
    runOptimistic({
      apply: () => {
        setReviews((cur) => cur.filter((r) => r.userId !== user.uid));
        setSavedRating(null);
        setMyVerifiedVisit(false);
        setMyRating(null);
        setReviewPhotoCount(0);
        // The whole review doc goes, comment included.
        setMyComment('');
        setHasMyReview(false);
        setSubmitted(false);
        setCommentRev((n) => n + 1);
        // The review's own photos are gone, but any check-in gallery photos
        // (added independently via "My Photos" below) aren't touched by this.
        const kept = checkinPhotosNewestFirst(myCheckin);
        setMyPhotos(kept);
        setGoneUrls((g) => [...g, ...before.myPhotos.filter((u) => !kept.includes(u))]);
      },
      commit: async () => {
        // Saving over a review kept under a pre-rename id writes a new doc and
        // leaves the old one, so Remove clears every id this place has had
        // (a missing doc is a no-op) -- otherwise the old one comes back.
        const ids = [...new Set([reviewDocIdRef.current || landmark.id, landmark.id, ...legacyLandmarkIds(landmark.id, regionId)])];
        for (const id of ids) await deleteMyReview(user.uid, id);
        // A public picture that was this rating's photo went with it.
        await removeCommunityPhotoIfMine({ region: regionId, id: landmark.id, uid: user.uid, urlIncludes: 'review_photos' });
        reviewDocIdRef.current = landmark.id;
        Promise.all([reloadRatings(), loadReviews({ quiet: true }), reloadMyPhotos()]).catch(() => {});
      },
      rollback: () => {
        setReviews(before.reviews);
        setSavedRating(before.savedRating);
        setMyVerifiedVisit(before.myVerifiedVisit);
        setMyPhotos(before.myPhotos);
        setGoneUrls((g) => g.filter((u) => !before.myPhotos.includes(u)));
        setReviewPhotoCount(before.reviewPhotoCount);
        setMyComment(before.myComment);
        setHasMyReview(before.hasMyReview);
        setCommentRev((n) => n + 1);
      },
      toast,
      errorMessage: "Couldn't delete your review, so we put it back.",
      retry: handleDeleteMine,
    });
  };

  const startEditCheckinDate = () => {
    setCheckinDateValue(toZonedInputValue(myCheckin?.createdAt?.seconds, regionTimezone(regionId, landmark?.lng)));
    setCheckinDateError('');
    setEditingCheckinDate(true);
  };
  const cancelEditCheckinDate = () => {
    setEditingCheckinDate(false);
    setCheckinDateError('');
  };
  const saveCheckinDate = async () => {
    if (!checkinDateValue) return;
    // The picker holds the landmark's OWN local wall-clock time, not the
    // admin's device time.
    const date = fromZonedInputValue(checkinDateValue, regionTimezone(regionId, landmark?.lng));
    if (Number.isNaN(date.getTime())) {
      setCheckinDateError('Invalid date/time.');
      return;
    }
    setCheckinDateSaving(true);
    setCheckinDateError('');
    try {
      await updateCheckinTimestamp(myCheckin?.visitDocId || myCheckin?.id || `${user.uid}_${landmark.id}`, date);
      setMyCheckin((cur) => ({ ...cur, createdAt: { seconds: Math.floor(date.getTime() / 1000) } }));
      setEditingCheckinDate(false);
    } catch (e) {
      setCheckinDateError(friendlyError(e, 'Could not save — try again.'));
    } finally {
      setCheckinDateSaving(false);
    }
  };

  const checkinOnlyPhotos = myCheckin?.photoURLs || (myCheckin?.photoURL ? [myCheckin.photoURL] : []);
  const checkinPhotos = [...checkinOnlyPhotos, ...savedPhotos.filter((u) => !checkinOnlyPhotos.includes(u))];

  const uploadCheckinPhoto = async (f) => {
    setCheckinPhotoBusy(true);
    setCheckinPhotoError(null);
    setFailedCheckinPhoto(null);
    try {
      const url = checkedInHere
        ? await addCheckinPhoto(user.uid, checkinDocIdRef.current || landmark.id, f)
        : await addLandmarkPhoto(user.uid, landmark.id, f);
      if (checkedInHere) setMyCheckin((prev) => ({ ...prev, photoURLs: [...(prev?.photoURLs || []), url] }));
      else setSavedPhotos((prev) => (prev.includes(url) ? prev : [...prev, url]));
      setMyPhotos((prev) => (prev.includes(url) ? prev : [url, ...prev]));
      reloadMyPhotos().catch(() => {});
      if (checkedInHere) claimPhotoBonusAndTell(checkinDocIdRef.current || landmark.id, toast, { uid: user?.uid, landmark, onRetake: retakeBonusPhoto }).then(markPhotoBonusPaid);
    } catch (e) {
      // No connection (or a dropped one): the photo waits on this phone and
      // uploads on its own (photoQueue.js). A mistake to fix still says so.
      if (checkedInHere && !e?.userMessage && (await queueCheckinPhoto({ userId: user.uid, landmarkId: checkinDocIdRef.current || landmark.id, landmarkName: landmark.name, file: f }).catch(() => null))) {
        setCheckinPhotoError(PHOTO_QUEUED_MESSAGE);
      } else {
        setCheckinPhotoError(friendlyError(e, "Couldn't upload that photo. Try again."));
        setFailedCheckinPhoto(f);
      }
    } finally {
      setCheckinPhotoBusy(false);
    }
  };

  const addMyCheckinPhoto = async () => {
    if (checkinPhotos.length >= MAX_CHECKIN_PHOTOS) return;
    let f;
    try {
      f = await pickPhoto();
    } catch (e) {
      setCheckinPhotoError(friendlyError(e, "Couldn't use that photo. Try another one."));
      return;
    }
    if (f) uploadCheckinPhoto(f);
  };
  // "I'll take another picture" on the public-picture offer: pick or take a
  // photo, save it as this place's own photo, and hand back its URL.
  const takeAnotherForOffer = async () => {
    const f = await pickPhoto();
    if (!f) return null;
    const url = await addCheckinPhoto(user.uid, checkinDocIdRef.current || landmark.id, f);
    setMyCheckin((prev) => ({ ...prev, photoURLs: [...(prev?.photoURLs || []), url] }));
    setMyPhotos((prev) => (prev.includes(url) ? prev : [url, ...prev]));
    reloadMyPhotos().catch(() => {});
    return url;
  };
  // "Retake" on a photo that didn't earn the bonus: pick or take another.
  const retakeBonusPhoto = () => {
    addMyCheckinPhoto();
  };

  // Optimistic: the photo vanishes right away; put back (with Retry) if
  // the server refuses.
  const removeMyCheckinPhoto = (url) => {
    const before = { myCheckin, myPhotos, savedPhotos };
    setCheckinPhotoError(null);
    runOptimistic({
      apply: () => {
        setMyCheckin((prev) => ({
          ...prev,
          photoURLs: (prev?.photoURLs || []).filter((u) => u !== url),
          photoURL: prev?.photoURL === url ? null : prev?.photoURL,
        }));
        setMyPhotos((prev) => prev.filter((u) => u !== url));
        setSavedPhotos((prev) => prev.filter((u) => u !== url));
        setGoneUrls((g) => [...g, url]);
        if (lightboxSrc === url) setLightboxSrc(null);
      },
      commit: async () => {
        if (before.savedPhotos.includes(url) && !checkinOnlyPhotos.includes(url)) await removeLandmarkPhoto(user.uid, landmark.id, url);
        else await removeCheckinPhoto(user.uid, checkinDocIdRef.current || landmark.id, url);
        removeCommunityPhotoIfMine({ region: regionId, id: landmark.id, uid: user.uid, url }).then(() => {
          forgetPlacePhoto(landmark);
          setPhotoRev((n) => n + 1);
        });
        reloadMyPhotos().catch(() => {});
      },
      rollback: () => {
        setMyCheckin(before.myCheckin);
        setMyPhotos(before.myPhotos);
        setSavedPhotos(before.savedPhotos);
        setGoneUrls((g) => g.filter((u) => u !== url));
      },
      toast,
      errorMessage: "Couldn't remove that photo, so we put it back.",
      retry: () => removeMyCheckinPhoto(url),
    });
  };

  // Report / Block / Report-this-landmark all flip to "✓" instantly and
  // undo themselves (with a Retry toast) only if the write fails.
  const handleReport = async (rv, confirmed = false) => {
    if (
      !confirmed &&
      !(await confirm({
        title: `Report ${rv.userName ? `@${String(rv.userName).replace(/^@/, '')}'s` : 'this'} comment?`,
        body: [
          'Only report comments that are spam, abusive or about the wrong place. Two reports from different people hide it for everyone.',
          "They won't be told who reported it. You can see what you've reported in Settings, under Blocked & Reported.",
        ],
        confirmLabel: 'Report',
      }))
    )
      return;
    runOptimistic({
      apply: () => setReportedNow((s) => new Set(s).add(rv.id)),
      commit: async () => {
        await reportReview({ reporterUid: user.uid, review: rv });
        // The owner's moderation queue and alert (api/safety.js). The
        // reportedBy write above is what hides it; this never fails it.
        reportContent({ kind: 'review', targetId: rv.id, reason: 'offensive' }).catch(() => {});
        logMyReport(user.uid, {
          kind: 'comment',
          targetId: rv.id,
          label: `${rv.userName ? `@${String(rv.userName).replace(/^@/, '')}` : 'A comment'} on ${landmark.name}`,
          landmarkId: landmark.id,
          regionId,
        });
        loadReviews({ quiet: true });
      },
      rollback: () =>
        setReportedNow((s) => {
          const next = new Set(s);
          next.delete(rv.id);
          return next;
        }),
      toast,
      errorMessage: "Couldn't send that report. Nothing was changed.",
      retry: () => handleReport(rv, true),
    });
  };

  // A rating's photos, or the place's shared picture (communityPhotos.js):
  // the report goes straight to the owner's queue (api/safety.js), which
  // can take the photos down.
  const handleReportPhoto = async (target, confirmed = false) => {
    if (
      !confirmed &&
      !(await confirm({
        title: 'Report this photo?',
        body: [
          'Only report photos that are offensive, private or not of this place. A moderator looks at every report within a day.',
          "They won't be told who reported it. You can see what you've reported in Settings, under Blocked & Reported.",
        ],
        confirmLabel: 'Report',
      }))
    )
      return;
    runOptimistic({
      apply: () => setReportedNow((s) => new Set(s).add(`photo:${target.targetId}`)),
      commit: async () => {
        await reportContent({ kind: target.kind, targetId: target.targetId, reason: 'offensive' });
        logMyReport(user.uid, { kind: target.kind === 'place-photo' ? 'place-photo' : 'photo', targetId: target.targetId, label: `A photo on ${landmark.name}`, landmarkId: landmark.id, regionId });
      },
      rollback: () =>
        setReportedNow((s) => {
          const next = new Set(s);
          next.delete(`photo:${target.targetId}`);
          return next;
        }),
      toast,
      errorMessage: "Couldn't send that report. Nothing was changed.",
      retry: () => handleReportPhoto(target, true),
    });
  };

  const handleBlock = async (rv, confirmed = false) => {
    const who = rv.userName ? `@${String(rv.userName).replace(/^@/, '')}` : 'this person';
    if (
      !confirmed &&
      !(await confirm({
        title: `Block ${who}?`,
        body: [
          "You won't see each other's comments, ratings or tips, and any friend request or follow between you ends.",
          'You can unblock anytime in Settings, under Blocked & Reported.',
        ],
        confirmLabel: 'Block',
      }))
    )
      return;
    runOptimistic({
      apply: () => setBlockedNow((s) => new Set(s).add(rv.userId)),
      commit: async () => {
        await blockUser(user.uid, rv.userId, rv.userName);
        loadReviews({ quiet: true });
        // Drops a pending friend request from them (FriendsContext hides those).
        reloadFriends?.().catch(() => {});
      },
      rollback: () =>
        setBlockedNow((s) => {
          const next = new Set(s);
          next.delete(rv.userId);
          return next;
        }),
      toast,
      errorMessage: `Couldn't block ${rv.userName || 'that person'}. Nothing was changed.`,
      retry: () => handleBlock(rv, true),
    });
  };

  const handleReportLandmark = async (confirmed = false) => {
    if (!customLandmark || !user) return;
    if (
      confirmed !== true &&
      !(await confirm({
        title: `Report ${customLandmark.name}?`,
        body: [
          'Only report a place that is fake, closed or in the wrong spot. Two reports from different people hide it for everyone.',
          "You can see what you've reported in Settings, under Blocked & Reported.",
        ],
        confirmLabel: 'Report',
      }))
    )
      return;
    runOptimistic({
      apply: () => setLandmarkReported(true),
      commit: async () => {
        await reportCustomLandmark(user.uid, customLandmark.docId);
        reportContent({ kind: 'landmark', targetId: customLandmark.docId }).catch(() => {});
        logMyReport(user.uid, { kind: 'landmark', targetId: customLandmark.docId, label: customLandmark.name, landmarkId: landmark.id, regionId });
      },
      rollback: () => setLandmarkReported(false),
      toast,
      errorMessage: "Couldn't send that report. Nothing was changed.",
      retry: () => handleReportLandmark(true),
    });
  };

  const handleDeleteCustom = async () => {
    if (!customLandmark || deletingCustom) return;
    if (!window.confirm(`Delete "${customLandmark.name}" for everyone? This can't be undone.`)) return;
    setDeletingCustom(true);
    try {
      await deleteCustomLandmark(customLandmark.docId);
    } catch (e) {
      setDeletingCustom(false);
      toast?.show(friendlyError(e, "Couldn't delete that landmark. Nothing was changed."));
      return;
    }
    removeLandmark(landmark.id, regionId);
    toast?.show('Landmark deleted.');
    goBack(navigate, location, '/landmarks');
  };

  // Add or edit your own comment any time (always saved together with a tier).
  const myCommentBox =
    user && myComment !== null && (checkedInHere || hasMyReview || reviews.some((r) => r.userId === user.uid)) ? (
      <div className="card" style={{ marginBottom: 12 }}>
        <div className="review-head" style={{ marginBottom: 6 }}>
          <strong>Your comment</strong>
        </div>
        <MyCommentEditor
          userId={user.uid}
          userName={myUsername || user.displayName || 'Explorer'}
          landmark={{ ...landmark, region: landmark.region ?? regionId }}
          comment={myComment}
          tier={savedRating?.tier || null}
          onSaved={(text) => {
            setMyComment(text);
            setCommentRev((n) => n + 1);
            Promise.all([loadReviews({ quiet: true }), loadMyReview()]).catch(() => {});
          }}
        />
      </div>
    ) : null;

  return (
    <div>
      {disagreementNode}
      {confirmNode}
      <div className="detail-topbar back-sticky">
        {/* Opened from a shared link, there is no page to go back to. */}
        {/* Opened by tapping its pin on the Map: back to that same map view. */}
        <button className="btn btn-ghost btn-sm" onClick={() => goBack(navigate, location, location.state?.fromMap ? '/' : '/landmarks')}>
          {location.state?.fromMap ? '← Back to map' : '← Back'}
        </button>
        {checkinNav && (
          <div className="checkin-stepper">
            <button
              type="button"
              className="btn btn-ghost btn-sm checkin-stepper-btn"
              onClick={() => stepCheckin(-1)}
              disabled={!navPrev}
              aria-label={navPrev ? `Previous check-in: ${navPrev.name}` : 'No previous check-in'}
              title={navPrev?.name || ''}
            >
              {'\u{2039}'}
            </button>
            <span className="checkin-stepper-count">
              {checkinNav.index + 1} / {checkinNav.sequence.length}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm checkin-stepper-btn"
              onClick={() => stepCheckin(1)}
              disabled={!navNext}
              aria-label={navNext ? `Next check-in: ${navNext.name}` : 'No next check-in'}
              title={navNext?.name || ''}
            >
              {'\u{203A}'}
            </button>
          </div>
        )}
        <div className="detail-topbar-right">
          <ShareLandmarkButton icon landmark={landmark} regionId={regionId} />
          <LandmarkQuizButton landmark={landmark} regionId={regionId} />
        </div>
      </div>

      <LandmarkPostcard key={`postcard-${photoRev}`} landmark={landmark} size="lg" swipeable myPhotos={heroPhotos} onImageClick={openPhoto} heroName={heroName} />

      {offerUrl && (
        <PhotoOfferCard
          landmark={landmark}
          regionId={regionId}
          uid={user.uid}
          photoUrl={offerUrl}
          onTakeAnother={takeAnotherForOffer}
          onDone={(won) => {
            setOfferDismissed(true);
            if (won) setPhotoRev((n) => n + 1);
          }}
        />
      )}

      <h1 className="screen-title" style={{ justifyContent: 'center', textAlign: 'center' }}>
        {landmark.name}
      </h1>

      <div className="center" style={{ marginBottom: 12 }} data-section="rating">
        <HeaderRating outside={outside} agg={agg} />
      </div>
      <div className="center" style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 18, flexWrap: 'wrap' }}>
        {landmark.categories.map((c) => (
          <span key={c} className="tag">
            {CATEGORY_LABEL[c]}
          </span>
        ))}
        <AdmissionTag landmark={landmark} />
        <span className="tag">{'~' + landmark.typicalMinutes + ' min'}</span>
        {customLandmark && <span className="tag">{'\u{2728}'} Community-submitted</span>}
      </div>
      {/* How far it is and what checking in pays and needs (there are no
          opening hours in the app's data, so no open or closed line). */}
      <PlaceGlance landmark={landmark} user={user} />
      {/* Check In sits right under the tags and what it pays, one tap from
          the top (owner, 2026-10-18). */}
      <div style={{ marginBottom: 18 }}>
        <CheckInButton
          landmark={landmark}
          user={user}
          firebaseEnabled={firebaseEnabled}
          claimedMap={claimedMap}
          checkingIn={checkingIn}
          onCheckIn={checkIn}
          className="btn-block"
        />
      </div>
      {landmark.source === 'osm' && (
        <p className="screen-subtitle osm-credit" style={{ fontSize: '0.8rem', margin: '0 0 12px', textAlign: 'center' }}>
          Place data ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap contributors
          </a>
          {landmark.osmUrl && (
            <>
              {' · '}
              <a href={safeHref(landmark.osmUrl)} target="_blank" rel="noreferrer">
                View on OpenStreetMap
              </a>
            </>
          )}
          {landmark.wikidata && ' · Facts include Wikidata (CC0)'}
          {landmark.factSources && Object.keys(landmark.factSources).length > 0 && ' · Linked facts come from the pages shown beside them'}
        </p>
      )}
      {/* Save, share, directions, report, Ask Mapr: in that order, right
          under what the place is and what checking in pays (owner,
          2026-12-31). */}
      <div className="place-actions" role="group" aria-label="Place actions">
        <SaveLandmarkButton landmark={landmark} regionId={regionId} className="btn btn-ghost place-action" withLabel />
        <ShareHuntCardButton landmark={landmark} regionId={regionId} className="btn btn-ghost place-action" />
      </div>
      <FavoriteNoteCard regionId={regionId} landmarkId={landmark.id} />
      <DirectionsButton
        place={{ ...landmark, regionId }}
        name={landmark.name}
        lat={landmark.lat}
        lng={landmark.lng}
        className="btn btn-ghost btn-block place-actions-directions"
        style={{ marginBottom: 12 }}
      >
        {'\u{1F9ED}'} Directions in Apple Maps or Google Maps
      </DirectionsButton>
      {customLandmark && user && customLandmark.createdBy !== user.uid && (
        <p className="center" style={{ marginTop: 0, marginBottom: 12 }}>
          {landmarkReported ? (
            <span className="review-reported">Reported ✓</span>
          ) : (
            <button className="btn btn-ghost btn-tight" onClick={() => handleReportLandmark()}>
              Report this landmark
            </button>
          )}
        </p>
      )}
      {/* Any other place: a problem with it goes in as a bug report, its
          title filled in (ReportBug's prefill). Signed in only, as that form is. */}
      {!customLandmark && user && (
        <p className="center" style={{ marginTop: 0, marginBottom: 12 }}>
          <button
            type="button"
            className="btn btn-ghost btn-tight"
            onClick={() => navigate('/report-bug', { state: { reportTitle: `Problem with ${landmark.name}` } })}
          >
            Report a problem with this place
          </button>
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary btn-block"
        style={{ marginBottom: aiOpen ? 10 : 12 }}
        onClick={() => setAiOpen((o) => !o)}
      >
        {'✨'} Ask Mapr about {landmark.name}
      </button>

      {aiOpen && (
        <div className="card section ai-box" style={{ marginBottom: 12 }}>
          <p className="screen-subtitle" style={{ marginTop: 0 }}>
            Ask anything: history, tips, what to see or eat, best time to go. Mapr answers in its chat.
          </p>
          <div className="ai-chips">
            {['Give me a quick overview', 'Best time to visit?', 'What should I not miss?', 'Where should I eat nearby?'].map(
              (chip) => (
                <button key={chip} type="button" className="tag ai-chip" onClick={(e) => askAI(e, chip)}>
                  {chip}
                </button>
              )
            )}
          </div>
          <form onSubmit={askAI} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <input
              type="text"
              name="question"
              aria-label={`Ask about ${landmark.name}`}
              autoComplete="off"
              enterKeyHint="send"
              placeholder={`Ask about ${landmark.name}…`}
              value={aiQuestion}
              maxLength={500}
              onChange={(e) => setAiQuestion(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn btn-primary btn-sm" type="submit" disabled={!aiQuestion.trim()}>
              Ask Mapr
            </button>
          </form>

          <p className="ai-disclaimer">AI can be wrong, so double-check hours &amp; prices before you go.</p>
        </div>
      )}

      {communityPhoto && user && communityPhoto.photoUid && communityPhoto.photoUid !== user.uid && (
        <p className="center" style={{ marginTop: -10, marginBottom: 18 }}>
          {reportedNow.has(`photo:${communityPhoto.id}`) ? (
            <span className="review-reported">Photo reported ✓</span>
          ) : (
            <button className="btn btn-ghost btn-tight" onClick={() => handleReportPhoto({ kind: 'place-photo', targetId: communityPhoto.id })}>
              Report this place's photo
            </button>
          )}
        </p>
      )}

      {customLandmark && user && customLandmark.createdBy === user.uid && (
        <p className="center" style={{ marginTop: 0, marginBottom: 18 }}>
          <button className="btn btn-ghost btn-tight" onClick={handleDeleteCustom} disabled={deletingCustom}>
            {deletingCustom ? 'Deleting…' : '\u{1F5D1} Delete this landmark'}
          </button>
        </p>
      )}

      {customLandmark && adminMode && isAdmin(user?.email) && (
        <AdminEditLandmarkPanel
          onDeleted={() => removeLandmark(landmark.id, regionId)}
          landmark={customLandmark}
          onSaved={(fields) => setCustomLandmark((cur) => ({ ...cur, ...fields }))}
        />
      )}

      {staticLandmark && adminMode && isAdmin(user?.email) && (
        <AdminEditBuiltInPanel landmark={landmark} onSaved={reloadLandmarkEdits} />
      )}

      <div className="card section">
        {isPermanentlyClosed(landmark) && (
          <p className="landmark-closed-note" style={{ margin: '0 0 8px' }}>
            <strong>CLOSED.</strong> {landmark.closedNote || 'This place has closed for good.'}
            {landmark.closedSource && (
              <>
                {' '}
                <a href={safeHref(landmark.closedSource)} target="_blank" rel="noopener noreferrer">
                  Source
                </a>
              </>
            )}
          </p>
        )}
        <p style={{ fontSize: '1.02rem', margin: 0 }}>{landmark.summary}</p>
      </div>

      <RatingsSection landmark={landmark} lhAgg={agg} outside={outside} />

      {landmark.tip && (
        <div
          className="card section"
          style={{
            borderLeft: '4px solid #f5a623',
            background: 'rgba(245, 166, 35, 0.10)',
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
          }}
        >
          <span style={{ fontSize: '1.2rem', lineHeight: 1.3 }}>{'⚠️'}</span>
          <p style={{ margin: 0, lineHeight: 1.5 }}>
            <strong>Good to know:</strong> {landmark.tip}
          </p>
        </div>
      )}

      {/* A mall's stores, as its directory lists them (data/mallStores.js);
          nothing for other places or a mall with no list. Read-only. */}
      <MallStoresSection landmark={landmark} regionId={regionId} />

      {landmark.facts.length > 0 && (
      <div className="section">
        <h3>Quick Facts</h3>
        <ul style={{ paddingLeft: 20, margin: 0 }}>
          {(factsExpanded ? landmark.facts : landmark.facts.slice(0, FACTS_PREVIEW)).map((f, i) => (
            <li key={i} style={{ marginBottom: 8, lineHeight: 1.5 }}>
              {/* Without the place's name as its subject: it's the page title
                  (owner, 2026-12-14). The source link still keys off the
                  stored fact. */}
              {bulletText(f, landmark)}
              {landmark.factSources?.[f] && (
                <>
                  {' '}
                  <a className="fact-source" href={safeHref(landmark.factSources[f])} target="_blank" rel="noreferrer">
                    {sourceHost(landmark.factSources[f])}
                  </a>
                </>
              )}
            </li>
          ))}
        </ul>
        {landmark.facts.length > FACTS_PREVIEW && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setFactsExpanded((v) => !v)}
            style={{ marginTop: 10 }}
          >
            {factsExpanded
              ? 'Show less'
              : `Show ${landmark.facts.length - FACTS_PREVIEW} more`}
          </button>
        )}
      </div>
      )}

      {/* The place's mission (the Abacos, owner 2026-11-16). Any check-in
          here unlocks it, straight to its step (owner, 2026-11-23); a photo
          mission's photo is still checked for this visit. missionOf, not
          landmark.mission: a trivia mission is none while QUIZZES_ON is off
          (owner, 2026-12-29), so no empty section is left. */}
      {missionOf(landmark) && (
        <div className="section">
          <MissionPanel
            key={landmark.id}
            landmark={{ ...landmark, regionId }}
            checkedInAt={(() => {
              const ms = (myCheckin?.createdAt?.seconds ?? NaN) * 1000;
              return myCheckin && isRealCheckin(myCheckin) && new Date(ms).toDateString() === new Date().toDateString() ? ms : null;
            })()}
            checkedIn={!!myCheckin && isRealCheckin(myCheckin)}
          />
        </div>
      )}


      {SHOW_TIPS_SECTION && firebaseEnabled && user && <TipsSection key={`${landmark.regionId || landmark.region}/${landmark.id}`} landmark={landmark} user={user} toast={toast} refreshKey={presenceResult?.landmarkId === landmark.id ? `${presenceResult.checkinId}:${presenceResult.verified}` : ''} visited={checkedInHere || legacyLandmarkIds(landmark.id, regionId).some((id) => claimedMap?.[id])} />}

      {firebaseEnabled && user && (
        <div className="card checkin-stats-card">
          <h3 style={{ marginTop: 0 }}>{'\u{1F4CD}'} Your Check-in Stats</h3>
          {!checkedInHere ? (
            <p className="screen-subtitle" style={{ margin: 0 }}>
              You haven't checked in yet. Check in to see your stats.
            </p>
          ) : (
            <ul className="checkin-stats">
              {visitCount > 1 && (
                <li>
                  <span>Visits:</span> {visitCount}
                </li>
              )}
              <li>
                <span>Checked in:</span>{' '}
                {myCheckin?.createdAt?.seconds ? (
                  fmtCheckinTime(myCheckin.createdAt.seconds)
                ) : (
                  <Skeleton width={150} height={12} style={{ display: 'inline-block', verticalAlign: 'middle' }} />
                )}
                {adminMode && isAdmin(user?.email) && !editingCheckinDate && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm admin-edit-btn"
                    style={{ marginLeft: 8, padding: '1px 10px', fontSize: '0.7rem' }}
                    onClick={startEditCheckinDate}
                  >
                    {'\u{270F}\u{FE0F}'} Edit
                  </button>
                )}
                {editingCheckinDate && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6, alignItems: 'center' }}>
                    <input
                      type="datetime-local"
                      name="checkin-time"
                      aria-label="Check-in date and time"
                      value={checkinDateValue}
                      onChange={(e) => setCheckinDateValue(e.target.value)}
                      disabled={checkinDateSaving}
                      style={{ fontSize: '0.78rem', padding: '4px 6px' }}
                    />
                    <span className="tag" style={{ fontSize: '0.68rem' }}>
                      {tzAbbrev(regionTimezone(regionId, landmark?.lng))} — {getRegion(regionId)?.name || regionId}
                    </span>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={checkinDateSaving}
                      onClick={saveCheckinDate}
                    >
                      {checkinDateSaving ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={checkinDateSaving}
                      onClick={cancelEditCheckinDate}
                    >
                      Cancel
                    </button>
                    {checkinDateError && (
                      <span className="tag tag-error" style={{ fontSize: '0.7rem' }}>
                        {checkinDateError}
                      </span>
                    )}
                  </div>
                )}
              </li>
              <li>
                <span>Your rating:</span>{' '}
                {savedRating?.tier
                  ? `${tierById(savedRating.tier)?.emoji || ''} ${tierById(savedRating.tier)?.label || ''}`
                  : savedRating?.stars
                  ? 'Rated (before Mapr’s current rating system)'
                  : 'Not rated yet'}
                {(savedRating?.tier || savedRating?.stars) && myVerifiedVisit && (
                  <>
                    {' '}
                    <VerifiedVisitBadge review={{ verifiedVisit: myVerifiedVisit }} />
                  </>
                )}
              </li>
            </ul>
          )}
        </div>
      )}


      <button
        type="button"
        className="btn btn-ghost btn-block"
        style={{ marginBottom: 12 }}
        onClick={() => {
          // explicit: asked for by name, so the Map shows its gold pin even
          // outside the picked categories (MapExplore's showFocus).
          setMapFocusPoint({ lat: landmark.lat, lng: landmark.lng, name: landmark.name, regionId, id, explicit: true });
          navigate('/');
        }}
      >
        {'\u{1F5FA}\u{FE0F}'} See it on the Map
      </button>



      {/* Any itinerary you have takes it, this city's or another's. */}
      <button
        type="button"
        className={`btn btn-block ${onAnyItinerary ? 'btn-success' : 'btn-primary'}`}
        onClick={() => {
          setItineraryPickerOpen(true);
          reopenPicker();
        }}
        style={{ marginBottom: 12 }}
      >
        {onAnyItinerary ? '✓ Added to Itinerary' : 'Add to Itinerary'}
      </button>
      {itineraryPickerOpen && (
        <ItinerarySheet key={pickerKey} landmark={landmark} regionId={regionId} onClose={() => setItineraryPickerOpen(false)} />
      )}



      {firebaseEnabled && user && (
        <div className="card section" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>{'\u{1F4F8}'} My Photos</h3>
          <p className="screen-subtitle" style={{ marginTop: 0 }}>
            Take or add your own photos of this spot and save them here, no check-in needed.
          </p>
          {checkinPhotos.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {checkinPhotos.map((url) => (
                <div key={url} style={{ position: 'relative' }}>
                  <img
                    src={url}
                    alt="Your photo"
                    loading="lazy"
                    decoding="async"
                    onClick={(e) => openPhoto(url, e.currentTarget)}
                    style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 10, display: 'block', cursor: 'pointer' }}
                  />
                  <button
                    type="button"
                    onClick={() => removeMyCheckinPhoto(url)}
                    disabled={checkinPhotoBusy}
                    aria-label="Remove photo"
                    style={{
                      position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: '50%',
                      border: 'none', background: 'rgba(0,0,0,0.78)', color: '#fff', cursor: 'pointer', lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          {checkinPhotos.length < MAX_CHECKIN_PHOTOS && (
            <div style={{ marginTop: checkinPhotos.length > 0 ? 12 : 0 }}>
              <button type="button" className="btn btn-ghost btn-sm" disabled={checkinPhotoBusy} onClick={addMyCheckinPhoto}>
                {checkinPhotoBusy ? 'Working…' : photoButtonLabel(`\u{1F4F8} Take or add photo (${checkinPhotos.length}/${MAX_CHECKIN_PHOTOS})`, checkedInHere && photoBonusOpen)}
              </button>
            </div>
          )}
          {checkinPhotoError && (
            <ErrorNotice
              compact
              message={checkinPhotoError}
              onRetry={failedCheckinPhoto ? () => uploadCheckinPhoto(failedCheckinPhoto) : undefined}
            />
          )}
        </div>
      )}

      {firebaseEnabled && isRateable(landmark) && (
        <div className="card section" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>{checkedInHere ? 'Rate your visit' : 'Rate this place'}</h3>
          {!user ? (
            <p className="screen-subtitle" style={{ margin: 0 }}>Sign in to rate this place.</p>
          ) : (
            <>
              {savedRating && (
                <p className="screen-subtitle" style={{ marginTop: 0 }}>
                  {'\u{2713}'} Already rated — change anything below to update it.
                </p>
              )}
              <p className="screen-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
                Mapr gets smarter with every rating you give. Rate for you, and your next picks improve.
              </p>
              <RatingFlow
                key={`${landmark.id}:${commentRev}`}
                landmark={landmark}
                // A comment saved before any rating still pre-fills the comment box
                // (otherwise saving the rating submits '' and blanks it).
                initial={savedRating?.tier ? savedRating : myComment ? { comment: myComment } : null}
                draftKey={draftKey}
                tagUid={user?.uid}
                onChange={(r) => {
                  setMyRating(r);
                  setSubmitted(false);
                  setSaveError(null);
                }}
              />
              {photoPreviews.length > 0 && (
                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  {photoPreviews.map((src, i) => (
                    <div key={i} style={{ position: 'relative' }}>
                      <img
                        src={src}
                        alt={`Photo ${i + 1}`}
                        loading="lazy"
                        decoding="async"
                        style={{ width: 92, height: 92, objectFit: 'cover', borderRadius: 10, display: 'block' }}
                      />
                      <button
                        type="button"
                        onClick={() => removePhoto(i)}
                        aria-label="Remove photo"
                        style={{
                          position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: '50%',
                          border: 'none', background: 'rgba(0,0,0,0.78)', color: '#fff', cursor: 'pointer', lineHeight: 1,
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {photoFiles.length < photoRoom ? (
                <div style={{ marginTop: 12 }}>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={onPhotoChange}>
                    {photoButtonLabel(`\u{1F4F8} Add photo (${reviewPhotoCount + photoFiles.length}/${MAX_REVIEW_PHOTOS})`, photoBonusOpen)}
                  </button>
                </div>
              ) : (
                <p className="screen-subtitle" style={{ marginTop: 12, marginBottom: 0 }}>
                  {`This rating already has the most photos it can hold (${MAX_REVIEW_PHOTOS}).`}
                </p>
              )}
              <button
                ref={submitBtnRef}
                type="button"
                className="btn btn-primary btn-block"
                style={{ marginTop: 12 }}
                disabled={saving || submitted || !myRating}
                onClick={handleSubmitReview}
              >
                {saving
                  ? 'Saving…'
                  : submitted
                  ? `\u{2713} Rating ${justEdited ? 'updated' : 'submitted'}!`
                  : savedRating
                  ? 'Update Rating'
                  : 'Submit Rating'}
              </button>
              {savedRating?.tier && !saving && (
                <button
                  type="button"
                  className="btn btn-ghost btn-block"
                  style={{ marginTop: 8 }}
                  onClick={() => {
                    if (window.confirm('Remove your rating, comment and rating photos for this place? Your check-in stays.')) handleDeleteMine();
                  }}
                >
                  {'\u{1F5D1}\u{FE0F}'} Remove my rating
                </button>
              )}
              {saveMsg && (
                <p className="screen-subtitle" style={{ marginTop: 8, marginBottom: 0 }}>
                  {saveMsg}
                </p>
              )}
              {saveError && (
                <ErrorNotice
                  compact
                  message={friendlyError(saveError, "Couldn't save your rating. Your picks are still here — try again.")}
                  onRetry={handleSubmitReview}
                />
              )}
            </>
          )}
        </div>
      )}

      {firebaseEnabled && reviewsStatus === 'loading' && (
        <div className="section">
          <h3>{'\u{1F4AC}'} Comments</h3>
          <SkeletonList count={2} label="Loading reviews" />
        </div>
      )}

      {firebaseEnabled && reviewsStatus === 'error' && (
        <div className="section">
          <h3>{'\u{1F4AC}'} Comments</h3>
          <ErrorNotice
            message={friendlyError(reviewsError, "Couldn't load reviews right now.")}
            onRetry={() => loadReviews()}
          />
        </div>
      )}

      {firebaseEnabled && reviewsStatus === 'ready' && reviews.length === 0 && (isRateable(landmark) || checkedInHere) && (
        <div className="section">
          <h3>{'\u{1F4AC}'} Comments</h3>
          {myCommentBox}
          <p className="screen-subtitle" style={{ margin: 0 }}>
            No comments yet.
          </p>
        </div>
      )}

      {firebaseEnabled && reviewsStatus === 'ready' && reviews.length > 0 && (
        <div className="section">
          <h3>{'\u{1F4AC}'} Comments ({reviews.length})</h3>
          {myCommentBox}
          {reviews.map((r) => {
            const mine = user && r.userId === user.uid;
            // Yours is already in the "Your comment" box above.
            if (mine && myCommentBox) return null;
            return (
              <div key={r.id} id={`review-${r.id}`} className={`review-item${focusReviewId === r.id ? ' review-focus' : ''}`}>
                <div className="review-head">
                  <strong>{r.userName}</strong>
                  {/* The badge sits with the tier, on the right of the name. */}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {r.ratingTier ? (
                      <span className="tag">
                        {tierById(r.ratingTier)?.emoji} {tierById(r.ratingTier)?.label}
                      </span>
                    ) : null}
                    <VerifiedVisitBadge review={r} />
                  </span>
                </div>
                {r.comment && !(mine && myCommentBox) && <p className="review-comment">{r.comment}</p>}
                {(() => {
                  // firestore.rules already filtered this list down to reviews
                  // this viewer is allowed to see in full (their own, a
                  // friend's, or a public account's) -- so any photo here is
                  // safe to show, no separate client-side gate needed.
                  const photos = r.photoURLs?.length ? r.photoURLs : r.photoURL ? [r.photoURL] : [];
                  if (!photos.length) return null;
                  return (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {photos.map((u, i) => (
                        <img
                          key={i}
                          src={u}
                          alt={`${r.userName}'s visit ${i + 1}`}
                          className="review-photo"
                          loading="lazy"
                          decoding="async"
                          style={{ cursor: 'zoom-in', maxWidth: photos.length > 1 ? '31%' : '100%' }}
                          onClick={(e) => openPhoto(u, e.currentTarget)}
                        />
                      ))}
                    </div>
                  );
                })()}
                {user && (
                  <div className="review-actions">
                    {mine ? (
                      <button className="btn btn-ghost btn-tight" onClick={handleDeleteMine}>
                        Delete
                      </button>
                    ) : blockedNow.has(r.userId) ? (
                      <span className="review-reported">Blocked ✓</span>
                    ) : (
                      <>
                        {reportedNow.has(r.id) || r.reportedBy?.includes(user.uid) ? (
                          <span className="review-reported">Reported ✓</span>
                        ) : (
                          <button className="btn btn-ghost btn-tight" onClick={() => handleReport(r)}>
                            Report
                          </button>
                        )}
                        {(r.photoURLs?.length || r.photoURL) &&
                          (reportedNow.has(`photo:${r.id}`) ? (
                            <span className="review-reported">Photo reported ✓</span>
                          ) : (
                            <button className="btn btn-ghost btn-tight" aria-label={`Report ${r.userName || 'this'}'s photos`} onClick={() => handleReportPhoto({ kind: 'photo', targetId: r.id })}>
                              Report photo
                            </button>
                          ))}
                        <button className="btn btn-ghost btn-tight" onClick={() => handleBlock(r)}>
                          Block
                        </button>
                      </>
                    )}
                  </div>
                )}
                <ReviewReplies reviewId={r.id} currentUser={user} reviewAuthorUid={r.userId} />
              </div>
            );
          })}
        </div>
      )}

      <Lightbox src={lightboxSrc} alt="Visit photo" commonsCredit={commonsCreditFor(landmark, lightboxSrc)} origin={lightboxOrigin} onClose={() => setLightboxSrc(null)} />
    </div>
  );
}
