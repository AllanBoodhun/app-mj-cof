import { describe, expect, it } from 'vitest'
import * as labels from './labels'

// Characterization of every text of the interface: the snapshot was taken before
// `labels.ts` was split into modules by screen, and must never change with them.

describe('characterization — labels', () => {
  it('constant texts', () => {
    const constants = Object.fromEntries(
      Object.entries(labels)
        .filter(([, value]) => typeof value !== 'function')
        .sort(([a], [b]) => a.localeCompare(b)),
    )
    expect(constants).toMatchSnapshot()
  })

  it('names of the functions', () => {
    expect(
      Object.entries(labels)
        .filter(([, value]) => typeof value === 'function')
        .map(([name]) => name)
        .sort(),
    ).toMatchSnapshot()
  })

  it('computed texts', () => {
    expect({
      sceneLabel: [labels.sceneLabel(1), labels.sceneLabel(12)],
      sessionLabel: [labels.sessionLabel(5, 'Le pont'), labels.sessionLabel(12, '')],
      missingSessionLabel: [labels.missingSessionLabel(3), labels.missingSessionLabel(12)],
      preparationMetaLabel: labels.preparationMetaLabel('Port Ulysse'),
      placeSummaryLabel: [
        labels.placeSummaryLabel([], []),
        labels.placeSummaryLabel(['Zéphine', 'Ongmar', 'Lise'], []),
        labels.placeSummaryLabel(['Zéphine', 'Ongmar', 'Lise', 'Henri', 'Grimm'], []),
        labels.placeSummaryLabel([], [5, 3]),
        labels.placeSummaryLabel(['Zéphine', 'Ongmar', 'Lise', 'Henri', 'Grimm'], [5, 12]),
      ],
      sessionSummaryLabel: [
        labels.sessionSummaryLabel([]),
        labels.sessionSummaryLabel([[], [], []]),
        labels.sessionSummaryLabel([['Grimm Forgeval', 'Mère Ortie'], ['Combe-Grise'], ['Rat géant', 'Val-Morne', 'Plan', 'Pito']]),
        labels.sessionSummaryLabel([[], ['Combe-Grise'], []]),
      ],
      ruleSourceLabel: [
        labels.ruleSourceLabel(undefined),
        labels.ruleSourceLabel(' '),
        labels.ruleSourceLabel('Maison'),
        labels.ruleSourceLabel(' maison '),
        labels.ruleSourceLabel('COF p. 220'),
      ],
      sessionOriginLabel: [
        labels.sessionOriginLabel(2, 'La crypte', 'report'),
        labels.sessionOriginLabel(12, '', 'preparation'),
      ],
      otherSessionsLabel: [labels.otherSessionsLabel(1), labels.otherSessionsLabel(2)],
      diagnosticLabel: labels.diagnosticLabel('Lieux/Combe.md', 'propriété inconnue'),
      statusLineDiagnostics: [labels.STATUS_LINE.diagnostics(1), labels.STATUS_LINE.diagnostics(2)],
      statusLinePendingNotes: [labels.STATUS_LINE.pendingNotes(1), labels.STATUS_LINE.pendingNotes(3)],
      refreshedAtLabel: labels.refreshedAtLabel(new Date(2026, 11, 6, 21, 7)),
      noteFailedLabel: labels.noteFailedLabel('offline'),
      noteTargetLabel: [labels.noteTargetLabel(2, 'La porte scellée'), labels.noteTargetLabel(12, null)],
    }).toMatchSnapshot()
  })
})
