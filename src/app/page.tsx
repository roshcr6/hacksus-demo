"use client";

import { useEffect, useState } from "react";
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import PostCard from "@/components/PostCard";

export default function HomePage() {
  const { user, profile } = useAuth();
  const [posts, setPosts] = useState<any[]>([]);
  const [newPost, setNewPost] = useState("");
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    const q = query(collection(db, "posts"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setPosts(snap.docs.map((d) => ({ post_id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  const handlePost = async () => {
    if (!user || !newPost.trim()) return;
    setPosting(true);
    try {
      await addDoc(collection(db, "posts"), {
        company_id: user.uid,
        company_name: profile?.company_name || "Unknown",
        content: newPost.trim(),
        created_at: serverTimestamp(),
        likes: [],
        comments: [],
      });
      setNewPost("");
    } catch (err) {
      console.error("Failed to create post:", err);
      alert("Failed to create post. Please try again.");
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Left Sidebar */}
        <div className="hidden lg:block">
          <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
            <div className="text-center">
              <div className="w-16 h-16 bg-gradient-to-br from-blue-100 to-indigo-100 rounded-2xl mx-auto flex items-center justify-center text-2xl font-bold text-blue-700 mb-3">
                {profile?.company_name?.charAt(0) || "?"}
              </div>
              <h3 className="font-semibold text-slate-900">{profile?.company_name || "Guest"}</h3>
              <p className="text-sm text-slate-400">{profile?.industry}</p>
              <p className="text-sm text-slate-400">{profile?.location}</p>
            </div>
            <div className="mt-4 pt-4 border-t border-slate-100 text-sm text-slate-400 space-y-2">
              <div className="flex justify-between">
                <span>Followers</span>
                <span className="font-medium text-slate-900">{profile?.followers?.length || 0}</span>
              </div>
              <div className="flex justify-between">
                <span>Rating</span>
                <span className="font-medium text-slate-900">⭐ {profile?.rating?.toFixed(1) || "N/A"}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Main Feed */}
        <div className="lg:col-span-2">
          {user && (
            <div className="bg-white rounded-xl border border-slate-200/60 p-6 mb-4 shadow-sm">
              <textarea
                value={newPost}
                onChange={(e) => setNewPost(e.target.value)}
                placeholder="Share an update, contract announcement, or company news..."
                className="w-full border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 resize-none transition-all duration-200"
                rows={3}
              />
              <div className="flex justify-end mt-3">
                <button
                  onClick={handlePost}
                  disabled={posting || !newPost.trim()}
                  className="bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-blue-800 disabled:opacity-50 transition-all duration-200 hover:scale-[1.02] shadow-sm"
                >
                  {posting ? "Posting..." : "Post"}
                </button>
              </div>
            </div>
          )}
          {posts.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <p className="text-lg font-medium text-slate-500">No posts yet</p>
              <p className="text-sm mt-1">Be the first to share something!</p>
            </div>
          ) : (
            posts.map((post) => <PostCard key={post.post_id} post={post} />)
          )}
        </div>

        {/* Right Panel */}
        <div className="hidden lg:block space-y-4">
          <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
            <h3 className="font-semibold text-slate-900 mb-4">Trending</h3>
            <div className="space-y-3 text-sm text-slate-500">
              <p className="hover:text-blue-700 cursor-pointer transition-colors duration-200"># Government Contracts</p>
              <p className="hover:text-blue-700 cursor-pointer transition-colors duration-200"># Tech Procurement</p>
              <p className="hover:text-blue-700 cursor-pointer transition-colors duration-200"># Defense Industry</p>
              <p className="hover:text-blue-700 cursor-pointer transition-colors duration-200"># Supply Chain</p>
              <p className="hover:text-blue-700 cursor-pointer transition-colors duration-200"># RFP Best Practices</p>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
            <h3 className="font-semibold text-slate-900 mb-4">Quick Links</h3>
            <div className="space-y-2.5 text-sm">
              <a href="/contracts" className="block text-blue-600 hover:text-blue-700 transition-colors duration-200">Browse Contracts</a>
              <a href="/companies" className="block text-blue-600 hover:text-blue-700 transition-colors duration-200">Find Companies</a>
              <a href="/insights" className="block text-blue-600 hover:text-blue-700 transition-colors duration-200">AI Insights</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
