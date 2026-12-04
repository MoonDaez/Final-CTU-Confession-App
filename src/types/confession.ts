export type ConfessionCategory =
  | "School"
  | "Love"
  | "Rant"
  | "Funny"
  | "Crush"
  | "Life";

export interface ConfessionComment {
  id: string;
  author: string;
  text: string;
  time: string;
  /** Viewer-only: true when the signed-in user wrote this comment. */
  mine?: boolean;
  /** Viewer-only: true when the comment author owns the confession (OP). */
  op?: boolean;
}

export interface Confession {
  id: string;
  number: number;
  date: string;
  text: string;
  category: ConfessionCategory;
  hearts: number;
  laughs: number;
  sads: number;
  comments: ConfessionComment[];
  /** Comment total from the server (comments load when the sheet opens). */
  commentCount?: number;
  /**
   * Viewer-only flag: true when the signed-in user owns this post.
   * Derived client-side from the user's own authorized ownership list —
   * public post data never carries any author identity.
   */
  mine?: boolean;
}

export interface ReactionState {
  heart: boolean;
  laugh: boolean;
  sad: boolean;
}

export type ReportReason =
  | "names-person"
  | "harassment"
  | "hate"
  | "explicit"
  | "spam"
  | "other";

export interface PostReport {
  postId: string;
  reason: ReportReason;
  details: string;
  createdAt: string;
}
