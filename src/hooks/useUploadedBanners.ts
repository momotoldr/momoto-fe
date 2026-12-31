import { useEffect, useRef, useState } from 'react'

import { fetchBanners, savedBanners } from '@/api/services/bannersService'
import { BANNER_MOBILE_MEDIA, type WhatsNewBanner } from '@/constants/whatsNew'
import { loadImage } from '@/utils/composeStrip'

interface UploadedBanners {
  items: WhatsNewBanner[]
  /** Whether they go before the built-in banners or after them. */
  lead: boolean
}

/** The last answer this visit; before there is one, what this browser saved last time. */
let cached: WhatsNewBanner[] | null = null

/**
 * The first banner's art, ready to show. One that won't load is dropped and the next tried:
 * an empty band is worse than the built-in banner it would replace.
 */
async function withFirstArt(
  banners: WhatsNewBanner[],
  lang: 'en' | 'id'
): Promise<WhatsNewBanner[]> {
  const isPhone = window.matchMedia(BANNER_MOBILE_MEDIA).matches
  for (const [index, banner] of banners.entries()) {
    const art = isPhone && banner.imageMobile ? banner.imageMobile : banner.image
    try {
      await loadImage(art[lang])
      return banners.slice(index)
    } catch {
      // Try the next one.
    }
  }
  return []
}

/**
 * Banners uploaded in the portal. A browser that saw them in the last day opens on them. On a
 * first visit they arrive after the page has loaded, and go first only if `canLead()` still
 * says nobody is using the carousel; otherwise they're added at the end, so the slide being
 * read never moves. A failure adds nothing and says nothing.
 */
export function useUploadedBanners(lang: 'en' | 'id', canLead: () => boolean): UploadedBanners {
  const [banners, setBanners] = useState<UploadedBanners>(() => ({
    items: (cached ??= savedBanners()),
    lead: true,
  }))
  const latest = useRef({ lang, canLead })
  latest.current = { lang, canLead }

  useEffect(() => {
    const request = new AbortController()
    fetchBanners(request.signal)
      .then((items) => withFirstArt(items, latest.current.lang))
      .then((items) => {
        if (request.signal.aborted) return
        cached = items
        const canLead = latest.current.canLead()
        const key = (list: WhatsNewBanner[]) => JSON.stringify(list)
        setBanners((shown) => {
          if (key(shown.items) === key(items)) return shown
          if (canLead) return { items, lead: true }
          // Changing slides already in the row could move the one being read; the new list
          // waits for the next visit.
          return shown.items.length > 0 ? shown : { items, lead: false }
        })
      })
      .catch(() => {
        // The built-in banners are all still there.
      })
    return () => request.abort()
  }, [])

  return banners
}
