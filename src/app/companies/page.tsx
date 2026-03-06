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
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Companies Directory</h1>
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search companies..."
          className="flex-1 border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
        />
        <select
          value={industryFilter}
          onChange={(e) => setIndustryFilter(e.target.value)}
          className="border border-slate-200 rounded-lg px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
        >
          <option value="">All Industries</option>
          {industries.map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((company) => (
          <Link key={company.id} href={`/companies/${company.id}`}>
            <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer group">
              <div className="flex items-center mb-3">
                <div className="w-12 h-12 bg-gradient-to-br from-blue-100 to-indigo-100 rounded-xl flex items-center justify-center text-lg font-bold text-blue-700 shrink-0 overflow-hidden">
                  {company.profile_image ? (
                    <img src={company.profile_image} alt={company.company_name} className="w-full h-full rounded-xl object-cover" />
                  ) : (
                    company.company_name?.charAt(0) || "?"
                  )}
                </div>
                <div className="ml-3 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-semibold text-slate-900 group-hover:text-blue-700 transition-colors duration-200 truncate">{company.company_name}</h3>
                    {company.verified && (
                      <span className="shrink-0 inline-flex items-center justify-center w-5 h-5 bg-emerald-500 rounded-full" title="Verified Company">
                        <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">{company.industry} · {company.location}</p>
                </div>
              </div>
              <p className="text-sm text-slate-500 line-clamp-2 mb-3 leading-relaxed">{company.description}</p>
              <div className="flex items-center justify-between text-xs text-slate-400 pt-3 border-t border-slate-100">
                <span>⭐ {company.rating?.toFixed(1) || "N/A"}</span>
                <span>{company.followers?.length || 0} followers</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="text-center py-16 text-slate-400">No companies found.</div>
      )}
    </div>
  );
}
