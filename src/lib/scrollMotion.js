// scrollIntoView({ behavior: 'smooth' }) ignores the CSS reduced-motion
// rule, so callers ask here: smooth normally, an instant jump under
// Reduce Motion.
import { prefersReducedMotion } from './fluidSpring';

export function scrollBehavior(reduced = prefersReducedMotion()) {
  return reduced ? 'auto' : 'smooth';
}
