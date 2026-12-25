import { Check, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { TRACK_IDS, trackClick } from '@/analytics'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/constants/routes'
import { useStripRating } from '@/hooks/useStripRating'
import type { SessionMode } from '@/types/roomsType'

import styles from './StripFeedbackDialog.module.scss'
import { StripRatingForm } from './StripRatingForm'

interface StripFeedbackDialogProps {
  open: boolean
  /** The session the rated strip came from, sent along as context for the rating. */
  sessionMode: SessionMode
  /** A guest is also invited to sign up; someone signed in is only asked for the rating. */
  isGuest: boolean
  onClose: () => void
}

/** Where a new account lands: the cart, where the guest's cached strips sync to. */
const AFTER_AUTH = `?redirect=${encodeURIComponent(ROUTES.cart)}`

/**
 * "How was your session?", popped over the result once a strip has been made. This is the
 * only place the app asks for an opinion: it opens once per strip, in every mode, and the
 * page behind it carries no second copy (user, 2026-12-25).
 *
 * For a guest the invitation to sign up stands under the stars and stays after the rating
 * is sent.
 *
 * The backdrop is lighter than the app's other dialogs' and unblurred on purpose: this one
 * opens by itself in the middle of a live session, so the cameras stay visible behind it.
 */
export function StripFeedbackDialog({
  open,
  sessionMode,
  isGuest,
  onClose,
}: StripFeedbackDialogProps) {
  const { t } = useTranslation()
  const rating = useStripRating(sessionMode)
  const dialogRef = useRef<HTMLDivElement>(null)
  // Read through a ref so a re-render (every keystroke in the note) can't re-run the
  // effect below and pull focus out of the textarea.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // One Escape, one layer: the booth tips listen for it too, and may be open below.
      event.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('keydown', onKeyDown, true)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const previousFocus = document.activeElement
    dialogRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true })
    }
  }, [open])

  if (!open) return null

  // There's no second chance to rate, so once an answer is under way a stray tap outside
  // doesn't throw it away; the close button and Escape still do.
  const answering = rating.rating > 0 && !rating.sent

  return createPortal(
    // `data-booth-tips-keep`: a tap in here isn't "reaching for the page", so tips that
    // were open underneath are still there afterwards.
    <div className={styles.overlay} onClick={answering ? undefined : onClose} data-booth-tips-keep>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="strip-feedback-title"
        tabIndex={-1}
        className={styles.dialog}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label={t('common.close')}
        >
          <X />
        </button>

        <div className={styles.head} role={rating.sent ? 'status' : undefined}>
          {rating.sent && (
            <span className={styles.done}>
              <Check aria-hidden="true" />
            </span>
          )}
          <h2 id="strip-feedback-title" className={styles.title}>
            {t(rating.sent ? 'result.ratingThanksTitle' : 'result.ratingTitle')}
          </h2>
          <p className={styles.text}>
            {t(rating.sent ? 'result.feedbackThanksText' : 'result.ratingText')}
          </p>
        </div>

        {!rating.sent && <StripRatingForm state={rating} />}

        {isGuest ? (
          <div className={styles.signUp}>
            <p className={styles.signUpTitle}>{t('result.signUpTitle')}</p>
            <p className={styles.signUpText}>{t('result.signUpText')}</p>
            {/* The rating is the question here; this turns solid once that's been answered. */}
            <Button variant={rating.sent ? 'default' : 'outline'} className={styles.action} asChild>
              <Link
                to={`${ROUTES.register}${AFTER_AUTH}`}
                onClick={() => {
                  trackClick(TRACK_IDS.RESULT_SIGN_UP)
                  // The booth asks "Leave?" next, and that belongs over the page.
                  onClose()
                }}
              >
                {t('result.signUpAction')}
              </Link>
            </Button>
            <p className={styles.signIn}>
              {t('auth.register.haveAccount')}{' '}
              <Link to={`${ROUTES.login}${AFTER_AUTH}`} onClick={onClose}>
                {t('auth.register.loginLink')}
              </Link>
            </p>
          </div>
        ) : (
          rating.sent && (
            <Button className={styles.action} onClick={onClose}>
              {t('common.close')}
            </Button>
          )
        )}
      </div>
    </div>,
    document.body
  )
}
