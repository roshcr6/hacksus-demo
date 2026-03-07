import Link from "next/link";

interface Contract {
  contract_id: string;
  title: string;
  description: string;
  budget: string;
  deadline: string;
  status: string;
  posted_by_name?: string;
  industry?: string;
  poster_verified?: boolean;
}

export default function ContractCard({ contract }: { contract: Contract }) {
  const statusClass =
    contract.status === "open" ? "badge-open" :
    contract.status === "closed" ? "badge-closed" : "badge-pending";

  return (
    <Link href={`/contracts/${contract.contract_id}`}>
      <div className="card hover:shadow-md transition-shadow cursor-pointer group">
        <div className="flex justify-between items-start mb-2">
          <h3 className="font-semibold text-[var(--foreground)] text-base group-hover:text-[var(--primary)] transition-colors line-clamp-1">{contract.title}</h3>
          <span className={`${statusClass} shrink-0 ml-2`}>{contract.status}</span>
        </div>
        <p className="text-[var(--muted)] text-sm mb-3 line-clamp-2 leading-relaxed">{contract.description}</p>
        {contract.industry && (
          <span className="inline-block text-xs bg-[var(--surface)] text-[var(--primary)] px-2.5 py-1 rounded-full font-medium mb-3">{contract.industry}</span>
        )}
        <div className="flex items-center justify-between text-sm text-[var(--muted)]">
          <span className="font-semibold text-[var(--accent)]">Budget: ${contract.budget}</span>
          <span>Deadline: {contract.deadline}</span>
        </div>
        {contract.posted_by_name && (
          <p className="text-xs text-[var(--muted)] mt-3 pt-3 border-t border-[var(--divider)] flex items-center gap-1.5">
            Posted by {contract.posted_by_name}
            {contract.poster_verified && (
              <svg className="w-3.5 h-3.5 text-[var(--accent)]" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
            )}
          </p>
        )}
      </div>
    </Link>
  );
}
