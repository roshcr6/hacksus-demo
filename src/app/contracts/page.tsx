"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, where, updateDoc, deleteDoc, doc, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";

function normalizeDoc(data: any): any {
  const result: any = {};
  for (const key of Object.keys(data)) {
    const val = data[key];
    if (val instanceof Timestamp) {
      result[key] = val.toDate().toLocaleDateString();
    } else {
      result[key] = val;
    }
  }
  return result;
}

/** Truncate long budget/deadline text to a short display value */
function shortValue(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const s = raw.trim();
  if (s.length <= 60) return s;
  // Take first sentence or first 60 chars
  const dot = s.indexOf(".");
  if (dot > 0 && dot <= 80) return s.slice(0, dot + 1);
  return s.slice(0, 57) + "...";
}

function downloadPdfFromBase64(base64: string, filename: string) {
  const byteChars = atob(base64);
  const bytes = new Uint8Array(byteChars.length);
  for (let i = 0; i < byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export default function ContractsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"marketplace" | "my">("marketplace");
  const [contracts, setContracts] = useState<any[]>([]);
  const [myContracts, setMyContracts] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Marketplace contracts
  useEffect(() => {
    const q = query(collection(db, "contracts"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setContracts(snap.docs.map((d) => ({ contract_id: d.id, ...normalizeDoc(d.data()) })));
    });
    return () => unsub();
  }, []);

  // My contracts (user-specific)
  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, "contracts"), where("posted_by", "==", user.uid));
    const unsub = onSnapshot(q, (snap) => {
      setMyContracts(snap.docs.map((d) => ({ contract_id: d.id, ...normalizeDoc(d.data()) })));
    });
    return () => unsub();
  }, [user]);

  const filtered = contracts.filter((c) => {
    if (c.status === "draft") return false;
    const matchSearch =
      c.title?.toLowerCase().includes(search.toLowerCase()) ||
      c.description?.toLowerCase().includes(search.toLowerCase()) ||
      c.industry?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filter === "all" || c.status === filter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--foreground)]">Contracts</h1>
          <p className="text-sm text-[var(--muted)] mt-1">Browse the marketplace or manage your own contracts</p>
        </div>
        {user && (
          <Link href="/insights" className="btn-primary">
            + Post Contract
          </Link>
        )}
      </div>

      {/* Sub-tabs */}
      <div className="flex border-b border-[var(--divider)] mb-6">
        <button onClick={() => setTab("marketplace")} className={`tab-btn ${tab === "marketplace" ? "active" : ""}`}>
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 100 4 2 2 0 000-4z"/></svg>
            Marketplace
          </span>
        </button>
        {user && (
          <button onClick={() => setTab("my")} className={`tab-btn ${tab === "my" ? "active" : ""}`}>
            <span className="flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>
              My Contracts
              {myContracts.length > 0 && (
                <span className="text-xs bg-[var(--primary)] text-white px-1.5 py-0.5 rounded-full leading-none">{myContracts.length}</span>
              )}
            </span>
          </button>
        )}
      </div>

      {/* ═══ Marketplace Tab ═══ */}
      {tab === "marketplace" && (
        <>
          <div className="flex flex-col sm:flex-row gap-3 mb-6">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, description, or industry..."
              className="input-field flex-1"
            />
            <div className="flex gap-2">
              {(["all", "open", "closed"] as const).map((f) => (
                <button key={f} onClick={() => setFilter(f)} className={`tab-btn ${filter === f ? "active" : ""}`}>
                  {f.charAt(0).toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <p className="text-xs text-[var(--muted)] mb-4">{filtered.length} contract{filtered.length !== 1 ? "s" : ""} found</p>

          <div className="flex flex-col gap-4">
            {filtered.map((c) => (
              <div key={c.contract_id} className="card hover:shadow-md transition-shadow">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-0 gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-[var(--foreground)] text-base truncate">{c.title}</h3>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
                        c.status === "open" ? "badge-open" :
                        c.status === "closed" ? "badge-closed" :
                        "badge-pending"
                      }`}>
                        {c.status}
                      </span>
                    </div>
                    <p className="text-[var(--muted)] text-sm line-clamp-1 mb-2">{c.description}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                      <span className="font-semibold text-[var(--accent)]">Budget: {shortValue(c.budget, "TBD")}</span>
                      <span>Deadline: {shortValue(c.deadline, "TBD")}</span>
                      {c.industry && <span className="bg-[var(--surface)] text-[var(--primary)] px-2 py-0.5 rounded-full font-medium">{c.industry}</span>}
                      {c.posted_by_name && (
                        <span className="flex items-center gap-1">
                          by {c.posted_by_name}
                          {c.poster_verified && (
                            <svg className="w-3.5 h-3.5 text-[var(--accent)]" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {c.rfp_pdf_base64 && (
                      <button
                        onClick={() => downloadPdfFromBase64(c.rfp_pdf_base64, `${c.title || "RFP"}.pdf`)}
                        className="inline-flex items-center gap-1.5 text-sm font-medium px-3 py-2 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
                        title="Download RFP PDF"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                        PDF
                      </button>
                    )}
                    <Link href={`/contracts/${c.contract_id}`} className="btn-primary shrink-0">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                      View
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filtered.length === 0 && (
            <div className="text-center py-16">
              <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              </div>
              <p className="text-slate-500 font-medium">No contracts found</p>
              <p className="text-sm text-slate-400 mt-1">Try adjusting your search or filters</p>
            </div>
          )}
        </>
      )}

      {/* ═══ My Contracts Tab ═══ */}
      {tab === "my" && user && (
        <div className="card !p-0 overflow-hidden">
          <div className="p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-[var(--foreground)] mb-4">My Contracts</h2>
            {myContracts.length === 0 ? (
              <div className="text-center py-12">
                <div className="w-14 h-14 bg-[var(--surface)] rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg className="w-7 h-7 text-[var(--muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                </div>
                <p className="text-sm text-[var(--muted)] mb-1">You haven&apos;t posted any contracts yet.</p>
                <p className="text-xs text-[var(--muted)]">Go to <Link href="/insights" className="text-[var(--primary)] hover:underline">Post a Contract</Link> to create your first RFP.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {myContracts.map((c) => (
                  <div key={c.contract_id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border border-[var(--divider)] rounded-xl hover:bg-[var(--surface)] transition-all group gap-3">
                    <Link href={`/contracts/${c.contract_id}`} className="min-w-0 flex-1">
                      <p className="font-medium text-[var(--foreground)] group-hover:text-[var(--primary)] transition-colors truncate">{c.title}</p>
                      <p className="text-xs text-[var(--muted)] mt-0.5">{c.industry || "General"} · Budget: {shortValue(c.budget, "TBD")} · {c.created_at}</p>
                    </Link>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <span className={`text-xs px-2.5 py-1 rounded-full font-medium ${
                        c.status === "open" ? "badge-open" : c.status === "draft" ? "bg-amber-100 text-amber-700" : "badge-closed"
                      }`}>
                        {c.status}
                      </span>
                      {c.rfp_pdf_base64 && (
                        <button
                          onClick={() => downloadPdfFromBase64(c.rfp_pdf_base64, `${c.title || "RFP"}.pdf`)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
                          PDF
                        </button>
                      )}
                      {c.status === "draft" && (
                        <button
                          onClick={async () => {
                            await updateDoc(doc(db, "contracts", c.contract_id), { status: "open" });
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>
                          Approve
                        </button>
                      )}
                      <button
                        onClick={async () => {
                          if (deletingId === c.contract_id) return;
                          const confirmed = window.confirm(`Delete "${c.title}"? This cannot be undone.`);
                          if (!confirmed) return;
                          setDeletingId(c.contract_id);
                          try {
                            await deleteDoc(doc(db, "contracts", c.contract_id));
                          } catch (err) {
                            console.error("Delete failed:", err);
                          }
                          setDeletingId(null);
                        }}
                        disabled={deletingId === c.contract_id}
                        className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full bg-red-100 text-red-600 hover:bg-red-200 transition-colors disabled:opacity-50"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        {deletingId === c.contract_id ? "..." : "Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
