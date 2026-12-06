const ISTANBUL = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  dateStyle: "short",
  timeStyle: "short",
});

/** A1: instants are stored as UTC and always shown in Europe/Istanbul. */
export function formatIstanbul(instant: string | Date): string {
  return ISTANBUL.format(new Date(instant));
}
