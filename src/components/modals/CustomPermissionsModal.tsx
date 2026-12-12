import React, { useState } from 'react';
import { X, ShieldCheck, Check, AlertTriangle, KeyRound, Sparkles } from 'lucide-react';
import { User, PermissionKey } from '../../types';
import { ROLE_CONFIGS, PERMISSION_LABELS, hasUserPermission } from '../../utils/permissionGuard';

interface CustomPermissionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSavePermissions: (userId: string, customPermissions: Partial<Record<PermissionKey, boolean>>) => void;
}

export const CustomPermissionsModal: React.FC<CustomPermissionsModalProps> = ({
  isOpen,
  onClose,
  user,
  onSavePermissions,
}) => {
  if (!isOpen || !user) return null;

  const roleDefaults = ROLE_CONFIGS[user.role]?.defaultPermissions || {};
  const [customPerms, setCustomPerms] = useState<Partial<Record<PermissionKey, boolean>>>(
    user.customPermissions || {}
  );

  const allPermissions = Object.keys(PERMISSION_LABELS) as PermissionKey[];

  // Group by category
  const groups: Record<string, PermissionKey[]> = {};
  allPermissions.forEach((key) => {
    const grp = PERMISSION_LABELS[key].group;
    if (!groups[grp]) groups[grp] = [];
    groups[grp].push(key);
  });

  const handleToggle = (key: PermissionKey, value: boolean | undefined) => {
    const updated = { ...customPerms };
    if (value === undefined) {
      delete updated[key];
    } else {
      updated[key] = value;
    }
    setCustomPerms(updated);
  };

  const handleResetToDefault = () => {
    setCustomPerms({});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSavePermissions(user.id, customPerms);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh] text-xs">
        {/* Header */}
        <div className="bg-[#58141E] text-white p-4 sm:p-5 flex items-center justify-between border-b border-[#8B2635]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C5A059]/20 border border-[#C5A059]/40 flex items-center justify-center text-amber-200">
              <KeyRound className="w-5 h-5 text-[#C5A059]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white">تخصيص الصلاحيات الفردية للمستخدم</h3>
                <span className="font-mono text-xs font-bold bg-[#C5A059] text-[#4A0E17] px-2 py-0.5 rounded">
                  {user.badgeNumber}
                </span>
              </div>
              <p className="text-xs text-amber-100/75 mt-0.5">
                المستخدم: <strong>{user.name}</strong> ({user.title}) – الدور: <strong>{ROLE_CONFIGS[user.role]?.label}</strong>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-white/70 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notice on Individual Customization */}
        <div className="bg-amber-50 px-5 py-3 border-b border-amber-200/80 flex items-center justify-between text-[11px] text-amber-900">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#C5A059] shrink-0" />
            <span>
              أي تعديل يتم هنا يخص هذا المستخدم بعينه دون التأثير على بقية المستخدمين حاملي الدور ذاته ({ROLE_CONFIGS[user.role]?.label}).
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetToDefault}
            className="text-[#58141E] underline font-bold shrink-0 mr-2"
          >
            استعادة الافتراضي
          </button>
        </div>

        {/* Body Form */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {Object.entries(groups).map(([grpName, keys]) => (
            <div key={grpName} className="space-y-2">
              <h4 className="font-bold text-stone-900 text-xs border-b border-stone-200 pb-1 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#58141E]" />
                <span>{grpName}</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {keys.map((permKey) => {
                  const info = PERMISSION_LABELS[permKey];
                  const isRoleDefault = Boolean(roleDefaults[permKey]);
                  const override = customPerms[permKey];
                  const effective = override !== undefined ? override : isRoleDefault;

                  return (
                    <div
                      key={permKey}
                      className={`p-3 rounded-xl border transition-all ${
                        override !== undefined
                          ? override
                            ? 'bg-emerald-50/70 border-emerald-300'
                            : 'bg-rose-50/70 border-rose-300'
                          : 'bg-stone-50 border-stone-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <span className="font-bold text-stone-900 text-xs block">{info.label}</span>
                          <span className="text-[10px] text-stone-500 block leading-tight">{info.desc}</span>
                        </div>

                        {/* Status Chip */}
                        <div className="shrink-0 flex items-center gap-1">
                          {override !== undefined ? (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                override
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-rose-700 text-white'
                              }`}
                            >
                              {override ? 'ممنوح فردياً' : 'مسحوب فردياً'}
                            </span>
                          ) : (
                            <span className="text-[10px] text-stone-500 bg-stone-200 px-1.5 py-0.5 rounded">
                              افتراضي ({isRoleDefault ? 'ممنوح' : 'محظور'})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Tri-state buttons: Grant | Revoke | Role Default */}
                      <div className="mt-2.5 pt-2 border-t border-stone-200/60 flex items-center justify-between text-[11px]">
                        <span className="text-stone-400 text-[10px]">الحالة الفعالة: {effective ? 'مصرح' : 'غير مصرح'}</span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleToggle(permKey, true)}
                            className={`px-2 py-0.5 rounded font-bold text-[10px] transition-colors ${
                              override === true
                                ? 'bg-emerald-700 text-white'
                                : 'bg-stone-200 text-stone-700 hover:bg-emerald-100'
                            }`}
                          >
                            منح (+)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggle(permKey, false)}
                            className={`px-2 py-0.5 rounded font-bold text-[10px] transition-colors ${
                              override === false
                                ? 'bg-rose-700 text-white'
                                : 'bg-stone-200 text-stone-700 hover:bg-rose-100'
                            }`}
                          >
                            سحب (-)
                          </button>
                          {override !== undefined && (
                            <button
                              type="button"
                              onClick={() => handleToggle(permKey, undefined)}
                              className="px-2 py-0.5 rounded font-medium text-[10px] bg-stone-200 text-stone-600 hover:bg-stone-300"
                              title="استعادة افتراضي الدور"
                            >
                              إلغاء التخصيص
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <div className="pt-4 border-t border-stone-100 flex items-center justify-between">
            <div className="text-[11px] text-stone-500">
              تطبيق فوري على الخادم وواجهات API بمجرد الحفظ.
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-stone-200 text-stone-600 font-semibold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] text-white font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Check className="w-4 h-4 text-[#C5A059]" />
                <span>حفظ وتطبيق الصلاحيات الفردية</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
