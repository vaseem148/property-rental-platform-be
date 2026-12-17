/** Amount of each post-dated cheque, rounded to whole dirhams. */
export const perChequeAmount = (annualRent: number, cheques: number): number =>
  Math.round(annualRent / cheques);

/** Day bucket in Dubai time (UTC+4, no daylight saving), formatted YYYY-MM-DD. */
export const dubaiDay = (date: Date = new Date()): string =>
  new Date(date.getTime() + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
