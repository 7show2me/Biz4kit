// Ready-message wording, copied word for word from the prototype (design/app/data/default.json
// templates, and the approver email in design/app/js/screens/notify.js). A workspace's own edited
// template (message_template row with the same number) wins over these.

export interface Template {
  number: number | null;
  name: string;
  subject: string | null;
  body: string;
}

export const T = {
  priceList: 1,
  replyShared: 4,
  paymentReceived: 15,
  proofRejected: 16,
} as const;

export const DEFAULT_TEMPLATES: Record<number, Template> = {
  1: {
    number: 1,
    name: "Price list",
    subject: "Our price list — {business}",
    body: "Hi {customer_first}, here is our current price list from {business}. Tap to browse and request a quote: {link} — {sender}, {business}",
  },
  4: {
    number: 4,
    name: "Reply (proforma) shared",
    subject: "Your price {doc_no} from {business}",
    body: "Hi {customer_first}, here is our price {doc_no} for your request: {link}. It is valid until {valid_until}; paying on the page confirms it. — {sender}",
  },
  15: {
    number: 15,
    name: "Payment received",
    subject: "Receipt for {invoice_no}",
    body: "Thank you {customer_first}! {business} has received {amount} for invoice {invoice_no}. Receipt: {link}",
  },
  16: {
    number: 16,
    name: "Proof rejected (internal)",
    subject: null,
    body: "Proof for {invoice_no} was not approved: {reject_note}. Please re-upload.",
  },
};

/** The approver's "proof waiting" email (prototype screens/notify.js emailPreview; marked draft wording there). */
export const PROOF_WAITING: Template = {
  number: null,
  name: "Payment proof waiting",
  subject: "Payment proof waiting: {doc_no} · {amount}",
  body: "Hi {approver_first},\n\n{by} recorded {amount} from {customer} on {doc_no}. Check the proof and approve or reject it.\n\nApprove or reject: {approve_link}\n\nThe link works once and lasts 48 hours.",
};
