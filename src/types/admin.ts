export type ReportTab = "pending" | "resolved" | "dismissed";
export type CommentTab = "open" | "removed" | "dismissed";
export type AccountTab = "flagged" | "deleted";
export type LogFilter = "all" | "deleted" | "dismissed" | "restored";

export interface AdminReportRow {
  id: string; // confession id
  number: number;
  totalReports: number;
  openReports: number;
  reportedAgain: boolean;
  lastReportedAt: string | null;
  topReason: string | null;
  text: string | null; // null for deleted confessions
  deletedAt: string | null;
  deletedReason: string | null;
  dismissedAt: string | null;
}

export interface AdminReportList {
  tab: ReportTab;
  counts: { pending: number; resolved: number; dismissed: number };
  reports: AdminReportRow[];
}

export interface AdminReportDetail {
  id: string;
  number: number;
  text: string;
  postedAt: string;
  tab: ReportTab;
  totalReports: number;
  openReports: number;
  reportedAgain: boolean;
  deletedAt: string | null;
  deletedReason: string | null;
  dismissedAt: string | null;
  reasons: { reason: string; count: number }[];
}

export interface AdminCommentRow {
  id: string; // comment id
  confessionId: string;
  confessionNumber: number;
  text: string;
  createdAt: string;
  deletedAt: string | null;
  deletedReason: string | null;
  authorActive: boolean;
  alias: string;
  totalReports: number;
  openReports: number;
  topReason: string | null;
  lastReportedAt: string;
  dismissedAt: string | null;
  status: CommentTab;
}

export interface AdminCommentList {
  tab: CommentTab;
  counts: { open: number; removed: number; dismissed: number };
  comments: AdminCommentRow[];
}

export interface AdminCommentDetail extends AdminCommentRow {
  confessionText: string;
  reasons: { reason: string; count: number }[];
}

export interface AdminAccountRow {
  id: string;
  alias: string;
  disabledAt: string | null;
  disabledReason: string | null;
  deletedConfessions: number;
  reportsReceived: number;
  openReports: number;
  badge: string;
}

export interface AdminAccountList {
  tab: AccountTab;
  counts: { flagged: number; deleted: number };
  accounts: AdminAccountRow[];
}

export interface AdminAccountDetail {
  id: string;
  alias: string;
  status: "ACTIVE" | "DELETED";
  disabledAt: string | null;
  disabledReason: string | null;
  deletedConfessions: number;
  reportsReceived: number;
  openReports: number;
  deletedList: { number: number; reason: string | null; deletedAt: string }[];
}

export interface AdminLogRow {
  id: string;
  action: string;
  reason: string | null;
  createdAt: string;
  number: number | null;
  alias: string | null;
}
