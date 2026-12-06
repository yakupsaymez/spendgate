import type { documents as tr } from "../tr/documents";

export const documents: typeof tr = {
  stubLabel: "Document stub",
  sheetLabel: "Document detail",
  upload: {
    title: "Upload invoice",
    department: "Department",
    file: "Invoice file",
    hint: "Up to 10 MB. The AI reads, it never decides: every result passes the gate.",
    pickFile: { what: "No file selected.", fix: "Choose the invoice to upload." },
  },
  filters: {
    label: "Show",
    desk: "On the desk",
    transit: "In transit",
    ledger: "In the ledger",
    closed: "Closed",
    all: "All",
  },
  list: {
    caption: "Documents",
    file: "File",
    status: "Status",
    net: "Net",
    emptyAll: "No documents yet. Upload an invoice.",
    emptyLedger: "Nothing in the ledger yet. Set the envelope limits.",
    emptyGroup: "No documents in this group.",
  },
  noSelection: "Open a document from the stub; its sheet appears here.",
  sheet: {
    status: "Status",
    department: "Department",
    supplierTaxId: "Tax ID (VKN/TCKN)",
    invoiceNo: "Invoice no.",
    invoiceDate: "Invoice date",
    manuallyCorrected: "Manually corrected",
    header: "Header amounts",
    net: "Net",
    vat: "VAT",
    gross: "Gross",
    lines: "Line items",
    basis: "Budget basis (net)",
    noFields: "The AI could not read any fields from this document.",
    frozen: "Fields are frozen. If a change is needed, discard the document and upload it again.",
  },
  correction: {
    title: "Quarantine correction",
    intro:
      "Compare the extracted values with the invoice and fix them. Every change is written to the audit trail.",
    line: (n: number, description: string) => `Line ${n}: ${description}`,
    moneyHint: "Example: 1,234.56",
    quantityHint: "Example: 1.5",
    taxIdHint: "10-digit VKN or 11-digit TCKN.",
    invalid: {
      what: "Some fields could not be read.",
      fix: "Fix the marked fields and submit again.",
    },
    stillQuarantined: (reason: string) => `Corrected; revalidation failed: ${reason}.`,
  },
  discard: {
    confirm:
      "The document will be discarded and its duplicate key released. This cannot be undone.",
  },
  submit: {
    title: "Approval slip",
    intro: (amount: string, period: string) =>
      `${amount} will be reserved from the ${period} envelope.`,
    expiredIntro:
      "The previous approval expired and the reservation was released. Resubmitting issues a new link.",
    linkLabel: "Approval link",
    warning:
      "This link is shown only now. Copy it and send it to the approver; it cannot be displayed again once you leave.",
    torn: "Approval slip torn off; the link will not be shown again.",
    copyFailed: {
      what: "The link could not be copied.",
      fix: "Select the link and copy it by hand.",
    },
  },
  audit: {
    title: "Audit trail",
    event: "Event",
    detail: "Detail",
    actor: "By",
    at: "When",
    change: (field: string, before: string, after: string) =>
      `${field}: ${before} replaced by ${after}`,
    reserved: (amount: string, period: string) => `${amount} reserved in the ${period} envelope`,
    reversed: (amount: string, reason: string) => `${amount}. Reason: ${reason}`,
    approver: (email: string) => `Approver: ${email}`,
  },
};
