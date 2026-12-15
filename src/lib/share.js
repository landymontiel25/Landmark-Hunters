import { Capacitor } from '@capacitor/core';

// One way to share anything (item 4, 2026-12-15): a landmark, an itinerary,
// a finished trip, an invite. In order, the first that works:
//   1. the iPhone app's own share sheet (@capacitor/share)
//   2. the browser's share sheet (Web Share API, navigator.share)
//   3. the link copied to the clipboard, with a "Link copied" toast
//   4. the link selected in a hidden text box and copied the old way
//      (execCommand), never a prompt
// Closing a share sheet is not an error: it returns { method, cancelled }
// and shows nothing. `toast` is useToast()'s { show } (optional).
// Returns { method }: 'native', 'web', 'clipboard', 'select' or 'none'.

export const LINK_COPIED = 'Link copied';
export const TEXT_COPIED = 'Copied. Paste it in a text, email or anywhere.';

// Web: AbortError. iOS app: the plugin rejects with "Share canceled".
const isCancel = (e) => e?.name === 'AbortError' || /cancel/i.test(String(e?.message || e || ''));

function isNative() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

// Copies by selecting the text in an off-screen box (older browsers, or a
// clipboard that refused). True when the browser says it copied.
function copyBySelecting(value) {
  if (typeof document === 'undefined' || typeof document.execCommand !== 'function') return false;
  const box = document.createElement('textarea');
  box.value = value;
  box.setAttribute('readonly', '');
  box.style.position = 'fixed';
  box.style.top = '-1000px';
  box.style.opacity = '0';
  document.body.appendChild(box);
  try {
    box.select();
    box.setSelectionRange?.(0, value.length);
    return document.execCommand('copy') === true;
  } catch {
    return false;
  } finally {
    box.remove();
  }
}

export async function shareLink({ title, text, url, toast } = {}) {
  const payload = { ...(title ? { title } : {}), ...(text ? { text } : {}), ...(url ? { url } : {}) };

  if (isNative()) {
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({ ...payload, ...(title ? { dialogTitle: title } : {}) });
      return { method: 'native' };
    } catch (e) {
      if (isCancel(e)) return { method: 'native', cancelled: true };
      /* the sheet failed: copy instead */
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return { method: 'web' };
    } catch (e) {
      if (e?.name === 'AbortError') return { method: 'web', cancelled: true };
      /* not allowed here (no tap to go with it, say): copy instead */
    }
  }

  // Copy the link; a share with no link (a guest's itinerary) copies its text.
  const value = url || text || '';
  const copied = url ? LINK_COPIED : TEXT_COPIED;
  if (!value) return { method: 'none' };
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      toast?.show(copied, { tone: 'success' });
      return { method: 'clipboard' };
    } catch {
      /* clipboard blocked: select it instead */
    }
  }
  if (copyBySelecting(value)) {
    toast?.show(copied, { tone: 'success' });
    return { method: 'select' };
  }
  toast?.show(url ? `Couldn't copy the link. Here it is: ${url}` : "Couldn't share that. Try again.");
  return { method: 'none' };
}
