"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, where, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { approveRfp, deleteRfp } from "@/services/rfpContracts";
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

export default function ContractsPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<"marketplace" | "my">("marketplace");
  const [contracts, setContracts] = useState<any[]>([]);
  const [myContracts, setMyContracts] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // Marketplace: all open/closed contracts (exclude drafts from other users)
  useEffect(() => {
    const q = query(collection(db, "contracts"), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setContracts(
        snap.docs
          .map((d) => ({ contract_id: d.id, ...normalizeDoc(d.data()) }))
          .filter((c) => c.status !== "draft" || c.posted_by === user?.uid),
      );
    });
    return () => unsub();
  }, [user]);

  // My Contracts: only current user's contracts (drafts + open + closed)
  useEffect(() => {
    if (!user) { setMyContracts([]); return; }
    const q = query(collection(db, "contracts"), where("posted_by", "==", user.uid), orderBy("created_at", "desc"));
    const unsub = onSnapshot(q, (snap) => {
      setMyContracts(snap.docs.map((d) => ({ contract_id: d.id, ...normalizeDoc(d.data()) })));
    });
    return () => unsub();
  }, [user]);

  const handleApprove = async (id: string) => {
    setActionLoading(id);
    try {
      await approveRfp(id);
    } catch {
      alert("Failed to approve contract.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    setActionLoading(id);
    try {
      await deleteRfp(id);
      setConfirmDelete(null);
    } catch {
      alert("Failed to delete contract.");
    } finally {
      setActionLoading(null);
    }
  };

  // Marketplace filtering (hide drafts for non-owners)
  const marketplaceContracts = contracts.filter((c) => {
    if (c.status === "draft" && c.posted_by !== user?.uid) return false;
    const matchSearch =
      c.title?.toLowerCase().includes(search.toLowerCase()) ||
      c.description?.toLowerCase().includes(search.toLowerCase()) ||
      c.industry?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = filter === "all" || c.status === filter;
    return matchSearch && matchStatus;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--foreground)]">Contracts</h1>
          <p className="text-sm text-[var(--muted)] mt-1">Browse contracts or manage your own</p>
        </div>
        {user && (
          <Link href="/insights" className="btn-primary">
            + Post Contract
          </Link>
        )}
      </div>

      {/* Tab switcher */}
      <div className="flex gap-2 mb-6">
        <button onClick={() => setTab("marketplace")} className={`tab-btn ${tab === "marketplace" ? "active" : ""}`}>
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"/></svg>
            Marketplace
          </span>
        </button>
        {user && (
          <button onClick={() => setTab("my")} className={`tab-btn ${tab === "my" ? "active" : ""}`}>
            <span className="flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              My Contracts
              {myContracts.length > 0 && (
                <span className="bg-[var(--primary)] text-white text-xs px-1.5 py-0.5 rounded-full">{myContracts.length}</span>
              )}
            </span>
          </button>
        )}
      </div>

      {/* ─── Marketplace Tab ─── */}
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

          <p className="text-xs text-[var(--muted)] mb-4">{marketplaceContracts.length} contract{marketplaceContracts.length !== 1 ? "s" : ""} found</p>

          <div className="flex flex-col gap-4">
            {marketplaceContracts.map((c) => (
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
                      {c.budget && <span className="font-semibold text-[var(--accent)]">Budget: ${c.budget}</span>}
                      {c.deadline && <span>Deadline: {c.deadline}</span>}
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
                  <Link href={`/contracts/${c.contract_id}`} className="btn-primary shrink-0">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/></svg>
                    View
                  </Link>
                </div>
              </div>
            ))}
          </div>

          {marketplaceContracts.length === 0 && (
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

      {/* ─── My Contracts Tab ─── */}
      {tab === "my" && user && (
        <>
          <p className="text-xs text-[var(--muted)] mb-4">
            {myContracts.length} contract{myContracts.length !== 1 ? "s" : ""}
            {" \u2022 "}
            {myContracts.filter((c) => c.status === "draft").length} draft{myContracts.filter((c) => c.status === "draft").length !== 1 ? "s" : ""}
            {" \u2022 "}
            {myContracts.filter((c) => c.status === "open").length} approved
          </p>

          <div className="flex flex-col gap-4">
            {myContracts.map((c) => (
              <div key={c.contract_id} className="card hover:shadow-md transition-shadow">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between p-0 gap-4">
                  {/* Left info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-[var(--foreground)] text-base truncate">{c.title}</h3>
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
                        c.status === "draft" ? "bg-yellow-100 text-yellow-700" :
                        c.status === "open" ? "badge-open" :
                        "badge-closed"
                      }`}>
                        {c.status === "draft" ? "Draft" : c.status === "open" ? "Approved" : c.status}
                      </span>
                      {c.qa_score != null && (
                        <span className="text-xs text-[var(--muted)]">QA: {c.qa_score}</span>
                      )}
                    </div>
                    <p className="text-[var(--muted)] text-sm line-clamp-1 mb-2">{c.description}</p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                      {c.category && <span className="bg-[var(--surface)] text-[var(--primary)] px-2 py-0.5 rounded-full font-medium">{c.category}</span>}
                      {c.created_at && <span>Created: {c.created_at}</span>}
                      {c.template && <span>Template: {c.template}</span>}
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <Link href={`/contracts/${c.contract_id}`} className="btn-outline text-sm px-3 py-1.5">
                      View
                    </Link>

                    {/* Approve — only for drafts */}
                    {c.status === "draft" && (
                      <button
                        onClick={() => handleApprove(c.contract_id)}
                        disabled={actionLoading === c.contract_id}
                        className="bg-green-600 text-white text-sm px-3 py-1.5 rounded-full font-medium hover:bg-green-700 disabled:opacity-50 transition-all duration-200 flex items-center gap-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7"/></svg>
                        {actionLoading === c.contract_id ? "Approving..." : "Approve"}
                      </button>
                    )}

                    {/* Delete */}
                    {confirmDelete === c.contract_id ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => handleDelete(c.contract_id)}
                          disabled={actionLoading === c.contract_id}
                          className="bg-red-600 text-white text-xs px-2.5 py-1.5 rounded-full font-medium hover:bg-red-700 disabled:opacity-50 transition-all"
                        >
                          {actionLoading === c.contract_id ? "..." : "Confirm"}
                        </button>
                        <button
                          onClick={() => setConfirmDelete(null)}
                          className="text-xs text-[var(--muted)] hover:text-[var(--foreground)] px-2 py-1.5"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDelete(c.contract_id)}
                        className="text-red-500 hover:text-red-700 text-sm px-2 py-1.5 rounded-full hover:bg-red-50 transition-all duration-200 flex items-center gap-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {myContracts.length === 0 && (
            <div className="text-center py-16">
              <div className="w-16 h-16 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
              </div>
              <p className="text-slate-500 font-medium">No contracts yet</p>
              <p className="text-sm text-slate-400 mt-1">Generate an RFP from the <Link href="/insights" className="text-[var(--primary)] underline">Insights</Link> page and save it here</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
