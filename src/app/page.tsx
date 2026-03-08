"use client";

import { useEffect, useState, useRef } from "react";
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, getDocs, doc, updateDoc, arrayUnion, arrayRemove } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import PostCard from "@/components/PostCard";
import Link from "next/link";

interface CompanyInfo {
  id: string;
  company_name: string;
  industry: string;
  location: string;
  description: string;
  profile_image: string;
  followers: string[];
  verified?: boolean;
  rating: number;
}

export default function HomePage() {
  const { user, profile } = useAuth();
  const [posts, setPosts] = useState<any[]>([]);
  const [newPost, setNewPost] = useState("");
  const [posting, setPosting] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [images, setImages] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<string[]>([]);
  const [showMentions, setShowMentions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [allCompanies, setAllCompanies] = useState<CompanyInfo[]>([]);
  const [feedSort, setFeedSort] = useState<"recent" | "popular">("recent");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = query(collection(db, "posts"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setPosts(snap.docs.map((d) => ({ post_id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  // Fetch all companies for mentions + suggestions
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      setAllCompanies(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CompanyInfo)));
    });
    return () => unsub();
  }, []);

  const toggleFollow = async (companyId: string) => {
    if (!user) return;
    const r = doc(db, "users", companyId);
    const company = allCompanies.find((c) => c.id === companyId);
    const isFollowing = Array.isArray(company?.followers) && company.followers.includes(user.uid);
    await updateDoc(r, { followers: isFollowing ? arrayRemove(user.uid) : arrayUnion(user.uid) });
  };

  // Suggested companies: exclude self and already-followed
  const suggestions = allCompanies
    .filter((c) => c.id !== user?.uid && !(Array.isArray(c.followers) && c.followers.includes(user?.uid || "")))
    .slice(0, 5);

  // Companies you follow
  const following = allCompanies.filter(
    (c) => c.id !== user?.uid && Array.isArray(c.followers) && c.followers.includes(user?.uid || "")
  );

  const mentionResults = showMentions
    ? allCompanies
        .filter((c) => c.company_name?.toLowerCase().includes(mentionQuery.toLowerCase()))
        .slice(0, 5)
    : [];

  // Sort posts
  const sortedPosts = feedSort === "popular"
    ? [...posts].sort((a, b) => ((b.likes?.length || 0) + (b.reactions?.length || 0) + (b.comments?.length || 0)) - ((a.likes?.length || 0) + (a.reactions?.length || 0) + (a.comments?.length || 0)))
    : posts;

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value;
    setNewPost(text);
    const pos = e.target.selectionStart || 0;
    const textBefore = text.slice(0, pos);
    const mentionMatch = textBefore.match(/@(\w*)$/);
    if (mentionMatch) {
      setShowMentions(true);
      setMentionQuery(mentionMatch[1]);
    } else {
      setShowMentions(false);
    }
  };

  const handleMentionSelect = (companyName: string) => {
    const pos = textareaRef.current?.selectionStart || newPost.length;
    const textBefore = newPost.slice(0, pos);
    const textAfter = newPost.slice(pos);
    const mentionMatch = textBefore.match(/@(\w*)$/);
    if (mentionMatch) {
      const newText = textBefore.slice(0, mentionMatch.index) + `@${companyName} ` + textAfter;
      setNewPost(newText);
    }
    setShowMentions(false);
    textareaRef.current?.focus();
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const allowed = 4 - images.length;
    if (allowed <= 0) return;
    const newFiles = files.slice(0, allowed);
    const newPreviews = newFiles.map((f) => URL.createObjectURL(f));
    setImages((prev) => [...prev, ...newFiles]);
    setImagePreviews((prev) => [...prev, ...newPreviews]);
    setComposerFocused(true);
    if (e.target) e.target.value = "";
  };

  const removeImage = (index: number) => {
    URL.revokeObjectURL(imagePreviews[index]);
    setImages((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handlePost = async () => {
    if (!user || (!newPost.trim() && images.length === 0)) return;
    setPosting(true);
    try {
      const imageUrls: string[] = [];
      for (const file of images) {
        // Compress & convert to data URL to avoid Firebase Storage timeout
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const img = new window.Image();
            img.onload = () => {
              const canvas = document.createElement("canvas");
              const MAX = 1200;
              let w = img.width, h = img.height;
              if (w > MAX || h > MAX) {
                if (w > h) { h = Math.round(h * MAX / w); w = MAX; }
                else { w = Math.round(w * MAX / h); h = MAX; }
              }
              canvas.width = w;
              canvas.height = h;
              canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL("image/jpeg", 0.75));
            };
            img.onerror = () => reject(new Error("Failed to process image."));
            img.src = reader.result as string;
          };
          reader.onerror = () => reject(new Error("Failed to read image file."));
          reader.readAsDataURL(file);
        });
        imageUrls.push(dataUrl);
      }

      await addDoc(collection(db, "posts"), {
        company_id: user.uid,
        company_name: profile?.company_name || "Unknown",
        content: newPost.trim(),
        images: imageUrls,
        imageUrl: imageUrls[0] || null,
        created_at: serverTimestamp(),
        likes: [],
        reactions: [],
        comments: [],
      });

      imagePreviews.forEach((url) => URL.revokeObjectURL(url));
      setNewPost("");
      setImages([]);
      setImagePreviews([]);
      setComposerFocused(false);
    } catch (err: any) {
      console.error("Failed to create post:", err);
      alert(err?.message || "Failed to create post. Please try again.");
    } finally {
      setPosting(false);
    }
  };

  const profileInitial = profile?.company_name?.charAt(0)?.toUpperCase() || "?";

  return (
    <div className="max-w-[1128px] mx-auto px-4 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-[225px_1fr_300px] gap-6">

        {/* ═══ Left Sidebar ═══ */}
        <div className="hidden lg:block space-y-2">
          {/* Identity Card */}
          <div className="card overflow-hidden">
            <div className="h-14 bg-gradient-to-r from-[#EFECE3] to-[#E5E2D8]" />
            <div className="px-4 pb-4 -mt-6">
              <div className="w-[56px] h-[56px] rounded-full bg-[var(--primary)] border-2 border-[var(--card)] flex items-center justify-center text-[#EFECE3] text-xl font-bold mx-auto overflow-hidden">
                {profile?.profile_image ? (
                  <img src={profile.profile_image} alt="" className="w-full h-full object-cover" />
                ) : profileInitial}
              </div>
              <div className="text-center mt-2">
                <Link href="/profile" className="font-semibold text-[var(--foreground)] text-sm hover:underline">
                  {profile?.company_name || "Guest"}
                </Link>
                <p className="text-xs text-[var(--muted)] mt-0.5">{profile?.industry || "Welcome to ProcureLink"}</p>
              </div>
              <div className="border-t mt-3 pt-3 space-y-2 text-xs" style={{ borderColor: "var(--divider)" }}>
                <Link href="/profile" className="flex justify-between items-center hover:bg-[var(--surface)] -mx-4 px-4 py-1 transition-colors">
                  <span className="text-[var(--muted)]">Followers</span>
                  <span className="font-semibold text-[var(--primary)]">{profile?.followers?.length || 0}</span>
                </Link>
                <Link href="/profile" className="flex justify-between items-center hover:bg-[var(--surface)] -mx-4 px-4 py-1 transition-colors">
                  <span className="text-[var(--muted)]">Following</span>
                  <span className="font-semibold text-[var(--primary)]">{following.length}</span>
                </Link>
                <Link href="/contracts" className="flex justify-between items-center hover:bg-[var(--surface)] -mx-4 px-4 py-1 transition-colors">
                  <span className="text-[var(--muted)]">Open contracts</span>
                  <span className="font-semibold text-[var(--primary)]">Browse</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Discover Links */}
          <div className="card p-4">
            <p className="text-xs font-semibold text-[var(--foreground)] mb-2">Discover more</p>
            <div className="space-y-1">
              <Link href="/companies" className="block text-xs text-[var(--primary)] font-semibold hover:underline py-0.5">Companies</Link>
              <Link href="/contracts" className="block text-xs text-[var(--primary)] font-semibold hover:underline py-0.5">Open Contracts</Link>
              <Link href="/contracts/new" className="block text-xs text-[var(--primary)] font-semibold hover:underline py-0.5">Post an RFP</Link>
              <Link href="/messages" className="block text-xs text-[var(--primary)] font-semibold hover:underline py-0.5">Messages</Link>
            </div>
          </div>

          {/* My Network - Following */}
          {following.length > 0 && (
            <div className="card p-4">
              <p className="text-xs font-semibold text-[var(--foreground)] mb-3">Following</p>
              <div className="space-y-2.5">
                {following.slice(0, 4).map((c) => (
                  <Link key={c.id} href={`/companies/${c.id}`} className="flex items-center gap-2.5 group">
                    <div className="w-8 h-8 rounded-full bg-[var(--primary)] flex items-center justify-center text-[#EFECE3] text-xs font-bold shrink-0 overflow-hidden">
                      {c.profile_image ? (
                        <img src={c.profile_image} alt="" className="w-full h-full object-cover" />
                      ) : c.company_name?.charAt(0)?.toUpperCase() || "?"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)] truncate">{c.company_name}</p>
                      <p className="text-[10px] text-[var(--muted)] truncate">{c.industry}</p>
                    </div>
                  </Link>
                ))}
                {following.length > 4 && (
                  <Link href="/companies" className="text-xs text-[var(--primary)] font-semibold hover:underline">
                    View all ({following.length})
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ═══ Main Feed ═══ */}
        <div>
          {/* Composer */}
          {user && (
            <div className="card overflow-hidden mb-2">
              <div className="p-4 pb-3">
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-full bg-[var(--primary)] flex items-center justify-center text-[#EFECE3] text-lg font-bold shrink-0 overflow-hidden">
                    {profile?.profile_image ? (
                      <img src={profile.profile_image} alt="" className="w-full h-full object-cover" />
                    ) : profileInitial}
                  </div>
                  <div className="flex-1">
                    <div className="relative">
                      <textarea
                        ref={textareaRef}
                        value={newPost}
                        onChange={handleTextChange}
                        onFocus={() => setComposerFocused(true)}
                        placeholder="Start a post..."
                        className={`w-full border border-[var(--divider)] px-4 py-2.5 text-sm text-[var(--foreground)] placeholder-[var(--muted)] bg-[var(--surface)] outline-none hover:bg-[var(--surface-hover)] focus:bg-[var(--surface)] focus:border-[var(--primary)] focus:ring-1 focus:ring-[var(--primary)] resize-none transition-all ${
                          composerFocused ? "rounded-xl" : "rounded-full"
                        }`}
                        rows={composerFocused ? 4 : 1}
                      />

                      {/* Mention autocomplete */}
                      {showMentions && mentionResults.length > 0 && (
                        <div className="absolute left-0 right-0 mt-1 bg-[var(--card)] border border-[var(--divider)] rounded-lg overflow-hidden shadow-xl shadow-black/20 z-10 max-h-48 overflow-y-auto">
                          {mentionResults.map((company) => (
                            <button
                              key={company.id}
                              onClick={() => handleMentionSelect(company.company_name)}
                              className="w-full text-left px-3 py-2.5 flex items-center gap-2.5 hover:bg-[var(--surface)] transition-colors"
                            >
                              <div className="w-8 h-8 rounded-full bg-[var(--primary-light)] flex items-center justify-center text-[var(--primary)] text-xs font-bold overflow-hidden">
                                {company.profile_image ? (
                                  <img src={company.profile_image} alt="" className="w-full h-full object-cover" />
                                ) : company.company_name?.charAt(0)?.toUpperCase() || "?"}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-[var(--foreground)]">{company.company_name}</p>
                                <p className="text-xs text-[var(--muted)]">{company.industry || "Company"}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Image previews */}
                    {imagePreviews.length > 0 && (
                      <div className={`mt-3 grid ${imagePreviews.length === 1 ? "grid-cols-1" : "grid-cols-2"} gap-2`}>
                        {imagePreviews.map((url, i) => (
                          <div key={i} className="relative group rounded-lg overflow-hidden bg-[var(--surface)] aspect-video">
                            <img src={url} alt={`Preview ${i + 1}`} className="w-full h-full object-cover" />
                            <button
                              onClick={() => removeImage(i)}
                              className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-[#EFECE3] opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
                            >
                              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Toolbar */}
              <div className="border-t px-4 py-2 flex items-center justify-between" style={{ borderColor: "var(--divider)" }}>
                <div className="flex items-center gap-0.5">
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--muted)] hover:bg-[var(--surface)] transition-colors"
                    title="Add photo"
                  >
                    <svg className="w-5 h-5 text-[var(--primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                    </svg>
                    Photo
                  </button>
                  <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--muted)] hover:bg-[var(--surface)] transition-colors" title="Add video">
                    <svg className="w-5 h-5 text-[var(--success)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9A2.25 2.25 0 0 0 13.5 5.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
                    </svg>
                    Video
                  </button>
                  <button
                    onClick={() => {
                      setComposerFocused(true);
                      setTimeout(() => {
                        if (textareaRef.current) {
                          const pos = textareaRef.current.selectionStart || newPost.length;
                          const text = newPost.slice(0, pos) + "@" + newPost.slice(pos);
                          setNewPost(text);
                          setShowMentions(true);
                          setMentionQuery("");
                          textareaRef.current.focus();
                        }
                      }, 0);
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[var(--muted)] hover:bg-[var(--surface)] transition-colors"
                    title="Mention"
                  >
                    <svg className="w-5 h-5 text-[var(--accent)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0Zm0 0c0 1.657 1.007 3 2.25 3S21 13.657 21 12a9 9 0 1 0-2.636 6.364M16.5 12V8.25" />
                    </svg>
                    Mention
                  </button>
                </div>

                {(composerFocused || newPost.trim() || images.length > 0) && (
                  <div className="flex items-center gap-3">
                    {newPost.length > 0 && (
                      <span className={`text-xs ${newPost.length > 2800 ? "text-[var(--danger)]" : "text-[var(--muted)]"}`}>
                        {newPost.length}/3000
                      </span>
                    )}
                    <button
                      onClick={handlePost}
                      disabled={posting || (!newPost.trim() && images.length === 0)}
                      className="btn-primary text-sm"
                    >
                      {posting ? (
                        <span className="flex items-center gap-2">
                          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                          </svg>
                          Posting...
                        </span>
                      ) : (
                        "Post"
                      )}
                    </button>
                  </div>
                )}
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleImageSelect}
                accept="image/*"
                multiple
                className="hidden"
              />
            </div>
          )}

          {/* Feed separator with sort */}
          <div className="flex items-center gap-2 my-3 px-1">
            <div className="flex-1 h-px" style={{ background: "var(--divider)" }} />
            <span className="text-xs text-[var(--muted)] shrink-0 flex items-center gap-1">
              Sort by:
              <button onClick={() => setFeedSort("recent")} className={`font-semibold transition-colors ${feedSort === "recent" ? "text-[var(--foreground)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}>Recent</button>
              <span className="text-[var(--divider)]">|</span>
              <button onClick={() => setFeedSort("popular")} className={`font-semibold transition-colors ${feedSort === "popular" ? "text-[var(--foreground)]" : "text-[var(--muted)] hover:text-[var(--foreground)]"}`}>Top</button>
            </span>
          </div>

          {/* Posts */}
          {sortedPosts.length === 0 ? (
            <div className="space-y-4">
              <div className="card text-center py-12 px-6">
                <div className="w-16 h-16 bg-[var(--surface)] rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-[var(--primary)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 7.5h1.5m-1.5 3h1.5m-7.5 3h7.5m-7.5 3h7.5m3-9h3.375c.621 0 1.125.504 1.125 1.125V18a2.25 2.25 0 01-2.25 2.25M16.5 7.5V18a2.25 2.25 0 002.25 2.25M16.5 7.5V4.875c0-.621-.504-1.125-1.125-1.125H4.125C3.504 3.75 3 4.254 3 4.875V18a2.25 2.25 0 002.25 2.25h13.5M6 7.5h3v3H6v-3z"/>
                  </svg>
                </div>
                <p className="font-semibold text-[var(--foreground)]">No posts yet</p>
                <p className="text-sm text-[var(--muted)] mt-1">Be the first to share something with the network!</p>
              </div>

              {/* When no posts, show inline suggestions */}
              {suggestions.length > 0 && (
                <div className="card p-5">
                  <h3 className="font-semibold text-[var(--foreground)] text-sm mb-4">Companies you might want to follow</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {suggestions.slice(0, 4).map((c) => {
                      const isFollowing = Array.isArray(c.followers) && c.followers.includes(user?.uid || "");
                      return (
                        <div key={c.id} className="flex items-center gap-3 p-3 rounded-lg bg-[var(--surface)] border border-[var(--divider)] hover:border-[var(--primary)] transition-colors">
                          <Link href={`/companies/${c.id}`} className="shrink-0">
                            <div className="w-12 h-12 rounded-full bg-[var(--primary)] flex items-center justify-center text-[#EFECE3] text-sm font-bold overflow-hidden">
                              {c.profile_image ? <img src={c.profile_image} alt="" className="w-full h-full object-cover" /> : c.company_name?.charAt(0)?.toUpperCase() || "?"}
                            </div>
                          </Link>
                          <div className="flex-1 min-w-0">
                            <Link href={`/companies/${c.id}`} className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--primary)] truncate block">{c.company_name}</Link>
                            <p className="text-xs text-[var(--muted)] truncate">{c.industry}</p>
                          </div>
                          <button
                            onClick={() => toggleFollow(c.id)}
                            className={`text-xs font-semibold px-3 py-1.5 rounded-full transition-all shrink-0 ${
                              isFollowing
                                ? "text-[var(--muted)] border border-[var(--divider)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                                : "text-[var(--primary)] border border-[var(--primary)] hover:bg-[var(--primary)] hover:text-[#EFECE3]"
                            }`}
                          >
                            {isFollowing ? "Following" : "+ Follow"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {sortedPosts.map((post, idx) => (
                <div key={post.post_id}>
                  <PostCard post={post} allCompanies={allCompanies} onFollow={toggleFollow} />
                  {/* Insert inline suggestion card after every 5 posts */}
                  {idx === 4 && suggestions.length > 0 && (
                    <div className="card p-4 my-2">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-sm font-semibold text-[var(--foreground)]">Suggested for you</p>
                        <Link href="/companies" className="text-xs text-[var(--primary)] font-medium hover:underline">View all</Link>
                      </div>
                      <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none">
                        {suggestions.slice(0, 4).map((c) => {
                          const isF = Array.isArray(c.followers) && c.followers.includes(user?.uid || "");
                          return (
                            <div key={c.id} className="flex flex-col items-center gap-2 p-4 rounded-xl bg-[var(--surface)] border border-[var(--divider)] hover:border-[var(--primary)] transition-all min-w-[140px] shrink-0">
                              <Link href={`/companies/${c.id}`}>
                                <div className="w-14 h-14 rounded-full bg-[var(--primary)] flex items-center justify-center text-[#EFECE3] text-lg font-bold overflow-hidden">
                                  {c.profile_image ? <img src={c.profile_image} alt="" className="w-full h-full object-cover" /> : c.company_name?.charAt(0)?.toUpperCase() || "?"}
                                </div>
                              </Link>
                              <div className="text-center min-w-0 w-full">
                                <Link href={`/companies/${c.id}`} className="text-xs font-semibold text-[var(--foreground)] hover:text-[var(--primary)] truncate block">{c.company_name}</Link>
                                <p className="text-[10px] text-[var(--muted)] truncate">{c.industry}</p>
                              </div>
                              <button
                                onClick={() => toggleFollow(c.id)}
                                className={`text-[11px] font-semibold w-full py-1.5 rounded-full transition-all ${
                                  isF
                                    ? "text-[var(--muted)] border border-[var(--divider)] hover:border-[var(--danger)] hover:text-[var(--danger)]"
                                    : "text-[var(--primary)] border border-[var(--primary)] hover:bg-[var(--primary)] hover:text-[#EFECE3]"
                                }`}
                              >
                                {isF ? "Following" : "+ Follow"}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ═══ Right Sidebar ═══ */}
        <div className="hidden lg:block space-y-2">
          {/* Who to Follow */}
          {suggestions.length > 0 && (
            <div className="card p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-[var(--foreground)] text-sm">Who to follow</h3>
              </div>
              <div className="space-y-3">
                {suggestions.slice(0, 5).map((c) => {
                  const isF = Array.isArray(c.followers) && c.followers.includes(user?.uid || "");
                  return (
                    <div key={c.id} className="flex items-center gap-2.5">
                      <Link href={`/companies/${c.id}`} className="shrink-0">
                        <div className="w-10 h-10 rounded-full bg-[var(--primary)] flex items-center justify-center text-[#EFECE3] text-sm font-bold overflow-hidden">
                          {c.profile_image ? <img src={c.profile_image} alt="" className="w-full h-full object-cover" /> : c.company_name?.charAt(0)?.toUpperCase() || "?"}
                        </div>
                      </Link>
                      <div className="flex-1 min-w-0">
                        <Link href={`/companies/${c.id}`} className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--primary)] truncate block leading-tight">{c.company_name}</Link>
                        <p className="text-xs text-[var(--muted)] truncate leading-tight">{c.industry || "Company"}</p>
                        {(c.followers?.length || 0) > 0 && (
                          <p className="text-[10px] text-[var(--muted)]">{c.followers.length} follower{c.followers.length !== 1 ? "s" : ""}</p>
                        )}
                      </div>
                      <button
                        onClick={() => toggleFollow(c.id)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-full transition-all shrink-0 ${
                          isF
                            ? "text-[var(--muted)] border border-[var(--divider)]"
                            : "text-[var(--primary)] border border-[var(--primary)] hover:bg-[var(--primary)] hover:text-[#EFECE3]"
                        }`}
                      >
                        {isF ? "Following" : "+ Follow"}
                      </button>
                    </div>
                  );
                })}
              </div>
              <Link href="/companies" className="text-xs text-[var(--muted)] font-semibold hover:text-[var(--foreground)] mt-3 flex items-center gap-1 transition-colors">
                View all recommendations
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5"/></svg>
              </Link>
            </div>
          )}

          {/* Trending */}
          <div className="card p-4 sticky top-[68px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold text-[var(--foreground)] text-sm">Trending</h3>
              <svg className="w-4 h-4 text-[var(--muted)]" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd"/>
              </svg>
            </div>
            <div className="space-y-3">
              {[
                { tag: "Government Contracts", readers: "1,234 readers", hot: true },
                { tag: "Tech Procurement 2026", readers: "892 readers", hot: true },
                { tag: "Defense & Aerospace", readers: "567 readers", hot: false },
                { tag: "Supply Chain Innovation", readers: "445 readers", hot: false },
                { tag: "RFP Best Practices", readers: "328 readers", hot: false },
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-2.5 group cursor-pointer -mx-4 px-4 py-1.5 hover:bg-[var(--surface)] transition-colors">
                  <div className="mt-0.5">
                    {item.hot ? (
                      <svg className="w-4 h-4 text-[var(--warning)]" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M12.395 2.553a1 1 0 00-1.45-.385c-.345.23-.614.558-.822.88-.214.33-.403.713-.57 1.116-.334.804-.614 1.768-.84 2.734a31.365 31.365 0 00-.613 3.58 2.64 2.64 0 01-.945-1.067c-.328-.68-.398-1.534-.398-2.654A1 1 0 005.05 6.05 6.981 6.981 0 003 11a7 7 0 1011.95-4.95c-.592-.591-.98-.985-1.348-1.467-.363-.476-.724-1.063-1.207-2.03zM12.12 15.12A3 3 0 017 13s.879.5 2.5.5c0-1 .5-4 1.25-4.5.5 1 .786 1.293 1.371 1.879A2.99 2.99 0 0113 13a2.99 2.99 0 01-.879 2.121z" clipRule="evenodd"/></svg>
                    ) : (
                      <span className="text-[var(--muted)] text-xs font-bold">{i + 1}</span>
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)] leading-tight">{item.tag}</p>
                    <p className="text-xs text-[var(--muted)] mt-0.5">{item.readers}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Stats */}
          <div className="card p-4">
            <h3 className="font-semibold text-[var(--foreground)] text-sm mb-3">Network Stats</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="text-center p-3 rounded-lg bg-[var(--surface)]">
                <p className="text-xl font-bold text-[var(--primary)]">{allCompanies.length}</p>
                <p className="text-[10px] text-[var(--muted)] uppercase tracking-wide font-medium mt-0.5">Companies</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-[var(--surface)]">
                <p className="text-xl font-bold text-[var(--primary)]">{posts.length}</p>
                <p className="text-[10px] text-[var(--muted)] uppercase tracking-wide font-medium mt-0.5">Posts</p>
              </div>
            </div>
          </div>

          {/* Footer Links */}
          <div className="px-4 py-3 text-center">
            <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px] text-[var(--muted)]">
              <span>About</span>
              <span>Help Center</span>
              <span>Privacy</span>
              <span>Terms</span>
            </div>
            <p className="text-[10px] text-[var(--muted)] mt-2">ProcureLink Corporation 2026</p>
          </div>
        </div>
      </div>
    </div>
  );
}
