/**
 * What the reading banner and the reminder offer, from the ranks of the scene
 * read and played (null for none), and whether the scene played is deduced.
 */
export function bannerRules(readingNumber: number | null, playingNumber: number | null, deduced = false) {
  return {
    /** « Jouer » shows when a scene is read and it is not the one played, unless that one is only deduced. */
    canPlay: readingNumber !== null && (readingNumber !== playingNumber || deduced),
    /** The reminder shows when a scene is played and the reading shows another place. */
    away: playingNumber !== null && readingNumber !== playingNumber,
  }
}
