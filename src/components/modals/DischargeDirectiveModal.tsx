import React, { useState } from 'react';
import { X, FileText, Save, CheckCircle2, Scale } from 'lucide-react';
import { InboundTransaction } from '../../types';

interface DischargeDirectiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  transaction: InboundTransaction | null;
  onDischarge: (id: string, data: { draftText: string; isFinalized: boolean; notes?: string }) => void;
}

export const DischargeDirectiveModal: React.FC<DischargeDirectiveModalProps> = ({
  isOpen,
  onClose,
  transaction,
  onDischarge,
}) => {
  const [draftText, setDraftText] = useState(
    transaction?.dischargedDraft?.draftText ||
      `بناءً على التوجيه القضائي الصادر من ${transaction?.directive?.directedBy || 'معالي النائب العام'} برقم قيد (${transaction?.inboundNumber})، جرى تفريغ التأشيرة وتحرير المذكرة الإجرائية لإحالتها إلى ${transaction?.directive?.directedAt || 'الجهة المعنية'}.`
  );
  const [notes, setNotes] = useState(transaction?.dischargedDraft?.notes || '');

  if (!isOpen || !transaction) return null;

  const handleSave = (isFinalized: boolean) => {
    if (!draftText.trim()) return;
    onDischarge(transaction.id, {
      draftText: draftText.trim(),
      isFinalized,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-xl rounded-2xl shadow-xl border border-stone-200 overflow-hidden text-xs">
        <div className="bg-[#58141E] text-white p-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#C5A059]" />
            <h3 className="font-bold text-sm">تفريغ التوجيه القضائي وتحرير المسودة</h3>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-[#58141E]">{transaction.inboundNumber}</span>
              <span className="text-[11px] text-stone-500">التوجيه من: {transaction.directive?.directedBy}</span>
            </div>
            <p className="text-stone-800 font-bold truncate mt-1">{transaction.subject}</p>
          </div>

          <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
            <span className="text-stone-500 text-[10px] block font-semibold">منطوق التأشيرة المعتمدة:</span>
            <p className="font-judicial-traditional text-stone-900 text-sm leading-relaxed">
              {transaction.directive?.directiveText}
            </p>
            <div className="text-[11px] text-stone-500 pt-1 flex justify-between">
              <span>الإحالة إلى: <strong>{transaction.directive?.directedAt}</strong></span>
              <span>الإجراء: <strong>{transaction.directive?.actionRequired}</strong></span>
            </div>
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">
              صيغة التفريغ والمذكرة الإجرائية <span className="text-red-600">*</span>
            </label>
            <textarea
              required
              rows={4}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full p-3 rounded-lg bg-stone-50 border border-stone-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/20 text-xs leading-relaxed"
            />
          </div>

          <div>
            <label className="block font-semibold text-stone-700 mb-1">ملاحظات إجرائية</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="أي ملاحظات خاصة بالتسليم أو الأرشفة..."
              className="w-full px-3 py-2 rounded-lg bg-stone-50 border border-stone-200"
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
                onClick={() => handleSave(false)}
                className="px-4 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-stone-800 border border-amber-200 font-bold flex items-center gap-1.5"
              >
                <Save className="w-4 h-4 text-[#C5A059]" />
                <span>حفظ كمسودة</span>
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="px-4 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold flex items-center gap-1.5 shadow-xs"
              >
                <CheckCircle2 className="w-4 h-4 text-[#C5A059]" />
                <span>اعتماد التفريغ وجاهزية الترحيل</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
