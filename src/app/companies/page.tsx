"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/services/firebase";
import Link from "next/link";

interface Company {
  id: string;
  company_name: string;
  industry: string;
  location: string;
  description: string;
  rating: number;
  followers: string[];
  profile_image: string;
  verified?: boolean;
}

export default function CompaniesPage() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [search, setSearch] = useState("");
  const [industryFilter, setIndustryFilter] = useState("");

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      setCompanies(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Company)));
    });
    return () => unsub();
  }, []);

  const filtered = companies.filter((c) => {
    const matchSearch = c.company_name?.toLowerCase().includes(search.toLowerCase()) || c.description?.toLowerCase().includes(search.toLowerCase());
    const matchIndustry = !industryFilter || c.industry === industryFilter;
    return matchSearch && matchIndustry;
  });

  const industries = [...new Set(companies.map((c) => c.industry).filter(Boolean))];

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-semibold text-[var(--foreground)] mb-1">Companies Directory</h1>
      <p className="text-sm text-[var(--muted)] mb-6">Discover and connect with companies on ProcureNet</p>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search companies..."
          className="input-field flex-1"
        />
        <select
          value={industryFilter}
          onChange={(e) => setIndustryFilter(e.target.value)}
          className="input-field"
        >
          <option value="">All Industries</option>
          {industries.map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((company) => (
          <Link key={company.id} href={`/companies/${company.id}`}>
            <div className="card hover:shadow-md transition-shadow cursor-pointer group">
              <div className="flex items-center mb-3">
                <div className="w-12 h-12 bg-[var(--surface)] rounded-full flex items-center justify-center text-lg font-bold text-[var(--primary)] shrink-0 overflow-hidden">
                  {company.profile_image ? (
                    <img src={company.profile_image} alt={company.company_name} className="w-full h-full rounded-full object-cover" />
                  ) : (
                    company.company_name?.charAt(0) || "?"
                  )}
                </div>
                <div className="ml-3 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-semibold text-[var(--foreground)] group-hover:text-[var(--primary)] transition-colors truncate">{company.company_name}</h3>
                    {company.verified && (
                      <span className="shrink-0 text-[var(--accent)]">
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--muted)]">{company.industry} · {company.location}</p>
                </div>
              </div>
              <p className="text-sm text-[var(--muted)] line-clamp-2 mb-3 leading-relaxed">{company.description}</p>
              <div className="flex items-center justify-between text-xs text-[var(--muted)] pt-3 border-t border-[var(--divider)]">
                <span className="flex items-center gap-1"><svg className="w-3.5 h-3.5 text-yellow-500" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg> {company.rating?.toFixed(1) || "N/A"}</span>
                <span>{company.followers?.length || 0} followers</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="text-center py-16 text-[var(--muted)]">No companies found.</div>
      )}
    </div>
  );
}
