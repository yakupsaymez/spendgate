import type { budget as tr } from "../tr/budget";

export const budget: typeof tr = {
  listLabel: "Envelopes",
  paneLabel: "Selected envelope",
  periods: { label: "Period", all: "All periods" },
  envelopeOf: (department: string, period: string) => `${department} · ${period}`,
  available: "available",
  usedOf: (percent: string) => `available · ${percent}`,
  breakdown: {
    limit: "Limit",
    reserved: "held",
    ledger: "ledger",
    available: "available",
  },
  limitEdit: {
    label: "New limit",
    after: (amount: string) => `Available if saved: ${amount}`,
    below: "This limit is below the held and posted total; it cannot be saved.",
  },
  postings: "Posted to ledger",
  reversals: "Reversals",
  noPostings: "Nothing posted in this envelope.",
  noReversals: "No reversals in this envelope.",
  empty: "No envelopes yet. Open the first one with Envelope limit.",
  by: (actor: string, at: string) => `${actor} · ${at}`,
  limitForm: {
    title: "Envelope limit",
    department: "Department",
    period: "Period",
    limit: "Limit (₺)",
    limitHint: "Example: 10,000.00",
    invalidLimit: { what: "The limit could not be read.", fix: "Type the amount as 10,000.00." },
    year: "Year",
    month: "Month",
  },
  entries: {
    title: "Ledger entries",
    filter: "Entry kind",
    kinds: { all: "All", POSTING: "Posting", REVERSAL: "Reversal" },
    csv: "Download CSV",
    columns: {
      at: "Date",
      invoiceNo: "Invoice no",
      kind: "Kind",
      amount: "Amount",
      reason: "Reason",
    },
    prev: "Previous",
    next: "Next",
    pageOf: (page: number, pages: number) => `${page}/${pages}`,
    total: "Total",
    empty: "No ledger entries match this filter.",
  },
  closed: "Closed",
  closedNote: "Period closed: no submission and no limit change; only reversals stay open.",
  close: {
    button: "Close period",
    title: "Close this period?",
    intro: (envelope: string) =>
      `${envelope} will be closed. No document can be submitted and the limit cannot change; reversals stay open. Closing cannot be undone.`,
  },
  reverse: {
    title: "Post a reversal?",
    intro: (amount: string) =>
      `A reversal of ${amount} is posted and refunded to the original month's envelope. There are no partial reversals; this cannot be undone.`,
    reason: "Reason (required)",
  },
};
