import type { budget as tr } from "../tr/budget";

export const budget: typeof tr = {
  envelopes: {
    title: "Budget envelopes",
    period: "Viewing period",
    envelopeOf: (department: string) => `${department} envelope`,
    limit: "Limit",
    reserved: "Reserved",
    ledger: "Ledger (net)",
    available: "Available",
    usage: "Usage",
    empty: "No envelopes yet. Set the first limit.",
  },
  limitForm: {
    title: "Envelope limit",
    department: "Department",
    period: "Period",
    limit: "Limit (TRY)",
    limitHint: "Example: 10,000.00",
    invalidLimit: { what: "The limit could not be read.", fix: "Enter the amount as 10,000.00." },
    invalidPeriod: { what: "The period could not be read.", fix: "Pick the month as YYYY-MM." },
  },
  reverse: {
    title: "Reversal entry",
    intro: (amount: string) =>
      `A reversal entry of ${amount} is posted and refunded to the original month's envelope. Partial reversals do not exist.`,
    reason: "Reason (required)",
  },
};
