import { useCallback, useEffect, useRef, useState } from 'react';
import { initialRating } from './initialRating';
import { useCheckIn } from '../lib/useCheckIn';
import { useAuth } from '../lib/AuthContext';
import { useFriends } from '../lib/FriendsContext';
import { useRatings } from '../lib/RatingsContext';
import { useMyPhotos } from '../lib/MyPhotosContext';
import { submitReview, ratingDraftKey } from '../lib/reviews';
import { enqueueRating, RATING_QUEUED_MESSAGE, RATING_QUEUED_PHOTOS_MESSAGE, RATING_QUEUED_WITH_PHOTOS_MESSAGE } from '../lib/ratingQueue';
import { queueCheckinPhoto, queueReviewPhotos, PHOTO_QUEUED_MESSAGE } from '../lib/photoQueue';
import { clearPersisted, markDraftSubmitting, unmarkDraftSubmitting } from '../lib/usePersistentState';
import { friendlyError, isOffline } from '../lib/friendlyError';
import ErrorNotice from './ErrorNotice';
import { attachCheckinPhoto } from '../lib/leaderboard';
import { claimPhotoBonusAndTell, photoButtonLabel, usePhotoBonusOpen } from '../lib/photoBonus';
import { claimLandmarkBonusAndTell } from '../lib/landmarkBonus';
import { useToast } from '../lib/ToastContext';
import { pickPhoto } from '../lib/imageUtils';
import { isRateable, diversityHint, ratingAsDraft } from '../lib/ratingFlow';
import RatingFlow from './RatingFlow';
import TipComposer from './tips/TipComposer';
import { hasMyTip } from '../lib/tipCheckin';
import { useDisagreementAsk } from '../lib/useDisagreementAsk';
import { useStagedLabel } from '../lib/useStagedLabel';
import { postingStages } from '../lib/postingStages';
import CheckInBlast from './CheckInBlast';
import { useGeo } from '../lib/GeoContext';
import { presenceLabel } from '../lib/presence';
import MissionPanel from './MissionPanel';
import MissionResult from './MissionResult';
import { missionFor } from '../lib/missionAnswerQueue';
import { OFFLINE_HINT, OFFLINE_SAVED_MESSAGE, OFFLINE_CANT_CHECKIN_MESSAGE, offlineCheckinBlocked } from '../lib/offlineCheckins';
import { useOnlineStatus } from '../lib/useOnlineStatus';
import { success as hapticSuccess } from '../lib/haptics';
import { usePulseOnChange } from '../lib/pulse';
import { getRegion } from '../data/regions';
import { buildLandmarkLink } from '../lib/deepLinks';
import { createShareImage, ownPhoto, storedPhoto } from '../lib/shareImage';
import ShareImageSheet from './ShareImageSheet';
import AchievementCelebration from './AchievementCelebration';
import { createAchievementCard } from '../lib/achievementCard';
import { SHARE_TITLE, shareText } from '../lib/achievementCopy';
import { serverTotalPoints } from '../lib/achievements';
import { referralLink } from '../lib/referrals';
import { HELD_MESSAGE } from '../lib/textFilter';
import { CLOSE_CHECKIN_OVERLAYS_EVENT, navigateClear } from '../lib/closeCheckInOverlays';

// Pops up the moment "Check In" is tapped -- nothing is claimed yet. Tapping
// Post is what actually registers the check-in (via commitCheckIn) and awards
// the points; Cancel walks away with nothing recorded at all.
//
// Rateable landmarks (history, art, food) get the tier -> chips -> aspects
// flow. A campus-only spot skips rating entirely: one tap confirms the
// check-in, since there's nothing useful Mapr could learn from ranking a
// dorm on Food/Service.
// A guest's check-in (iPhone app, before sign-up) is verified but its points
// are held until the account is created (api/verify-checkin.js answers
// held: true), so the panel says that instead of "+N pts".
// A background upload that failed for good (shown with Try again).
const photosFailedMessage = (n) =>
  n > 1 ? "Some photos couldn't upload. Try again, or add them from the landmark page." : "Your photo couldn't upload. Try again, or add it from the landmark page.";
const heldPointsMessage = (n) => `Your ${n} points are waiting — they're added when you create your account.`;
// An account whose email isn't verified yet (attack 4, 2026-12-18): the
// check-in is saved, its points wait for the email (holdReason 'unverified').
const HELD_UNVERIFIED_MESSAGE = 'Verify your email to collect your points.';

export default function CheckInReview() {
  const { justCheckedIn, checkInOptions, celebration, commitCheckIn, clearJustCheckedIn, claimedMap, presenceResult } = useCheckIn();
  const requireComment = !!checkInOptions?.requireComment;
  // Rate a Landmark (Profile) claims the check-in for 0 points -- see
  // commitCheckIn in CheckInContext. No points were awarded, so this skips
  // the confetti blast and the "+N pts" copy entirely rather than show "+0".
  const ratingOnly = !!checkInOptions?.ratingOnly;
  const toast = useToast();
  // +10 for a photo of a place you checked in to (api/_lib/photoBonus.js
  // decides and checks the photo; a rating-only claim never qualifies).
  const { user } = useAuth();
  const [photoBonusOpen, markPhotoBonusPaid] = usePhotoBonusOpen(user?.uid, ratingOnly ? null : justCheckedIn?.id);
  const askPhotoBonus = (landmarkId) => claimPhotoBonusAndTell(landmarkId, toast, { uid: user?.uid, landmark: justCheckedIn?.landmark || justCheckedIn, onRetake: () => navigateClear(`/landmarks/${(justCheckedIn?.landmark || justCheckedIn)?.regionId ?? (justCheckedIn?.landmark || justCheckedIn)?.region}/${landmarkId}`) }).then(markPhotoBonusPaid);
  const { coords } = useGeo();
  const { myUsername } = useFriends();
  const { myReviews, reload: reloadRatings } = useRatings();
  const { myPhotos, reload: reloadMyPhotos } = useMyPhotos();
  const { ask: askDisagreement, node: disagreementNode } = useDisagreementAsk();
  const [rating, setRating] = useState(null);
  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [saving, setSaving] = useState(false);
  // Post waits on the server (points are server-verified, so nothing shows
  // as checked in before it answers). The button says "Posting…" the moment
  // it's tapped and, once the check-in itself is on its way, what it's
  // waiting on (principle 9: anything over 400 ms shows words).
  const [posting, setPosting] = useState(false);
  const postingLabel = useStagedLabel(saving && posting, postingStages({ ratingOnly, offline: isOffline() }));
  const [offlineSaved, setOfflineSaved] = useState(false);
  // Offline with today's offline check-ins used up: Post would need a
  // connection, so the sheet says so and waits (offlineCheckins.js).
  const online = useOnlineStatus();
  const offlineBlocked = !ratingOnly && offlineCheckinBlocked(user?.uid, { online });
  // 'offer' | 'open' | 'done': the "Share a tip for others?" step after a verified visit.
  const [tipState, setTipState] = useState('offer');
  const [hasTipHere, setHasTipHere] = useState(null);
  // A tip is being shared: the sheet stays open until it answers.
  const [tipBusy, setTipBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // { msg, retry }: a message that's a failure shows Try again, but only
  // while it's still the one on screen.
  const [msgRetry, setMsgRetry] = useState(null);
  const failMsg = (m, retry) => {
    setMsg(m);
    setMsgRetry({ msg: m, retry });
  };
  const retryFor = (m) => (msgRetry && msgRetry.msg === m ? msgRetry.retry : null);
  // The check-in write itself failed: shown with Try again, and everything
  // you picked (rating, comment, photos) stays in the form.
  const [postError, setPostError] = useState(null);
  const [posted, setPosted] = useState(false);
  // When this check-in posted: a photo mission must be taken after it.
  const [postedAt, setPostedAt] = useState(null);
  // The full-screen blast shows the instant a check-in posts, then hands
  // off to the quieter "Checked in!" panel below (with "+N pts" only when
  // this check-in paid: the account's first one ever).
  const [blast, setBlast] = useState(false);
  const endBlast = useCallback(() => setBlast(false), []);
  // The "Checked in!" line pulses once when it shows (after the blast, or
  // at once for a rating or an offline save). The buzz already fired on post.
  const postedHeadRef = useRef(null);
  usePulseOnChange(postedHeadRef, posted && !blast ? postedAt : null);
  // The share image sheet (item 20), from the "Checked in!" panel.
  const [imageOpen, setImageOpen] = useState(false);
  // The celebration after the blast (item 20, 2026-12-18): the points, the
  // account's total read from the server once the award has landed
  // (undefined while reading, null when there is none), and the 4:5 share
  // card, which waits on that same read.
  const [celebrateOpen, setCelebrateOpen] = useState(false);
  const [serverTotal, setServerTotal] = useState(undefined);
  const totalRead = useRef(null);
  // Every preview blob URL made, so they can be released (they otherwise
  // hold the full photo in memory until the page closes).
  const previewUrls = useRef(new Set());
  const makePreview = (f) => {
    const u = URL.createObjectURL(f);
    previewUrls.current.add(u);
    return u;
  };
  const releasePreview = (u) => {
    if (previewUrls.current.delete(u)) URL.revokeObjectURL(u);
  };
  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      urls.clear();
    };
  }, []);

  // The check-in this modal is showing right now. Background saves compare
  // against it so a late error from an earlier check-in can't land on the
  // next one's modal.
  const currentCheckIn = useRef(justCheckedIn);
  useEffect(() => {
    currentCheckIn.current = justCheckedIn;
  }, [justCheckedIn]);

  useEffect(() => {
    if (justCheckedIn) {
      // No setRating(null) here: RatingFlow (mounted in this same commit)
      // reports its own starting state, including a pre-picked tier or a
      // restored draft, and this effect runs after it and would wipe that.
      previewUrls.current.forEach((u) => URL.revokeObjectURL(u));
      previewUrls.current.clear();
      setPhotoFiles([]);
      setPhotoPreviews([]);
      setMsg(null);
      setPostError(null);
      setPosted(false);
      setOfflineSaved(false);
      setBlast(false);
      setImageOpen(false);
      setCelebrateOpen(false);
      setServerTotal(undefined);
      totalRead.current = null;
      setTipState('offer');
      setHasTipHere(null);
    }
  }, [justCheckedIn]);

  // One tip per person per place: no offer where you already have one (an
  // unknown answer still offers; the server refuses a second tip).
  useEffect(() => {
    // Only when a tip could be offered at all.
    if (!justCheckedIn || !user?.uid || user.isAnonymous === true || checkInOptions?.ratingOnly) return undefined;
    let cancelled = false;
    hasMyTip(user.uid, justCheckedIn.id, justCheckedIn.regionId || justCheckedIn.region).then((has) => {
      if (!cancelled) setHasTipHere(has);
    });
    return () => {
      cancelled = true;
    };
  }, [justCheckedIn, user?.uid, user?.isAnonymous, checkInOptions?.ratingOnly]);

  // The trivia mission answered in this sheet (owner, 2026-11-25): Done
  // first shows the result screen (right or wrong, and the right answer),
  // and only its own Done closes. Done tapped while the answer is still
  // being checked waits for it, then shows the result.
  const [trivia, setTrivia] = useState(null); // null | 'answering' | { result }
  const [resultOpen, setResultOpen] = useState(false);
  const [closeAfterAnswer, setCloseAfterAnswer] = useState(false);
  const onTrivia = useCallback((e) => {
    if (e.status === 'answering') setTrivia('answering');
    else if (e.status === 'answered') setTrivia({ result: e.result });
    else {
      setTrivia(null);
      setCloseAfterAnswer(false);
    }
  }, []);
  useEffect(() => {
    if (closeAfterAnswer && trivia?.result) {
      setCloseAfterAnswer(false);
      setResultOpen(true);
    }
  }, [closeAfterAnswer, trivia]);
  useEffect(() => {
    setTrivia(null);
    setResultOpen(false);
    setCloseAfterAnswer(false);
  }, [justCheckedIn?.id]);

  // A toast's button going to another screen (the photo bonus's Settings,
  // Retake; closeCheckInOverlays.js) closes this sheet, blast and
  // celebration included, so the new screen isn't covered. Not mid-Post,
  // mid-tip or while a trivia answer is being checked: it closes the moment
  // that finishes. A close asked with no sheet open is dropped.
  const [navClose, setNavClose] = useState(false);
  const navBusy = saving || tipBusy || trivia === 'answering';
  const openRef = useRef(!!justCheckedIn);
  openRef.current = !!justCheckedIn;
  useEffect(() => {
    const ask = () => openRef.current && setNavClose(true);
    window.addEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, ask);
    return () => window.removeEventListener(CLOSE_CHECKIN_OVERLAYS_EVENT, ask);
  }, []);
  useEffect(() => {
    if (!navClose) return;
    if (!justCheckedIn) {
      setNavClose(false);
      return;
    }
    if (navBusy) return;
    setNavClose(false);
    clearJustCheckedIn();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clearJustCheckedIn: a new function each render
  }, [navClose, navBusy, justCheckedIn]);

  if (!justCheckedIn) return null;

  const rateable = isRateable(justCheckedIn);
  const draftKey = ratingDraftKey(user?.uid, justCheckedIn.id);
  // Re-checking in at a place you already rated: start from what's on file so
  // posting doesn't blank the saved comment, chips and love notes.
  const existing = myReviews?.[justCheckedIn.id] || null;
  // Rated before ever visiting (rating needs no check-in): the real visit
  // asks again. The old pick is the starting point, but Post saves what's on
  // screen as the new rating, replacing the earlier one.
  const ratedBeforeVisit = !ratingOnly && !!existing?.ratingTier && !claimedMap?.[justCheckedIn.id];

  const onPhoto = async () => {
    let f;
    try {
      f = await pickPhoto();
    } catch (e) {
      failMsg(friendlyError(e, "Couldn't use that photo. Try again, or pick another one."), onPhoto);
      return;
    }
    if (f && photoFiles.length < 3) {
      setPhotoFiles((prev) => (prev.length < 3 ? [...prev, f] : prev));
      setPhotoPreviews((prev) => (prev.length < 3 ? [...prev, makePreview(f)] : prev));
    }
  };
  // Puts photos on the check-in doc, one after another. No connection: each
  // waits on this phone and uploads on its own. Returns what didn't go.
  const attachPhotos = async (checkIn, files) => {
    const failed = [];
    let queued = false;
    for (const f of files) {
      try {
        await attachCheckinPhoto(user.uid, checkIn.id, f);
      } catch (err) {
        if (!err?.userMessage && (await queueCheckinPhoto({ userId: user.uid, landmarkId: checkIn.id, landmarkName: checkIn.name, file: f }).catch(() => null))) queued = true;
        else failed.push(f);
      }
    }
    return { failed, queued };
  };
  // Try again on "couldn't upload": sends just the photos that failed.
  const retryPhotos = async (checkIn, files) => {
    setMsg(null);
    const { failed, queued } = await attachPhotos(checkIn, files);
    await reloadMyPhotos().catch(() => {});
    if (currentCheckIn.current !== checkIn) return;
    if (failed.length) failMsg(photosFailedMessage(failed.length), () => retryPhotos(checkIn, failed));
    else setMsg(queued ? PHOTO_QUEUED_MESSAGE : files.length > 1 ? 'Your photos are added.' : 'Your photo is added.');
  };
  const removePhoto = (i) => {
    releasePreview(photoPreviews[i]);
    setPhotoFiles((prev) => prev.filter((_, idx) => idx !== i));
    setPhotoPreviews((prev) => prev.filter((_, idx) => idx !== i));
  };

  const submit = async () => {
    if (rateable && !rating) {
      setMsg('Pick one of the three first.');
      return;
    }
    if (rateable && requireComment && !rating?.comment?.trim()) {
      setMsg('Add a quick comment — Mapr needs to know why, not just yes or no.');
      return;
    }
    setSaving(true);
    setMsg(null);
    setPostError(null);
    // A re-rating two levels from your own earlier answer on this place asks
    // what happened first (before anything is posted, so closing can't lose it).
    const disagreement = rateable
      ? await askDisagreement({ userId: user.uid, landmark: justCheckedIn, tier: rating.tier, comment: rating.comment })
      : undefined;
    let result;
    setPosting(true);
    try {
      // The server stays the gate here: nothing reads as "checked in" (and
      // no points show) until this resolves, so a refused or failed claim
      // can never look like it counted. With no internet the check-in, its
      // rating and its photos are saved on the phone instead and sync on
      // their own (offlineCheckins.js); points come once the server checks it.
      const offlineReview = rateable
        ? JSON.parse(JSON.stringify({ userId: user.uid, userName: myUsername || user.displayName || 'Explorer', landmark: justCheckedIn, rating, disagreement: disagreement ?? null }))
        : null;
      result = await commitCheckIn(coords, { review: offlineReview, photos: photoFiles });
    } catch (e) {
      setPosting(false);
      // The check-in write itself failed -- no points awarded, nothing to
      // show as posted.
      setPostError(e);
      setSaving(false);
      return;
    }
    setPosting(false);
    if (result?.queuedOffline) {
      if (rateable) clearPersisted(draftKey);
      // Saved on this phone counts: it syncs on its own.
      hapticSuccess();
      setOfflineSaved(true);
      setPosted(true);
      setPostedAt(Date.now());
      setBlast(false);
      setSaving(false);
      setMsg(result.offlineMessage || OFFLINE_SAVED_MESSAGE);
      return;
    }
    // Points are awarded and the visit counted the instant commitCheckIn
    // resolves -- that's the whole check-in as far as the traveler's
    // concerned, so celebrate right away instead of making them sit through
    // the rating/photo save (which, with photos, can take several seconds
    // per photo) and two reload queries first. Everything below this line
    // is a bonus save that runs in the background; a failure there shows up
    // as a small note under the already-posted success panel, it never
    // delays or reads as "check-in failed" when it actually succeeded.
    // One success buzz for the check-in; the rating save below doesn't add another.
    hapticSuccess();
    setPosted(true);
    setPostedAt(Date.now());
    setBlast(!ratingOnly);
    setSaving(false);
    const thisCheckIn = justCheckedIn;
    // commitCheckIn waited for the server's award, so the total read now
    // includes it.
    if (!ratingOnly) {
      setCelebrateOpen(true);
      setServerTotal(undefined);
      totalRead.current = serverTotalPoints(user);
      totalRead.current.then((t) => {
        if (currentCheckIn.current === thisCheckIn) setServerTotal(t);
      });
    }
    // A place's own bonus (the Alhambra Water Tower's 1,000), once per account.
    if (!ratingOnly) claimLandmarkBonusAndTell(thisCheckIn, toast);
    const setBgMsg = (m, retry) => {
      if (currentCheckIn.current !== thisCheckIn) return;
      if (retry) failMsg(m, retry);
      else setMsg(m);
    };

    if (rateable) {
      // The draft stays in storage until the save lands (so a failure keeps
      // it), but is flagged so the landmark page doesn't call it "restored"
      // while this is still uploading.
      const draftMark = markDraftSubmitting(draftKey, ratingAsDraft(rating));
      const reviewArgs = {
        userId: user.uid,
        userName: myUsername || user.displayName || 'Explorer',
        landmark: justCheckedIn,
        rating,
        disagreement,
      };
      // Retried, logged, and kept on this phone if it still can't save
      // (ratingQueue.js), so this never ends on "couldn't save".
      const save = (files) => submitReview({ ...reviewArgs, photoFiles: files }, { source: 'checkin' });
      save(photoFiles)
        // A rating holds 3 photos. On a repeat visit the old ones can fill it,
        // and the cap used to refuse the whole rating: save the rating, and
        // put the new photos on this check-in instead.
        .catch(async (e) => {
          if (!photoFiles.length || !/holds up to|the most it can hold/.test(String(e?.message || ''))) throw e;
          const res = await save([]);
          const { failed, queued: photoQueued } = await attachPhotos(thisCheckIn, photoFiles);
          return { ...res, photoFailed: failed.length > 0, failedPhotos: failed, photoQueued: photoQueued || res.photoQueued };
        })
        .then(async (res) => {
          if (res?.queued) {
            // Waiting on this phone; the draft stays so the landmark page
            // shows it until the queue sends it.
            unmarkDraftSubmitting(draftKey, draftMark);
            setBgMsg(res.photoQueued ? RATING_QUEUED_WITH_PHOTOS_MESSAGE : res.photosDropped ? RATING_QUEUED_PHOTOS_MESSAGE : RATING_QUEUED_MESSAGE);
            return;
          }
          // Saved -- the in-progress copy on this device isn't needed. (On
          // failure it's kept, so the landmark page reopens with it.)
          clearPersisted(draftKey);
          unmarkDraftSubmitting(draftKey, draftMark);
          await Promise.all([reloadRatings(), reloadMyPhotos()]).catch(() => {});
          // The word filter held the comment: only you see it until it's reviewed.
          if (res?.held && !res?.photoQueued && !res?.photoFailed) setBgMsg(HELD_MESSAGE);
          if (res?.photoQueued) setBgMsg(PHOTO_QUEUED_MESSAGE);
          else if (res?.photoFailed) setBgMsg(photosFailedMessage(res.failedPhotos.length), () => retryPhotos(thisCheckIn, res.failedPhotos));
          else if (photoFiles.length && !ratingOnly) askPhotoBonus(justCheckedIn.id);
        })
        .catch(async (e) => {
          unmarkDraftSubmitting(draftKey, draftMark);
          // Only a mistake the person has to fix gets here; it says what to
          // change. Anything else is kept on this phone like any failed save.
          if (e?.userMessage) {
            setBgMsg(`${e.userMessage} Your picks are kept on the landmark page.`);
            return;
          }
          enqueueRating(reviewArgs);
          const photosQueued = photoFiles.length ? await queueReviewPhotos({ userId: user.uid, landmark: justCheckedIn, files: photoFiles }).catch(() => null) : null;
          setBgMsg(photosQueued ? RATING_QUEUED_WITH_PHOTOS_MESSAGE : photoFiles.length ? RATING_QUEUED_PHOTOS_MESSAGE : RATING_QUEUED_MESSAGE);
        });
    } else if (photoFiles.length) {
      // No rating here, so the photo lives on the check-in doc instead.
      // Every photo picked, one after another -- not just the first.
      (async () => {
        const { failed: failedPhotos, queued } = await attachPhotos(thisCheckIn, photoFiles);
        const failed = failedPhotos.length > 0;
        await reloadMyPhotos().catch(() => {});
        if (failed) setBgMsg(photosFailedMessage(failedPhotos.length), () => retryPhotos(thisCheckIn, failedPhotos));
        else if (queued) setBgMsg(PHOTO_QUEUED_MESSAGE);
        if (!ratingOnly && (!failed || photoFiles.length > 1)) askPhotoBonus(justCheckedIn.id);
      })();
    }
  };

  const close = () => {
    if (tipBusy) return;
    if (trivia === 'answering') {
      setCloseAfterAnswer(true);
      return;
    }
    if (trivia?.result && !resultOpen) {
      setResultOpen(true);
      return;
    }
    clearJustCheckedIn();
  };

  // The share card's background: the photo just taken at this check-in
  // first, then a photo saved at this landmark earlier, then the
  // landmark's own stored photo. Gradient only when none load.
  const sharePhotosFor = (place) => [
    ownPhoto(photoPreviews[0] || myPhotos?.[place.id]?.[0] || myPhotos?.[justCheckedIn.id]?.[0]),
    storedPhoto(place),
  ];

  if (posted && blast) {
    return (
      <CheckInBlast
        landmarkName={justCheckedIn.landmark?.name || justCheckedIn.name || ''}
        points={celebration?.points ?? 0}
        message={celebration?.message}
        onDone={endBlast}
      />
    );
  }

  return (
    <div className="modal-backdrop" onClick={() => !saving && close()}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        {disagreementNode}
        {posted && resultOpen && trivia?.result ? (
          <MissionResult mission={missionFor(justCheckedIn.landmark || justCheckedIn)} result={trivia.result} onDone={clearJustCheckedIn} />
        ) : posted ? (
          <>
            <h3 ref={postedHeadRef} className="pulse-from-start" style={{ marginTop: 0 }}>
              {offlineSaved
                ? `${'\u{1F4E5}'} Saved on your phone`
                : ratingOnly
                  ? `${'\u{2B50}'} Rated!`
                  : `${'\u{1F3AF}'} Checked in!${celebration?.points > 0 ? ` +${celebration.points} pts` : ''}`}
            </h3>
            {!ratingOnly && celebration?.heldPoints > 0 && (
              <p className="screen-subtitle" role="status" style={{ marginTop: 8, marginBottom: 0 }}>
                {celebration.heldUnverified ? HELD_UNVERIFIED_MESSAGE : heldPointsMessage(celebration.heldPoints)}
              </p>
            )}
            {!ratingOnly && celebration?.message && <div className="celebration-banner">{celebration.message}</div>}
            {!ratingOnly && presenceResult && presenceResult.landmarkId === justCheckedIn.id && (
              <p className={`presence-line ${presenceResult.verified ? 'presence-verified' : ''}`} style={{ marginTop: 8, marginBottom: 0 }}>
                {presenceResult.verified ? '\u2713 ' : ''}
                {presenceLabel(presenceResult)}
              </p>
            )}
            {msg &&
              (retryFor(msg) ? (
                <ErrorNotice compact message={msg} onRetry={retryFor(msg)} />
              ) : (
                <p className="screen-subtitle" style={{ marginTop: 8, marginBottom: 0 }}>
                  {msg}
                </p>
              ))}
            {/* The place's mission (the Abacos), unlocked now that the check-in posted,
                and right away for one saved offline too (it ships with the app;
                the answer is checked once the check-in syncs). */}
            {!ratingOnly && <MissionPanel key={justCheckedIn.id} landmark={justCheckedIn.landmark || justCheckedIn} checkedInAt={postedAt} onTrivia={onTrivia} offline={!!offlineSaved} />}
            {/* After a verified visit, the rating flow offers a tip (Phase 1). */}
            {!ratingOnly && presenceResult?.verified && presenceResult.landmarkId === justCheckedIn.id && user?.uid && user.isAnonymous !== true && hasTipHere !== true && tipState !== 'done' && (
              <div style={{ marginTop: 12 }}>
                {tipState === 'open' ? (
                  <TipComposer
                    uid={user.uid}
                    checkinId={presenceResult.checkinId}
                    landmarkName={justCheckedIn.name}
                    onCancel={() => setTipState('done')}
                    onBusyChange={setTipBusy}
                    onPosted={(out) => {
                      setTipState('done');
                      setMsg(out?.status === 'held' ? 'Thanks! Your tip shows once it is reviewed.' : 'Thanks! Your tip is up on the landmark page.');
                    }}
                  />
                ) : (
                  <button type="button" className="btn btn-ghost btn-block" onClick={() => setTipState('open')}>
                    {/* A place someone added (Add a landmark): a new find to share (Phase 3). */}
                    {'\u{1F4A1}'} {(justCheckedIn.landmark || justCheckedIn).createdBy ? 'Share this find?' : 'Share a tip for others?'}
                  </button>
                )}
              </div>
            )}
            {/* The story-format image (item 20): the place's own stored photo
                with its credit (never Google's), its name and the points this
                check-in paid (none shown when it paid none). */}
            {!ratingOnly && !offlineSaved && (
              <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 12 }} onClick={() => setImageOpen(true)} disabled={tipBusy}>
                Share image
              </button>
            )}
            {imageOpen && (() => {
              const place = justCheckedIn.landmark || justCheckedIn;
              const regionId = place.regionId ?? place.region;
              return (
                <ShareImageSheet
                  getImage={() =>
                    createShareImage({
                      variant: 'checkin',
                      title: place.name,
                      points: celebration?.points > 0 ? celebration.points : undefined,
                      city: getRegion(regionId)?.name,
                      date: postedAt || Date.now(),
                      photo: sharePhotosFor(place)[0],
                      fallbackPhoto: sharePhotosFor(place)[1],
                    })
                  }
                  share={{
                    title: 'Landmark Hunters',
                    text: `I checked in at ${place.name} on Landmark Hunters`,
                    url: regionId && place.id ? buildLandmarkLink(regionId, place.id) : undefined,
                  }}
                  onClose={() => setImageOpen(false)}
                />
              );
            })()}
            {/* The celebration over this panel once the blast is done: the
                points, the server's total and the 4:5 share card. Shares
                only on a tap; Done comes back to this panel, with Download
                the App under it (owner, 2026-12-31). */}
            {celebrateOpen && !ratingOnly && !offlineSaved && (() => {
              const place = justCheckedIn.landmark || justCheckedIn;
              const city = getRegion(place.regionId ?? place.region)?.name || null;
              const paid = celebration?.points > 0 ? celebration.points : 0;
              return (
                <AchievementCelebration
                  kind="checkin"
                  place={place.name}
                  city={city}
                  points={paid}
                  total={serverTotal}
                  getImage={async () =>
                    createAchievementCard({
                      variant: 'checkin',
                      title: place.name,
                      points: paid,
                      total: await (totalRead.current || null),
                      city,
                      date: postedAt || Date.now(),
                      photos: sharePhotosFor(place),
                    })
                  }
                  share={{ title: SHARE_TITLE, text: shareText('checkin', { place: place.name }), url: referralLink(user?.isAnonymous ? null : myUsername) }}
                  onClose={() => setCelebrateOpen(false)}
                />
              );
            })()}
            <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={close} disabled={tipBusy}>
              Done
            </button>
          </>
        ) : (
          <>
            <h3 style={{ marginTop: 0 }}>
              {'\u{1F4CD}'} {requireComment ? `Rate ${justCheckedIn.name}` : `Check in to ${justCheckedIn.name}?`}
            </h3>
            {rateable ? (
              <>
                <p className="screen-subtitle" style={{ marginTop: 0 }}>
                  {requireComment
                    ? 'This also claims a check-in — a comment is required so Mapr knows why.'
                    : 'How was it? One tap is enough — the rest is optional.'}
                </p>
                {ratedBeforeVisit && (
                  <p className="screen-subtitle" style={{ marginTop: -10, fontSize: '0.78rem' }}>
                    {'\u{1F501}'} You rated this before you visited. Now that you're here, confirm or change it — this
                    rating replaces the earlier one.
                  </p>
                )}
                <p className="screen-subtitle" style={{ marginTop: -10, fontSize: '0.78rem' }}>
                  Mapr gets smarter with every rating you give. Rate for you, and your next picks improve.
                </p>
                {(() => {
                  const hint = diversityHint(Object.values(myReviews));
                  return hint ? (
                    <p className="screen-subtitle" style={{ marginTop: -10, fontSize: '0.78rem' }}>
                      {'\u{1F4A1}'} {hint}
                    </p>
                  ) : null;
                })()}
                <RatingFlow
                  key={justCheckedIn.id}
                  landmark={justCheckedIn}
                  initial={initialRating(existing, checkInOptions?.initialTier)}
                  onChange={setRating}
                  requireComment={requireComment}
                  draftKey={draftKey}
                  tagUid={user?.uid}
                />
              </>
            ) : (
              <p className="screen-subtitle" style={{ marginTop: 0 }}>
                Add a photo if you like, then tap Confirm.
              </p>
            )}

            {photoPreviews.length > 0 && (
              <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                {photoPreviews.map((src, i) => (
                  <div key={i} style={{ position: 'relative' }}>
                    <img
                      src={src}
                      alt={`Photo ${i + 1}`}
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
            {photoFiles.length < 3 && (
              <div style={{ marginTop: 12 }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onPhoto}>
                  {photoButtonLabel(`\u{1F4F8} Add photo (${photoFiles.length}/3)`, photoBonusOpen)}
                </button>
              </div>
            )}

            {msg &&
              (retryFor(msg) ? (
                <ErrorNotice compact message={msg} onRetry={retryFor(msg)} />
              ) : (
                <p className="screen-subtitle" style={{ marginTop: 8, marginBottom: 0 }}>
                  {msg}
                </p>
              ))}
            {offlineBlocked ? (
              <p className="screen-subtitle offline-checkin-blocked" role="status" style={{ marginTop: 8, marginBottom: 0 }}>
                {OFFLINE_CANT_CHECKIN_MESSAGE}
              </p>
            ) : (
              !ratingOnly &&
              isOffline() && (
                <p className="screen-subtitle offline-checkin-hint" role="note" style={{ marginTop: 8, marginBottom: 0 }}>
                  {OFFLINE_HINT}
                </p>
              )
            )}
            {postError && (
              <ErrorNotice
                compact
                message={friendlyError(postError, "Couldn't check in. Nothing was counted. Try again.")}
                onRetry={submit}
              />
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                className="btn btn-primary btn-block"
                disabled={saving || offlineBlocked || (rateable && !rating) || (rateable && requireComment && !rating?.comment?.trim())}
                aria-busy={saving}
                onClick={submit}
              >
                {saving ? postingLabel || 'Posting…' : rateable ? 'Post' : 'Confirm check-in \u{2713}'}
              </button>
              <button className="btn btn-ghost" onClick={close} disabled={saving}>
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
