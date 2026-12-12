import React from 'react';
import {
  Inbox,
  PlusCircle,
  FileText,
  Send,
  Save,
  CheckCircle2,
  Clock,
  ArrowRight,
  FileEdit,
  Eye,
  Building,
  Sparkles,
} from 'lucide-react';
import { InboundTransaction, InboundStats, User } from '../../types';
import { getUrgencyInfo, getConfidentialityInfo, getStatusInfo } from '../../utils/inboundLogic';

interface ClerkDashboardProps {
  currentUser: User;
  transactions: InboundTransaction[];
  stats: InboundStats;
  onOpenNewInboundModal: () => void;
  onSelectTransaction: (item: InboundTransaction) => void;
  onDischargeDirective: (item: InboundTransaction) => void;
  onFinalDispatch: (item: InboundTransaction) => void;
  onRequestModification: (item: InboundTransaction) => void;
}

export const ClerkDashboard: React.FC<ClerkDashboardProps> = ({
  currentUser,
  transactions,
  stats,
  onOpenNewInboundModal,
  onSelectTransaction,
  onDischargeDirective,
  onFinalDispatch,
  onRequestModification,
}) => {
  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Clerk Welcome Banner */}
      <div className="bg-white rounded-2xl p-6 sm:p-7 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-bold text-[#58141E]">شعبة الاتصالات الإدارية وقيد الوارد</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-stone-900">
            لوحة مأمور القيد والمتابعة الإجرائية
          </h2>
          <p className="text-xs text-stone-500 mt-1 max-w-2xl leading-relaxed">
            استلام وتسجيل البريد الوارد ومتابعة حالته وإرفاق مستنداته.
          </p>
        </div>

        <button
          onClick={onOpenNewInboundModal}
          type="button"
          className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white text-xs font-bold shadow-sm shadow-[#58141E]/20 flex items-center justify-center gap-2 transition-all active:scale-[0.98]"
        >
          <PlusCircle className="w-4 h-4 text-[#C5A059]" />
          <span>تسجيل قيد وارد جديد</span>
        </button>
      </div>

      {/* Clerk Work Pipeline Cards */}
      <div className="grid grid-cols-1 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs">
          <span className="text-xs font-semibold text-stone-500 block">المعاملات المقيدة اليوم</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-[#58141E] font-mono block mt-1">
            {stats.todayCount}
          </span>
          <span className="text-[11px] text-stone-400 mt-1 block">مقيدة ومعتمدة في السجل اليومي</span>
        </div>


      </div>
    </div>
  );
};
