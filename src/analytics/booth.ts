import { useEffect } from 'react'

import { useMediaStore } from '@/store/useMediaStore'
import { usePhotosStore } from '@/store/usePhotosStore'
import { useRoomStore } from '@/store/useRoomStore'
import { useSessionStore } from '@/store/useSessionStore'
import { useTipsStore } from '@/store/useTipsStore'
import type { SessionMode } from '@/types/roomsType'
import { newId } from '@/utils/id'

import { ANALYTICS_EVENTS, type Booth, type BoothStageName, type MomotoEvents } from './events'
import { trackEvents } from './trackEvents'

/**
 * The booth funnel, read off the stores the booth already keeps: what was asked for
 * (camera, room, session, shots, strip) and how far each run got.
 *
 * Subscriptions rather than calls spread through the booth, because the stores see one
 * change per real transition while the components around them mount twice, remount and
 * reset. Nothing here re-renders anything.
 */

interface Run {
  props: Booth
  cameraAskedAt: number
  /** Got into the room. After that a "refusal" is a rejoin being refused, not a drop-out. */
  joined: boolean
  refused: boolean
  stage: BoothStageName | null
  stageAt: number
  captureAt: number
  reviewAt: number
}

let run: Run | null = null

type BoothEventName = {
  [K in keyof MomotoEvents]: MomotoEvents[K] extends Booth ? K : never
}[keyof MomotoEvents]

/** Sends one booth event with the current run's id and mode; nothing outside a booth. */
export function trackBooth<K extends BoothEventName>(
  event: K,
  data: Omit<MomotoEvents[K], keyof Booth>
): void {
  if (!run) return
  const send = trackEvents as (event: K, data: MomotoEvents[K]) => void
  send(event, { ...run.props, ...data } as MomotoEvents[K])
}

/** Solo opens a peer connection too, but there is nobody at the other end of it. */
export function isSharedBooth(): boolean {
  return run !== null && run.props.mode !== 'solo'
}

function startRun(mode: SessionMode): () => void {
  const current: Run = {
    props: { boothSessionId: newId('booth'), mode },
    cameraAskedAt: 0,
    joined: false,
    refused: false,
    stage: null,
    stageAt: 0,
    captureAt: 0,
    reviewAt: 0,
  }
  run = current

  const refuse = (reason: MomotoEvents['room_refused']['reason']) => {
    if (current.joined || current.refused) return
    current.refused = true
    trackBooth(ANALYTICS_EVENTS.ROOM_REFUSED, { reason })
  }

  const unsubscribe = [
    useMediaStore.subscribe((state, prev) => {
      if (state.status === prev.status) return
      if (state.status === 'requesting') {
        current.cameraAskedAt = Date.now()
        trackBooth(ANALYTICS_EVENTS.CAMERA_REQUESTED, {})
      } else if (state.status === 'ready') {
        trackBooth(ANALYTICS_EVENTS.CAMERA_GRANTED, {
          msToReady: Date.now() - current.cameraAskedAt,
        })
      } else if (state.status === 'error') {
        trackBooth(ANALYTICS_EVENTS.CAMERA_DENIED, { reason: state.error ?? 'unknown' })
      }
    }),

    useRoomStore.subscribe((state, prev) => {
      // Solo never gets a `roomId`: it has no room, so it has neither of these events.
      if (state.roomId !== null && !current.joined) {
        current.joined = true
        trackBooth(state.isHost ? ANALYTICS_EVENTS.ROOM_CREATED : ANALYTICS_EVENTS.ROOM_JOINED, {
          seats: state.capacity ?? 2,
        })
      }
      if (state.roomFull && !prev.roomFull) refuse('full')
      if (state.roomEnded && !prev.roomEnded) refuse('ended')
      if (state.roomMissing && !prev.roomMissing) refuse('not_found')
      if (state.status === 'error' && prev.status !== 'error') refuse('unreachable')
    }),

    useSessionStore.subscribe((state, prev) => {
      if (state.endsAt !== null && prev.endsAt === null) {
        trackBooth(ANALYTICS_EVENTS.SESSION_STARTED, {
          people: Math.max(1, useRoomStore.getState().members.length),
        })
      }
      if (state.ended && !prev.ended) {
        trackBooth(ANALYTICS_EVENTS.SESSION_EXPIRED, {
          hadStrip: usePhotosStore.getState().selection.length > 0,
        })
      }
    }),

    usePhotosStore.subscribe((state, prev) => {
      if (state.isCapturing && !prev.isCapturing && state.retakeSlot === null) {
        current.captureAt = Date.now()
      }
      if (state.reviewing && !prev.reviewing) current.reviewAt = Date.now()
      // A full run of shots, not a single-shot retake and not a run that was stopped.
      if (prev.isCapturing && !state.isCapturing && state.reviewing && prev.retakeSlot === null) {
        trackBooth(ANALYTICS_EVENTS.CAPTURE_COMPLETED, {
          msFromStart: Date.now() - current.captureAt,
        })
      }
      if (state.resultId !== null && state.resultId !== prev.resultId && state.resultConfig) {
        trackBooth(ANALYTICS_EVENTS.STRIP_CREATED, {
          templateId: state.resultConfig.templateId,
          filterId: state.resultConfig.filter,
          stickerCount: state.resultConfig.stickers.length,
          msToCompose: Date.now() - current.reviewAt,
        })
      }
    }),

    useTipsStore.subscribe(({ stage }) => {
      // `null` is the gap between two screens, not a screen.
      if (stage === null || stage === current.stage) return
      const now = Date.now()
      trackBooth(ANALYTICS_EVENTS.STAGE_ENTERED, {
        stage,
        msInPreviousStage: current.stage ? now - current.stageAt : null,
      })
      current.stage = stage
      current.stageAt = now
    }),
  ]

  return () => {
    unsubscribe.forEach((stop) => stop())
    if (run === current) run = null
  }
}

/**
 * Tracks one booth run for as long as the room page is open. Call it **before** the hooks
 * that fill the stores: effects run in order, and it has to be listening first. Its cleanup
 * runs first too, so the page's own store resets are never mistaken for something a person did.
 */
export function useBoothTracking(mode: SessionMode, roomId: string): void {
  useEffect(() => startRun(mode), [mode, roomId])
}
