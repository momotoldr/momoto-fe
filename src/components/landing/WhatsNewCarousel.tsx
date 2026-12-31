import { ChevronLeft, ChevronRight } from 'lucide-react'
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { ANALYTICS_EVENTS, TRACK_IDS, trackClick, trackEvents } from '@/analytics'
import {
  BANNER_ASPECT,
  BANNER_ASPECT_MOBILE,
  BANNER_MOBILE_MEDIA,
  bannerExpired,
  type BannerPromo,
  type WhatsNewBanner,
  WHATS_NEW,
} from '@/constants/whatsNew'
import { type PromoCardKind, useActivityPromos } from '@/features/promos/promoState'
import { useUploadedBanners } from '@/hooks/useUploadedBanners'
import { useAuthStore } from '@/store/useAuthStore'
import { loadImage } from '@/utils/composeStrip'

import styles from './WhatsNewCarousel.module.scss'

/** How long a slide stays before the carousel moves on by itself. */
const AUTOPLAY_MS = 6000

/** For this long after the page opens, a pointer over the row is just where it was left: it
 * doesn't stop uploaded banners from going first. After that it's someone reading. */
const SETTLE_MS = 3000

/** The card state a promo banner stands for, from `useActivityPromos`. A banner sells the
 * offer itself, so the partner one runs only while linking can still earn it — not for
 * someone already holding their buy 1 get 1. */
function promoShown(
  promo: BannerPromo,
  activity: Record<string, PromoCardKind | null>
): PromoCardKind | null {
  if (promo === 'partner') return activity.photobooth === 'partnerInvite' ? 'partnerInvite' : null
  return activity.scrapbook
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** A banner's art in one language. When the language changes, the old art stays up until the
 * new one has loaded: swapping `src` straight away empties the band while it downloads. */
function BannerPicture({
  wide,
  phone,
  alt,
  near,
  current,
  onBroken,
}: {
  wide: string
  phone?: string
  alt: string
  /** In view or next in line, so worth loading now. */
  near: boolean
  current: boolean
  onBroken: () => void
}) {
  const [shown, setShown] = useState({ wide, phone, alt })
  useEffect(() => {
    if (shown.wide === wide && shown.phone === phone && shown.alt === alt) return
    let stale = false
    const show = () => {
      if (!stale) setShown({ wide, phone, alt })
    }
    // Out of sight there is nothing to keep up, and no reason to download it yet.
    if (!near) return show()
    const art = phone && window.matchMedia(BANNER_MOBILE_MEDIA).matches ? phone : wide
    // Art that won't load is shown anyway, for its description and `onBroken`.
    loadImage(art).then(show, show)
    return () => {
      stale = true
    }
  }, [wide, phone, alt, near, shown])

  return (
    <picture>
      {shown.phone && <source media={BANNER_MOBILE_MEDIA} srcSet={shown.phone} />}
      <img
        src={shown.wide}
        alt={shown.alt}
        className={styles.image}
        loading={near ? 'eager' : 'lazy'}
        // The slide in view changes art only once it's loaded; `async` would let the browser
        // paint the empty band for a moment first.
        decoding={current ? 'sync' : 'async'}
        draggable={false}
        onError={onBroken}
      />
    </picture>
  )
}

/** A full-width band of advert banners above the landing hero — today, the promos.
 *
 * The slides are the banners uploaded in the portal, then `WHATS_NEW`, minus any past its
 * `until` date and any promo banner whose promo is off for this visitor (both flags,
 * `/promos`, end date, account state); none left renders nothing. Uploaded ones that arrive
 * once the carousel has been touched or has moved go last instead. The track is a native
 * scroll-snap row, so phones swipe it with no gesture code, and the dots / arrows just
 * scroll it. The active slide is read back from the scroll position, which keeps the dots
 * right however the row was moved.
 *
 * With more than one slide it advances every `AUTOPLAY_MS`, restarting the wait whenever
 * the slide changes. It holds still while the pointer is over it or focus is inside it,
 * while the tab is hidden, and always for visitors who ask for reduced motion. */
export function WhatsNewCarousel() {
  const { t, i18n } = useTranslation()
  const lang = i18n.language.toLowerCase().startsWith('id') ? 'id' : 'en'
  const trackRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const activityPromos = useActivityPromos()

  // Set once anyone has swiped, or the row has left its first slide by itself.
  const movedRef = useRef(false)
  const [openedAt] = useState(() => performance.now())
  const uploaded = useUploadedBanners(
    lang,
    () =>
      !movedRef.current &&
      !focused &&
      (!hovered || performance.now() - openedAt < SETTLE_MS) &&
      (trackRef.current?.scrollLeft ?? 0) < 1
  )
  /** Uploaded banners whose art failed to load: an empty slide is worse than none. */
  const [broken, setBroken] = useState<string[]>([])
  // New first slides mustn't push the row along: browsers keep the old one in view.
  useLayoutEffect(() => {
    if (uploaded.lead) trackRef.current?.scrollTo({ left: 0 })
  }, [uploaded])

  const all = uploaded.lead ? [...uploaded.items, ...WHATS_NEW] : [...WHATS_NEW, ...uploaded.items]
  const banners = all.flatMap((banner) => {
    if (bannerExpired(banner) || broken.includes(banner.key)) return []
    const state = banner.promo ? promoShown(banner.promo, activityPromos) : null
    return banner.promo && !state ? [] : [{ banner, state }]
  })
  const count = banners.length
  // The list can shrink under the visitor (signing in, linking); never point past it.
  const current = Math.min(active, Math.max(count - 1, 0))

  // A promo banner counts as shown when it's in the row, as the promo chips do.
  const shownKey = banners.map(({ banner, state }) => `${banner.key}:${state}`).join()
  useEffect(() => {
    for (const { banner, state } of banners) {
      if (banner.promo && state) {
        trackEvents(ANALYTICS_EVENTS.PROMO_CARD_SHOWN, {
          promo: banner.promo,
          state,
          placement: 'banner',
        })
      }
    }
    // Keyed by what's listed, not the array, so a re-render doesn't log it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownKey])

  const goTo = useCallback((index: number) => {
    const track = trackRef.current
    if (!track) return
    track.scrollTo({
      left: index * track.clientWidth,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })
  }, [])

  const onScroll = () => {
    const track = trackRef.current
    if (!track || track.clientWidth === 0) return
    const index = Math.round(track.scrollLeft / track.clientWidth)
    if (index > 0) movedRef.current = true
    setActive(Math.min(Math.max(index, 0), count - 1))
  }

  const [pageVisible, setPageVisible] = useState(() => !document.hidden)
  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    if (count < 2 || hovered || focused || !pageVisible || prefersReducedMotion()) return
    const timer = window.setTimeout(() => goTo((current + 1) % count), AUTOPLAY_MS)
    return () => window.clearTimeout(timer)
  }, [current, count, hovered, focused, pageVisible, goTo])

  // Keep the same slide in view when the row changes width (rotation, resize). Only on a
  // real width change: the observer's first call, or one mid-swipe, must not yank the row.
  // The row only mounts once some banner is on (promos arrive after `/promos` answers).
  const hasBanners = count > 0
  const activeRef = useRef(active)
  activeRef.current = current
  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    let width = track.clientWidth
    const observer = new ResizeObserver(() => {
      if (track.clientWidth === width) return
      width = track.clientWidth
      track.scrollTo({ left: activeRef.current * width })
    })
    observer.observe(track)
    return () => observer.disconnect()
  }, [hasBanners])

  if (count === 0) return null

  // Phones get the 2:1 box only when some banner has phone art to fill it; otherwise the
  // wide art keeps its own shape there too.
  const hasMobileArt = all.some((banner) => banner.imageMobile)
  const aspectVars = {
    '--banner-aspect': BANNER_ASPECT,
    '--banner-aspect-mobile': hasMobileArt ? BANNER_ASPECT_MOBILE : BANNER_ASPECT,
  } as CSSProperties

  const art = (banner: WhatsNewBanner, index: number) => (
    <BannerPicture
      wide={banner.image[lang]}
      phone={banner.imageMobile?.[lang]}
      alt={banner.alt?.[lang] ?? t(`landing.whatsNew.items.${banner.key}.alt`)}
      near={Math.abs(index - current) <= 1}
      current={index === current}
      onBroken={() => {
        if (banner.alt) setBroken((keys) => [...keys, banner.key])
      }}
    />
  )

  return (
    <section
      className={styles.root}
      style={aspectVars}
      aria-roledescription="carousel"
      aria-label={t('landing.whatsNew.label')}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false)
      }}
    >
      <div
        ref={trackRef}
        className={styles.track}
        onScroll={onScroll}
        onPointerDown={() => {
          movedRef.current = true
        }}
      >
        {banners.map(({ banner, state }, index) => (
          <div
            key={banner.key}
            className={styles.slide}
            role="group"
            aria-roledescription="slide"
            aria-label={t('landing.whatsNew.slide', { n: index + 1, total: count })}
          >
            {banner.to ? (
              <Link
                to={typeof banner.to === 'function' ? banner.to({ isAuthenticated }) : banner.to}
                className={styles.frame}
                draggable={false}
                onClick={() => {
                  trackClick(TRACK_IDS.LANDING_WHATS_NEW_OPEN, 'a')
                  if (banner.promo && state) {
                    trackEvents(ANALYTICS_EVENTS.PROMO_CARD_CLICKED, {
                      promo: banner.promo,
                      state,
                      placement: 'banner',
                    })
                  }
                }}
              >
                {art(banner, index)}
              </Link>
            ) : (
              <div className={styles.frame}>{art(banner, index)}</div>
            )}
          </div>
        ))}
      </div>

      {count > 1 && (
        <>
          <button
            type="button"
            className={styles.arrowPrev}
            aria-label={t('landing.whatsNew.prev')}
            onClick={() => goTo((current - 1 + count) % count)}
          >
            <ChevronLeft className={styles.arrowIcon} />
          </button>
          <button
            type="button"
            className={styles.arrowNext}
            aria-label={t('landing.whatsNew.next')}
            onClick={() => goTo((current + 1) % count)}
          >
            <ChevronRight className={styles.arrowIcon} />
          </button>
        </>
      )}

      {count > 1 && (
        <div className={styles.dots}>
          {banners.map(({ banner }, index) => (
            <button
              key={banner.key}
              type="button"
              className={index === current ? styles.dotActive : styles.dot}
              aria-label={t('landing.whatsNew.goTo', { n: index + 1 })}
              aria-current={index === current ? 'true' : undefined}
              onClick={() => goTo(index)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
