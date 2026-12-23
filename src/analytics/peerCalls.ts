import type { MediaConnection } from 'peerjs'

import { isSharedBooth, trackBooth } from './booth'
import { ANALYTICS_EVENTS } from './events'

/**
 * How each video call turned out. Media runs browser to browser, so no server ever sees a
 * call fail: these events are the only record of it.
 *
 * Judged per **person**, not per attempt. `usePeerConnection` redials every few seconds, and
 * counting each try would report one bad network as a dozen failures. The clock starts when
 * their peer id arrives, which is when both cameras are on and a call is actually possible.
 *
 * Both ends report, so one failed call between two people is two `peer_failed` events.
 */

/** Two full dial attempts. Not connected by then is a failure to whoever is watching. */
const FAILED_AFTER_MS = 20_000

interface Call {
  since: number
  timer: number
  conn: MediaConnection | null
  /** Whether any attempt got as far as ICE giving up, which says "network", not "no answer". */
  iceFailed: boolean
  /** `peer_connected` has been sent; a later recovery isn't a second first connection. */
  reported: boolean
  up: boolean
  upAt: number
}

const calls = new Map<string, Call>()
let brokerReported = false

/** Whether the media goes through the TURN relay, which is billed by the gigabyte. */
async function usesRelay(conn: MediaConnection): Promise<boolean | null> {
  try {
    const stats = await conn.peerConnection.getStats()
    let pairId: string | undefined
    stats.forEach((entry) => {
      if (entry.type === 'transport') pairId ??= entry.selectedCandidatePairId
    })
    // Firefox has no `transport` entry and marks the pair itself.
    stats.forEach((entry) => {
      if (entry.type === 'candidate-pair' && entry.selected) pairId ??= entry.id
    })
    const pair = pairId ? stats.get(pairId) : undefined
    if (!pair) return null
    return [pair.localCandidateId, pair.remoteCandidateId].some(
      (id) => stats.get(id)?.candidateType === 'relay'
    )
  } catch {
    return null
  }
}

function onState(
  call: Call,
  conn: MediaConnection,
  state: RTCIceConnectionState | RTCPeerConnectionState
): void {
  // A late word from an attempt that has since been redialled.
  if (call.conn !== conn) return

  if ((state === 'connected' || state === 'completed') && !call.up) {
    call.up = true
    call.upAt = Date.now()
    window.clearTimeout(call.timer)
    if (call.reported) return
    call.reported = true
    const msToConnect = call.upAt - call.since
    void usesRelay(conn).then((viaTurn) =>
      trackBooth(ANALYTICS_EVENTS.PEER_CONNECTED, { msToConnect, viaTurn })
    )
    return
  }

  // PeerJS closes a failed connection before passing the state on, so a failure usually
  // arrives as `closed`. Hanging up ourselves removes the handler first and never gets here.
  if (state !== 'failed' && state !== 'closed') return
  if (call.up) {
    call.up = false
    trackBooth(ANALYTICS_EVENTS.PEER_DROPPED, { msConnected: Date.now() - call.upAt })
  } else {
    call.iceFailed = true
  }
}

export const peerCalls = {
  /** Their peer id arrived: from here on, a call between the two of us should come up. */
  expect(socketId: string): void {
    if (!isSharedBooth() || calls.has(socketId)) return
    const call: Call = {
      since: Date.now(),
      timer: 0,
      conn: null,
      iceFailed: false,
      reported: false,
      up: false,
      upAt: 0,
    }
    call.timer = window.setTimeout(() => {
      trackBooth(ANALYTICS_EVENTS.PEER_FAILED, {
        reason: call.iceFailed ? 'ice_failed' : call.conn ? 'timeout' : 'no_call',
        msElapsed: Date.now() - call.since,
      })
    }, FAILED_AFTER_MS)
    calls.set(socketId, call)
  },

  /** A call to or from them was placed. Replaces the previous attempt. */
  attach(socketId: string, conn: MediaConnection): void {
    const call = calls.get(socketId)
    if (!call) return
    call.conn = conn
    call.up = false
    conn.on('iceStateChanged', (state) => onState(call, conn, state))
    // The same question asked of the whole connection, because Chrome's ICE state can stop
    // at `disconnected` for a call that is gone: only this one goes on to say `failed`.
    const pc = conn.peerConnection
    pc?.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') onState(call, conn, 'failed')
    })
  },

  /** They left: whatever happens to that connection now is not a failure. */
  retain(socketIds: string[]): void {
    for (const [socketId, call] of calls) {
      if (socketIds.includes(socketId)) continue
      window.clearTimeout(call.timer)
      call.conn = null
      calls.delete(socketId)
    }
  },

  /** The PeerJS broker refused us before giving us an id, so no call can even start. */
  brokerFailed(type: string): void {
    if (!isSharedBooth() || brokerReported) return
    brokerReported = true
    trackBooth(ANALYTICS_EVENTS.PEER_FAILED, { reason: `broker_${type}`, msElapsed: 0 })
  },

  stop(): void {
    this.retain([])
    brokerReported = false
  },
}
