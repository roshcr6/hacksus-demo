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
    <div className="bg-white rounded-2xl border border-slate-200/60 overflow-hidden shadow-sm">
      {/* Cover Banner */}
      <div className="relative h-44 sm:h-52 bg-gradient-to-r from-slate-900 via-blue-900 to-indigo-900">
        <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23fff' fill-opacity='0.08'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")" }} />
        <div className="absolute bottom-0 left-0 right-0 h-24 bg-gradient-to-t from-black/30 to-transparent" />
      </div>

      {/* Profile Content */}
      <div className="relative px-5 sm:px-8 pb-6">
        {/* Avatar Row - positioned to overlap banner */}
        <div className="flex flex-col sm:flex-row gap-5 -mt-14 sm:-mt-16">
          {/* Avatar */}
          <div className="shrink-0 self-start">
            <div className="w-28 h-28 sm:w-32 sm:h-32 bg-white rounded-2xl border-[3px] border-white shadow-lg flex items-center justify-center overflow-hidden ring-1 ring-slate-200/50">
              {profile_image ? (
                <img src={profile_image} alt={company_name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center">
                  <span className="text-white text-4xl sm:text-5xl font-bold select-none">
                    {company_name?.charAt(0)?.toUpperCase() || "?"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Info Column */}
          <div className="flex-1 min-w-0 pt-1 sm:pt-4">
            {/* Name + Badge + Actions Row */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">{company_name || "Unnamed Company"}</h1>
                  {verified && (
                    <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 text-[11px] font-bold px-2.5 py-1 rounded-full border border-emerald-200 uppercase tracking-wide shrink-0">
                      <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M6.267 3.455a3.066 3.066 0 001.745-.723 3.066 3.066 0 013.976 0 3.066 3.066 0 001.745.723 3.066 3.066 0 012.812 2.812c.051.643.304 1.254.723 1.745a3.066 3.066 0 010 3.976 3.066 3.066 0 00-.723 1.745 3.066 3.066 0 01-2.812 2.812 3.066 3.066 0 00-1.745.723 3.066 3.066 0 01-3.976 0 3.066 3.066 0 00-1.745-.723 3.066 3.066 0 01-2.812-2.812 3.066 3.066 0 00-.723-1.745 3.066 3.066 0 010-3.976 3.066 3.066 0 00.723-1.745 3.066 3.066 0 012.812-2.812zm7.44 5.252a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
                      Verified
                    </span>
                  )}
                </div>
                <p className="text-slate-500 text-sm mt-1">
                  {[industry, location].filter(Boolean).join(" · ") || "No details yet"}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-2 shrink-0">
                {!isOwn && onFollow && (
                  <button
                    onClick={onFollow}
                    className={`px-5 py-2 rounded-lg text-sm font-semibold transition-all duration-200 ${
                      isFollowing
                        ? "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                        : "bg-blue-700 text-white hover:bg-blue-800 shadow-sm shadow-blue-700/25"
                    }`}
                  >
                    {isFollowing ? "Following" : "+ Follow"}
                  </button>
                )}
                {!isOwn && (
                  <a
                    href={`/messages?to=${company_name}`}
                    className="px-5 py-2 rounded-lg text-sm font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    Message
                  </a>
                )}
              </div>
            </div>

            {/* Stats Bar */}
            <div className="flex items-center gap-3 sm:gap-5 mt-4 flex-wrap text-sm">
              <div className="flex items-center gap-1.5">
                <svg className="w-4 h-4 text-yellow-500" fill="currentColor" viewBox="0 0 20 20"><path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"/></svg>
                <span className="font-bold text-slate-900">{rating?.toFixed(1) || "0.0"}</span>
                <span className="text-slate-400">({reviewCount ?? 0})</span>
              </div>
              <span className="w-px h-4 bg-slate-200" />
              <span className="text-slate-500"><span className="font-semibold text-slate-700">{followers?.length || 0}</span> followers</span>
              {founded_year && (
                <>
                  <span className="w-px h-4 bg-slate-200 hidden sm:block" />
                  <span className="text-slate-500 hidden sm:inline">Est. {founded_year}</span>
                </>
              )}
              {company_size && (
                <>
                  <span className="w-px h-4 bg-slate-200 hidden sm:block" />
                  <span className="text-slate-500 hidden sm:inline">{company_size} employees</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Description */}
        {description && (
          <p className="text-slate-600 text-sm leading-relaxed mt-5 border-t border-slate-100 pt-5">{description}</p>
        )}

        {/* Tags Row */}
        {(website || phone || (specialties && specialties.length > 0)) && (
          <div className="flex flex-wrap gap-2 mt-4">
            {website && (
              <a href={website.startsWith("http") ? website : `https://${website}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-full transition-colors border border-blue-100">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
                Website
              </a>
            )}
            {phone && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 bg-slate-50 px-3 py-1.5 rounded-full border border-slate-200">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"/></svg>
                {phone}
              </span>
            )}
            {(specialties ?? []).slice(0, 5).map((s, i) => (
              <span key={i} className="inline-flex items-center text-xs font-medium text-violet-700 bg-violet-50 px-3 py-1.5 rounded-full border border-violet-100">
                {s}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
