import type { VaultState } from '../useVault'

/** True while the page shows a gate: the cache is being read, or nothing is on the device and Allan is signed out. */
export const showsGate = ({ snapshot, signedIn }: VaultState) => !snapshot || (!snapshot.cached && !signedIn)
