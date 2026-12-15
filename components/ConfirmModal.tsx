"use client";

import { useEffect, type ReactNode } from "react";
import { Button } from "./ui";

export function ConfirmModal({ open, title, children, confirmLabel, disabled, onConfirm, onClose }: { open: boolean; title: string; children: ReactNode; confirmLabel: string; disabled?: boolean; onConfirm: () => void; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/25 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-[20px] border border-line-strong bg-panel" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-line px-5 py-3.5 font-display text-lg font-medium tracking-[-0.01em]">{title}</div>
        <div className="px-5 py-4">{children}</div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={disabled} onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}
