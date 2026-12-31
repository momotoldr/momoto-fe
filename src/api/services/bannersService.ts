import { ROUTES } from '@/constants/routes'
import type { BannerArt, WhatsNewBanner } from '@/constants/whatsNew'
import { toMediaUrl } from '@/utils/mediaUrl'

import { API_ROUTES } from '../apiRoutes'
import AxiosClient from '../client/axiosClient'

const bannersClient = new AxiosClient()

/** Past this the landing page keeps its built-in banners. */
const BANNERS_TIMEOUT_MS = 4000

/** The last answer, kept for the next visit. Bump the version if the API's shape changes. */
const SAVED_KEY = 'momoto.banners.v1'
const SAVED_MAX_AGE_MS = 24 * 60 * 60 * 1000

/** Where a tap goes, by core's name for it (`BANNER_DESTINATIONS` in core's lib/banners.ts). */
const DESTINATIONS: Record<string, string> = {
  photobooth: ROUTES.photobooth,
  activities: ROUTES.activities,
  scrapbook: ROUTES.scrapbook,
}

/** One value per language, read with `pick`; null if either is missing or unusable. */
function perLanguage(value: unknown, pick: (value: unknown) => string | null): BannerArt | null {
  const both = value as { en?: unknown; id?: unknown } | null | undefined
  const en = pick(both?.en)
  const id = pick(both?.id)
  return en && id ? { en, id } : null
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null)
const wide = (value: unknown) => toMediaUrl((value as { wide?: unknown } | null)?.wide)
const phone = (value: unknown) => toMediaUrl((value as { phone?: unknown } | null)?.phone)

/** A slide, or null: a malformed banner is skipped, not guessed at. */
function toBanner(value: unknown): WhatsNewBanner | null {
  const b = value as Record<string, unknown> | null
  if (!b || typeof b.id !== 'string' || !b.id) return null
  const alt = perLanguage(b.alt, text)
  const image = perLanguage(b.images, wide)
  const imageMobile = perLanguage(b.images, phone)
  if (!alt || !image || !imageMobile) return null
  // A destination this build doesn't know leaves a banner that only announces.
  const to = typeof b.destination === 'string' ? DESTINATIONS[b.destination] : undefined
  return { key: b.id, alt, image, imageMobile, ...(to ? { to } : {}) }
}

const toBanners = (items: unknown[]) =>
  items.map(toBanner).filter((b): b is WhatsNewBanner => b !== null)

/**
 * The banners this browser was last given, if that was within a day. They let a refresh open
 * on the right banner; `fetchBanners` then corrects them.
 */
export function savedBanners(): WhatsNewBanner[] {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as {
      at?: unknown
      items?: unknown
    } | null
    if (typeof saved?.at !== 'number' || !Array.isArray(saved.items)) return []
    const age = Date.now() - saved.at
    return age >= 0 && age < SAVED_MAX_AGE_MS ? toBanners(saved.items) : []
  } catch {
    // Damaged, or a private window that refuses storage: only the head start is lost.
    return []
  }
}

function saveBanners(items: unknown[]): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify({ at: Date.now(), items }))
  } catch {
    // As above.
  }
}

/** The banners uploaded in the portal and in season now, in the admin's order. */
export async function fetchBanners(signal?: AbortSignal): Promise<WhatsNewBanner[]> {
  const { data } = await bannersClient.getData<{ items?: unknown }>(
    API_ROUTES.BANNERS,
    {},
    { timeout: BANNERS_TIMEOUT_MS, signal }
  )
  if (!Array.isArray(data?.items)) throw new Error('banners returned an invalid body')
  saveBanners(data.items)
  return toBanners(data.items)
}
