"use client";

import { useEffect, useState } from "react";
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import PostCard from "@/components/PostCard";
import Link from "next/link";

export default function HomePage() {
  const { user, profile } = useAuth();
  const [posts, setPosts] = useState<any[]>([]);
  const [newPost, setNewPost] = useState("");
  const [posting, setPosting] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);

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
      setComposerFocused(false);
    } catch (err) {
      console.error("Failed to create post:", err);
    } finally {
      setPosting(false);
    }
  };

  return (
    <div className="max-w-[1128px] mx-auto px-4 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-[225px_1fr_300px] gap-6">
        {/* Left Sidebar — Identity Card */}
        <div className="hidden lg:block">
          <div className="card overflow-hidden">
            {/* Mini banner */}
            <div className="h-14 bg-gradient-to-r from-[#0a66c2] to-[#004182]" />
            <div className="px-4 pb-4 -mt-6">
              <div className="w-[56px] h-[56px] rounded-full bg-[#0a66c2] border-2 border-white flex items-center justify-center text-white text-xl font-bold mx-auto">
                {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
              </div>
              <div className="text-center mt-2">
                <Link href="/profile" className="font-semibold text-[#191919] text-sm hover:underline">
                  {profile?.company_name || "Guest"}
                </Link>
                <p className="text-xs text-[#666] mt-0.5">{profile?.industry || "Welcome to ProcureNet"}</p>
              </div>
              <div className="border-t mt-3 pt-3 space-y-2 text-xs" style={{ borderColor: "var(--divider)" }}>
                <Link href="/profile" className="flex justify-between items-center hover:bg-[#f3f3f3] -mx-4 px-4 py-1 transition-colors">
                  <span className="text-[#666]">Profile viewers</span>
                  <span className="font-semibold text-[#0a66c2]">{profile?.followers?.length || 0}</span>
                </Link>
                <Link href="/contracts" className="flex justify-between items-center hover:bg-[#f3f3f3] -mx-4 px-4 py-1 transition-colors">
                  <span className="text-[#666]">Contracts available</span>
                  <span className="font-semibold text-[#0a66c2]">Browse</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Discover more */}
          <div className="card mt-2 p-4">
            <p className="text-xs font-semibold text-[#191919] mb-2">Discover more</p>
            <div className="space-y-1">
              <Link href="/companies" className="block text-xs text-[#0a66c2] font-semibold hover:underline py-0.5">Companies</Link>
              <Link href="/contracts" className="block text-xs text-[#0a66c2] font-semibold hover:underline py-0.5">Open Contracts</Link>
              <Link href="/insights" className="block text-xs text-[#0a66c2] font-semibold hover:underline py-0.5">Post an RFP</Link>
            </div>
          </div>
        </div>

        {/* Main Feed */}
        <div>
          {/* Composer */}
          {user && (
            <div className="card p-4 mb-2">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-full bg-[#0a66c2] flex items-center justify-center text-white text-lg font-bold shrink-0">
                  {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                </div>
                <div className="flex-1">
                  <textarea
                    value={newPost}
                    onChange={(e) => setNewPost(e.target.value)}
                    onFocus={() => setComposerFocused(true)}
                    placeholder="Start a post..."
                    className="w-full border border-[#b3b3b3] rounded-full px-4 py-2.5 text-sm text-[#191919] placeholder-[#666] outline-none hover:bg-[#f3f3f3] focus:bg-white focus:rounded-lg focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2] resize-none transition-all"
                    rows={composerFocused ? 3 : 1}
                  />
                  {composerFocused && (
                    <div className="flex items-center justify-between mt-3">
                      <div className="flex items-center gap-1">
                        <button className="btn-ghost p-2 rounded-full" title="Add media">
                          <svg className="w-5 h-5 text-[#378fe9]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z"/>
                          </svg>
                        </button>
                        <button className="btn-ghost p-2 rounded-full" title="Add document">
                          <svg className="w-5 h-5 text-[#378fe9]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z"/>
                          </svg>
                        </button>
                      </div>
                      <button
                        onClick={handlePost}
                        disabled={posting || !newPost.trim()}
                        className="btn-primary"
                      >
                        {posting ? "Posting..." : "Post"}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Feed separator */}
          <div className="flex items-center gap-2 my-3 px-1">
            <div className="flex-1 h-px bg-[#e0e0e0]" />
            <span className="text-xs text-[#666] shrink-0">Sort by: <button className="font-semibold text-[#191919] hover:text-[#0a66c2]">Recent</button></span>
          </div>

          {/* Posts */}
          {posts.length === 0 ? (
            <div className="card text-center py-12 px-6">
              <div className="w-16 h-16 bg-[#edf3f8] rounded-full flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-[#0a66c2]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 01-2.25 2.25M16.5 7.5V18a2.25 2.25 0 002.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 002.25 2.25h13.5M6 7.5h3v3H6v-3z"/>
                </svg>
              </div>
              <p className="font-semibold text-[#191919]">No posts yet</p>
              <p className="text-sm text-[#666] mt-1">Be the first to share something with the network!</p>
            </div>
          ) : (
            <div className="space-y-2">
              {posts.map((post) => <PostCard key={post.post_id} post={post} />)}
            </div>
          )}
        </div>

        {/* Right Panel — News & Trending */}
        <div className="hidden lg:block">
          <div className="card p-4 sticky top-[68px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-[#191919] text-sm">ProcureNet News</h3>
              <svg className="w-4 h-4 text-[#666]" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd"/>
              </svg>
            </div>
            <div className="space-y-3">
              {[
                { tag: "Government Contracts", readers: "1,234 readers" },
                { tag: "Tech Procurement 2026", readers: "892 readers" },
                { tag: "Defense & Aerospace", readers: "567 readers" },
                { tag: "Supply Chain Innovation", readers: "445 readers" },
                { tag: "RFP Best Practices", readers: "328 readers" },
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-2 group cursor-pointer -mx-4 px-4 py-1.5 hover:bg-[#f3f3f3] transition-colors">
                  <span className="text-[#666] mt-0.5 text-xs">•</span>
                  <div>
                    <p className="text-sm font-semibold text-[#191919] group-hover:text-[#0a66c2] leading-tight">{item.tag}</p>
                    <p className="text-xs text-[#666] mt-0.5">{item.readers}</p>
                  </div>
                </div>
              ))}
            </div>
            <button className="text-sm text-[#666] font-semibold hover:text-[#191919] mt-3 flex items-center gap-1 transition-colors">
              Show more
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
