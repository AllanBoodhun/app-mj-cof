import { useEffect, useRef, useState } from 'react'
import type { SceneRef } from '../../../app/scenes'
import {
  cleanSceneTitle,
  freezeNote,
  leadsTab,
  type FrozenNote,
  type NoteFailureKind,
  type NoteSession,
  type SessionApp,
  type TabRole,
} from '../../../app/session'
import { NOTE_SAVED, NOTE_SENDING, NOTE_WAITING_NETWORK, NOTE_WAITING_SEND, noteFailedLabel, noteTargetLabel, READ_ONLY_LABEL } from '../../labels'
import type { NotesBarProps } from '../../organisms/NotesBar'
import { useNoteShortcut } from './useNoteShortcut'

/** `storing`: the note goes into the outbox, the text stays; `sending`: kept, the bar is empty, Drive not done yet. */
type SendState =
  | { status: 'idle' }
  | { status: 'storing' }
  | { status: 'sending' }
  | { status: 'saved' }
  | { status: 'pending'; kind: NoteFailureKind }
  | { status: 'failed'; kind: NoteFailureKind }

const IDLE: SendState = { status: 'idle' }

/** Title of the scene as the journal will write it; null when it writes `(hors scène)`. */
function journalSceneTitle(scene: SceneRef | null): string | null {
  const title = cleanSceneTitle(scene?.key.title)
  return title === cleanSceneTitle(null) ? null : title
}

function statusText(role: TabRole, send: SendState): string {
  if (role === 'follower') return READ_ONLY_LABEL
  if (role === 'pending') return ''
  if (send.status === 'storing' || send.status === 'sending') return NOTE_SENDING
  if (send.status === 'saved') return NOTE_SAVED
  if (send.status === 'pending') return send.kind === 'offline' ? NOTE_WAITING_NETWORK : NOTE_WAITING_SEND
  if (send.status === 'failed') return noteFailedLabel(send.kind)
  return ''
}

/**
 * State of the notes bar (AD-9): the text typed, the note frozen at Enter and
 * the result of its send. Once the note is kept on the device, the bar is
 * empty for the next one, and shows how the first send of the note went. A
 * note the device could not keep stays frozen while the text is unchanged, so
 * that Enter sends the very same note again (same ID, time and scene); any
 * change of the text or of the mark makes the next Enter a new note. The
 * « Règle maison » toggle, or Ctrl+Enter, marks the note `#regle-maison`; the
 * toggle goes off once the note is kept. Only the leading tab notes (AD-10),
 * and « n » focuses its field. Null without a session to note in.
 */
export function useNotesBar(
  app: SessionApp,
  /** The session open on screen (`VaultSnapshot.preparation`). */
  session: NoteSession | null | undefined,
  scene: SceneRef | null,
  role: TabRole,
  /** False where the main pointer is a finger (AD-16): « n » goes, the typed text stays. */
  shortcut = true,
): NotesBarProps | null {
  const [text, setText] = useState('')
  const [send, setSend] = useState<SendState>(IDLE)
  const [houseRule, setHouseRule] = useState(false)
  const fieldRef = useRef<HTMLInputElement>(null)
  const frozen = useRef<FrozenNote | null>(null)
  /** A note is being kept: a second Enter before the next render sends nothing. */
  const busy = useRef(false)
  /** Bumped at each Enter and each change of the text: the result of an older note is no longer shown. */
  const shown = useRef(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useNoteShortcut(fieldRef, leadsTab(role) && Boolean(session) && shortcut)

  if (!session) return null

  const onChange = (value: string) => {
    // Read-only while kept: the frozen note keeps its text.
    if (send.status === 'storing') return
    setText(value)
    frozen.current = null
    shown.current += 1
    // « Noté. » or a failure no longer applies: Enter now sends a new note.
    setSend(IDLE)
  }

  // A new mark makes a new note, as a new text does; without a frozen note, the last result stays shown.
  const toggleHouseRule = () => {
    if (send.status === 'storing') return
    setHouseRule((on) => !on)
    if (frozen.current) {
      frozen.current = null
      shown.current += 1
      setSend(IDLE)
    }
    fieldRef.current?.focus({ preventScroll: true })
  }

  const submit = async (marked: boolean) => {
    if (!leadsTab(role) || busy.current || !text.trim()) return
    const mark = marked || houseRule
    // Ctrl+Enter on a note kept frozen without the mark: a new note. Enter alone keeps the frozen note, mark included.
    if (mark && !frozen.current?.houseRule) frozen.current = null
    const note = frozen.current ?? freezeNote({ session, scene, text, now: new Date(), houseRule: mark })
    frozen.current = note
    busy.current = true
    const seen = (shown.current += 1)
    setSend({ status: 'storing' })
    const added = await app.addNote(note)
    busy.current = false
    if (!mounted.current) return
    if (added.status === 'failed') return setSend({ status: 'failed', kind: added.kind })
    frozen.current = null
    setText('')
    setHouseRule(false)
    setSend({ status: 'sending' })
    const result = await added.result
    if (!mounted.current || seen !== shown.current) return
    setSend(result.status === 'saved' ? { status: 'saved' } : { status: 'pending', kind: result.kind })
    if (result.status === 'saved') return
    // A later pass reads it back: « Noté. », unless another note was taken since (C5).
    await app.notes.arrived(note.id)
    if (mounted.current && seen === shown.current) setSend({ status: 'saved' })
  }

  return {
    target: noteTargetLabel(session.sessionNumber, journalSceneTitle(scene)),
    value: text,
    onChange,
    onSubmit: (marked) => void submit(marked),
    mode: !leadsTab(role) ? 'disabled' : send.status === 'storing' ? 'sending' : 'edit',
    status: statusText(role, send),
    houseRule,
    onToggleHouseRule: toggleHouseRule,
    fieldRef,
  }
}
