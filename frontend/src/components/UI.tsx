import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

export function Badge({ status }: { status: string }) {
  const s = (status || 'unknown').toLowerCase();
  let cls = 'bg-slate-100 text-slate-700';
  if (['ok', 'completed', 'eligible', 'approved', 'applied', 'done', 'processed', 'selected', 'helpful'].includes(s)) {
    cls = 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  } else if (['pending', 'waiting_approval', 'needs_verification', 'paused', 'in_progress', 'eligibility pending', 'preparation', 'medium'].includes(s)) {
    cls = 'bg-amber-50 text-amber-700 border border-amber-200';
  } else if (['failed', 'rejected', 'not_eligible', 'not eligible', 'cancelled', 'critical', 'high'].includes(s)) {
    cls = 'bg-rose-50 text-rose-700 border border-rose-200';
  } else if (['running', 'queued', 'apply', 'ready to apply', 'interview', 'assessment', 'discovered'].includes(s)) {
    cls = 'bg-blue-50 text-blue-700 border border-blue-200';
  } else if (['verify', 'learned_rule', 'preference', 'improve_recommendation'].includes(s)) {
    cls = 'bg-violet-50 text-violet-700 border border-violet-200';
  }
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${cls}`}>
      {String(status || 'unknown').replace(/_/g, ' ')}
    </span>
  );
}

export function Card({ children, className = '', onClick }: { children: React.ReactNode; className?: string; onClick?: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClick}
      className={`bg-white border border-slate-200 rounded-xl p-5 shadow-xs ${onClick ? 'cursor-pointer hover:border-blue-300 hover:shadow-md transition-all' : ''} ${className}`}
    >
      {children}
    </motion.div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="text-center py-10 px-4">
      <div className="mx-auto w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-3">
        <Info className="w-5 h-5" />
      </div>
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      <div className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</div>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 animate-pulse">
      <div className="h-4 bg-slate-200 rounded w-1/3 mb-3" />
      <div className="h-7 bg-slate-200 rounded w-1/2 mb-2" />
      <div className="h-3 bg-slate-100 rounded w-2/3" />
    </div>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55" onClick={onClose}>
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[85vh] overflow-y-auto p-6"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <h3 className="text-base font-bold text-slate-900">{title}</h3>
              <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <div className="flex items-start gap-3 mb-5">
        <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
        <p className="text-sm text-slate-600">{message}</p>
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
        <button onClick={onConfirm} className="px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700">
          Confirm Delete
        </button>
      </div>
    </Modal>
  );
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'error';
}

export function ToastHost({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl shadow-lg text-xs font-semibold text-white ${
              t.type === 'error' ? 'bg-rose-600' : t.type === 'success' ? 'bg-emerald-600' : 'bg-slate-900'
            }`}
          >
            {t.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <Info className="w-4 h-4" />}
            <span>{t.message}</span>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
