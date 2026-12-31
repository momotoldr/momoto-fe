import christmasTemplatesEn from '@/assets/whats-new/christmas-templates-en.svg'
import christmasTemplatesEnMobile from '@/assets/whats-new/christmas-templates-en-mobile.svg'
import christmasTemplatesId from '@/assets/whats-new/christmas-templates-id.svg'
import christmasTemplatesIdMobile from '@/assets/whats-new/christmas-templates-id-mobile.svg'
import mothersDayTemplatesEn from '@/assets/whats-new/mothers-day-templates-en.svg'
import mothersDayTemplatesEnMobile from '@/assets/whats-new/mothers-day-templates-en-mobile.svg'
import mothersDayTemplatesId from '@/assets/whats-new/mothers-day-templates-id.svg'
import mothersDayTemplatesIdMobile from '@/assets/whats-new/mothers-day-templates-id-mobile.svg'
import promoBundleEn from '@/assets/whats-new/promo-bundle-en.svg'
import promoBundleEnMobile from '@/assets/whats-new/promo-bundle-en-mobile.svg'
import promoBundleId from '@/assets/whats-new/promo-bundle-id.svg'
import promoBundleIdMobile from '@/assets/whats-new/promo-bundle-id-mobile.svg'
import promoPartnerEn from '@/assets/whats-new/promo-partner-en.svg'
import promoPartnerEnMobile from '@/assets/whats-new/promo-partner-en-mobile.svg'
import promoPartnerId from '@/assets/whats-new/promo-partner-id.svg'
import promoPartnerIdMobile from '@/assets/whats-new/promo-partner-id-mobile.svg'
import { ROUTES } from '@/constants/routes'

/** One value per app language. A banner's art carries its own words, so each language
 * gets its own file; `en` is the fallback for anything else. */
export type BannerArt = { en: string; id: string }

/** A soft-launch promo a banner advertises (docs/PLAN-promos.md). */
export type BannerPromo = 'partner' | 'bundle'

/** One slide of the landing banner carousel.
 *
 * `key` maps to copy under `landing.whatsNew.items.<key>.alt` — the image's alt text,
 * which should say what the art says. A banner uploaded in the portal carries its own in
 * `alt`, and its `key` is its id. */
export interface WhatsNewBanner {
  key: string
  alt?: BannerArt
  /** Wide art, drawn at `BANNER_ASPECT` (5:1, e.g. 1920x384). The banner runs edge to
   * edge, so keep words and buttons in the middle ~70% — the outer edges sit under the
   * arrows, and on a 1440px screen the art is shown at three quarters of its size. */
  image: BannerArt
  /** Art for phones (below `sm`), drawn at `BANNER_ASPECT_MOBILE` (2:1, e.g. 800x400).
   * Optional, but a 5:1 banner on a phone is under 80px tall: give one whenever the
   * art has words. */
  imageMobile?: BannerArt
  /** Where a tap goes — fixed, or picked by whether the visitor is signed in. Omit for
   * a banner that only announces. */
  to?: string | ((viewer: { isAuthenticated: boolean }) => string)
  /** Set on a promo's banner: it then shows only while that promo is on for this
   * visitor, by the same rules as the promo's chips (`useActivityPromos`). */
  promo?: BannerPromo
  /** Last day the banner shows, as `YYYY-MM-DD` in the visitor's own time zone. Omit
   * for a banner that stays until it is taken out — set it on anything seasonal, so a
   * stale banner can't outlive the season if nobody remembers to remove it. */
  until?: string
}

/** True once the banner's `until` day has passed for this visitor. */
export function bannerExpired(banner: WhatsNewBanner, now = new Date()): boolean {
  if (!banner.until) return false
  const [year, month, day] = banner.until.split('-').map(Number)
  // The start of the day after `until`, local time.
  return now >= new Date(year, month - 1, day + 1)
}

/** Banner shapes, as width / height. The carousel reserves this box before the image
 * loads, so art in another shape is letterboxed rather than shifting the page. */
export const BANNER_ASPECT = 5
export const BANNER_ASPECT_MOBILE = 2

/** When a banner shows its phone art: below `sm`. */
export const BANNER_MOBILE_MEDIA = '(max-width: 639px)'

const PARTNER_TAB = `${ROUTES.profile}?tab=partner`

/** The built-in banners, in order. Banners whose promo is off are dropped.
 *
 * Banners uploaded in the portal go before these (`hooks/useUploadedBanners`), so a seasonal
 * one belongs there and needs no release. To add one here instead: drop `<key>-en` / `<key>-id` images (and `-mobile` ones) into
 * `src/assets/whats-new/`, import them above, add an entry here and its alt text in both
 * locale files. The promo art bakes in "1+1" and "25%": redraw it if a promo changes. */
export const WHATS_NEW: WhatsNewBanner[] = [
  {
    // Art from scripts/whats-new-mothers-day.mjs. Hari Ibu is 22 December, so this leads
    // for its few days, then hands the front of the row back to Christmas on the 25th.
    key: 'mothersDayTemplates',
    image: { en: mothersDayTemplatesEn, id: mothersDayTemplatesId },
    imageMobile: { en: mothersDayTemplatesEnMobile, id: mothersDayTemplatesIdMobile },
    // Straight to the booth: unlike Christmas there are only strips to try.
    to: ROUTES.photobooth,
    until: '2026-12-24',
  },
  {
    // Art from scripts/whats-new-christmas.mjs, which nests the real template art.
    // Ahead of the promos while it's on: it's the one that goes stale.
    key: 'christmasTemplates',
    image: { en: christmasTemplatesEn, id: christmasTemplatesId },
    imageMobile: { en: christmasTemplatesEnMobile, id: christmasTemplatesIdMobile },
    // Activities, not the booth: the banner sells strips *and* the scrapbook.
    to: ROUTES.activities,
    until: '2027-01-06',
  },
  {
    key: 'promoPartner',
    image: { en: promoPartnerEn, id: promoPartnerId },
    imageMobile: { en: promoPartnerEnMobile, id: promoPartnerIdMobile },
    // As the result screen's invite card: guests sign in first, then land on the tab.
    to: ({ isAuthenticated }) =>
      isAuthenticated ? PARTNER_TAB : `${ROUTES.login}?redirect=${encodeURIComponent(PARTNER_TAB)}`,
    promo: 'partner',
  },
  {
    key: 'promoBundle',
    image: { en: promoBundleEn, id: promoBundleId },
    imageMobile: { en: promoBundleEnMobile, id: promoBundleIdMobile },
    to: ROUTES.scrapbook,
    promo: 'bundle',
  },
]
