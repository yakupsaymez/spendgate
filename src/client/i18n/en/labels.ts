import type { labels as tr } from "../tr/labels";

export const labels: typeof tr = {
  status: {
    UPLOADED: "Uploaded",
    EXTRACTED: "Extracted",
    QUARANTINED: "Quarantined",
    RESERVED: "Awaiting approval",
    POSTED: "Posted",
    REJECTED: "Rejected",
    EXPIRED: "Expired",
    REVERSED: "Reversed",
    DISCARDED: "Discarded",
  },
  reason: {
    PARSE_FAILED: {
      label: "Unreadable",
      note: "Can only be discarded. Discard it and upload a legible copy.",
    },
    UNSUPPORTED_CONTENT: {
      label: "Unsupported content",
      note: "Non-TRY currency, VAT withholding, document-level discount or an unsupported VAT rate. Can only be discarded.",
    },
    ARITHMETIC_MISMATCH: {
      label: "Arithmetic mismatch",
      note: "Correctable: compare the extracted amounts with the invoice and fix them.",
    },
    DUPLICATE_CONFLICT: {
      label: "Duplicate",
      note: "Same tax ID and invoice number on a live document. Discard a true duplicate; correct it if the AI misread a field.",
    },
  },
  errors: {
    INVALID_CREDENTIALS: {
      what: "Email or password did not match.",
      fix: "Check your details and try again.",
    },
    UNAUTHENTICATED: { what: "Your session has ended.", fix: "Sign in again." },
    FORBIDDEN: {
      what: "Your role cannot perform this action.",
      fix: "Ask a user with the authorised role.",
    },
    NOT_FOUND: { what: "Record not found.", fix: "Refresh the list and select it again." },
    INVALID_TRANSITION: {
      what: "The document's status does not allow this action.",
      fix: "Refresh the page and check the current status.",
    },
    UNKNOWN_DEPARTMENT: {
      what: "Department not found.",
      fix: "Pick a valid department from the list.",
    },
    ENVELOPE_NOT_FOUND: {
      what: "No budget envelope for the invoice month; the document stays on the desk.",
      fix: "Ask Finance to set this month's envelope limit.",
    },
    INSUFFICIENT_BUDGET: {
      what: "Insufficient budget in the envelope; the document stays on the desk.",
      fix: "Ask Finance to raise the limit, or wait for pending approvals to settle.",
    },
    LIMIT_BELOW_COMMITTED: {
      what: "The limit cannot drop below the reserved and posted total.",
      fix: "Enter a limit equal to or above the committed total.",
    },
    REASON_REQUIRED: {
      what: "A reversal entry needs a reason.",
      fix: "Fill in the reason field.",
    },
    TOKEN_GONE: {
      what: "This slip is no longer valid: already decided or expired.",
      fix: "If approval is still needed, ask the operator to resubmit the document.",
    },
    VALIDATION_FAILED: {
      what: "The submitted values were not accepted.",
      fix: "Check the marked fields and submit again.",
    },
    NETWORK: {
      what: "The server could not be reached.",
      fix: "Check the connection and try again.",
    },
    UNEXPECTED: {
      what: "The server sent an unexpected response.",
      fix: "Refresh and try again; if it persists, tell your system administrator.",
    },
  },
  events: {
    EXTRACTED: "Extracted",
    QUARANTINED: "Quarantined",
    FIELD_CORRECTED: "Field corrected",
    DISCARDED: "Discarded",
    SUBMITTED: "Submitted for approval",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    EXPIRED: "Expired",
    REVERSED: "Reversed",
  },
  actors: { SYSTEM: "System", OPERATOR: "Operator", FINANCE: "Finance", APPROVER: "Approver" },
  fields: {
    departmentId: "Department",
    supplierTaxId: "Tax ID (VKN/TCKN)",
    invoiceNo: "Invoice no.",
    invoiceDate: "Invoice date",
    netMinor: "Header net",
    vatMinor: "Header VAT",
    grossMinor: "Header gross",
    line: (n: number, column: string) => `Line ${n}, ${column}`,
  },
  lineColumns: {
    description: "Description",
    quantityMilli: "Quantity",
    unitPriceMinor: "Unit price",
    discountMinor: "Discount",
    vatRate: "VAT rate",
    netMinor: "Net",
    vatMinor: "VAT",
  },
};
