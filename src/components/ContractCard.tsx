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
  return (
    <Link href={`/contracts/${contract.contract_id}`}>
      <div className="bg-white rounded-xl border border-slate-200/60 p-6 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer group">
        <div className="flex justify-between items-start mb-3">
          <h3 className="font-semibold text-slate-900 text-lg group-hover:text-blue-700 transition-colors duration-200 line-clamp-1">{contract.title}</h3>
          <span className={`text-xs px-2.5 py-1 rounded-full font-medium shrink-0 ml-2 ${
            contract.status === "open" ? "bg-emerald-50 text-emerald-700" :
            contract.status === "closed" ? "bg-red-50 text-red-600" :
            "bg-amber-50 text-amber-700"
          }`}>
            {contract.status}
          </span>
        </div>
        <p className="text-slate-500 text-sm mb-4 line-clamp-2 leading-relaxed">{contract.description}</p>
        {contract.industry && (
          <span className="inline-block text-xs bg-blue-50 text-blue-600 px-2.5 py-1 rounded-full font-medium mb-3">{contract.industry}</span>
        )}
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span className="font-medium text-emerald-600">Budget: ${contract.budget}</span>
          <span>Deadline: {contract.deadline}</span>
        </div>
        {contract.posted_by_name && (
          <p className="text-xs text-slate-400 mt-3 pt-3 border-t border-slate-100 flex items-center gap-1.5">
            Posted by {contract.posted_by_name}
            {contract.poster_verified && (
              <svg className="w-3.5 h-3.5 text-emerald-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>
            )}
          </p>
        )}
      </div>
    </Link>
  );
}
