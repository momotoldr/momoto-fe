import { ROUTES } from '@/constants/routes'
import type { BannerArt, WhatsNewBanner } from '@/constants/whatsNew'
import { toMediaUrl } from '@/utils/mediaUrl'

import { API_ROUTES } from '../apiRoutes'
import AxiosClient from '../client/axiosClient'

const bannersClient = new AxiosClient()

/** Past this the landing page keeps its built-in banners. */
const BANNERS_TIMEOUT_MS = 4000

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

/** The banners uploaded in the portal and in season now, in the admin's order. */
export async function fetchBanners(signal?: AbortSignal): Promise<WhatsNewBanner[]> {
  const { data } = await bannersClient.getData<{ items?: unknown }>(
    API_ROUTES.BANNERS,
    {},
    { timeout: BANNERS_TIMEOUT_MS, signal }
  )
  if (!Array.isArray(data?.items)) throw new Error('banners returned an invalid body')
  return data.items.map(toBanner).filter((b): b is WhatsNewBanner => b !== null)
}
