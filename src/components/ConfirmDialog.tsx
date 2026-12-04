import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  details = [],
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            {destructive && <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />}
            <div>
              <h3 id="confirm-dialog-title" className="font-display text-[17px] font-bold text-[#0A2540]">
                {title}
              </h3>
              <p className="mt-1 text-[14px] text-gray-600 leading-snug">{description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close dialog"
            className="w-9 h-9 flex items-center justify-center rounded border border-[#E5E7EB] text-gray-500 hover:text-[#0A2540] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {details.length > 0 && (
          <ul className="bg-[#F9FAFB] border border-[#E5E7EB] rounded p-3 space-y-1 text-[13px] text-[#0A2540] font-mono">
            {details.map((line, i) => (
              <li key={i} className="truncate">
                {line}
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-12 px-5 bg-white border border-[#E5E7EB] text-[#0A2540] text-[14px] font-semibold rounded hover:bg-gray-50 cursor-pointer disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`h-12 px-5 text-white text-[14px] font-semibold rounded cursor-pointer disabled:opacity-60 ${
              destructive
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-[#0A2540] hover:bg-[#133558]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
