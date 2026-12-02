/** What the reading banner and the reminder offer, from the ranks of the scene read and played (null for none). */
export function bannerRules(readingNumber: number | null, playingNumber: number | null) {
  return {
    /** « Jouer » shows when a scene is read and it is not the one played. */
    canPlay: readingNumber !== null && readingNumber !== playingNumber,
    /** The reminder shows when a scene is played and the reading shows another place. */
    away: playingNumber !== null && readingNumber !== playingNumber,
  }
}
