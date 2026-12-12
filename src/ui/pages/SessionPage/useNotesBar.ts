import { useEffect, useRef, useState } from 'react'
import type { SceneRef } from '../../../app/scenes'
import { cleanSceneTitle, freezeNote, type FrozenNote, type NoteSession, type SessionApp, type TabRole, type VaultErrorKind } from '../../../app/session'
import { NOTE_SAVED, NOTE_SENDING, noteFailedLabel, noteTargetLabel, READ_ONLY_LABEL } from '../../labels'
import type { NotesBarProps } from '../../organisms/NotesBar'

type SendState = { status: 'idle' } | { status: 'sending' } | { status: 'saved' } | { status: 'failed'; kind: VaultErrorKind }

const IDLE: SendState = { status: 'idle' }

/** Title of the scene as the journal will write it; null when it writes `(hors scène)`. */
function journalSceneTitle(scene: SceneRef | null): string | null {
  const title = cleanSceneTitle(scene?.key.title)
  return title === cleanSceneTitle(null) ? null : title
}

function statusText(role: TabRole, send: SendState): string {
  if (role === 'follower') return READ_ONLY_LABEL
  if (role === 'pending') return ''
  if (send.status === 'sending') return NOTE_SENDING
  if (send.status === 'saved') return NOTE_SAVED
  if (send.status === 'failed') return noteFailedLabel(send.kind)
  return ''
}

/**
 * State of the notes bar (AD-9): the text typed, the note frozen at Enter and
 * the result of its send. The frozen note is kept while the text is unchanged,
 * so that Enter after a failure sends the very same note again (same ID, time
 * and scene); any change of the text makes the next Enter a new note. Only the
 * leading tab sends (AD-10). Null without a session to note in.
 */
export function useNotesBar(
  app: SessionApp,
  /** The session open on screen (`VaultSnapshot.preparation`). */
  session: NoteSession | null | undefined,
  scene: SceneRef | null,
  role: TabRole,
): NotesBarProps | null {
  const [text, setText] = useState('')
  const [send, setSend] = useState<SendState>(IDLE)
  const frozen = useRef<FrozenNote | null>(null)
  /** A send is running: a second Enter before the next render sends nothing. */
  const busy = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  if (!session) return null

  const onChange = (value: string) => {
    // Read-only while sent: the frozen note keeps its text.
    if (send.status === 'sending') return
    setText(value)
    frozen.current = null
    // « Noté. » or a failure no longer applies: Enter now sends a new note.
    setSend(IDLE)
  }

  const submit = async () => {
    if (role !== 'leader' || busy.current || !text.trim()) return
    const note = frozen.current ?? freezeNote({ session, scene, text, now: new Date() })
    frozen.current = note
    busy.current = true
    setSend({ status: 'sending' })
    const result = await app.addNote(note)
    busy.current = false
    if (!mounted.current) return
    if (result.status === 'saved') {
      frozen.current = null
      setText('')
      setSend({ status: 'saved' })
    } else {
      setSend({ status: 'failed', kind: result.kind })
    }
  }

  return {
    target: noteTargetLabel(session.sessionNumber, journalSceneTitle(scene)),
    value: text,
    onChange,
    onSubmit: () => void submit(),
    mode: role !== 'leader' ? 'disabled' : send.status === 'sending' ? 'sending' : 'edit',
    status: statusText(role, send),
  }
}
