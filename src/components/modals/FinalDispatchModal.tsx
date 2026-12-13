import React, { useState } from 'react';
import { X, Send, Archive, CheckCircle2 } from 'lucide-react';
import { InboundTransaction } from '../../types';

interface FinalDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: InboundTransaction | null;
  onFinalDispatch: (id: string, data: { targetDestination: string; dispatchNotes?: string; archiveDirectly?: boolean }) => void;
}

export const FinalDispatchModal: React.FC<FinalDispatchModalProps> = ({
  isOpen,
  onClose,
  transaction,
  onFinalDispatch,
}) => {
  const [targetDestination, setTargetDestination] = useState(
    transaction?.directive?.directedAt || 'المكتب الفني لمعالي النائب العام'
  );
  const [dispatchNotes, setDispatchNotes] = useState('تم استيفاء كافة التوجيهات والتفريغ الإجرائي وجرى الترحيل المعتمد.');
  const [archiveDirectly, setArchiveDirectly] = useState(false);

  if (!isOpen || !transaction) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onFinalDispatch(transaction.id, {
      targetDestination,
      dispatchNotes: dispatchNotes.trim() || undefined,
      archiveDirectly,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-stone-200 overflow-hidden text-xs">
        <div className="bg-[#58141E] text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Send className="w-4 h-4 text-[#C5A059]" />
            <h3 className="font-bold text-sm">الترحيل النهائي للمعاملة</h3>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
            <span className="text-stone-400 text-[10px] block">المعاملة:</span>
            <span className="font-mono font-bold text-[#58141E]">{transaction.inboundNumber}</span>
            <p className="text-stone-700 font-medium truncate mt-0.5">{transaction.subject}</p>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              الجهة / الإدارة المحال إليها الترحيل <span className="text-red-600">*</span>
            </label>
            <select
              value={targetDestination}
              onChange={(e) => setTargetDestination(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white"
            >
              <option value="المكتب الفني لمعالي النائب العام">المكتب الفني لمعالي النائب العام</option>
              <option value="دائرة التحقيق في جرائم الأموال العامة">دائرة التحقيق في جرائم الأموال العامة</option>
              <option value="إدارة تنفيذ الأحكام القضائية">إدارة تنفيذ الأحكام القضائية</option>
              <option value="إدارة التعاون القضائي الدولي">إدارة التعاون القضائي الدولي</option>
              <option value="الأرشيف القضائي العام (حفظ نهائي)">الأرشيف القضائي العام (حفظ نهائي)</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">بيان وملاحظات الترحيل</label>
            <textarea
              rows={3}
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
              className="w-full p-2.5 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer p-2.5 rounded-lg bg-stone-50 border border-stone-200">
            <input
              type="checkbox"
              checked={archiveDirectly}
              onChange={(e) => setArchiveDirectly(e.target.checked)}
              className="w-4 h-4 rounded text-[#58141E] focus:ring-[#58141E]"
            />
            <span className="text-stone-700 font-semibold">
              إغلاق القيد والترحيل المباشر للأرشيف القضائي النهائي
            </span>
          </label>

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
              className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 shadow-xs"
            >
              <CheckCircle2 className="w-4 h-4 text-amber-200" />
              <span>تأكيد الترحيل النهائي</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
