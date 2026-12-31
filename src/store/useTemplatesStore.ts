import { useTranslation } from 'react-i18next'
import { create } from 'zustand'

import { fetchStripTemplates, fetchTemplateArt } from '@/api/services/stripTemplatesService'
import {
  STRIP_TEMPLATES,
  STRIP_TEMPLATE_MAP,
  type StripLayout,
  type StripTemplate,
  type UploadedTemplate,
} from '@/constants/stripTemplates'
import { usePhotosStore } from '@/store/usePhotosStore'
import { useStripStore } from '@/store/useStripStore'
import { loadImage } from '@/utils/composeStrip'

/** An uploaded template whose art is on this device, so nothing can take it away mid-session. */
export interface LoadedTemplate extends UploadedTemplate {
  art: Blob
  /** Object URL of `art`. Never revoked: the template stays usable for the whole visit. */
  src: string
}

/** What a booth draft keeps of a template: its art, without the URL that dies with the page. */
export type SavedTemplate = Omit<LoadedTemplate, 'src'>

/** Outcome of tapping a design. `cancelled`: another was tapped, or the shots started. */
export type SelectResult = 'selected' | 'failed' | 'cancelled'

interface TemplatesState {
  /** The uploaded templates on offer, in the admin's order. Empty until they load. */
  listed: UploadedTemplate[]
  /** By id. An entry stays even once the template is unpublished. */
  loaded: Record<string, LoadedTemplate>
  /** The design being downloaded for the picker, or null. */
  loadingId: string | null
  /** Fetch the list. A failure leaves the built-in templates and says nothing. */
  load: () => Promise<void>
  /** Choose a template, downloading an uploaded one's art first. */
  select: (id: string) => Promise<SelectResult>
  /** Drop a download that is still running, leaving the current template in place. */
  cancelSelect: () => void
  /** Bring back the templates a draft was shot with, downloading any whose copy is damaged. */
  restore: (saved: SavedTemplate[]) => Promise<void>
}

/** `art` as a usable template, or a rejection if it isn't an image this browser can draw. */
async function withArt(template: UploadedTemplate, art: Blob): Promise<LoadedTemplate> {
  const src = URL.createObjectURL(art)
  try {
    await loadImage(src)
  } catch (error) {
    URL.revokeObjectURL(src)
    throw error
  }
  return { ...template, art, src }
}

let pending: AbortController | null = null

export const useTemplatesStore = create<TemplatesState>((set, get) => {
  const keep = (template: LoadedTemplate) =>
    set((state) => ({ loaded: { ...state.loaded, [template.id]: template } }))

  return {
    listed: [],
    loaded: {},
    loadingId: null,

    load: async () => {
      try {
        set({ listed: await fetchStripTemplates() })
      } catch {
        // The built-in templates are all still there.
      }
    },

    select: async (id) => {
      get().cancelSelect()
      if (id in STRIP_TEMPLATE_MAP || get().loaded[id]) {
        useStripStore.getState().setTemplate(id)
        return 'selected'
      }
      const template = get().listed.find((item) => item.id === id)
      if (!template) return 'failed'

      const request = new AbortController()
      pending = request
      set({ loadingId: id })
      try {
        const art = await fetchTemplateArt(template.artUrl, request.signal)
        const ready = await withArt(template, art)
        keep(ready)
        if (request.signal.aborted) return 'cancelled'
        // The first shot fixes the strip's shape, so a late arrival can't change it.
        const { isCapturing, frames } = usePhotosStore.getState()
        if (isCapturing || frames.length > 0) return 'cancelled'
        useStripStore.getState().setTemplate(id)
        return 'selected'
      } catch {
        return request.signal.aborted ? 'cancelled' : 'failed'
      } finally {
        if (pending === request) {
          pending = null
          set({ loadingId: null })
        }
      }
    },

    cancelSelect: () => {
      if (!pending) return
      pending.abort()
      pending = null
      set({ loadingId: null })
    },

    restore: async (saved) => {
      await Promise.all(
        saved.map(async ({ art, ...template }) => {
          if (get().loaded[template.id]) return
          try {
            keep(await withArt(template, art))
          } catch {
            // The saved copy is unreadable. Published art is never deleted or replaced, so
            // its address still gives the same design.
            try {
              keep(await withArt(template, await fetchTemplateArt(template.artUrl)))
            } catch {
              // `isTemplateAvailable` reports it, and the caller says so.
            }
          }
        })
      )
    },
  }
})

/** Whether `resolveTemplate(id)` gives that design rather than the fallback. */
export function isTemplateAvailable(id: string): boolean {
  return id in STRIP_TEMPLATE_MAP || id in useTemplatesStore.getState().loaded
}

function find(id: string, loaded: Record<string, LoadedTemplate>): StripTemplate {
  return STRIP_TEMPLATE_MAP[id] ?? loaded[id] ?? STRIP_TEMPLATES[0]
}

/** The template to frame and draw with. Outside React; components use `useTemplate`. */
export function resolveTemplate(id: string): StripTemplate {
  return find(id, useTemplatesStore.getState().loaded)
}

export function useTemplate(id: string): StripTemplate {
  return useTemplatesStore((state) => find(id, state.loaded))
}

/** What a template is called in the visitor's language. */
export function useTemplateName(): (template: Pick<StripTemplate, 'label' | 'names'>) => string {
  const { t, i18n } = useTranslation()
  const lang = i18n.language.toLowerCase().startsWith('id') ? 'id' : 'en'
  return ({ names, label }) => names?.[lang] ?? t(`templates.${label}`)
}

/** What a draft must keep so these templates can come back after a reload. */
export function savedTemplates(ids: (string | undefined)[]): SavedTemplate[] {
  const { loaded } = useTemplatesStore.getState()
  return [...new Set(ids)].flatMap((id) => {
    const template = id === undefined ? undefined : loaded[id]
    if (!template) return []
    const saved: SavedTemplate & { src?: string } = { ...template }
    delete saved.src
    return [saved]
  })
}

/** One tile in the picker. */
export interface TemplateOption extends Pick<
  StripTemplate,
  'id' | 'label' | 'names' | 'aspect' | 'layout' | 'category' | 'slots'
> {
  /** What the tile shows: for an uploaded template on offer, its small image. */
  src: string
}

/**
 * The picker's row for one grid: its first built-in design, the uploaded ones, then the rest.
 *
 * One already loaded uses the copy on this device, and stays in the row after it's unpublished:
 * someone may have it picked.
 */
export function templateOptions(
  layout: StripLayout,
  { listed, loaded }: Pick<TemplatesState, 'listed' | 'loaded'>
): TemplateOption[] {
  const [first, ...rest] = STRIP_TEMPLATES.filter((template) => template.layout === layout)
  const gone = Object.values(loaded).filter(({ id }) => !listed.some((item) => item.id === id))
  const uploaded: TemplateOption[] = [
    ...listed.map((item) => ({ ...(loaded[item.id] ?? item), src: item.thumbUrl })),
    ...gone,
  ].filter((template) => template.layout === layout)
  return [...(first ? [first] : []), ...uploaded, ...rest]
}
