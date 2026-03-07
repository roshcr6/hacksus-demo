interface ProfileHeaderProps {
  company_name: string;
  industry: string;
  location: string;
  website: string;
  description: string;
  rating: number;
  followers: string[];
  profile_image: string;
  verified?: boolean;
  founded_year?: string;
  company_size?: string;
  specialties?: string[];
  phone?: string;
  registration_number?: string;
  reviewCount?: number;
  onFollow?: () => void;
  isFollowing?: boolean;
  isOwn?: boolean;
}

export default function ProfileHeader({
  company_name, industry, location, website, description, rating, followers, profile_image,
  verified, founded_year, company_size, specialties, phone, reviewCount,
  onFollow, isFollowing, isOwn
}: ProfileHeaderProps) {
  return (
    <div className="card overflow-hidden !p-0">
      {/* Cover Banner */}
      <div className="relative h-32 sm:h-48 bg-gradient-to-r from-[#004182] via-[#0a66c2] to-[#0073b1]" />

      {/* Profile Content */}
      <div className="relative px-6 sm:px-8 pb-6">
        {/* Avatar — overlaps banner */}
        <div className="flex flex-col sm:flex-row gap-4 -mt-12 sm:-mt-14">
          <div className="shrink-0 self-start">
            <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-full border-4 border-white bg-white overflow-hidden shadow-md">
              {profile_image ? (
                <img src={profile_image} alt={company_name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-[var(--primary)] flex items-center justify-center">
                  <span className="text-white text-4xl sm:text-5xl font-bold select-none">
                    {company_name?.charAt(0)?.toUpperCase() || "?"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0 pt-1 sm:pt-6">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-semibold text-[var(--foreground)] leading-tight">{company_name || "Unnamed Company"}</h1>
                  {verified && (
                    <span className="inline-flex items-center gap-1 text-[var(--accent)] text-xs font-semibold shrink-0">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                      Verified
                    </span>
                  )}
                </div>
                <p className="text-[var(--muted)] text-sm mt-0.5">{industry || "Company"}</p>
                <p className="text-[var(--muted)] text-xs mt-0.5">
                  {[location, founded_year ? `Est. ${founded_year}` : "", company_size ? `${company_size} employees` : ""].filter(Boolean).join(" · ")}
                </p>
                <p className="text-[var(--primary)] text-sm font-semibold mt-1 hover:underline cursor-pointer">
                  {followers?.length || 0} followers · {reviewCount ?? 0} reviews
                </p>
              </div>

              {/* Actions */}
              <div className="flex gap-2 shrink-0">
                {!isOwn && onFollow && (
                  <button onClick={onFollow} className={isFollowing ? "btn-outline" : "btn-primary"}>
                    {isFollowing ? "Following" : "+ Follow"}
                  </button>
                )}
                {!isOwn && (
                  <a href={`/messages?to=${company_name}`} className="btn-outline">Message</a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Description */}
        {description && (
          <p className="text-[var(--muted)] text-sm leading-relaxed mt-4 border-t border-[var(--divider)] pt-4">{description}</p>
        )}

        {/* Tags */}
        {(website || phone || (specialties && specialties.length > 0)) && (
          <div className="flex flex-wrap gap-2 mt-3">
            {website && (
              <a href={website.startsWith("http") ? website : `https://${website}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--primary)] bg-[var(--surface)] hover:bg-[#dce8f5] px-3 py-1.5 rounded-full transition-colors">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
                Website
              </a>
            )}
            {phone && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted)] bg-[var(--surface)] px-3 py-1.5 rounded-full">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
                {phone}
              </span>
            )}
            {(specialties ?? []).slice(0, 5).map((s, i) => (
              <span key={i} className="inline-flex items-center text-xs font-medium text-[var(--primary)] bg-[var(--surface)] px-3 py-1.5 rounded-full">
                {s}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
