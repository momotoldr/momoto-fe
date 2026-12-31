import {
  type PhotoSlot,
  TEMPLATE_LANGUAGES,
  STRIP_LAYOUTS,
  STRIP_TEMPLATE_MAP,
  type StripLayout,
  TEMPLATE_CATEGORIES,
  type TemplateCategory,
  type UploadedTemplate,
} from '@/constants/stripTemplates'
import { SHOT_COUNT } from '@/constants/capture'
import { toMediaUrl } from '@/utils/mediaUrl'

import { API_ROUTES } from '../apiRoutes'
import AxiosClient from '../client/axiosClient'

const stripTemplatesClient = new AxiosClient()

/** Past this the booth goes ahead with its built-in templates. */
const LIST_TIMEOUT_MS = 4000
/** One design's full art, a few hundred KB at most. */
const ART_TIMEOUT_MS = 15_000

function isFraction(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1
}

function toSlot(value: unknown): PhotoSlot | null {
  const s = value as Partial<PhotoSlot> | null
  if (!s || !isFraction(s.x) || !isFraction(s.y) || !isFraction(s.w) || !isFraction(s.h)) {
    return null
  }
  if (s.w === 0 || s.h === 0) return null
  const slot = { x: s.x, y: s.y, w: s.w, h: s.h }
  return isFraction(s.radius) && s.radius > 0 ? { ...slot, radius: s.radius } : slot
}

function toNames(value: unknown): UploadedTemplate['names'] | null {
  const names = value as Partial<UploadedTemplate['names']> | null
  const valid = TEMPLATE_LANGUAGES.every((lang) => {
    const name = names?.[lang]
    return typeof name === 'string' && name.trim() !== ''
  })
  return valid ? { en: names!.en!, id: names!.id! } : null
}

/** A template the booth can shoot with, or null: a malformed one is skipped, not guessed at. */
function toTemplate(value: unknown): UploadedTemplate | null {
  const t = value as Record<string, unknown> | null
  if (!t || typeof t.id !== 'string' || !t.id || t.id in STRIP_TEMPLATE_MAP) return null
  if (!(STRIP_LAYOUTS as readonly unknown[]).includes(t.layout)) return null
  if (!(TEMPLATE_CATEGORIES as readonly unknown[]).includes(t.category)) return null
  if (typeof t.aspect !== 'number' || !(t.aspect > 0.1 && t.aspect < 10)) return null

  const names = toNames(t.names)
  const artUrl = toMediaUrl(t.artUrl)
  const thumbUrl = toMediaUrl(t.thumbUrl)
  if (!names || !artUrl || !thumbUrl) return null

  const slots = Array.isArray(t.slots) ? t.slots.map(toSlot) : []
  if (slots.length !== SHOT_COUNT || slots.includes(null)) return null

  const footer = t.footer as { y?: unknown; color?: unknown } | null | undefined
  const template: UploadedTemplate = {
    id: t.id,
    names,
    layout: t.layout as StripLayout,
    category: t.category as TemplateCategory,
    aspect: t.aspect,
    slots: slots as PhotoSlot[],
    artUrl,
    thumbUrl,
  }
  if (footer && isFraction(footer.y) && typeof footer.color === 'string') {
    template.footer = { y: footer.y, color: footer.color }
  }
  return template
}

/** The uploaded templates on offer now, in the admin's order. */
export async function fetchStripTemplates(): Promise<UploadedTemplate[]> {
  const { data } = await stripTemplatesClient.getData<{ items?: unknown }>(
    API_ROUTES.STRIP_TEMPLATES,
    {},
    { timeout: LIST_TIMEOUT_MS }
  )
  if (!Array.isArray(data?.items)) throw new Error('strip templates returned an invalid body')
  return data.items.map(toTemplate).filter((t): t is UploadedTemplate => t !== null)
}

/**
 * Download one design's art from the media host.
 *
 * `fetch`, not an `<img>`: a strip drawn with an image from another host can't be saved, and
 * bytes held here can't fail to arrive halfway through a session. The host has to be in
 * `connect-src` in `public/_headers`.
 */
export async function fetchTemplateArt(url: string, signal?: AbortSignal): Promise<Blob> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (signal?.aborted) abort()
  signal?.addEventListener('abort', abort)
  const timer = window.setTimeout(abort, ART_TIMEOUT_MS)
  try {
    const response = await fetch(url, { credentials: 'omit', signal: controller.signal })
    if (!response.ok) throw new Error(`template art returned ${response.status}`)
    return await response.blob()
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}
