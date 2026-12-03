import type { EntityOrigin } from '../../../domain/entities'
import { otherSessionsLabel, SHEET_ORIGIN_LABEL, sessionOriginLabel, STATUS_SEPARATOR } from '../../labels'

/** Where a name comes from, on one line: « Fiche », or « Séance 02 · La crypte — compte-rendu · +2 séances ». */
export function originLabel(origin: EntityOrigin): string {
  if (origin.type === 'sheet') return SHEET_ORIGIN_LABEL
  const label = sessionOriginLabel(origin.sessionNumber, origin.sessionTitle, origin.file)
  return origin.otherSessions > 0 ? `${label}${STATUS_SEPARATOR}${otherSessionsLabel(origin.otherSessions)}` : label
}
