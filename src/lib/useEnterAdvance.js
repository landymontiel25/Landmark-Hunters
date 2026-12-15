// The keyboard's Next / Return key in a form (item 18): Enter on a field
// that isn't the last moves to the next one, and Enter on the last one
// submits the form (or, with nothing to submit, closes the keyboard).
// Without this, enterKeyHint="next" only changes the key's label, and
// Return anywhere inside a <form> submits it before the rest is filled in.
//
// Put it on the form (or the box holding the fields when there's no form):
//   <form onSubmit={save} onKeyDown={onEnterAdvance}>
// The fields it walks are that element's text-like inputs, textareas and
// selects, in page order, skipping disabled, read-only and hidden ones.
// It leaves alone:
// - a textarea, where Enter is a new line (unless it's marked
//   data-enter-advance, for one that's a single line in spirit),
// - a search box (enterKeyHint="search"), where Enter means search,
// - a key a field already handled itself (preventDefault, e.g. "add fact"),
// - typing still being composed (Japanese, Chinese, Korean keyboards),
// - Enter with Shift, Ctrl, Alt or Cmd held.

// Input types you don't type into: never a stop on the walk.
const NOT_TYPED = new Set(['hidden', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color']);

function isField(el) {
  const tag = el.tagName;
  if (tag === 'INPUT') {
    if (NOT_TYPED.has((el.getAttribute('type') || 'text').toLowerCase())) return false;
  } else if (tag !== 'TEXTAREA' && tag !== 'SELECT') {
    return false;
  }
  if (el.disabled || el.readOnly || el.hidden || el.tabIndex < 0) return false;
  if (el.closest('[hidden], [aria-hidden="true"], fieldset[disabled]')) return false;
  return true;
}

// The fields inside `scope`, in page order.
export function enterFields(scope) {
  if (!scope?.querySelectorAll) return [];
  return [...scope.querySelectorAll('input, textarea, select')].filter(isField);
}

const isSubmitButton = (el) =>
  (el.tagName === 'BUTTON' && (el.getAttribute('type') || 'submit').toLowerCase() === 'submit') ||
  (el.tagName === 'INPUT' && ['submit', 'image'].includes((el.getAttribute('type') || '').toLowerCase()));

export function onEnterAdvance(e) {
  if (e.key !== 'Enter' || e.defaultPrevented) return;
  if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
  // 229: the key that confirms an IME composition on browsers that don't
  // set isComposing on it.
  if (e.nativeEvent?.isComposing || e.isComposing || e.keyCode === 229) return;
  const el = e.target;
  if (!el || !isField(el)) return;
  if (el.tagName === 'TEXTAREA' && !el.hasAttribute('data-enter-advance')) return;
  if ((el.getAttribute('enterkeyhint') || '').toLowerCase() === 'search') return;

  const fields = enterFields(e.currentTarget);
  const i = fields.indexOf(el);
  if (i < 0) return;
  e.preventDefault();
  const next = fields[i + 1];
  if (next) {
    next.focus();
    return;
  }
  // The last field: submit the way the form's button would, so its
  // validation (required, minLength) still runs. A button that's off
  // (still busy, or not filled in enough) means nothing happens, the same
  // as tapping it.
  const form = el.form;
  const submitter = form ? [...form.elements].find(isSubmitButton) : null;
  if (submitter) {
    if (!submitter.disabled) form.requestSubmit(submitter);
    return;
  }
  el.blur();
}

// The same handler, for code that reads better as a hook.
export default function useEnterAdvance() {
  return onEnterAdvance;
}
