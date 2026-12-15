import { Capacitor, registerPlugin } from '@capacitor/core';
import { META_APP_ID, STORIES_DIRECT } from './featureFlags';
import { shareLink } from './share';

// Sharing the share image (item 20, 2026-12-15; the image is made by
// shareImage.js). In order, the first that works:
//   1. iPhone app: the PNG is written to the cache folder (@capacitor/
//      filesystem) and handed to the share sheet (@capacitor/share), where
//      Instagram and Facebook show up when they're installed. The file is
//      deleted once the sheet closes.
//   2. Browser that can share files (Web Share API Level 2): the share sheet
//      with the PNG.
//   3. Anywhere else: the PNG is downloaded, and the link goes through
//      shareLink (share sheet or copied) so there's still something to post.
// Closing a share sheet is not an error: { method, cancelled: true }.
//
// Straight to Instagram Stories or Facebook Stories (storiesTargets,
// shareToStory) needs the StoriesShare plugin (ios/App/App/
// StoriesSharePlugin.swift), the STORIES_DIRECT switch and a Meta app ID
// (featureFlags.js). Until then the share sheet above is the way in.

export const SHARE_IMAGE_SAVED = 'Image saved. Post it from your downloads or photos.';

// Registered on first use, as purchases.js does with MaprStore.
let plugin = null;
const StoriesShare = () => (plugin ??= registerPlugin('StoriesShare'));

const isCancel = (e) => e?.name === 'AbortError' || /cancel/i.test(String(e?.message || e || ''));

function isNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** A Blob as base64 (no data: prefix). */
export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      resolve(s.slice(s.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('read failed'));
    reader.readAsDataURL(blob);
  });
}

function downloadBlob(blob, filename) {
  if (typeof document === 'undefined' || typeof URL?.createObjectURL !== 'function') return false;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
    return true;
  } catch {
    return false;
  } finally {
    a.remove();
    // Give the download a moment to start before the URL goes.
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  }
}

async function shareNative({ blob, title, text, url, filename }) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  const path = `share-${Date.now()}-${filename}`;
  const { uri } = await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Cache });
  try {
    await Share.share({
      files: [uri],
      ...(title ? { title, dialogTitle: title } : {}),
      ...(text ? { text } : {}),
      ...(url ? { url } : {}),
    });
    return { method: 'native' };
  } finally {
    Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {});
  }
}

/**
 * Shares a PNG Blob. `toast` is useToast()'s { show } (optional).
 * Returns { method }: 'native', 'web', 'download' (with `link`, what
 * shareLink did) or 'none'; with cancelled: true when the sheet was closed.
 */
export async function shareImage({ blob, title, text, url, toast, filename = 'landmark-hunters.png' } = {}) {
  if (!blob) return { method: 'none' };

  if (isNative()) {
    try {
      return await shareNative({ blob, title, text, url, filename });
    } catch (e) {
      if (isCancel(e)) return { method: 'native', cancelled: true };
      /* the sheet or the file failed: try the browser's way */
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && typeof File === 'function') {
    const file = new File([blob], filename, { type: blob.type || 'image/png' });
    let canShareFile = false;
    try {
      canShareFile = navigator.canShare({ files: [file] });
    } catch {
      canShareFile = false;
    }
    if (canShareFile) {
      try {
        // The link rides along in the text: some apps drop `url` when there's a file.
        const body = [text, url].filter(Boolean).join(' ');
        await navigator.share({ files: [file], ...(title ? { title } : {}), ...(body ? { text: body } : {}) });
        return { method: 'web' };
      } catch (e) {
        if (e?.name === 'AbortError') return { method: 'web', cancelled: true };
        /* not allowed here: download instead */
      }
    }
  }

  if (downloadBlob(blob, filename)) {
    const link = url ? await shareLink({ title, text, url, toast }) : null;
    if (!url) toast?.show(SHARE_IMAGE_SAVED, { tone: 'success' });
    return { method: 'download', ...(link ? { link: link.method } : {}) };
  }
  if (url || text) {
    const link = await shareLink({ title, text, url, toast });
    return { method: link.method };
  }
  toast?.show("Couldn't share the image. Try again.");
  return { method: 'none' };
}

export const STORY_TARGETS = {
  instagram: 'Share to Instagram Stories',
  facebook: 'Share to Facebook Stories',
};

/**
 * Which Stories apps can be shared to directly: [] unless STORIES_DIRECT is
 * on, there's a Meta app ID, this is the iPhone app and the app is
 * installed. `flags` overrides the switches (tests).
 */
export async function storiesTargets(flags = {}) {
  const on = flags.direct ?? STORIES_DIRECT;
  const appId = flags.appId ?? META_APP_ID;
  if (!on || !appId || !isNative()) return [];
  try {
    const found = await StoriesShare().available();
    return Object.keys(STORY_TARGETS).filter((t) => found?.[t] === true);
  } catch {
    return [];
  }
}

/** Opens Instagram or Facebook Stories with the image as the background. */
export async function shareToStory({ target, blob, appId = META_APP_ID }) {
  if (!STORY_TARGETS[target]) throw new Error(`Unknown Stories target: ${target}`);
  const image = await blobToBase64(blob);
  await StoriesShare().share({ target, image, appId });
  return { method: target };
}
