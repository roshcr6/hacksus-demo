"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { doc, updateDoc, arrayUnion, arrayRemove, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";

function toDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value?.toDate) return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

interface Post {
  post_id: string;
  company_id: string;
  company_name: string;
  content: string;
  created_at: string;
  likes: string[];
  comments: { user_id: string; user_name: string; text: string; created_at: string }[];
}

export default function PostCard({ post }: { post: Post }) {
  const { user, profile } = useAuth();
  const [showComments, setShowComments] = useState(false);
  const [comment, setComment] = useState("");
  const [expanded, setExpanded] = useState(false);
  const likes: string[] = post.likes ?? [];
  const comments: any[] = post.comments ?? [];
  const liked = user ? likes.includes(user.uid) : false;
  const contentLong = post.content?.length > 300;

  const handleLike = async () => {
    if (!user) return;
    try {
      const ref = doc(db, "posts", post.post_id);
      await updateDoc(ref, {
        likes: liked ? arrayRemove(user.uid) : arrayUnion(user.uid),
      });
    } catch (err) {
      console.error("Failed to update like:", err);
    }
  };

  const handleComment = async () => {
    if (!user || !comment.trim()) return;
    try {
      const ref = doc(db, "posts", post.post_id);
      await updateDoc(ref, {
        comments: arrayUnion({
          user_id: user.uid,
          user_name: profile?.company_name || "Unknown",
          text: comment.trim(),
          created_at: Timestamp.now(),
        }),
      });
      setComment("");
    } catch (err) {
      console.error("Failed to post comment:", err);
    }
  };

  return (
    <div className="card overflow-hidden">
      {/* Post header */}
      <div className="px-4 pt-3 pb-0">
        <div className="flex items-start gap-2">
          <div className="w-12 h-12 rounded-full bg-[#0a66c2] flex items-center justify-center text-white text-lg font-bold shrink-0">
            {post.company_name?.charAt(0)?.toUpperCase() || "?"}
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-[#191919] text-sm leading-tight hover:text-[#0a66c2] hover:underline cursor-pointer">{post.company_name}</p>
            <p className="text-xs text-[#666] leading-tight mt-0.5">
              {toDate(post.created_at) ? formatDistanceToNow(toDate(post.created_at)!, { addSuffix: true }) : "Just now"}
              {" · "}
              <svg className="w-3 h-3 inline" fill="currentColor" viewBox="0 0 16 16"><path d="M8 0a8 8 0 100 16A8 8 0 008 0zM1.5 8a6.5 6.5 0 1113 0 6.5 6.5 0 01-13 0z"/></svg>
            </p>
          </div>
          <button className="p-1.5 rounded-full hover:bg-[#f3f3f3] text-[#666] shrink-0 transition-colors">
            <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="6" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="18" r="2"/></svg>
          </button>
        </div>
      </div>

      {/* Post content */}
      <div className="px-4 py-3">
        <p className="text-sm text-[#191919] whitespace-pre-wrap leading-[1.42857]">
          {contentLong && !expanded ? post.content.slice(0, 300) + "..." : post.content}
        </p>
        {contentLong && !expanded && (
          <button onClick={() => setExpanded(true)} className="text-sm text-[#666] hover:text-[#0a66c2] font-semibold mt-1">
            ...see more
          </button>
        )}
      </div>

      {/* Reactions count bar */}
      {(likes.length > 0 || comments.length > 0) && (
        <div className="px-4 py-1 flex items-center justify-between text-xs text-[#666]">
          <div className="flex items-center gap-1">
            {likes.length > 0 && (
              <>
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#378fe9] text-white text-[9px]">👍</span>
                <span>{likes.length}</span>
              </>
            )}
          </div>
          {comments.length > 0 && (
            <button onClick={() => setShowComments(!showComments)} className="hover:text-[#0a66c2] hover:underline">
              {comments.length} comment{comments.length !== 1 ? "s" : ""}
            </button>
          )}
        </div>
      )}

      {/* Action buttons */}
      <div className="border-t mx-4" style={{ borderColor: "var(--divider)" }} />
      <div className="flex items-center justify-around px-2 py-0.5">
        <button
          onClick={handleLike}
          className={`flex items-center gap-1.5 py-3 px-3 rounded text-sm font-semibold transition-colors hover:bg-[#f3f3f3] flex-1 justify-center ${
            liked ? "text-[#0a66c2]" : "text-[#666]"
          }`}
        >
          <svg className="w-5 h-5" fill={liked ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={liked ? 0 : 1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6.633 10.5c.806 0 1.533-.446 2.031-1.08a9.041 9.041 0 012.861-2.4c.723-.384 1.35-.956 1.653-1.715a4.498 4.498 0 00.322-1.672V3a.75.75 0 01.75-.75A2.25 2.25 0 0116.5 4.5c0 1.152-.26 2.243-.723 3.218-.266.558.107 1.282.725 1.282h3.126c1.026 0 1.945.694 2.054 1.715.045.422.068.85.068 1.285a11.95 11.95 0 01-2.649 7.521c-.388.482-.987.729-1.605.729H14.23c-.483 0-.964-.078-1.423-.23l-3.114-1.04a4.501 4.501 0 00-1.423-.23H5.904M14.25 9h2.25M5.904 18.75c.083.205.173.405.27.602.197.4-.078.898-.523.898h-.908c-.889 0-1.713-.518-1.972-1.368a12 12 0 01-.521-3.507c0-1.553.295-3.036.831-4.398C3.387 10.203 4.167 9.75 5 9.75h1.053c.472 0 .745.556.5.96a8.958 8.958 0 00-1.302 4.665c0 1.194.232 2.333.654 3.375z"/>
          </svg>
          Like
        </button>
        <button
          onClick={() => setShowComments(!showComments)}
          className="flex items-center gap-1.5 py-3 px-3 rounded text-sm font-semibold text-[#666] transition-colors hover:bg-[#f3f3f3] flex-1 justify-center"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 20.25c4.97 0 9-3.694 9-8.25s-4.03-8.25-9-8.25S3 7.444 3 12c0 2.104.859 4.023 2.273 5.48.432.447.74 1.04.586 1.641a4.483 4.483 0 01-.923 1.785A5.969 5.969 0 006 21c1.282 0 2.47-.402 3.445-1.087.81.22 1.668.337 2.555.337z"/>
          </svg>
          Comment
        </button>
        <button className="flex items-center gap-1.5 py-3 px-3 rounded text-sm font-semibold text-[#666] transition-colors hover:bg-[#f3f3f3] flex-1 justify-center">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z"/>
          </svg>
          Share
        </button>
      </div>

      {/* Comments section */}
      {showComments && (
        <div className="border-t animate-fadeIn" style={{ borderColor: "var(--divider)" }}>
          {/* Comment input */}
          {user && (
            <div className="px-4 py-3 flex gap-2">
              <div className="w-8 h-8 rounded-full bg-[#0a66c2] flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5">
                {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
              </div>
              <div className="flex-1 relative">
                <input
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Add a comment..."
                  className="w-full border border-[#b3b3b3] rounded-full px-4 py-2 pr-20 text-sm text-[#191919] placeholder-[#666] outline-none hover:bg-[#f3f3f3] focus:bg-white focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2] transition-all"
                  onKeyDown={(e) => e.key === "Enter" && handleComment()}
                />
                {comment.trim() && (
                  <button
                    onClick={handleComment}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#0a66c2] hover:text-[#004182] font-semibold text-sm px-2 py-1 rounded transition-colors"
                  >
                    Post
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Comments list */}
          {comments.length > 0 && (
            <div className="px-4 pb-3 space-y-3">
              {comments.map((c, i) => (
                <div key={i} className="flex gap-2">
                  <div className="w-8 h-8 rounded-full bg-[#56687a] flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5">
                    {(c.user_name || "?").charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="bg-[#f2f2f2] rounded-lg px-3 py-2">
                      <p className="text-sm font-semibold text-[#191919] leading-tight">{c.user_name}</p>
                      <p className="text-sm text-[#191919] mt-0.5 leading-[1.42857]">{c.text}</p>
                    </div>
                    <div className="flex items-center gap-3 mt-1 ml-1">
                      <span className="text-xs text-[#666]">
                        {toDate(c.created_at) ? formatDistanceToNow(toDate(c.created_at)!, { addSuffix: true }) : "Just now"}
                      </span>
                      <button className="text-xs font-semibold text-[#666] hover:text-[#191919]">Like</button>
                      <button className="text-xs font-semibold text-[#666] hover:text-[#191919]">Reply</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
