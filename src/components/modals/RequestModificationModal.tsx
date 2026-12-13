import React, { useState } from 'react';
import { X, FileEdit, AlertCircle, Send } from 'lucide-react';
import { InboundTransaction, InboundUrgency } from '../../types';
import { JUDICIAL_CATEGORIES } from '../../data/mockData';

interface RequestModificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: InboundTransaction | null;
  onSubmitRequest: (id: string, data: { reason: string; proposedSubject?: string; proposedCategory?: string; proposedUrgency?: InboundUrgency }) => void;
}

export const RequestModificationModal: React.FC<RequestModificationModalProps> = ({
  isOpen,
  onClose,
  transaction,
  onSubmitRequest,
}) => {
  const [reason, setReason] = useState('');
  const [proposedSubject, setProposedSubject] = useState(transaction?.subject || '');
  const [proposedCategory, setProposedCategory] = useState(transaction?.category || JUDICIAL_CATEGORIES[0]);
  const [proposedUrgency, setProposedUrgency] = useState<InboundUrgency>(transaction?.urgency || 'routine');

  if (!isOpen || !transaction) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;

    onSubmitRequest(transaction.id, {
      reason: reason.trim(),
      proposedSubject: proposedSubject.trim() !== transaction.subject ? proposedSubject.trim() : undefined,
      proposedCategory: proposedCategory !== transaction.category ? proposedCategory : undefined,
      proposedUrgency: proposedUrgency !== transaction.urgency ? proposedUrgency : undefined,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-xl border border-stone-200 overflow-hidden text-xs">
        <div className="bg-[#58141E] text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-[#C5A059]" />
            <h3 className="font-bold text-sm">طلب تعديل بيانات القيد للمعاملة</h3>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
            <span className="text-stone-400 text-[10px] block">المعاملة المستهدفة:</span>
            <span className="font-mono font-bold text-[#58141E]">{transaction.inboundNumber}</span>
            <p className="text-stone-700 font-medium truncate mt-0.5">{transaction.subject}</p>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              سبب طلب التعديل <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="بيّن سبب طلب التعديل (مثال: تصحيح خطأ إملائي بالجهة، ورود مستند لاحق يغير التصنيف)..."
              className="w-full p-2.5 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">الموضوع المقترح (اختياري)</label>
            <input
              type="text"
              value={proposedSubject}
              onChange={(e) => setProposedSubject(e.target.value)}
              placeholder={transaction.subject}
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">التصنيف القضائي المقترح</label>
              <select
                value={proposedCategory}
                onChange={(e) => setProposedCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
              >
                {JUDICIAL_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-stone-700 mb-1">درجة الأسبقية المقترحة</label>
              <select
                value={proposedUrgency}
                onChange={(e) => setProposedUrgency(e.target.value as InboundUrgency)}
                className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
              >
                <option value="routine">عادي</option>
                <option value="urgent">عاجل</option>
                <option value="top_urgent">عاجل جداً</option>
                <option value="immediate">فوري وعاجل جداً</option>
              </select>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/60 text-[11px] text-amber-900 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
            <span>
              سيتم إرسال هذا الطلب إلى سعادة مدير القسم للمراجعة والاعتماد الرسمي قبل إجراء أي تعديل على السجل.
            </span>
          </div>

          <div className="pt-3 border-t border-stone-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-semibold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold flex items-center gap-1.5 shadow-xs"
            >
              <Send className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>إرسال الطلب للاعتماد</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
