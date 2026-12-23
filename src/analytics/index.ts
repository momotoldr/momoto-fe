/**
 * Tracking for Momoto — see `docs/plans/PLAN-observability.md`. Pages and clicks are
 * explicit:
 *
 * - a page: `useTrackPageView()` as the first line of the page component;
 * - a primary action: `trackClick(TRACK_IDS.X)` in its handler;
 * - anything else: `trackEvents(ANALYTICS_EVENTS.X, props)`.
 *
 * Three things are watched instead of called: the booth's steps (`booth.ts`), how its video
 * calls turn out (`peerCalls.ts`), and crashes and failed API calls (`errors.ts`).
 */
import './errors'

export { useBoothTracking } from './booth'
export { ANALYTICS_EVENTS } from './events'
export type { MomotoEventName, MomotoEvents } from './events'
export { trackClick, useTrackPageView } from './manual'
export { peerCalls } from './peerCalls'
export { TRACK_IDS, type TrackId } from './trackIds'
export { trackEvents } from './trackEvents'
export { tracker } from './tracker'
export { unlinkAccount } from './identify'
