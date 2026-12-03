// Text people type that other people see is plain text (security pass item
// 5, 2026-12-02). Same test as firestore.rules' plainText(): an HTML-like
// tag is a "<" right before a letter, "/", "!" or "?". "I <3 it" and "a < b"
// are fine. Control characters (other than newline and tab) never belong.
const TAG = /<[a-zA-Z/!?]/;
// eslint-disable-next-line no-control-regex -- finding them is the point
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export const hasMarkup = (s) => typeof s === 'string' && TAG.test(s);
export const isPlainText = (s) => typeof s === 'string' && !TAG.test(s) && !CONTROL.test(s);
