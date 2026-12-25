import { Loader2, Send, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { FEEDBACK_NOTE_MAX, FEEDBACK_RATINGS } from '@/constants/feedback'
import type { StripRatingState } from '@/hooks/useStripRating'
import { cn } from '@/lib/utils'

import styles from './StripRatingForm.module.scss'

interface StripRatingFormProps {
  state: StripRatingState
}

/** The stars, and the optional comment that opens under them once one is picked. */
export function StripRatingForm({ state }: StripRatingFormProps) {
  const { t } = useTranslation()
  const { rating, setRating, note, setNote, sending, submit } = state

  return (
    <div>
      <div className={styles.stars} role="group" aria-label={t('result.ratingTitle')}>
        {FEEDBACK_RATINGS.map((value) => (
          <button
            key={value}
            type="button"
            className={cn(styles.star, value <= rating && styles.starActive)}
            // Tapping the current rating again clears it — nothing is committed
            // until Send, so a mis-tap is undoable.
            onClick={() => setRating(rating === value ? 0 : value)}
            disabled={sending}
            aria-label={t('result.ratingStar', { count: value })}
            aria-pressed={value <= rating}
          >
            <Star />
          </button>
        ))}
      </div>

      {/* The comment and Send only appear once a star is picked: untouched, this is
       * five stars and a line of text, not a form to fill in. */}
      {rating > 0 && (
        <div className={styles.form}>
          <textarea
            className={styles.note}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('result.ratingNotePlaceholder')}
            aria-label={t('result.ratingNotePlaceholder')}
            rows={3}
            maxLength={FEEDBACK_NOTE_MAX}
            disabled={sending}
          />
          <Button
            type="button"
            size="sm"
            className={styles.send}
            onClick={() => void submit()}
            disabled={sending}
          >
            {sending ? <Loader2 className={styles.spinner} /> : <Send />}
            {t(sending ? 'result.ratingSending' : 'result.ratingSubmit')}
          </Button>
        </div>
      )}
    </div>
  )
}
