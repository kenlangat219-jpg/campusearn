import { AlertCircle, RefreshCw, type LucideIcon } from 'lucide-react';

export function SkeletonCardList({ count = 2 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading records">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-white border border-[#E5E7EB] rounded p-4 space-y-3 animate-pulse"
        >
          <div className="flex items-center justify-between gap-4">
            <div className="h-3.5 w-32 bg-gray-200 rounded" />
            <div className="h-3.5 w-20 bg-gray-200 rounded" />
          </div>
          <div className="h-4 w-3/4 bg-gray-200 rounded" />
          <div className="h-3 w-full bg-gray-100 rounded" />
          <div className="h-12 w-full bg-gray-100 rounded" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTableRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded divide-y divide-[#E5E7EB] animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-4 py-3.5 flex items-center justify-between gap-4">
          <div className="space-y-1.5 flex-1">
            <div className="h-3.5 w-40 bg-gray-200 rounded" />
            <div className="h-3 w-24 bg-gray-100 rounded" />
          </div>
          <div className="h-4 w-24 bg-gray-200 rounded" />
        </div>
      ))}
    </div>
  );
}

export function EmptyStatePanel({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded p-5 text-left">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded border border-[#E5E7EB] bg-[#F9FAFB] flex items-center justify-center shrink-0 text-[#0A2540]">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[15px] font-bold text-[#0A2540]">{title}</h3>
          <p className="mt-1 text-[14px] text-gray-600 leading-snug">{description}</p>
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="mt-4 h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] transition-colors cursor-pointer"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ErrorRetryPanel({
  title,
  message,
  onRetry,
}: {
  title: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="bg-white border border-red-300 rounded p-4 text-left">
      <div className="flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="font-display text-[14px] font-bold text-[#0A2540]">{title}</p>
          <p className="mt-0.5 text-[13px] text-red-700 break-words">{message}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-3 h-10 px-4 inline-flex items-center gap-2 bg-white border border-[#E5E7EB] text-[#0A2540] text-[13px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      </div>
    </div>
  );
}
