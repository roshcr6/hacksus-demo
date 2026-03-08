"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";

export default function Navbar() {
  const { user, profile, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const navItems = [
    { label: "Home", href: "/" },
    { label: "Companies", href: "/companies" },
    { label: "Contracts", href: "/contracts" },
    { label: "Post RFP", href: "/insights" },
    { label: "Messages", href: "/messages" },
    { label: "Notifications", href: "/notifications" },
  ];

  return (
    <nav className="sticky top-0 z-50 w-full">
      {/* Main bar */}
      <div
        className="w-full"
        style={{
          background: "rgba(239, 236, 227, 0.95)",
          backdropFilter: "blur(24px) saturate(1.6)",
          WebkitBackdropFilter: "blur(24px) saturate(1.6)",
          borderBottom: "1px solid #D4D1C8",
        }}
      >
        <div className="w-full px-5 lg:px-8">
          <div className="flex items-center justify-between h-[54px]">

            {/* Left: Logo */}
            <Link href="/" className="shrink-0 flex items-center gap-2.5 group">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: "linear-gradient(135deg, #4A70A9, #8FABD4)" }}>
                <svg className="w-[18px] h-[18px]" fill="none" stroke="#EFECE3" viewBox="0 0 24 24" strokeWidth={2.2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
              </div>
              <span className="text-[15px] font-bold tracking-[-0.01em]" style={{ color: "#000000" }}>
                Procure<span style={{ color: "#000000" }}>Link</span>
              </span>
            </Link>

            {/* Center: Nav links (desktop) */}
            <div className="hidden lg:flex items-center gap-0.5 px-1.5 py-1 rounded-full" style={{ background: "rgba(74, 112, 169, 0.06)", border: "1px solid #D4D1C8" }}>
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="relative px-3.5 py-1.5 text-[13px] font-medium rounded-full transition-all duration-200"
                    style={{
                      color: active ? "#000000" : "#8FABD4",
                      background: active ? "rgba(74, 112, 169, 0.10)" : "transparent",
                    }}
                    onMouseEnter={(e) => { if (!active) { e.currentTarget.style.color = "#000000"; e.currentTarget.style.background = "#E5E2D8"; } }}
                    onMouseLeave={(e) => { if (!active) { e.currentTarget.style.color = "#8FABD4"; e.currentTarget.style.background = "transparent"; } }}
                  >
                    {active && <div className="absolute inset-0 rounded-full" style={{ background: "rgba(74, 112, 169, 0.08)", boxShadow: "0 0 12px rgba(74, 112, 169, 0.06)" }} />}
                    <span className="relative">{item.label}</span>
                  </Link>
                );
              })}
            </div>

            {/* Right: Search + Profile / Auth */}
            <div className="hidden lg:flex items-center gap-3">
              {/* Search */}
              <div className="relative">
                <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: "#8FABD4" }} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
                </svg>
                <input
                  type="text"
                  placeholder="Search..."
                  className="w-[180px] h-8 pl-8 pr-3 rounded-lg text-[13px] outline-none transition-all"
                  style={{ background: "#E5E2D8", border: "1px solid #D4D1C8", color: "#000000" }}
                  onFocus={(e) => { e.currentTarget.style.borderColor = "#000000"; e.currentTarget.style.background = "#E5E2D8"; e.currentTarget.style.width = "240px"; }}
                  onBlur={(e) => { e.currentTarget.style.borderColor = "#D4D1C8"; e.currentTarget.style.background = "#E5E2D8"; e.currentTarget.style.width = "180px"; }}
                />
              </div>

              {/* Profile / Auth */}
              {user ? (
                <div className="relative" ref={profileRef}>
                  <button
                    onClick={() => setProfileOpen(!profileOpen)}
                    className="flex items-center gap-2 h-8 pl-0.5 pr-2 rounded-full transition-all"
                    style={{
                      background: profileOpen ? "#E5E2D8" : "#E5E2D8",
                      border: "1px solid #D4D1C8",
                    }}
                    onMouseEnter={(e) => { e.currentTarget.style.borderColor = "#B8B5AC"; e.currentTarget.style.background = "#E5E2D8"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.borderColor = "#D4D1C8"; if (!profileOpen) e.currentTarget.style.background = "#E5E2D8"; }}
                  >
                    <div className="w-7 h-7 rounded-full flex items-center justify-center text-[#EFECE3] text-[11px] font-bold" style={{ background: "linear-gradient(135deg, #4A70A9, #8FABD4)" }}>
                      {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                    </div>
                    <span className="text-[13px] font-medium max-w-[80px] truncate" style={{ color: "#444444" }}>{profile?.company_name?.split(" ")[0] || "Me"}</span>
                    <svg className="w-3 h-3 text-[var(--muted)]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7"/></svg>
                  </button>

                  {profileOpen && (
                    <div className="absolute right-0 top-[44px] w-[260px] rounded-xl shadow-2xl overflow-hidden animate-fadeIn" style={{ background: "#E5E2D8", border: "1px solid #D4D1C8", boxShadow: "0 10px 30px rgba(0,0,0,0.08)" }}>
                      {/* User info */}
                      <div className="p-4" style={{ borderBottom: "1px solid #D4D1C8" }}>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full flex items-center justify-center text-[#EFECE3] text-sm font-bold shrink-0" style={{ background: "linear-gradient(135deg, #4A70A9, #8FABD4)" }}>
                            {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate" style={{ color: "#000000" }}>{profile?.company_name || "Guest"}</p>
                            <p className="text-xs truncate" style={{ color: "#8FABD4" }}>{profile?.industry}</p>
                          </div>
                        </div>
                      </div>
                      {/* Menu items */}
                      <div className="py-1">
                        <Link
                          href="/profile"
                          onClick={() => setProfileOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2.5 text-sm transition-colors"
                          style={{ color: "#444444" }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = "#DDD9CF"; e.currentTarget.style.color = "#000000"; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#444444"; }}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"/></svg>
                          View Profile
                        </Link>
                        <div className="mx-3 my-1" style={{ borderTop: "1px solid #D4D1C8" }} />
                        <button
                          onClick={() => { signOut(); setProfileOpen(false); }}
                          className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-left transition-colors"
                          style={{ color: "#f87171" }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(239,68,68,0.1)"; e.currentTarget.style.color = "#fca5a5"; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; e.currentTarget.style.color = "#f87171"; }}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9"/></svg>
                          Sign out
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/login"
                  className="text-[13px] font-semibold px-4 py-1.5 rounded-lg transition-all"
                  style={{ background: "var(--primary)", color: "#EFECE3" }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = "var(--primary-hover)"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = "var(--primary)"; }}
                >
                  Sign in
                </Link>
              )}
            </div>

            {/* Mobile hamburger */}
            <button
              className="lg:hidden ml-auto p-2 rounded-lg"
              style={{ color: "var(--muted)" }}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d={mobileOpen ? "M6 18L18 6M6 6l12 12" : "M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5"} />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div
          className="lg:hidden"
          style={{
            background: "#EFECE3",
            borderBottom: "1px solid #D4D1C8",
          }}
        >
          <div className="px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="block px-3 py-2.5 rounded-lg text-sm font-medium transition-colors"
                  style={{
                    color: active ? "#000000" : "#8FABD4",
                    background: active ? "rgba(74, 112, 169, 0.10)" : "transparent",
                  }}
                  onClick={() => setMobileOpen(false)}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
          <div className="px-4 pb-4 pt-2" style={{ borderTop: "1px solid #D4D1C8" }}>
            {user ? (
              <div className="space-y-1">
                <Link href="/profile" className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm" style={{ color: "#444444" }} onClick={() => setMobileOpen(false)}>
                  <div className="w-6 h-6 rounded-full flex items-center justify-center text-[#EFECE3] text-[10px] font-bold" style={{ background: "linear-gradient(135deg, var(--primary), #4A70A9)" }}>
                    {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                  </div>
                  {profile?.company_name || "Profile"}
                </Link>
                <button
                  onClick={() => { signOut(); setMobileOpen(false); }}
                  className="w-full text-left px-3 py-2.5 rounded-lg text-sm"
                  style={{ color: "var(--danger)" }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="block text-center text-sm font-semibold py-2.5 rounded-lg"
                style={{ background: "var(--primary)", color: "#EFECE3" }}
                onClick={() => setMobileOpen(false)}
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
