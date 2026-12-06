import { format } from "date-fns";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "../lib/api";
import type {
  Confession,
  ConfessionCategory,
  ConfessionComment,
  ReactionState,
  ReportReason,
} from "../types/confession";
import { useAuth } from "./AuthContexts";

// ---- what the server sends -------------------------------------------------
interface ServerConfession {
  id: string;
  number: number;
  createdAt: string;
  category: string;
  text: string;
  hearts: number;
  laughs: number;
  sads: number;
  commentCount: number;
  mine: boolean;
  myReactions: ReactionState;
}

interface ServerComment {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  mine: boolean;
  op: boolean;
}

interface ConfessionsContextValue {
  posts: Confession[];
  feed: Confession[];
  loading: boolean;
  nextNumber: number;
  currentId: string | null;
  setCurrentId: (id: string) => void;
  refresh: () => Promise<void>;
  getReaction: (id: string) => ReactionState;
  toggleReaction: (id: string, key: keyof ReactionState) => void;
  getComments: (post: Confession) => ConfessionComment[];
  getCommentCount: (post: Confession) => number;
  loadComments: (id: string) => Promise<void>;
  addComment: (id: string, text: string) => Promise<void>;
  addPost: (text: string, category: ConfessionCategory) => Promise<Confession>;
  deletePost: (id: string) => Promise<void>;
  reportPost: (id: string, reason: ReportReason, details: string) => Promise<void>;
  reportComment: (
    postId: string,
    commentId: string,
    reason: ReportReason,
    details: string,
  ) => Promise<void>;
  blockCommenter: (postId: string, commentId: string) => Promise<void>;
  deleteComment: (postId: string, commentId: string) => Promise<void>;
  /** Opens a post (e.g. from a notification), loading it if it isn't cached. */
  focusPost: (id: string) => Promise<void>;
}

const ConfessionsContext = createContext<ConfessionsContextValue | null>(null);
const emptyReaction: ReactionState = { heart: false, laugh: false, sad: false };

function timeAgo(iso: string): string {
  const secs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return "now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

// The server counts INCLUDE the viewer's own reactions. The screens add +1 for
// the viewer's reaction themselves, so we store the count WITHOUT it here.
function toPost(c: ServerConfession): Confession {
  return {
    id: c.id,
    number: c.number,
    date: format(new Date(c.createdAt), "MMM d, yyyy"),
    text: c.text,
    category: c.category as ConfessionCategory,
    hearts: c.hearts - (c.myReactions.heart ? 1 : 0),
    laughs: c.laughs - (c.myReactions.laugh ? 1 : 0),
    sads: c.sads - (c.myReactions.sad ? 1 : 0),
    comments: [],
    commentCount: c.commentCount,
    mine: c.mine,
  };
}

const toComment = (c: ServerComment): ConfessionComment => ({
  id: c.id,
  author: c.author,
  text: c.text,
  time: timeAgo(c.createdAt),
  mine: c.mine,
  op: c.op,
});

export function ConfessionsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { token } = useAuth();
  const [posts, setPosts] = useState<Confession[]>([]);
  const [reactions, setReactions] = useState<Record<string, ReactionState>>({});
  const [commentCache, setCommentCache] = useState<
    Record<string, ConfessionComment[]>
  >({});
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadSeq = useRef(0); // ignores answers from an older request

  const refresh = useCallback(async () => {
    if (!token) return;
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const { confessions } = await api<{ confessions: ServerConfession[] }>(
        "/confessions?sort=newest&limit=100",
        { token },
      );
      if (seq !== loadSeq.current) return;
      setPosts(confessions.map(toPost));
      setReactions(
        Object.fromEntries(confessions.map((c) => [c.id, c.myReactions])),
      );
      setCurrentId((prev) =>
        prev && confessions.some((c) => c.id === prev)
          ? prev
          : (confessions[0]?.id ?? null),
      );
    } catch {
      // keep what we have; the feed will retry next time the app opens
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, [token]);

  // New login / logout wipes everything tied to the previous person.
  useEffect(() => {
    loadSeq.current++;
    setPosts([]);
    setReactions({});
    setCommentCache({});
    setHiddenIds(new Set());
    setCurrentId(null);
    if (token) refresh();
  }, [token, refresh]);

  const feed = useMemo(
    () => posts.filter((p) => !hiddenIds.has(p.id)),
    [posts, hiddenIds],
  );

  const nextNumber = useMemo(
    () => posts.reduce((max, p) => Math.max(max, p.number), 0) + 1,
    [posts],
  );

  const getReaction = useCallback(
    (id: string) => reactions[id] ?? emptyReaction,
    [reactions],
  );

  const flip = (id: string, key: keyof ReactionState) =>
    setReactions((r) => {
      const current = r[id] ?? emptyReaction;
      return { ...r, [id]: { ...current, [key]: !current[key] } };
    });

  // Optimistic: flip right away, then let the server's answer win.
  const toggleReaction = useCallback(
    (id: string, key: keyof ReactionState) => {
      if (!token) return;
      flip(id, key);
      api<{ confession: ServerConfession }>(`/confessions/${id}/reactions`, {
        method: "POST",
        body: { type: key },
        token,
      })
        .then(({ confession }) => {
          setPosts((p) => p.map((x) => (x.id === id ? toPost(confession) : x)));
          setReactions((r) => ({ ...r, [id]: confession.myReactions }));
        })
        .catch(() => flip(id, key)); // couldn't save: undo
    },
    [token],
  );

  const getComments = useCallback(
    (post: Confession) => commentCache[post.id] ?? [],
    [commentCache],
  );

  const getCommentCount = useCallback(
    (post: Confession) =>
      commentCache[post.id]?.length ?? post.commentCount ?? post.comments.length,
    [commentCache],
  );

  const loadComments = useCallback(
    async (id: string) => {
      if (!token) return;
      try {
        const { comments } = await api<{ comments: ServerComment[] }>(
          `/confessions/${id}/comments`,
          { token },
        );
        setCommentCache((c) => ({ ...c, [id]: comments.map(toComment) }));
      } catch {
        // leave the old list in place
      }
    },
    [token],
  );

  const addComment = useCallback(
    async (id: string, text: string) => {
      if (!token) return;
      await api(`/confessions/${id}/comments`, {
        method: "POST",
        body: { text },
        token,
      });
      await loadComments(id);
    },
    [token, loadComments],
  );

  const addPost = useCallback(
    async (text: string, category: ConfessionCategory) => {
      if (!token) throw new Error("Please log in to continue.");
      const { confession } = await api<{ confession: ServerConfession }>(
        "/confessions",
        { method: "POST", body: { text, category }, token },
      );
      const post = toPost(confession);
      setPosts((p) => [post, ...p]);
      setReactions((r) => ({ ...r, [post.id]: confession.myReactions }));
      setCurrentId(post.id);
      return post;
    },
    [token],
  );

  const moveOffIfCurrent = useCallback(
    (id: string) => {
      if (currentId !== id || feed.length < 2) return;
      const idx = feed.findIndex((p) => p.id === id);
      setCurrentId(feed[(idx + 1) % feed.length].id);
    },
    [currentId, feed],
  );

  const deletePost = useCallback(
    async (id: string) => {
      if (!token) throw new Error("Please log in to continue.");
      await api(`/confessions/${id}`, { method: "DELETE", token });
      moveOffIfCurrent(id);
      setPosts((p) => p.filter((x) => x.id !== id));
    },
    [moveOffIfCurrent, token],
  );

  // Waits for the server, then hides the post for this person.
  const reportPost = useCallback(
    async (id: string, reason: ReportReason, details: string) => {
      if (!token) throw new Error("Please log in to continue.");
      await api(`/confessions/${id}/report`, {
        method: "POST",
        body: { reason, details },
        token,
      });
      moveOffIfCurrent(id);
      setHiddenIds((s) => new Set(s).add(id));
    },
    [moveOffIfCurrent, token],
  );

  // Reported comments disappear from this person's view right away.
  const reportComment = useCallback(
    async (
      postId: string,
      commentId: string,
      reason: ReportReason,
      details: string,
    ) => {
      if (!token) throw new Error("Please log in to continue.");
      await api(`/confessions/${postId}/comments/${commentId}/report`, {
        method: "POST",
        body: { reason, details },
        token,
      });
      setCommentCache((c) => ({
        ...c,
        [postId]: (c[postId] ?? []).filter((x) => x.id !== commentId),
      }));
    },
    [token],
  );

  // Blocks the commenter: their comments vanish here and their posts leave the feed.
  const blockCommenter = useCallback(
    async (postId: string, commentId: string) => {
      if (!token) throw new Error("Please log in to continue.");
      const { comments } = await api<{ comments: ServerComment[] }>(
        `/confessions/${postId}/comments/${commentId}/block`,
        { method: "POST", token },
      );
      setCommentCache((c) => ({ ...c, [postId]: comments.map(toComment) }));
      await refresh();
    },
    [refresh, token],
  );

  // Authors remove their own comment; the server soft-deletes it.
  const deleteComment = useCallback(
    async (postId: string, commentId: string) => {
      if (!token) throw new Error("Please log in to continue.");
      const { comments } = await api<{ comments: ServerComment[] }>(
        `/confessions/${postId}/comments/${commentId}`,
        { method: "DELETE", token },
      );
      setCommentCache((c) => ({ ...c, [postId]: comments.map(toComment) }));
      await refresh(); // the feed's comment counts changed too
    },
    [refresh, token],
  );

  const focusPost = useCallback(
    async (id: string) => {
      if (posts.some((p) => p.id === id)) {
        setCurrentId(id);
        return;
      }
      if (!token) return;
      try {
        const { confession } = await api<{ confession: ServerConfession }>(
          `/confessions/${id}`,
          { token },
        );
        const post = toPost(confession);
        setPosts((p) => (p.some((x) => x.id === id) ? p : [post, ...p]));
        setReactions((r) => ({ ...r, [id]: confession.myReactions }));
        setCurrentId(id);
      } catch {
        // It may have been deleted since the notification was sent.
      }
    },
    [posts, token],
  );

  const value = useMemo<ConfessionsContextValue>(
    () => ({
      posts,
      feed,
      loading,
      nextNumber,
      currentId,
      setCurrentId,
      refresh,
      getReaction,
      toggleReaction,
      getComments,
      getCommentCount,
      loadComments,
      addComment,
      addPost,
      deletePost,
      reportPost,
      reportComment,
      blockCommenter,
      deleteComment,
      focusPost,
    }),
    [
      posts,
      feed,
      loading,
      nextNumber,
      currentId,
      refresh,
      getReaction,
      toggleReaction,
      getComments,
      getCommentCount,
      loadComments,
      addComment,
      addPost,
      deletePost,
      reportPost,
      reportComment,
      blockCommenter,
      deleteComment,
      focusPost,
    ],
  );

  return (
    <ConfessionsContext.Provider value={value}>
      {children}
    </ConfessionsContext.Provider>
  );
}

export function useConfessions() {
  const ctx = useContext(ConfessionsContext);
  if (!ctx)
    throw new Error("useConfessions must be used within ConfessionsProvider");
  return ctx;
}
