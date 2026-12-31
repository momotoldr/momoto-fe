import { X } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { ANALYTICS_EVENTS, trackEvents } from '@/analytics'
import type { PromoPlacement } from '@/analytics/events'
import { env } from '@/env'
import { formatIdr } from '@/features/profile/profileData'
import { cn } from '@/lib/utils'
import { useCartStore } from '@/store/useCartStore'
import { usePromoStore } from '@/store/usePromoStore'

import { BundleArt, PackArt, PartnerArt, ReadyArt } from './PromoArt'
import type { ResultCardKind } from './promoState'
import styles from './PromoCard.module.scss'

const TONE = { partner: styles.rose, bundle: styles.mint, pack: styles.gold } as const

interface PromoCardProps {
  kind: ResultCardKind
  /** Where tapping the card goes. */
  to: string
  placement: PromoPlacement
  /** Shows the × (the profile's "hide for 7 days"). */
  onDismiss?: () => void
}

/**
 * One soft-launch promo, as a one-glance banner (docs/PLAN-promos.md §5a; mockup "Momoto
 * promo cards"): a small tag and one bold line beside an illustration. No body text and
 * no button of its own — the whole card is the link, because a card people have to read
 * is a card people skip (user, 2026-10-27). The longer story lives where it leads.
 *
 * Partner promo in rose (the profile hero's), the bundle in mint (the landing gradient's
 * other end), the strip pack in gold, so no two read as one offer.
 */
export function PromoCard({ kind, to, placement, onDismiss }: PromoCardProps) {
  const { t } = useTranslation()
  const bundle = usePromoStore((state) => state.promos?.bundle)
  const pack = usePromoStore((state) => state.promos?.pack)
  // Unpaid strips in the cart, this one included: how far along the pack they are.
  const held = useCartStore((state) => state.items.filter((item) => !item.paid).length)
  const promo = kind === 'bundle' || kind === 'pack' ? kind : 'partner'

  useEffect(() => {
    trackEvents(ANALYTICS_EVENTS.PROMO_CARD_SHOWN, { promo, state: kind, placement })
  }, [promo, kind, placement])

  const copy = (() => {
    switch (kind) {
      case 'partnerInvite':
        return {
          tag: t('promos.partner.tag'),
          lead: t('promos.partner.lead'),
          headline: t('promos.partner.headline'),
          Art: PartnerArt,
        }
      case 'partnerReady':
        return {
          tag: t('promos.ready.tag'),
          lead: null,
          headline: t('promos.ready.headline', { price: formatIdr(env.stripPrintPriceIdr) }),
          Art: ReadyArt,
        }
      case 'bundle': {
        // One finished scrapbook + 3 unpaid strips, bought together for one price.
        const strips = bundle?.strips ?? 3
        return {
          tag: t('promos.bundle.tag'),
          lead: null,
          headline: t('promos.bundle.headline', {
            count: strips,
            price: formatIdr(bundle?.price ?? 0),
          }),
          Art: BundleArt,
        }
      }
      case 'pack': {
        const strips = pack?.strips ?? 3
        const price = formatIdr(pack?.price ?? 0)
        const missing = strips - held
        // Started but short of 3: say how many are left. Otherwise, the offer itself.
        return missing > 0 && missing < strips
          ? {
              tag: t('promos.pack.tag'),
              lead: t('promos.pack.moreLead', { count: missing }),
              headline: t('promos.pack.moreHeadline', { total: strips, price }),
              Art: PackArt,
            }
          : {
              tag: t('promos.pack.tag'),
              lead: null,
              headline: t('promos.pack.headline', { count: strips, price }),
              Art: PackArt,
            }
      }
    }
  })()
  const { Art } = copy

  return (
    <section className={cn(styles.card, TONE[promo])} aria-label={copy.tag}>
      <Link
        to={to}
        className={styles.link}
        onClick={() =>
          trackEvents(ANALYTICS_EVENTS.PROMO_CARD_CLICKED, { promo, state: kind, placement })
        }
      >
        <span className={styles.text}>
          <span className={styles.tag}>{copy.tag}</span>
          <span className={styles.headline}>
            {copy.lead && <span className={styles.lead}>{copy.lead}</span>}
            {copy.lead && ' '}
            {copy.headline}
          </span>
        </span>
        <Art className={styles.art} />
      </Link>

      {onDismiss && (
        <button
          type="button"
          className={styles.dismiss}
          onClick={onDismiss}
          aria-label={t('promos.dismiss')}
          title={t('promos.dismiss')}
        >
          <span className={styles.dismissDisc}>
            <X aria-hidden="true" />
          </span>
        </button>
      )}
    </section>
  )
}
