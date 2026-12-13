/** FolioPrism's ticker form: upper-case, with `-` and `/` written as `.` (BRK-B and BRK.B are the same). */
export function normalizeTicker(ticker: string): string {
  return ticker.toUpperCase().replace(/[-/]/g, ".");
}
