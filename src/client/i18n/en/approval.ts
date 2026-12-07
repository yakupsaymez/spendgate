import type { approval as tr } from "../tr/approval";

export const approval: typeof tr = {
  title: "Invoice approval",
  awaiting: (department: string) => `Awaiting approval · ${department} department`,
  deadline: "Decide by",
  istanbul: "Istanbul",
  remaining: (hours: number, minutes: number) => `${hours} h ${minutes} min left`,
  deadlinePassed: "time is up",
  passed: "Passed the gate",
  correctedBadge: (count: number) => `Corrected by hand: ${count} field${count === 1 ? "" : "s"}`,
  correctedNoHistory: "Corrected by hand",
  blocked: (amount: string) => `Held in the budget: ${amount} (net of VAT)`,
  net: "net",
  decision: "Decision",
  history: "Correction history",
  historyColumns: { field: "Field", before: "Before", after: "After", actor: "Who", at: "When" },
  info: "Document",
  approveDialog: {
    title: "Approve this invoice?",
    note: (amount: string) =>
      `If you approve, ${amount} is posted to the ledger. The first decision is final.`,
  },
  rejectDialog: {
    title: "Reject this invoice?",
    note: "If you reject, the budget hold is released. The first decision is final.",
  },
  approved: (amount: string) => `Approved. ${amount} posted to the ledger.`,
  rejected: "Rejected. The budget hold was released.",
  receipt: {
    title: "Decision recorded",
    at: "Decided at",
    gone: "This link is no longer valid; you can close the page.",
  },
  gone: { title: "Link no longer valid" },
  notFound: {
    title: "Link not found",
    what: "The approval link was not found.",
    fix: "Open the link exactly as it arrived.",
  },
};
