import { format } from "date-fns";

const REASON_LABELS: Record<string, string> = {
  "names-person": "Names someone",
  harassment: "Harassment",
  spam: "Spam",
  inappropriate: "Inappropriate",
  "repeated-harassment": "Repeated harassment",
  "repeated-violations": "Repeated violations",
  hate: "Hate speech",
  explicit: "Explicit",
  other: "Other",
};

// Long names for the reasons list on the report screen.
const REPORT_REASON_LONG: Record<string, string> = {
  "names-person": "Names or targets someone",
  harassment: "Harassment",
  hate: "Hate speech",
  explicit: "Sexual or explicit content",
  spam: "Spam or selling",
  other: "Something else",
};

export const reasonLabel = (code?: string | null) =>
  code ? (REASON_LABELS[code] ?? code) : "";

export const reportReasonLong = (code: string) =>
  REPORT_REASON_LONG[code] ?? code;

export const DELETE_REASONS = [
  { key: "names-person", label: "Names someone" },
  { key: "harassment", label: "Harassment" },
  { key: "spam", label: "Spam" },
  { key: "inappropriate", label: "Inappropriate" },
] as const;

export const ACCOUNT_REASONS = [
  { key: "repeated-harassment", label: "Repeated harassment" },
  { key: "repeated-violations", label: "Repeated violations" },
  { key: "spam", label: "Spam" },
] as const;

// Pre-select the delete reason that matches what reporters said most.
export function suggestedDeleteReason(top?: string | null): string | null {
  if (top === "names-person" || top === "harassment" || top === "spam") return top;
  if (top === "hate" || top === "explicit") return "inappropriate";
  return null;
}

export function shortAgo(iso?: string | null): string {
  if (!iso) return "";
  const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return "now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export function timeAgo(iso?: string | null): string {
  const s = shortAgo(iso);
  return s === "now" || s === "" ? s : `${s} ago`;
}

export const fmtDate = (iso: string) => format(new Date(iso), "MMM d, yyyy");

export const plural = (n: number, word: string) =>
  `${n} ${word}${n === 1 ? "" : "s"}`;
