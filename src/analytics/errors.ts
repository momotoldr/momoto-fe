import { matchPath } from 'react-router-dom'

import ApiError from '@/api/apiError'
import { API_ROUTES } from '@/api/apiRoutes'
import { setApiFailureListener, type ApiFailure } from '@/api/client/axiosClient'
import { setErrorListener } from '@/lib/reportError'

import { ANALYTICS_EVENTS } from './events'
import { normalizeRoute } from './routes'
import { trackEvents } from './trackEvents'

/**
 * Crashes (`client_error`) and failed API calls (`api_failed`).
 *
 * Installed once, when `@/analytics` loads. The code that fails knows nothing about
 * analytics: `reportError` and the API client each offer a listener, and this fills it.
 */

/** A crash loop must not become a flood: past this many, one page load has made its point. */
const MAX_CRASHES = 20
/** A poll that keeps failing says so once per this long, not once per attempt. */
const API_REPEAT_MS = 30_000

// ── Crashes ──────────────────────────────────────────────────────────────────────

/** Our own files only: `RoomPage-B3xk.js:1:4523`. Matches every browser's stack format. */
const FRAME = /([\w.-]+\.(?:js|mjs|tsx?))(?:\?[^:\s)]*)?:(\d+):(\d+)/

/** Reported already, by fingerprint: a boundary and `window` often see the same crash. */
const reported = new Set<string>()

/** Tells two messages apart without sending either: error text can hold what someone typed. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

function trackCrash(error: unknown, source: string): void {
  // Already on its way as `api_failed`; an uncaught one is a missing `catch`, not a crash.
  if (error instanceof ApiError) return

  const isError = error instanceof Error
  const stack = isError ? (error.stack ?? '') : ''
  // A browser extension's crash, on our page but not ours.
  if (/(?:chrome|moz|safari-web)-extension:/.test(stack)) return

  const name = (isError ? error.name : typeof error).slice(0, 60)
  const message = isError ? error.message : String(error)
  const frame = FRAME.exec(stack)
  const at = frame ? `${frame[1]}:${frame[2]}:${frame[3]}` : null
  const messageHash = hash(message)

  const fingerprint = `${name}|${messageHash}|${at}`
  if (reported.has(fingerprint) || reported.size >= MAX_CRASHES) return
  reported.add(fingerprint)
  trackEvents(ANALYTICS_EVENTS.CLIENT_ERROR, {
    source,
    name,
    messageHash,
    at,
    route: normalizeRoute(window.location.pathname),
  })
}

// ── Failed API calls ─────────────────────────────────────────────────────────────

const EXACT_ROUTES = new Set<string>()
const ROUTE_PATTERNS: string[] = []

function collectRoutes(node: unknown): void {
  if (typeof node === 'string') EXACT_ROUTES.add(node)
  else if (typeof node === 'function') ROUTE_PATTERNS.push((node as { pattern?: string }).pattern!)
  else if (node && typeof node === 'object') Object.values(node).forEach(collectRoutes)
}
collectRoutes(API_ROUTES)

/** `/strips/abc` → `/strips/:id`, the same pattern the backend logs. Never the raw path. */
function apiRoute(url: string): string {
  const path = url.split('?')[0]
  // Exact ones first, or `/strips/uploads` would read as a strip called "uploads".
  if (EXACT_ROUTES.has(path)) return path
  return ROUTE_PATTERNS.find((pattern) => matchPath({ path: pattern, end: true }, path)) ?? '*'
}

const lastApiFailure = new Map<string, number>()

function trackApiFailure({ url, method, status, code }: ApiFailure): void {
  const route = apiRoute(url)
  // The liveness probe repeats for as long as the server is away. The calls people
  // actually made are the signal.
  if (route === API_ROUTES.HEALTH) return

  const key = `${method} ${route} ${status} ${code}`
  const now = Date.now()
  if (now - (lastApiFailure.get(key) ?? -Infinity) < API_REPEAT_MS) return
  lastApiFailure.set(key, now)
  trackEvents(ANALYTICS_EVENTS.API_FAILED, { route, method, status, code })
}

// ── Wiring ───────────────────────────────────────────────────────────────────────

setErrorListener(trackCrash)
setApiFailureListener(trackApiFailure)

window.addEventListener('error', (event) => {
  // No `error`: a cross-origin script's failure, or the harmless "ResizeObserver loop"
  // notice. Neither carries anything to act on.
  if (event.error) trackCrash(event.error, 'window')
})
window.addEventListener('unhandledrejection', (event) => trackCrash(event.reason, 'promise'))
