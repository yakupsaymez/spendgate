/** Locative suffix by the last word read: "bir'de … dokuz'da", "on'da … elli'de". */
const ONES = ["", "'de", "'de", "'te", "'te", "'te", "'da", "'de", "'de", "'da"];
const TENS = ["'da", "'da", "'de", "'da", "'ta", "'de"];

/**
 * The suffix of a clock time as it is read aloud: 16:38'de, 09:40'ta, 17:00'de. The last number
 * read is the minute, or the hour when the minute is zero. Takes "16:38" or "01.01 16:38".
 */
export function clockSuffix(moment: string): string {
  const [hour = 0, minute = 0] = moment.slice(-5).split(":").map(Number);
  const read = minute || hour;
  return ONES[read % 10] || (TENS[Math.floor(read / 10)] ?? "'da");
}
