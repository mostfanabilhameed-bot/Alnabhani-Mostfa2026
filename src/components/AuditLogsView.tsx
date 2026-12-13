import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck, Search, RefreshCw, Lock } from 'lucide-react';
import { AuditLogEntry, SectionCode } from '../types';
import { SECTION_DEFINITIONS } from '../utils/permissionGuard';

interface AuditLogsViewProps {
  logs: AuditLogEntry[];
  onRefresh: () => void;
}

export const AuditLogsView: React.FC<AuditLogsViewProps> = ({ logs, onRefresh }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'allowed' | 'denied'>('all');
  const [sectionFilter, setSectionFilter] = useState<'all' | SectionCode | 'SYSTEM'>('all');

  const filteredLogs = logs.filter((log) => {
    if (statusFilter !== 'all' && log.status !== statusFilter) return false;
    if (sectionFilter !== 'all' && (log.sectionCode || 'PRIMARY_INBOUND') !== sectionFilter) return false;
    if (searchTerm.trim() !== '') {
      const q = searchTerm.toLowerCase();
      return (
        log.userName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const deniedCount = logs.filter((l) => l.status === 'denied').length;

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-xs">
      {/* Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-stone-200/80 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#58141E]" />
            <span className="text-xs font-semibold text-[#58141E]">مركز الأمان والرقابة الرقمية</span>
            <span className="text-xs text-stone-300">/</span>
            <span className="text-xs font-medium text-stone-500">سجلات التدقيق الأمني (Audit Logs)</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
            سجلات التدقيق وعمليات التحقق الأمني
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            مراقبة حية لكافة محاولات الوصول والعمليات المنفذة، مع الرصد الفوري لمحاولات الوصول غير المصرح بها (Default-Deny).
          </p>
        </div>

        <button
          onClick={onRefresh}
          type="button"
          className="px-4 py-2 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700 font-semibold flex items-center gap-1.5 shadow-2xs"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>تحديث السجلات</span>
        </button>
      </div>

      {/* Security Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-white border border-stone-200 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-stone-500 block">إجمالي الأحداث المسجلة</span>
            <span className="text-2xl font-extrabold text-stone-900 font-mono mt-1 block">
              {logs.length}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-stone-100 text-stone-700 flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-emerald-200 shadow-xs bg-emerald-50/20 flex items-center justify-between">
          <div>
            <span className="text-emerald-900 block font-semibold">عمليات مصرح بها وناجحة</span>
            <span className="text-2xl font-extrabold text-emerald-800 font-mono mt-1 block">
              {logs.filter((l) => l.status === 'allowed').length}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white border border-rose-200 shadow-xs bg-rose-50/30 flex items-center justify-between">
          <div>
            <span className="text-rose-900 block font-semibold">محاولات وصول غير مصرح بها تم صدها</span>
            <span className="text-2xl font-extrabold text-rose-800 font-mono mt-1 block">
              {deniedCount}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-100 text-rose-800 flex items-center justify-center">
            <ShieldAlert className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl p-4 border border-stone-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative flex-1 w-full">
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث بالمستخدم، العملية، الهدف، أو التفاصيل..."
            className="w-full pl-3 pr-9 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs focus:bg-white"
          />
          <Search className="w-4 h-4 text-stone-400 absolute right-3 top-2.5" />
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
          >
            <option value="all">كل الأقسام</option>
            <option value="PRIMARY_INBOUND">وارد الأوليات</option>
            <option value="FINANCE">الشئون المالية</option>
            <option value="PROSECUTION_ADMINISTRATION">إدارة النيابات</option>
            <option value="SYSTEM">الإدارة العامة</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-stone-50 border border-stone-200 text-xs"
          >
            <option value="all">كافة الحالات</option>
            <option value="allowed">مصرح فقط</option>
            <option value="denied">مرفوض أمنياً فقط</option>
          </select>
        </div>
      </div>

      {/* Logs Table */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs" aria-label="جدول سجلات التدقيق الأمني">
            <thead>
              <tr className="bg-stone-50 border-b border-stone-200 text-stone-700 font-bold">
                <th className="py-3 px-4">الوقت والتاريخ</th>
                <th className="py-3 px-3">المستخدم والصفة</th>
                <th className="py-3 px-3">القسم</th>
                <th className="py-3 px-3">العملية / الإجراء</th>
                <th className="py-3 px-3">الهدف المستهدف</th>
                <th className="py-3 px-3 text-center">النتيجة الأمنية</th>
                <th className="py-3 px-3">التفاصيل الفنية</th>
                <th className="py-3 px-4 font-mono text-center">عنوان IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-stone-400">
                    لا توجد سجلات تدقيق مطابقة للبحث.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const secLabel =
                    log.sectionCode === 'SYSTEM'
                      ? 'الإدارة العامة'
                      : SECTION_DEFINITIONS[(log.sectionCode || 'PRIMARY_INBOUND') as SectionCode]?.label || 'وارد الأوليات';
                  return (
                  <tr key={log.id} className="hover:bg-stone-50/60">
                    <td className="py-3 px-4 font-mono text-stone-500 whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-bold text-stone-900">{log.userName}</div>
                      <span className="text-[10px] text-stone-400 font-mono">[{log.userRole}]</span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-semibold text-[10px]">
                        {secLabel}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-stone-800">{log.action}</td>
                    <td className="py-3 px-3 font-mono text-stone-600">{log.target}</td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {log.status === 'allowed' ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 inline-flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          <span>مصرح</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 inline-flex items-center gap-1 animate-pulse">
                          <ShieldAlert className="w-3 h-3" />
                          <span>مرفوض أمنياً</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-stone-600 max-w-xs truncate">{log.details}</td>
                    <td className="py-3 px-4 font-mono text-stone-400 text-center">{log.ipAddress}</td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
