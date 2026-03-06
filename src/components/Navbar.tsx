"use client";

import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { useState } from "react";
import { usePathname } from "next/navigation";

export default function Navbar() {
  const { user, profile, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  const navItems = [
    { label: "Home", href: "/" },
    { label: "Companies", href: "/companies" },
    { label: "Contracts", href: "/contracts" },
    { label: "Post RFP", href: "/insights" },
    { label: "Messages", href: "/messages" },
    { label: "Notifications", href: "/notifications" },
  ];

  return (
    <nav className="bg-white/80 backdrop-blur-lg border-b border-slate-200/60 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex items-center">
            <Link href="/" className="text-xl font-bold bg-gradient-to-r from-blue-700 to-indigo-600 bg-clip-text text-transparent">
              ProcureNet
            </Link>
            <div className="hidden md:flex ml-10 space-x-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200 ${
                    pathname === item.href
                      ? "text-blue-700 bg-blue-50"
                      : "text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
          <div className="flex items-center space-x-3">
            {user ? (
              <>
                <Link
                  href="/profile"
                  className="text-sm text-slate-600 hover:text-slate-900 font-medium transition-colors duration-200"
                >
                  {profile?.company_name || "Profile"}
                </Link>
                <button
                  onClick={signOut}
                  className="text-sm text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-lg transition-all duration-200"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="text-sm bg-blue-700 text-white hover:bg-blue-800 px-4 py-2 rounded-lg font-medium transition-all duration-200 hover:scale-[1.02] shadow-sm"
              >
                Sign In
              </Link>
            )}
            <button
              className="md:hidden text-slate-500 hover:text-slate-900"
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mobileOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
              </svg>
            </button>
          </div>
        </div>
      </div>
      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200/60 bg-white/95 backdrop-blur-lg">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`block px-4 py-3 text-sm transition-colors duration-200 ${
                pathname === item.href
                  ? "text-blue-700 bg-blue-50 font-medium"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
              onClick={() => setMobileOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
