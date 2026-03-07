"use client";

import { useEffect, useState } from "react";
import { doc, getDoc, updateDoc, arrayUnion, arrayRemove, collection, query, where, onSnapshot, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import ProfileHeader from "@/components/ProfileHeader";
import PostCard from "@/components/PostCard";
import ContractCard from "@/components/ContractCard";
import { useParams } from "next/navigation";

export default function CompanyProfilePage() {
  const params = useParams();
  const companyId = params.id as string;
  const { user, profile } = useAuth();
  const [company, setCompany] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [contracts, setContracts] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [tab, setTab] = useState<"about" | "posts" | "contracts" | "reviews">("about");
  const [loading, setLoading] = useState(true);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: "" });
  const [submittingReview, setSubmittingReview] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);

  useEffect(() => {
    const fetchCompany = async () => {
      try {
        const snap = await getDoc(doc(db, "users", companyId));
        if (snap.exists()) setCompany({ id: snap.id, ...snap.data() });
      } catch (err) {
        console.error("Failed to fetch company:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchCompany();
  }, [companyId]);

  useEffect(() => {
    const qPosts = query(collection(db, "posts"), where("company_id", "==", companyId));
    const unsub1 = onSnapshot(qPosts, (snap) => {
      setPosts(snap.docs.map((d) => ({ post_id: d.id, ...d.data() })));
    });
    const qContracts = query(collection(db, "contracts"), where("posted_by", "==", companyId));
    const unsub2 = onSnapshot(qContracts, (snap) => {
      setContracts(snap.docs.map((d) => ({ contract_id: d.id, ...d.data() })));
    });
    const qReviews = query(collection(db, "reviews"), where("company_id", "==", companyId));
    const unsub3 = onSnapshot(qReviews, (snap) => {
      setReviews(snap.docs.map((d) => ({ review_id: d.id, ...d.data() })));
    });
    return () => { unsub1(); unsub2(); unsub3(); };
  }, [companyId]);

  const isFollowing = user && company?.followers?.includes(user.uid);

  const handleFollow = async () => {
    if (!user) return;
    try {
      const ref = doc(db, "users", companyId);
      await updateDoc(ref, {
        followers: isFollowing ? arrayRemove(user.uid) : arrayUnion(user.uid),
      });
      setCompany((prev: any) => ({
        ...prev,
        followers: isFollowing
          ? (prev.followers ?? []).filter((f: string) => f !== user.uid)
          : [...(prev.followers || []), user.uid],
      }));
    } catch (err) {
      console.error("Follow action failed:", err);
    }
  };

  const handleSubmitReview = async () => {
    if (!user || !profile) return;
    setSubmittingReview(true);
    try {
      await addDoc(collection(db, "reviews"), {
        company_id: companyId,
        reviewer_id: user.uid,
        reviewer_name: profile.company_name,
        rating: reviewForm.rating,
        comment: reviewForm.comment,
        created_at: serverTimestamp(),
      });
      const newRatings = [...reviews.map((r) => r.rating), reviewForm.rating];
      const avg = newRatings.reduce((a, b) => a + b, 0) / newRatings.length;
      await updateDoc(doc(db, "users", companyId), { rating: parseFloat(avg.toFixed(1)) });
      setReviewForm({ rating: 5, comment: "" });
      setShowReviewForm(false);
    } catch (err) {
      console.error("Failed to submit review:", err);
      alert("Failed to submit review. Please try again.");
    } finally {
      setSubmittingReview(false);
    }
  };

  const avgRating = reviews.length > 0 ? reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length : 0;
  const ratingBreakdown = [5, 4, 3, 2, 1].map(star => ({
    star,
    count: reviews.filter(r => r.rating === star).length,
    pct: reviews.length > 0 ? (reviews.filter(r => r.rating === star).length / reviews.length) * 100 : 0,
  }));

  if (loading) return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
    </div>
  );
  if (!company) return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="text-center">
        <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <span className="text-2xl">🏢</span>
        </div>
        <p className="text-slate-500 font-medium">Company not found</p>
      </div>
    </div>
  );

  const specialties = company.specialties ?? [];

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <ProfileHeader
        {...company}
        onFollow={handleFollow}
        isFollowing={!!isFollowing}
        isOwn={user?.uid === companyId}
        reviewCount={reviews.length}
      />

      {/* Navigation Tabs */}
      <div className="mt-6 bg-white rounded-xl border border-slate-200/60 shadow-sm overflow-hidden">
        <div className="flex overflow-x-auto scrollbar-none">
          {([
            { key: "about", label: "About", icon: "ℹ️" },
            { key: "posts", label: "Activity", icon: "📝" },
            { key: "contracts", label: "Contracts", icon: "📋" },
            { key: "reviews", label: `Reviews (${reviews.length})`, icon: "⭐" },
          ] as const).map(({ key, label, icon }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-all duration-200 ${
                tab === key
                  ? "border-blue-700 text-blue-700 bg-blue-50/50"
                  : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span className="text-base">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Content Area */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Content */}
        <div className="lg:col-span-2 space-y-6">

          {/* === ABOUT TAB === */}
          {tab === "about" && (
            <>
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  About
                </h2>
                <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-wrap">{company.description || "No description available."}</p>
              </div>

              {/* Company Details Grid */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Company Details
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    { label: "Industry", value: company.industry, icon: "🏢" },
                    { label: "Location", value: company.location, icon: "📍" },
                    { label: "Founded", value: company.founded_year, icon: "📅" },
                    { label: "Company Size", value: company.company_size ? `${company.company_size} employees` : "", icon: "👥" },
                    { label: "Website", value: company.website, icon: "🌐", isLink: true },
                    { label: "Phone", value: company.phone, icon: "📞" },
                  ].map((item, i) => (
                    item.value ? (
                      <div key={i} className="flex items-start gap-3 p-3 rounded-lg bg-slate-50/80 border border-slate-100">
                        <span className="text-lg mt-0.5">{item.icon}</span>
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">{item.label}</p>
                          {item.isLink ? (
                            <a href={item.value.startsWith("http") ? item.value : `https://${item.value}`} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-700 hover:underline font-medium truncate block">{item.value}</a>
                          ) : (
                            <p className="text-sm text-slate-900 font-medium truncate">{item.value}</p>
                          )}
                        </div>
                      </div>
                    ) : null
                  ))}
                </div>
              </div>

              {specialties.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                    <span className="w-1 h-5 bg-violet-600 rounded-full" />
                    Specialties
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {specialties.map((s: string, i: number) => (
                      <span key={i} className="inline-flex items-center text-sm font-medium text-violet-700 bg-violet-50 px-4 py-2 rounded-lg border border-violet-100">{s}</span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* === POSTS TAB === */}
          {tab === "posts" && (
            <div className="space-y-4">
              {posts.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200/60 p-10 shadow-sm text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3"><span className="text-2xl">📝</span></div>
                  <p className="text-slate-500 font-medium">No activity yet</p>
                </div>
              ) : posts.map((p) => <PostCard key={p.post_id} post={p} />)}
            </div>
          )}

          {/* === CONTRACTS TAB === */}
          {tab === "contracts" && (
            <div className="space-y-4">
              {contracts.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200/60 p-10 shadow-sm text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3"><span className="text-2xl">📋</span></div>
                  <p className="text-slate-500 font-medium">No contracts posted</p>
                </div>
              ) : (
                <div className="grid gap-4">{contracts.map((c) => <ContractCard key={c.contract_id} contract={c} />)}</div>
              )}
            </div>
          )}

          {/* === REVIEWS TAB === */}
          {tab === "reviews" && (
            <div className="space-y-4">
              {/* Rating Overview */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-5 flex items-center gap-2">
                  <span className="w-1 h-5 bg-yellow-500 rounded-full" />
                  Reviews & Ratings
                </h2>
                <div className="flex flex-col sm:flex-row gap-6">
                  <div className="text-center sm:text-left shrink-0">
                    <div className="text-5xl font-bold text-slate-900">{avgRating.toFixed(1)}</div>
                    <div className="flex justify-center sm:justify-start mt-1">
                      {[1, 2, 3, 4, 5].map(s => (
                        <span key={s} className={`text-xl ${s <= Math.round(avgRating) ? "text-yellow-400" : "text-slate-200"}`}>★</span>
                      ))}
                    </div>
                    <p className="text-sm text-slate-400 mt-1">{reviews.length} review{reviews.length !== 1 ? "s" : ""}</p>
                  </div>
                  <div className="flex-1 space-y-2">
                    {ratingBreakdown.map(({ star, count, pct }) => (
                      <div key={star} className="flex items-center gap-3">
                        <span className="text-sm font-medium text-slate-500 w-8 text-right">{star}★</span>
                        <div className="flex-1 h-2.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-yellow-400 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-sm text-slate-400 w-8">{count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Write Review */}
              {user && user.uid !== companyId && (
                <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
                  <button
                    onClick={() => setShowReviewForm(!showReviewForm)}
                    className={`flex items-center gap-2 text-sm font-semibold transition-colors duration-200 ${showReviewForm ? "text-slate-500" : "text-blue-700 hover:text-blue-800"}`}
                  >
                    {showReviewForm ? "✕ Cancel" : "✍️ Write a Review"}
                  </button>
                  {showReviewForm && (
                    <div className="mt-4 space-y-4 pt-4 border-t border-slate-100">
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-2">Your Rating</label>
                        <div className="flex gap-1.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              onClick={() => setReviewForm({ ...reviewForm, rating: star })}
                              className={`text-3xl transition-all hover:scale-110 ${star <= reviewForm.rating ? "text-yellow-400 drop-shadow-sm" : "text-slate-200"}`}
                            >
                              ★
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1.5">Your Review</label>
                        <textarea
                          value={reviewForm.comment}
                          onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                          rows={3}
                          placeholder="Share your experience working with this company..."
                          className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
                        />
                      </div>
                      <button
                        onClick={handleSubmitReview}
                        disabled={submittingReview || !reviewForm.comment.trim()}
                        className="bg-blue-700 text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 transition-all duration-200 hover:scale-[1.02] shadow-md shadow-blue-700/20"
                      >
                        {submittingReview ? "Submitting..." : "Submit Review"}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Individual Reviews */}
              {reviews.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200/60 p-10 shadow-sm text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3"><span className="text-2xl">⭐</span></div>
                  <p className="text-slate-500 font-medium">No reviews yet</p>
                  <p className="text-slate-400 text-sm mt-1">Be the first to leave a review</p>
                </div>
              ) : (
                reviews.map((r) => (
                  <div key={r.review_id} className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm hover:shadow-md transition-shadow duration-200">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-xl flex items-center justify-center text-white text-sm font-bold shrink-0">
                        {(r.reviewer_name || "A").charAt(0)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-slate-900 text-sm">{r.reviewer_name || "Anonymous Company"}</span>
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map(s => (
                              <span key={s} className={`text-sm ${s <= r.rating ? "text-yellow-400" : "text-slate-200"}`}>★</span>
                            ))}
                          </div>
                        </div>
                        <p className="text-sm text-slate-600 leading-relaxed">{r.comment}</p>
                        {r.created_at && (
                          <p className="text-xs text-slate-400 mt-2">
                            {r.created_at?.toDate ? r.created_at.toDate().toLocaleDateString() : new Date(r.created_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <div className="space-y-6">
          {/* Quick Stats */}
          <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Company Stats</h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Rating</span>
                <div className="flex items-center gap-1">
                  <span className="text-yellow-500">★</span>
                  <span className="text-sm font-bold text-slate-900">{avgRating.toFixed(1)}</span>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Reviews</span>
                <span className="text-sm font-bold text-slate-900">{reviews.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Followers</span>
                <span className="text-sm font-bold text-slate-900">{company.followers?.length || 0}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Posts</span>
                <span className="text-sm font-bold text-slate-900">{posts.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Contracts</span>
                <span className="text-sm font-bold text-slate-900">{contracts.length}</span>
              </div>
              <div className="h-px bg-slate-100 my-1" />
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-500">Status</span>
                <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${company.verified ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"}`}>
                  {company.verified ? "✓ Verified" : "Unverified"}
                </span>
              </div>
            </div>
          </div>

          {/* Recent Reviews in sidebar */}
          {reviews.length > 0 && tab !== "reviews" && (
            <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Recent Reviews</h3>
                <button onClick={() => setTab("reviews")} className="text-xs text-blue-600 hover:text-blue-700 font-medium">View all</button>
              </div>
              <div className="space-y-3">
                {reviews.slice(0, 3).map((r) => (
                  <div key={r.review_id} className="border-b border-slate-100 last:border-0 pb-3 last:pb-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-slate-700 truncate">{r.reviewer_name || "Anonymous"}</span>
                      <div className="flex gap-0.5">
                        {[1, 2, 3, 4, 5].map(s => (
                          <span key={s} className={`text-xs ${s <= r.rating ? "text-yellow-400" : "text-slate-200"}`}>★</span>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-2">{r.comment}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Member Since */}
          <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-3">Member Since</h3>
            <p className="text-sm text-slate-600">
              {company.created_at ? new Date(company.created_at).toLocaleDateString("en-US", { year: "numeric", month: "long" }) : "Unknown"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
