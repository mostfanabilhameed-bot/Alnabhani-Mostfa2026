import React, { useEffect, useMemo, useState } from 'react';
import { X, Check, KeyRound, Sparkles } from 'lucide-react';
import { User, PermissionKey, SectionCode } from '../../types';
import { ROLE_CONFIGS, PERMISSION_LABELS } from '../../utils/permissionGuard';

interface CustomPermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSavePermissions: (
    userId: string,
    customPermissions: Partial<Record<PermissionKey, boolean>>,
    sectionPermissions: Partial<Record<SectionCode, Partial<Record<PermissionKey, boolean>>>>
  ) => void;
}

type PermissionScope = 'GLOBAL' | 'FINANCE' | 'PROSECUTION_ADMINISTRATION';

const SCOPE_LABELS: Record<PermissionScope, string> = {
  GLOBAL: 'الصلاحيات العامة',
  FINANCE: 'الشؤون المالية',
  PROSECUTION_ADMINISTRATION: 'إدارة النيابات',
};

export const CustomPermissionsModal: React.FC<CustomPermissionsModalProps> = ({
  isOpen,
  onClose,
  user,
  onSavePermissions,
}) => {
  const [scope, setScope] = useState<PermissionScope>('GLOBAL');
  const [customPerms, setCustomPerms] = useState<Partial<Record<PermissionKey, boolean>>>({});
  const [sectionPerms, setSectionPerms] = useState<Partial<Record<SectionCode, Partial<Record<PermissionKey, boolean>>>>>(
    {}
  );

  useEffect(() => {
    if (user) {
      setCustomPerms(user.customPermissions || {});
      setSectionPerms(user.sectionPermissions || {});
      setScope('GLOBAL');
    }
  }, [user]);

  const roleDefaults: Partial<Record<PermissionKey, boolean>> = user ? (ROLE_CONFIGS[user.role]?.defaultPermissions || {}) : {};
  const allPermissions = Object.keys(PERMISSION_LABELS) as PermissionKey[];
  const groups = useMemo(() => {
    const result: Record<string, PermissionKey[]> = {};
    allPermissions.forEach((key) => {
      const group = PERMISSION_LABELS[key].group;
      (result[group] ||= []).push(key);
    });
    return result;
  }, [allPermissions.join('|')]);

  if (!isOpen || !user) return null;

  const activePerms = scope === 'GLOBAL' ? customPerms : sectionPerms[scope] || {};
  const updateActivePerms = (next: Partial<Record<PermissionKey, boolean>>) => {
    if (scope === 'GLOBAL') setCustomPerms(next);
    else setSectionPerms((prev) => ({ ...prev, [scope]: next }));
  };
  const handleToggle = (key: PermissionKey, value: boolean | undefined) => {
    const next = { ...activePerms };
    if (value === undefined) delete next[key];
    else next[key] = value;
    updateActivePerms(next);
  };
  const handleReset = () => {
    if (scope === 'GLOBAL') setCustomPerms({});
    else setSectionPerms((prev) => ({ ...prev, [scope]: {} }));
  };
  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSavePermissions(user.id, customPerms, sectionPerms);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh] text-xs">
        <div className="bg-[#58141E] text-white p-4 sm:p-5 flex items-center justify-between border-b border-[#8B2635]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C5A059]/20 border border-[#C5A059]/40 flex items-center justify-center"><KeyRound className="w-5 h-5 text-[#C5A059]" /></div>
            <div>
              <div className="flex items-center gap-2"><h3 className="text-base font-bold">تخصيص الصلاحيات الفردية للمستخدم</h3><span className="font-mono text-xs font-bold bg-[#C5A059] text-[#4A0E17] px-2 py-0.5 rounded">{user.badgeNumber}</span></div>
              <p className="text-xs text-amber-100/75 mt-0.5">المستخدم: <strong>{user.name}</strong> ({user.title}) – الدور: <strong>{ROLE_CONFIGS[user.role]?.label}</strong></p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="bg-amber-50 px-5 py-3 border-b border-amber-200/80 flex items-center justify-between text-[11px] text-amber-900">
          <div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-[#C5A059] shrink-0" /><span>الصلاحيات القسمية تؤثر على المستخدم داخل القسم المحدد فقط، ولا تغيّر صلاحيات الأقسام الأخرى.</span></div>
          <button type="button" onClick={handleReset} className="text-[#58141E] underline font-bold shrink-0 mr-2">استعادة افتراضي النطاق</button>
        </div>

        <div className="px-5 pt-4 flex flex-wrap gap-2 border-b border-stone-100">
          {(Object.keys(SCOPE_LABELS) as PermissionScope[]).map((item) => (
            <button key={item} type="button" onClick={() => setScope(item)} className={`px-3 py-2 rounded-t-xl font-bold border border-b-0 ${scope === item ? 'bg-[#58141E] text-white border-[#58141E]' : 'bg-stone-50 text-stone-600 border-stone-200'}`}>
              {SCOPE_LABELS[item]}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {Object.entries(groups).map(([group, keys]) => (
            <div key={group} className="space-y-2">
              <h4 className="font-bold text-stone-900 text-xs border-b border-stone-200 pb-1 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-[#58141E]" />{group}</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {keys.map((permKey) => {
                  const info = PERMISSION_LABELS[permKey];
                  const isRoleDefault = Boolean(roleDefaults[permKey]);
                  const override = activePerms[permKey];
                  const effective = override !== undefined ? override : isRoleDefault;
                  return (
                    <div key={permKey} className={`p-3 rounded-xl border ${override !== undefined ? (override ? 'bg-emerald-50/70 border-emerald-300' : 'bg-rose-50/70 border-rose-300') : 'bg-stone-50 border-stone-200'}`}>
                      <div className="flex items-start justify-between gap-2"><div className="space-y-0.5"><span className="font-bold text-stone-900 text-xs block">{info.label}</span><span className="text-[10px] text-stone-500 block leading-tight">{info.desc}</span></div><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${override !== undefined ? (override ? 'bg-emerald-700 text-white' : 'bg-rose-700 text-white') : 'text-stone-500 bg-stone-200'}`}>{override !== undefined ? (override ? 'ممنوح فردياً' : 'مسحوب فردياً') : `افتراضي (${isRoleDefault ? 'ممنوح' : 'محظور'})`}</span></div>
                      <div className="mt-2.5 pt-2 border-t border-stone-200/60 flex items-center justify-between text-[11px]"><span className="text-stone-400 text-[10px]">الحالة: {effective ? 'مصرح' : 'غير مصرح'}</span><div className="flex items-center gap-1"><button type="button" onClick={() => handleToggle(permKey, true)} className={`px-2 py-0.5 rounded font-bold text-[10px] ${override === true ? 'bg-emerald-700 text-white' : 'bg-stone-200 text-stone-700'}`}>منح (+)</button><button type="button" onClick={() => handleToggle(permKey, false)} className={`px-2 py-0.5 rounded font-bold text-[10px] ${override === false ? 'bg-rose-700 text-white' : 'bg-stone-200 text-stone-700'}`}>سحب (-)</button>{override !== undefined && <button type="button" onClick={() => handleToggle(permKey, undefined)} className="px-2 py-0.5 rounded font-medium text-[10px] bg-stone-200 text-stone-600">إلغاء</button>}</div></div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="pt-4 border-t border-stone-100 flex items-center justify-between"><div className="text-[11px] text-stone-500">النطاق الحالي: {SCOPE_LABELS[scope]} — تطبيق فوري على الخادم وواجهات API.</div><div className="flex items-center gap-2"><button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-semibold">إلغاء</button><button type="submit" className="px-5 py-2 rounded-xl bg-[#58141E] text-white font-bold flex items-center gap-1.5"><Check className="w-4 h-4 text-[#C5A059]" />حفظ وتطبيق</button></div></div>
        </form>
      </div>
    </div>
  );
};
