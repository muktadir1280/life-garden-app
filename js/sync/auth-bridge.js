/* Read-only bridge from the existing Firebase auth observer. No SDK/network here. */
let context = null;
const listeners = new Set();
export function publishNotesAuth(next) {
  context = next;
  for (const listener of listeners) listener(context);
}
export function subscribeNotesAuth(listener) {
  listeners.add(listener);
  listener(context);
  return () => listeners.delete(listener);
}
export const getNotesAuth = () => context;
