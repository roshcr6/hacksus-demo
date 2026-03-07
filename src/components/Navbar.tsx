"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useState, useRef, useEffect } from "react";
import { usePathname } from "next/navigation";

const HomeIcon = ({ active }: { active: boolean }) => (
  <svg className="w-6 h-6" fill={active ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={active ? 0 : 1.5}>
    {active ? <path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/> : <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"/>}
  </svg>
);
const CompanyIcon = ({ active }: { active: boolean }) => (
  <svg className="w-6 h-6" fill={active ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={active ? 0 : 1.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"/>
  </svg>
);
const ContractIcon = ({ active }: { active: boolean }) => (
  <svg className="w-6 h-6" fill={active ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={active ? 0 : 1.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/>
  </svg>
);
const PostIcon = ({ active }: { active: boolean }) => (
  <svg className="w-6 h-6" fill={active ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={active ? 0 : 1.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3m0 0v3m0-3h3m-3 0H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z"/>
  </svg>
);
const MessageIcon = ({ active }: { active: boolean }) => (
  <svg className="w-6 h-6" fill={active ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={active ? 0 : 1.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/>
  </svg>
);
const BellIcon = ({ active }: { active: boolean }) => (
  <svg className="w-6 h-6" fill={active ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24" strokeWidth={active ? 0 : 1.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"/>
  </svg>
);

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
    { label: "Home", href: "/", icon: HomeIcon },
    { label: "Companies", href: "/companies", icon: CompanyIcon },
    { label: "Contracts", href: "/contracts", icon: ContractIcon },
    { label: "Post RFP", href: "/insights", icon: PostIcon },
    { label: "Messaging", href: "/messages", icon: MessageIcon },
    { label: "Notifications", href: "/notifications", icon: BellIcon },
  ];

  return (
    <nav className="bg-white border-b sticky top-0 z-50" style={{ borderColor: "var(--divider)" }}>
      <div className="max-w-[1128px] mx-auto px-4">
        <div className="flex items-center h-[52px] gap-2">
          {/* Logo */}
          <Link href="/" className="shrink-0 mr-2">
            <div className="w-[34px] h-[34px] bg-[#0a66c2] rounded-[4px] flex items-center justify-center">
              <span className="text-white font-bold text-lg leading-none">P</span>
            </div>
          </Link>

          {/* Search (desktop) */}
          <div className="hidden md:block flex-1 max-w-[280px]">
            <div className="relative">
              <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#666]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
              </svg>
              <input
                type="text"
                placeholder="Search"
                className="w-full bg-[#edf3f8] border-none rounded pl-9 pr-3 py-[6px] text-sm text-[#191919] placeholder-[#666] outline-none focus:bg-white focus:ring-1 focus:ring-[#191919] focus:shadow-[0_0_0_1px_#191919]"
              />
            </div>
          </div>

          {/* Nav links (desktop) */}
          <div className="hidden md:flex items-center ml-auto gap-0">
            {navItems.map((item) => {
              const active = pathname === item.href;
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center min-w-[80px] h-[52px] px-1 border-b-2 transition-colors ${
                    active
                      ? "border-[#191919] text-[#191919]"
                      : "border-transparent text-[#666] hover:text-[#191919]"
                  }`}
                >
                  <Icon active={active} />
                  <span className="text-[11px] mt-[2px] leading-tight">{item.label}</span>
                </Link>
              );
            })}

            {/* Divider */}
            <div className="w-px h-[40px] bg-[#e0e0e0] mx-1" />

            {/* Profile / Auth */}
            {user ? (
              <div className="relative" ref={profileRef}>
                <button
                  onClick={() => setProfileOpen(!profileOpen)}
                  className="flex flex-col items-center justify-center min-w-[80px] h-[52px] px-1 text-[#666] hover:text-[#191919] transition-colors"
                >
                  <div className="w-6 h-6 rounded-full bg-[#0a66c2] flex items-center justify-center text-white text-xs font-semibold">
                    {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                  </div>
                  <span className="text-[11px] mt-[2px] leading-tight flex items-center gap-0.5">
                    Me
                    <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd"/></svg>
                  </span>
                </button>
                {profileOpen && (
                  <div className="absolute right-0 top-[54px] w-[280px] bg-white border rounded-lg shadow-lg py-2 animate-fadeIn" style={{ borderColor: "var(--card-border)" }}>
                    <div className="px-4 py-3 border-b" style={{ borderColor: "var(--divider)" }}>
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-[#0a66c2] flex items-center justify-center text-white text-xl font-bold shrink-0">
                          {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#191919] text-sm truncate">{profile?.company_name || "Guest"}</p>
                          <p className="text-xs text-[#666] truncate">{profile?.industry}</p>
                        </div>
                      </div>
                      <Link
                        href="/profile"
                        onClick={() => setProfileOpen(false)}
                        className="block mt-3 text-center text-sm font-semibold text-[#0a66c2] border border-[#0a66c2] rounded-full py-1 hover:bg-[#e8f3ff] transition-colors"
                      >
                        View Profile
                      </Link>
                    </div>
                    <div className="py-1">
                      <button
                        onClick={() => { signOut(); setProfileOpen(false); }}
                        className="w-full text-left px-4 py-2 text-sm text-[#666] hover:bg-[#f3f3f3] transition-colors"
                      >
                        Sign Out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href="/login"
                className="btn-outline text-sm ml-2"
              >
                Sign in
              </Link>
            )}
          </div>

          {/* Mobile hamburger */}
          <button
            className="md:hidden ml-auto text-[#666] hover:text-[#191919] p-2"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d={mobileOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t bg-white" style={{ borderColor: "var(--divider)" }}>
          {navItems.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 text-sm transition-colors ${
                  active ? "text-[#191919] font-semibold bg-[#f3f3f3]" : "text-[#666] hover:bg-[#f3f3f3]"
                }`}
                onClick={() => setMobileOpen(false)}
              >
                <Icon active={active} />
                {item.label}
              </Link>
            );
          })}
          {user ? (
            <>
              <Link href="/profile" className="flex items-center gap-3 px-4 py-3 text-sm text-[#666] hover:bg-[#f3f3f3]" onClick={() => setMobileOpen(false)}>
                <div className="w-6 h-6 rounded-full bg-[#0a66c2] flex items-center justify-center text-white text-xs font-semibold">
                  {profile?.company_name?.charAt(0)?.toUpperCase() || "?"}
                </div>
                {profile?.company_name || "Profile"}
              </Link>
              <button onClick={() => { signOut(); setMobileOpen(false); }} className="w-full text-left flex items-center gap-3 px-4 py-3 text-sm text-[#666] hover:bg-[#f3f3f3]">
                Sign Out
              </button>
            </>
          ) : (
            <Link href="/login" className="block mx-4 my-2 btn-primary text-center" onClick={() => setMobileOpen(false)}>
              Sign in
            </Link>
          )}
        </div>
      )}
    </nav>
  );
}
