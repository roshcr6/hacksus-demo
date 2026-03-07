"use client";

import { useEffect, useState } from "react";
import { doc, updateDoc, collection, query, where, onSnapshot, arrayUnion } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import ProfileHeader from "@/components/ProfileHeader";
import PostCard from "@/components/PostCard";
import ContractCard from "@/components/ContractCard";


export default function ProfilePage() {
  const { user, profile } = useAuth();
  const [posts, setPosts] = useState<any[]>([]);
  const [contracts, setContracts] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [activeSection, setActiveSection] = useState<"about" | "activity" | "contracts" | "reviews" | "verification" | "settings">("about");
  const [editForm, setEditForm] = useState({
    company_name: "",
    industry: "",
    location: "",
    website: "",
    description: "",
    founded_year: "",
    company_size: "",
    phone: "",
    registration_number: "",
    specialties_text: "",
  });
  const [saving, setSaving] = useState(false);
  const [uploadingLicense, setUploadingLicense] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  useEffect(() => {
    if (profile) {
      setEditForm({
        company_name: profile.company_name || "",
        industry: profile.industry || "",
        location: profile.location || "",
        website: profile.website || "",
        description: profile.description || "",
        founded_year: profile.founded_year || "",
        company_size: profile.company_size || "",
        phone: profile.phone || "",
        registration_number: profile.registration_number || "",
        specialties_text: (profile.specialties ?? []).join(", "),
      });
    }
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    const q1 = query(collection(db, "posts"), where("company_id", "==", user.uid));
    const unsub1 = onSnapshot(q1, (snap) => setPosts(snap.docs.map((d) => ({ post_id: d.id, ...d.data() }))));
    const q2 = query(collection(db, "contracts"), where("posted_by", "==", user.uid));
    const unsub2 = onSnapshot(q2, (snap) => setContracts(snap.docs.map((d) => {
      const data = d.data();
      return { contract_id: d.id, ...data, deadline: data.deadline?.toDate ? data.deadline.toDate().toLocaleDateString() : data.deadline, created_at: data.created_at?.toDate ? data.created_at.toDate().toISOString() : data.created_at };
    })));
    const q3 = query(collection(db, "reviews"), where("company_id", "==", user.uid));
    const unsub3 = onSnapshot(q3, (snap) => setReviews(snap.docs.map((d) => ({ review_id: d.id, ...d.data() }))));
    return () => { unsub1(); unsub2(); unsub3(); };
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const specialties = editForm.specialties_text.split(",").map(s => s.trim()).filter(Boolean);
      await updateDoc(doc(db, "users", user.uid), {
        company_name: editForm.company_name,
        industry: editForm.industry,
        location: editForm.location,
        website: editForm.website,
        description: editForm.description,
        founded_year: editForm.founded_year,
        company_size: editForm.company_size,
        phone: editForm.phone,
        registration_number: editForm.registration_number,
        specialties,
      });
    } catch (err) {
      console.error("Failed to save profile:", err);
      alert("Failed to save changes. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const fileToDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 500_000) { alert("Image must be under 500 KB."); return; }
    setUploadingImage(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      await updateDoc(doc(db, "users", user.uid), { profile_image: dataUrl });
    } catch (err) {
      console.error("Image upload failed:", err);
      alert("Image upload failed. Please try a smaller file.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleLicenseUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 700_000) { alert("License file must be under 700 KB."); return; }
    setUploadingLicense(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      const licenseEntry = { name: file.name, url: dataUrl, uploaded_at: new Date().toISOString() };
      await updateDoc(doc(db, "users", user.uid), {
        licenses: arrayUnion(licenseEntry),
        verified: true,
      });
    } catch (err) {
      console.error("License upload failed:", err);
      alert("License upload failed. Please try a smaller file.");
    } finally {
      setUploadingLicense(false);
    }
  };

  // Review stats
  const avgRating = reviews.length > 0 ? reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length : 0;
  const ratingBreakdown = [5, 4, 3, 2, 1].map(star => ({
    star,
    count: reviews.filter(r => r.rating === star).length,
    pct: reviews.length > 0 ? (reviews.filter(r => r.rating === star).length / reviews.length) * 100 : 0,
  }));

  if (!user || !profile) return (
    <div className="min-h-[60vh] flex items-center justify-center">
      <div className="text-center">
        <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
        </div>
        <p className="text-slate-500 font-medium">Please sign in to view your profile</p>
      </div>
    </div>
  );

  const licenses = profile?.licenses ?? [];
  const specialties = profile?.specialties ?? [];

  const navItems = [
    { key: "about", label: "About", icon: "ℹ️" },
    { key: "activity", label: "Activity", icon: "📝" },
    { key: "contracts", label: "Contracts", icon: "📋" },
    { key: "reviews", label: `Reviews (${reviews.length})`, icon: "⭐" },
    { key: "verification", label: "Verification", icon: "🛡️" },
    { key: "settings", label: "Settings", icon: "⚙️" },
  ] as const;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Profile Header */}
      <ProfileHeader
        {...profile}
        isOwn={true}
        reviewCount={reviews.length}
      />

      {/* Navigation Tabs */}
      <div className="mt-6 bg-white rounded-xl border border-slate-200/60 shadow-sm overflow-hidden">
        <div className="flex overflow-x-auto scrollbar-none">
          {navItems.map(({ key, label, icon }) => (
            <button
              key={key}
              onClick={() => setActiveSection(key)}
              className={`flex items-center gap-2 px-5 py-3.5 text-sm font-medium whitespace-nowrap border-b-2 transition-all duration-200 ${
                activeSection === key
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

          {/* === ABOUT SECTION === */}
          {activeSection === "about" && (
            <>
              {/* Company Overview */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  About
                </h2>
                <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-wrap">{profile.description || "No description added yet."}</p>
              </div>

              {/* Company Details Grid */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Company Details
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {[
                    { label: "Industry", value: profile.industry, icon: "🏢" },
                    { label: "Location", value: profile.location, icon: "📍" },
                    { label: "Founded", value: profile.founded_year, icon: "📅" },
                    { label: "Company Size", value: profile.company_size ? `${profile.company_size} employees` : "", icon: "👥" },
                    { label: "Phone", value: profile.phone, icon: "📞" },
                    { label: "Registration No.", value: profile.registration_number, icon: "🔢" },
                    { label: "Website", value: profile.website, icon: "🌐", isLink: true },
                    { label: "Email", value: profile.email, icon: "✉️" },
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
                {!profile.industry && !profile.location && !profile.founded_year && (
                  <p className="text-slate-400 text-sm text-center py-4">No company details added yet. Go to Settings to add them.</p>
                )}
              </div>

              {/* Specialties */}
              {specialties.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                  <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                    <span className="w-1 h-5 bg-violet-600 rounded-full" />
                    Specialties
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {specialties.map((s, i) => (
                      <span key={i} className="inline-flex items-center text-sm font-medium text-violet-700 bg-violet-50 px-4 py-2 rounded-lg border border-violet-100">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {/* === ACTIVITY SECTION === */}
          {activeSection === "activity" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Activity
                  <span className="text-sm font-normal text-slate-400 ml-1">({posts.length} posts)</span>
                </h2>
              </div>
              {posts.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200/60 p-10 shadow-sm text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <span className="text-2xl">📝</span>
                  </div>
                  <p className="text-slate-500 font-medium">No activity yet</p>
                  <p className="text-slate-400 text-sm mt-1">Posts you create will appear here</p>
                </div>
              ) : (
                posts.map((p) => <PostCard key={p.post_id} post={p} />)
              )}
            </div>
          )}

          {/* === CONTRACTS SECTION === */}
          {activeSection === "contracts" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Contracts
                  <span className="text-sm font-normal text-slate-400 ml-1">({contracts.length})</span>
                </h2>
              </div>
              {contracts.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200/60 p-10 shadow-sm text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <span className="text-2xl">📋</span>
                  </div>
                  <p className="text-slate-500 font-medium">No contracts posted</p>
                  <p className="text-slate-400 text-sm mt-1">Your procurement contracts will appear here</p>
                </div>
              ) : (
                <div className="grid gap-4">{contracts.map((c) => <ContractCard key={c.contract_id} contract={c} />)}</div>
              )}
            </div>
          )}

          {/* === REVIEWS SECTION === */}
          {activeSection === "reviews" && (
            <div className="space-y-4">
              {/* Rating Overview Card */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-5 flex items-center gap-2">
                  <span className="w-1 h-5 bg-yellow-500 rounded-full" />
                  Reviews & Ratings
                </h2>
                <div className="flex flex-col sm:flex-row gap-6">
                  {/* Big Rating */}
                  <div className="text-center sm:text-left shrink-0">
                    <div className="text-5xl font-bold text-slate-900">{avgRating.toFixed(1)}</div>
                    <div className="flex justify-center sm:justify-start mt-1">
                      {[1, 2, 3, 4, 5].map(s => (
                        <span key={s} className={`text-xl ${s <= Math.round(avgRating) ? "text-yellow-400" : "text-slate-200"}`}>★</span>
                      ))}
                    </div>
                    <p className="text-sm text-slate-400 mt-1">{reviews.length} review{reviews.length !== 1 ? "s" : ""}</p>
                  </div>
                  {/* Breakdown Bars */}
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

              {/* Individual Reviews */}
              {reviews.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200/60 p-10 shadow-sm text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <span className="text-2xl">⭐</span>
                  </div>
                  <p className="text-slate-500 font-medium">No reviews yet</p>
                  <p className="text-slate-400 text-sm mt-1">Reviews from other companies will appear here</p>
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

          {/* === VERIFICATION SECTION === */}
          {activeSection === "verification" && (
            <div className="space-y-6">
              {/* Verification Status */}
              <div className={`rounded-xl border p-6 shadow-sm ${profile.verified ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200"}`}>
                <div className="flex items-start gap-4">
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 ${profile.verified ? "bg-emerald-100" : "bg-amber-100"}`}>
                    {profile.verified ? (
                      <svg className="w-7 h-7 text-emerald-600" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                    ) : (
                      <svg className="w-7 h-7 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z"/></svg>
                    )}
                  </div>
                  <div>
                    <h3 className={`text-lg font-bold ${profile.verified ? "text-emerald-900" : "text-amber-900"}`}>
                      {profile.verified ? "Verified Company ✓" : "Not Yet Verified"}
                    </h3>
                    <p className={`text-sm mt-1 ${profile.verified ? "text-emerald-700" : "text-amber-700"}`}>
                      {profile.verified
                        ? "Your company has been verified. Your profile displays a verification badge visible to all users."
                        : "Upload your company license and registration documents to get a verified badge on your profile."}
                    </p>
                  </div>
                </div>
              </div>

              {/* Requirements Checklist */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Verification Requirements
                </h2>
                <div className="space-y-3">
                  {[
                    { label: "Company license or registration document", done: licenses.length > 0 },
                    { label: "Company name", done: !!profile.company_name },
                    { label: "Industry specified", done: !!profile.industry },
                    { label: "Location added", done: !!profile.location },
                    { label: "Company description", done: !!profile.description },
                    { label: "Registration/License number", done: !!profile.registration_number },
                  ].map((req, i) => (
                    <div key={i} className={`flex items-center gap-3 p-3 rounded-lg ${req.done ? "bg-emerald-50/60" : "bg-slate-50"}`}>
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${req.done ? "bg-emerald-500" : "bg-slate-200"}`}>
                        {req.done ? (
                          <svg className="w-3.5 h-3.5 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
                        ) : (
                          <div className="w-2 h-2 bg-slate-400 rounded-full" />
                        )}
                      </div>
                      <span className={`text-sm font-medium ${req.done ? "text-emerald-800" : "text-slate-600"}`}>{req.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Upload License */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-2 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Upload Documents
                </h2>
                <p className="text-sm text-slate-500 mb-5">Upload your company trade license, registration certificate, or other official documents (PDF, DOC, PNG, JPG).</p>

                <label className={`group relative flex flex-col items-center justify-center w-full h-40 border-2 border-dashed rounded-xl transition-all duration-200 cursor-pointer ${uploadingLicense ? "border-blue-300 bg-blue-50/50" : "border-slate-300 hover:border-blue-400 hover:bg-blue-50/30"}`}>
                  <input type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" onChange={handleLicenseUpload} disabled={uploadingLicense} className="hidden" />
                  {uploadingLicense ? (
                    <div className="flex flex-col items-center">
                      <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-2" />
                      <p className="text-sm text-blue-600 font-medium">Uploading document...</p>
                    </div>
                  ) : (
                    <>
                      <svg className="w-10 h-10 text-slate-400 mb-2 group-hover:text-blue-500 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"/></svg>
                      <p className="text-sm font-medium text-slate-600">Click to upload or drag & drop</p>
                      <p className="text-xs text-slate-400 mt-1">PDF, DOC, PNG, JPG up to 10MB</p>
                    </>
                  )}
                </label>

                {/* Uploaded Documents List */}
                {licenses.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold text-slate-700 mb-3">Uploaded Documents ({licenses.length})</h3>
                    <div className="space-y-2">
                      {licenses.map((lic, i) => (
                        <div key={i} className="flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100 group hover:bg-slate-100 transition-colors">
                          <div className="w-10 h-10 bg-white rounded-lg border border-slate-200 flex items-center justify-center shrink-0">
                            <span className="text-lg">{lic.name.endsWith(".pdf") ? "📕" : lic.name.match(/\.(png|jpg|jpeg)$/i) ? "🖼️" : "📄"}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <a href={lic.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-slate-900 hover:text-blue-700 truncate block">{lic.name}</a>
                            <p className="text-xs text-slate-400">{new Date(lic.uploaded_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</p>
                          </div>
                          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* === SETTINGS SECTION === */}
          {activeSection === "settings" && (
            <div className="space-y-6">
              {/* Profile Image */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Profile Image
                </h2>
                <div className="flex items-center gap-5">
                  <div className="w-20 h-20 bg-gradient-to-br from-blue-600 to-indigo-600 rounded-2xl flex items-center justify-center text-white text-2xl font-bold shrink-0 shadow-md">
                    {profile.profile_image ? (
                      <img src={profile.profile_image} alt={profile.company_name} className="w-full h-full rounded-2xl object-cover" />
                    ) : (
                      profile.company_name?.charAt(0) || "?"
                    )}
                  </div>
                  <div>
                    <label className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-all duration-200 ${uploadingImage ? "bg-slate-100 text-slate-400" : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"}`}>
                      <input type="file" accept="image/*" onChange={handleImageUpload} disabled={uploadingImage} className="hidden" />
                      {uploadingImage ? "Uploading..." : "Change Photo"}
                    </label>
                    <p className="text-xs text-slate-400 mt-2">JPG, PNG. Max 5MB. Recommended 400x400px.</p>
                  </div>
                </div>
              </div>

              {/* Company Information */}
              <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-5 flex items-center gap-2">
                  <span className="w-1 h-5 bg-blue-700 rounded-full" />
                  Company Information
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Company Name *</label>
                    <input value={editForm.company_name} onChange={(e) => setEditForm({ ...editForm, company_name: e.target.value })} className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Industry *</label>
                    <input value={editForm.industry} onChange={(e) => setEditForm({ ...editForm, industry: e.target.value })} className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Location *</label>
                    <input value={editForm.location} onChange={(e) => setEditForm({ ...editForm, location: e.target.value })} className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Founded Year</label>
                    <input value={editForm.founded_year} onChange={(e) => setEditForm({ ...editForm, founded_year: e.target.value })} placeholder="e.g. 2015" className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Company Size</label>
                    <select value={editForm.company_size} onChange={(e) => setEditForm({ ...editForm, company_size: e.target.value })} className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200">
                      <option value="">Select size</option>
                      <option value="1-10">1-10</option>
                      <option value="11-50">11-50</option>
                      <option value="51-200">51-200</option>
                      <option value="201-500">201-500</option>
                      <option value="501-1000">501-1000</option>
                      <option value="1000+">1000+</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Phone</label>
                    <input value={editForm.phone} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} placeholder="+91 ..." className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Registration / License No.</label>
                    <input value={editForm.registration_number} onChange={(e) => setEditForm({ ...editForm, registration_number: e.target.value })} placeholder="e.g. CIN/GSTIN/Trade Lic." className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Website</label>
                    <input value={editForm.website} onChange={(e) => setEditForm({ ...editForm, website: e.target.value })} placeholder="https://..." className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">Specialties</label>
                    <input value={editForm.specialties_text} onChange={(e) => setEditForm({ ...editForm, specialties_text: e.target.value })} placeholder="e.g. IT Services, Cloud Computing, Cybersecurity (comma separated)" className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                    <p className="text-xs text-slate-400 mt-1">Separate multiple specialties with commas</p>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">About / Description</label>
                    <textarea value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} rows={4} placeholder="Tell others about your company, what you do, your mission..." className="w-full border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200" />
                  </div>
                </div>
                <div className="mt-6 flex items-center gap-3">
                  <button onClick={handleSave} disabled={saving} className="bg-blue-700 text-white px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 transition-all duration-200 hover:scale-[1.02] shadow-md shadow-blue-700/20">
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                  {saving && <span className="text-sm text-slate-400">Updating profile...</span>}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar */}
        <div className="space-y-6">
          {/* Quick Stats Card */}
          <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-4">Profile Stats</h3>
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
                <span className="text-sm font-bold text-slate-900">{profile.followers?.length || 0}</span>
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
                <span className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${profile.verified ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
                  {profile.verified ? "✓ Verified" : "○ Unverified"}
                </span>
              </div>
            </div>
          </div>

          {/* Verification Progress */}
          {!profile.verified && (
            <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl border border-blue-200/60 p-5">
              <h3 className="text-sm font-bold text-blue-900 mb-2">Get Verified</h3>
              <p className="text-xs text-blue-700 mb-3">Complete your profile and upload documents to earn the verification badge.</p>
              <div className="w-full h-2 bg-blue-200/50 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.round(([!!profile.company_name, !!profile.industry, !!profile.location, !!profile.description, !!profile.registration_number, licenses.length > 0].filter(Boolean).length / 6) * 100)}%`
                  }}
                />
              </div>
              <p className="text-xs text-blue-600 mt-2 font-medium">
                {[!!profile.company_name, !!profile.industry, !!profile.location, !!profile.description, !!profile.registration_number, licenses.length > 0].filter(Boolean).length} of 6 steps complete
              </p>
              <button onClick={() => setActiveSection("verification")} className="mt-3 w-full text-center text-xs font-semibold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg py-2 transition-colors">
                Complete Verification →
              </button>
            </div>
          )}

          {/* Recent Reviews Sidebar */}
          {reviews.length > 0 && activeSection !== "reviews" && (
            <div className="bg-white rounded-xl border border-slate-200/60 p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Recent Reviews</h3>
                <button onClick={() => setActiveSection("reviews")} className="text-xs text-blue-600 hover:text-blue-700 font-medium">View all</button>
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
              {profile.created_at ? new Date(profile.created_at).toLocaleDateString("en-US", { year: "numeric", month: "long" }) : "Unknown"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
