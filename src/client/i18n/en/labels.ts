import type { labels as tr } from "../tr/labels";

export const labels: typeof tr = {
  status: {
    UPLOADED: "AI is reading",
    EXTRACTED: "Passed the gate",
    QUARANTINED: "Quarantined",
    RESERVED: "Awaiting approval",
    POSTED: "Posted to ledger",
    REJECTED: "Rejected",
    EXPIRED: "Approval expired",
    REVERSED: "Reversed",
    DISCARDED: "Discarded",
  },
  reason: {
    PARSE_FAILED: {
      label: "Could not be read",
      note: "The AI read no fields from this document. It cannot be corrected; discard it and upload a legible copy.",
    },
    SIGNATURE_INVALID: {
      label: "Signature not verified",
      note: "The e-Fatura's seal signature is missing, broken or does not chain to a trusted root. It cannot be corrected; discard only. Revocation was not checked.",
    },
    UNSUPPORTED_CONTENT: {
      label: "Unsupported content",
      note: "The document's content does not meet the intake rules. It cannot be corrected; discard only.",
    },
    ARITHMETIC_MISMATCH: {
      label: "Arithmetic mismatch",
      note: "Correctable: compare the read amounts with the invoice and correct them.",
    },
    DUPLICATE_CONFLICT: {
      label: "Duplicate",
      note: "The same invoice is held by another live document: same tax ID and invoice no, or the same e-Fatura ETTN. Discard a true duplicate; correct a misreading.",
    },
  },
  checks: {
    lineNet: "net",
    lineVat: "VAT",
    discountCap: "Document discount ≤ line nets",
    netSum: "Line nets − document discount = header net",
    vatSum: "Sum of line VATs = header VAT",
    withheldSum: "Sum of line withholdings = header withholding",
    headerGross: "Net + VAT = gross",
    headerPayable: "Gross − withholding = payable",
  },
  formulas: {
    lineNet: "quantity × unit price − discount ≥ 0",
    lineVat: "line net × VAT rate = line VAT",
    discountCap: "document discount ≤ sum of line nets",
    netSum: "line nets − document discount = header net",
    vatSum: "line VATs after the discount share = header VAT",
    withheldSum: "sum of line VAT × withholding ratio = header withholding",
    headerGross: "net + VAT = gross",
    headerPayable: "gross − withholding = payable",
  },
  precheck: {
    OK: "Budget covers it",
    SHORT: "Blocked: budget too low",
    NO_ENVELOPE: "Blocked: no envelope",
    PERIOD_CLOSED: "Blocked: period closed",
  },
  errors: {
    INVALID_CREDENTIALS: {
      what: "Email or password did not match.",
      fix: "Check the details and try again.",
    },
    UNAUTHENTICATED: { what: "Your session ended.", fix: "Sign in again." },
    FORBIDDEN: { what: "Your role cannot do this.", fix: "Ask the role that can." },
    NOT_FOUND: { what: "Record not found.", fix: "Refresh the list and select again." },
    INVALID_TRANSITION: {
      what: "The document's status does not allow this.",
      fix: "Refresh the page and check the current status.",
    },
    UNKNOWN_DEPARTMENT: {
      what: "Department not found.",
      fix: "Pick a valid department from the list.",
    },
    ENVELOPE_NOT_FOUND: {
      what: "There is no envelope for the invoice month; the document stays on the desk.",
      fix: "Ask Finance to set this month's envelope limit.",
    },
    INSUFFICIENT_BUDGET: {
      what: "The envelope does not have enough budget; the document stays on the desk.",
      fix: "Ask Finance for a higher limit or wait for pending approvals to settle.",
    },
    OPEN_RESERVATIONS_EXIST: {
      what: "This period still has holds awaiting approval.",
      fix: "Wait until the pending documents are approved, rejected or expired.",
    },
    PERIOD_CLOSED: {
      what: "This period is closed; no submission or limit change.",
      fix: "Re-upload the invoice with the right period; only reversals stay open.",
    },
    RATE_LIMITED: {
      what: "Too many attempts in a short time.",
      fix: "Wait a few minutes, then try again.",
    },
    FORBIDDEN_ORIGIN: {
      what: "This request came from another site and was blocked.",
      fix: "Open Savak from its own address and try again.",
    },
    RESERVATION_EXPIRED: {
      what: "The approval period has run out; the document is now expired.",
      fix: "A resend never extends the deadline. Submit the document again.",
    },
    RECIPIENT_UNAVAILABLE: {
      what: "There is no link to renew for this approver.",
      fix: "Check the department's approver addresses in Admin; the other approver's link still works.",
    },
    RESEND_LIMIT_REACHED: {
      what: "A link can be resent to this approver at most 5 times.",
      fix: "Reach the approver and check the address; once the link expires, submit again.",
    },
    BACKUP_SAME_AS_PRIMARY: {
      what: "The backup approver cannot be the same address as the approver.",
      fix: "Enter another person's email for the backup, or leave the field empty.",
    },
    PERIOD_NOT_ENDED: {
      what: "This period has not ended yet; only a past month can be closed.",
      fix: "Try again once the month is over (Istanbul time).",
    },
    LIMIT_BELOW_COMMITTED: {
      what: "The limit cannot drop below the held and posted amount.",
      fix: "Enter a limit equal to or above what is already used.",
    },
    REASON_REQUIRED: { what: "A reversal needs a reason.", fix: "Fill in the reason." },
    TOKEN_GONE: {
      what: "This link is no longer valid: it was decided or it expired.",
      fix: "If approval is still needed, ask the operator to submit the document again.",
    },
    EMAIL_ALREADY_EXISTS: {
      what: "This email is already registered.",
      fix: "Enter another email.",
    },
    DEPARTMENT_ALREADY_EXISTS: {
      what: "A department with this name exists.",
      fix: "Enter another name.",
    },
    DEPARTMENT_ARCHIVED: {
      what: "The department is archived.",
      fix: "Pick an active department, or discard and re-upload frozen documents.",
    },
    DEPARTMENT_CHANGED: {
      what: "Not saved; the department was changed meanwhile.",
      fix: "Close the form and open it again.",
    },
    LAST_FINANCE_ADMIN: {
      what: "The last active Finance account cannot be disabled.",
      fix: "Create another Finance account first.",
    },
    USER_DISABLED: { what: "The account is disabled.", fix: "Refresh the list." },
    USER_ACTIVE: { what: "The account is already active.", fix: "Refresh the list." },
    DEPARTMENT_ACTIVE: { what: "The department is already active.", fix: "Refresh the list." },
    FILE_PURGED: {
      what: "The file was removed, or is about to be, because its retention period ended.",
      fix: "You can upload the same file again.",
    },
    FILE_TOO_LARGE: {
      what: "The file is too large.",
      fix: "A PDF may be up to 10 MB, a PNG/JPEG or an e-Invoice XML up to 5 MB.",
    },
    UNSUPPORTED_FILE_TYPE: {
      what: "The file is not a PDF, PNG, JPEG or a UBL-TR e-Fatura XML.",
      fix: "The content is checked, not the extension; choose the invoice's own file.",
    },
    FIELDS_LOCKED: {
      what: "The fields of an e-Fatura come from its XML and cannot be edited.",
      fix: "Only the department can change; otherwise discard the document.",
    },
    DUPLICATE_FILE: {
      what: "This file is already in the system, on a document in progress.",
      fix: "Do not upload the same invoice again; open the existing document.",
    },
    VALIDATION_FAILED: {
      what: "The values sent were not accepted.",
      fix: "Check the marked fields and send again.",
    },
    NETWORK: { what: "The server could not be reached.", fix: "Check the connection and retry." },
    UNEXPECTED: {
      what: "The server answered unexpectedly.",
      fix: "Refresh and try again; if it persists, tell your administrator.",
    },
  },
  events: {
    EXTRACTED: "Passed the gate",
    QUARANTINED: "Quarantined",
    FIELD_CORRECTED: "Field corrected",
    DISCARDED: "Discarded",
    SUBMITTED: "Submitted for approval",
    APPROVED: "Approved",
    REJECTED: "Rejected",
    EXPIRED: "Approval expired",
    REVERSED: "Reversed",
    APPROVAL_RESENT: "Approval link resent",
    FILE_PURGE_MARKED: "Retention period ended; file marked for removal",
  },
  actors: { SYSTEM: "System", OPERATOR: "Operator", FINANCE: "Finance", APPROVER: "Approver" },
  fields: {
    departmentId: "Department",
    supplierTaxId: "Tax id",
    invoiceNo: "Invoice no",
    invoiceDate: "Invoice date",
    netMinor: "Header net",
    vatMinor: "Header VAT",
    grossMinor: "Header gross",
    documentDiscountMinor: "Document discount",
    withheldVatMinor: "Withheld VAT",
    payableMinor: "Payable",
    line: (n: number, column: string) => `Line ${n}, ${column}`,
  },
  lineColumns: {
    description: "Description",
    quantityMilli: "Quantity",
    unitPriceMinor: "Unit price",
    discountMinor: "Discount",
    vatRate: "VAT rate",
    withholdingTenths: "Withholding",
    netMinor: "Net",
    vatMinor: "VAT",
  },
};
