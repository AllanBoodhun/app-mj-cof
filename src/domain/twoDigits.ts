/** A number on two digits (`5` gives `05`): session numbers (AD-10), hours and minutes of a note (AD-9). */
export const twoDigits = (n: number): string => String(n).padStart(2, '0')
