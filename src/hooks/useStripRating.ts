import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'
import { toast } from 'sonner'

import { submitFeedback } from '@/api/services/feedbackService'
import type { SessionMode } from '@/types/roomsType'

export interface StripRatingState {
  /** 0 until a star is picked. */
  rating: number
  setRating: (rating: number) => void
  note: string
  setNote: (note: string) => void
  sending: boolean
  sent: boolean
  submit: () => Promise<void>
}

/**
 * One strip's rating: the stars, the optional note, and sending them. One tap is a complete
 * submission — the server accepts a rating with no message.
 */
export function useStripRating(sessionMode: SessionMode): StripRatingState {
  const { t, i18n } = useTranslation()
  const location = useLocation()

  const [rating, setRating] = useState(0)
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async () => {
    if (rating === 0 || sending || sent) return
    setSending(true)
    try {
      await submitFeedback({
        category: 'feedback',
        rating,
        // Nothing typed is fine — the stars are the submission.
        message: note.trim() || undefined,
        context: location.pathname,
        // Which language it was written in, so an admin featuring it knows which side
        // the translation goes on.
        lang: i18n.language.toLowerCase().startsWith('id') ? 'id' : 'en',
        sessionMode,
      })
      setSent(true)
    } catch {
      toast.error(t('result.ratingError'))
    } finally {
      setSending(false)
    }
  }

  return { rating, setRating, note, setNote, sending, sent, submit }
}
