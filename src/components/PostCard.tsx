"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { doc, updateDoc, arrayUnion, arrayRemove, Timestamp } from "firebase/firestore";

function toDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value?.toDate) return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";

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
  const likes: string[] = post.likes ?? [];
  const comments: any[] = post.comments ?? [];
  const liked = user ? likes.includes(user.uid) : false;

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
    <div className="bg-white rounded-xl border border-slate-200/60 p-6 mb-4 shadow-sm hover:shadow-md transition-all duration-200">
      <div className="flex items-center mb-3">
        <div className="w-10 h-10 bg-gradient-to-br from-blue-100 to-indigo-100 rounded-full flex items-center justify-center text-blue-700 font-semibold text-sm">
          {post.company_name?.charAt(0) || "?"}
        </div>
        <div className="ml-3">
          <p className="font-semibold text-slate-900 text-sm">{post.company_name}</p>
          <p className="text-xs text-slate-400">
            {toDate(post.created_at) ? formatDistanceToNow(toDate(post.created_at)!, { addSuffix: true }) : ""}
          </p>
        </div>
      </div>
      <p className="text-slate-700 mb-4 whitespace-pre-wrap leading-relaxed">{post.content}</p>
      <div className="flex items-center space-x-6 text-sm text-slate-400 border-t border-slate-100 pt-3">
        <button onClick={handleLike} className={`flex items-center space-x-1 transition-colors duration-200 hover:text-blue-600 ${liked ? "text-blue-600" : ""}`}>
          <span>{liked ? "♥" : "♡"}</span>
          <span>{likes.length} Likes</span>
        </button>
        <button onClick={() => setShowComments(!showComments)} className="hover:text-blue-600 transition-colors duration-200">
          💬 {comments.length} Comments
        </button>
      </div>
      {showComments && (
        <div className="mt-4 border-t border-slate-100 pt-4 space-y-3">
          {comments.map((c, i) => (
            <div key={i} className="text-sm">
              <span className="font-semibold text-slate-900">{c.user_name}</span>{" "}
              <span className="text-slate-600">{c.text}</span>
            </div>
          ))}
          {user && (
            <div className="flex space-x-2 mt-2">
              <input
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
                onKeyDown={(e) => e.key === "Enter" && handleComment()}
              />
              <button onClick={handleComment} className="bg-blue-700 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-800 transition-all duration-200 hover:scale-[1.02] shadow-sm">
                Post
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
