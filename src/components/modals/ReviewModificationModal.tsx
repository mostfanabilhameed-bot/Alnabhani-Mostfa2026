import React, { useState } from 'react';
import { X, CheckCircle2, XCircle, FileEdit, AlertCircle } from 'lucide-react';
import { InboundTransaction, ModificationRequest } from '../../types';

interface ReviewModificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: InboundTransaction | null;
  request: ModificationRequest | null;
  onReview: (transactionId: string, decision: 'approved' | 'rejected', notes?: string) => void;
}

export const ReviewModificationModal: React.FC<ReviewModificationModalProps> = ({
  isOpen,
  onClose,
  transaction,
  request,
  onReview,
}) => {
  const [reviewNotes, setReviewNotes] = useState('');

  if (!isOpen || !transaction || !request) return null;

  const handleDecision = (decision: 'approved' | 'rejected') => {
    onReview(transaction.id, decision, reviewNotes.trim() || undefined);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-stone-200 overflow-hidden text-xs">
        <div className="bg-[#58141E] text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-[#C5A059]" />
            <h3 className="font-bold text-sm">مراجعة والبت في طلب تعديل البيانات</h3>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
            <div className="flex items-center justify-between text-stone-500 text-[11px] mb-1">
              <span>المعاملة: <strong className="font-mono text-[#58141E]">{transaction.inboundNumber}</strong></span>
              <span className="font-mono">{request.requestedAt}</span>
            </div>
            <span className="text-stone-400 text-[10px] block">المقدم: {request.requestedBy}</span>
          </div>

          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
            <span className="text-amber-900 font-bold block">السبب الموضح من الموظف:</span>
            <p className="text-stone-800 leading-relaxed">{request.reason}</p>
          </div>

          {/* Comparison table */}
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <div className="bg-stone-100 p-2 font-bold text-stone-700 flex justify-between">
              <span>الحقل المعدل</span>
              <span>البيان المقترح</span>
            </div>
            <div className="p-3 space-y-2">
              {request.proposedSubject && (
                <div className="space-y-0.5">
                  <span className="text-[10px] text-stone-400">الموضوع المقترح:</span>
                  <div className="p-2 rounded bg-stone-50 border border-stone-200 text-stone-800 font-semibold">
                    {request.proposedSubject}
                  </div>
                </div>
              )}
              {request.proposedCategory && (
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-stone-500">التصنيف الجديد:</span>
                  <strong className="text-[#58141E]">{request.proposedCategory}</strong>
                </div>
              )}
              {request.proposedUrgency && (
                <div className="flex justify-between items-center text-[11px]">
                  <span className="text-stone-500">الأسبقية الجديدة:</span>
                  <strong className="text-red-700">{request.proposedUrgency}</strong>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              ملاحظات وتوجيه مدير القسم (اختياري)
            </label>
            <textarea
              rows={2}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="اكتب أسباب الموافقة أو الرفض للموظف..."
              className="w-full p-2.5 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white"
            />
          </div>

          <div className="pt-3 border-t border-stone-100 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-semibold"
            >
              إلغاء
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDecision('rejected')}
                className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-bold flex items-center gap-1.5"
              >
                <XCircle className="w-4 h-4 text-rose-600" />
                <span>رفض الطلب</span>
              </button>
              <button
                type="button"
                onClick={() => handleDecision('approved')}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4 text-amber-200" />
                <span>موافقة وتحديث البيانات</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
