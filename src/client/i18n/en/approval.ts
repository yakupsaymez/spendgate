import type { approval as tr } from "../tr/approval";

export const approval: typeof tr = {
  title: "Invoice approval",
  awaiting: (department: string) => `Your approval is requested for ${department}.`,
  deadline: "Valid until",
  istanbul: "Istanbul time",
  remaining: (hours: number, minutes: number) => `${hours} h ${minutes} min left`,
  deadlinePassed: "deadline passed",
  correctedBadge: (count: number) => `Manually corrected: ${count} field${count === 1 ? "" : "s"}`,
  correctedNoHistory: "Manually corrected",
  history: "Correction history",
  historyColumns: { field: "Field", before: "Old", after: "New", actor: "By", at: "When" },
  slip: "Decision slip",
  singleUse: "This slip is single-use: the first decision is final.",
  approveConsequence: (amount: string) => `If you approve, ${amount} is posted to the ledger.`,
  rejectConsequence: "If you reject, the budget reservation is released.",
  approved: (amount: string) => `Approved. ${amount} posted to the ledger.`,
  rejected: "Rejected. The budget reservation was released.",
  notFound: {
    what: "Approval link not found.",
    fix: "Open the link exactly as it appears in the email.",
  },
};
