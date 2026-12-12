import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  AlertTriangle,
  Scale,
  Building,
  KeyRound,
  FileCheck2,
  ArrowLeft,
  Info,
  Landmark,
  Briefcase,
} from 'lucide-react';
import { JudicialEmblem } from './JudicialEmblem';
import { User, UserRole, SectionCode } from '../types';
import { api } from '../api/client';
import { SECTION_DEFINITIONS, getPrimarySection } from '../utils/permissionGuard';

interface LoginPageProps {
  onLoginAsRole: (email: string, role: UserRole, password: string) => Promise<void>;
}

type LoginOption = Pick<User, 'id' | 'name' | 'title' | 'role' | 'email' | 'primarySection' | 'sectionScopes'>;

export const LoginPage: React.FC<LoginPageProps> = ({ onLoginAsRole }) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('attorney_general');
  const [username, setUsername] = useState('');
  const [loginOptions, setLoginOptions] = useState<LoginOption[]>([]);
  const [optionsError, setOptionsError] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    api.getLoginOptions()
      .then((res) => {
        setLoginOptions(res.users);
        const firstUser = res.users[0];
        if (firstUser) {
          setUsername(firstUser.email);
          setSelectedRole(firstUser.role);
        }
      })
      .catch(() => {
        setOptionsError('تعذر تحميل أسماء المستخدمين من قاعدة البيانات. يمكنك إدخال البريد المؤسسي يدوياً.');
      });
  }, []);

  const roleMetadata: {
    role: UserRole;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      role: 'attorney_general',
      title: 'النائب العام',
      desc: 'الاطلاع على المعاملات الواردة ذات الأهمية، والتأشير والتوجيه القضائي',
      icon: Scale,
    },
    {
      role: 'dept_head',
      title: 'مدير القسم',
      desc: 'مراجعة وتدقيق القيود، التوجيه الداخلي للموظفين، والاعتماد الإداري',
      icon: Building,
    },
    {
      role: 'finance_general_manager',
      title: 'مدير عام الشئون المالية',
      desc: 'إدارة معاملات الشئون المالية وسريتها بشكل معزول',
      icon: Landmark,
    },
    {
      role: 'prosecution_general_manager',
      title: 'مدير عام إدارة النيابات',
      desc: 'إدارة معاملات إدارة النيابات وسريتها بشكل معزول',
      icon: Briefcase,
    },
    {
      role: 'clerk',
      title: 'الموظف (مأمور القيد)',
      desc: 'استلام البريد وقيد ومعالجة المعاملات داخل القسم المحدد فقط',
      icon: FileCheck2,
    },
    {
      role: 'admin',
      title: 'مدير النظام',
      desc: 'إدارة المستخدمين والأقسام والصلاحيات، إعدادات الترقيم، ومراقبة النظام',
      icon: KeyRound,
    },
  ];

  const resolveSectionLabel = (user: Partial<LoginOption>): string => {
    if (user.role === 'admin' || user.role === 'attorney_general') {
      return 'الإشراف العام (3 أقسام)';
    }
    const sec: SectionCode = getPrimarySection(user as User);
    return SECTION_DEFINITIONS[sec]?.label || 'وارد الأوليات';
  };

  const roleProfiles = loginOptions.length
    ? loginOptions.map((user) => ({
        ...user,
        ...(roleMetadata.find((meta) => meta.role === user.role) || roleMetadata[0]),
        person: `${user.name} — ${user.title}`,
        sectionBadge: resolveSectionLabel(user),
      }))
    : roleMetadata.slice(0, 4).map((meta) => ({
        ...meta,
        id: meta.role,
        person: 'جاري تحميل بيانات المستخدم من قاعدة البيانات...',
        email: '',
        sectionBadge: '',
      }));

  const handleRoleCardClick = (email: string, role: UserRole) => {
    setSelectedRole(role);
    setUsername(email);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setLoginError('');
    if (!password) {
      setLoginError('كلمة المرور مطلوبة لتسجيل الدخول.');
      return;
    }
    setIsSubmitting(true);
    try {
      await onLoginAsRole(username, selectedRole, password);
    } catch (err: any) {
      setLoginError(err?.message || 'تعذر تسجيل الدخول. تحقق من البيانات وحاول مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F6F3] flex flex-col justify-between relative overflow-hidden font-sans">
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#58141E_1px,transparent_1px)] [background-size:20px_20px]" />

      <header className="w-full bg-[#58141E] text-white py-2.5 px-4 sm:px-8 border-b border-[#C5A059]/40 shadow-sm flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#C5A059]" />
          <span className="font-bold">الجمهورية – السلطة القضائية المستقلة</span>
        </div>
        <div className="text-amber-200/90 font-medium hidden sm:block">
          بوابة الأنظمة والأقسام الإدارية المعزولة
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-4xl bg-white rounded-2xl shadow-xl border border-stone-200/90 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 bg-gradient-to-br from-[#4A0E17] via-[#58141E] to-[#380B12] text-white p-6 sm:p-8 flex flex-col justify-between border-b lg:border-b-0 lg:border-l border-[#8B2635]/40 relative">
            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <JudicialEmblem variant="gold" size="lg" subtitle="مكتب معالي النائب العام" />
              </div>

              <div>
                <span className="inline-block px-2.5 py-1 rounded bg-[#C5A059]/20 border border-[#C5A059]/50 text-amber-200 text-xs font-semibold mb-2">
                  نظام إدارة الوارد والمعاملات
                </span>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-snug">
                  بوابة الأقسام الإدارية الثلاثة
                </h2>
                <p className="text-xs text-amber-100/75 leading-relaxed mt-2">
                  نظام موحد يفصل فصلاً كاملاً بين وارد الأوليات، والشئون المالية، وإدارة النيابات من حيث السجلات والمرفقات والتقارير والصلاحيات.
                </p>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="text-xs font-bold text-amber-200 flex items-center justify-between">
                  <span>الحسابات المعتمدة:</span>
                  <span className="text-[10px] text-stone-300 font-normal">اختر حساباً للتعبئة</span>
                </div>
                <div className="grid grid-cols-1 gap-2 max-h-64 overflow-y-auto pl-1">
                  {roleProfiles.map((item) => {
                    const isSelected = item.email ? username === item.email : selectedRole === item.role;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => item.email && handleRoleCardClick(item.email, item.role)}
                        disabled={!item.email}
                        className={`text-right p-2.5 rounded-xl border text-xs transition-all flex items-start gap-2.5 ${
                          isSelected
                            ? 'bg-[#C5A059]/20 border-[#C5A059] text-white shadow-sm ring-1 ring-[#C5A059]/50'
                            : 'bg-white/5 border-white/10 text-stone-200 hover:bg-white/10'
                        } ${!item.email ? 'opacity-60 cursor-wait' : ''}`}
                      >
                        <div
                          className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                            isSelected ? 'bg-[#C5A059] text-[#4A0E17]' : 'bg-white/10 text-amber-200'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-white text-xs truncate">{item.title}</span>
                            {item.sectionBadge && (
                              <span className="text-[10px] bg-white/15 text-amber-100 px-1.5 py-0.5 rounded shrink-0">
                                {item.sectionBadge}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-amber-100/70 truncate mt-0.5">{item.person}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {optionsError && (
                  <p className="text-[11px] text-amber-200/80 leading-relaxed">{optionsError}</p>
                )}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 text-[11px] text-amber-200/80 flex items-start gap-2">
              <Info className="w-4 h-4 text-[#C5A059] shrink-0 mt-0.5" />
              <span>
                يُوجّه كل مستخدم تلقائياً بعد الدخول إلى واجهات وجداول القسم المرتبط بحسابه فقط.
              </span>
            </div>
          </div>

          <div className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-6 pb-3 border-b border-stone-100">
                <div>
                  <h3 className="text-lg font-bold text-stone-900">تسجيل الدخول الإداري</h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    أدخل البريد المؤسسي وكلمة المرور المعتمدة للوصول إلى قسمك
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-[#58141E] flex items-center justify-center font-bold">
                  <Lock className="w-5 h-5 text-[#C5A059]" />
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                    اسم المستخدم / البريد المؤسسي
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      required
                      className="w-full text-left pl-3 pr-10 py-2.5 text-xs bg-stone-50/50 border border-stone-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/30 focus:border-[#58141E] transition-all font-mono"
                      placeholder="name@prosecution.gov"
                      dir="ltr"
                    />
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-stone-400">
                      <UserIcon className="w-4 h-4" />
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-stone-700">
                      كلمة المرور المشفرة
                    </label>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      className="w-full text-left pl-10 pr-10 py-2.5 text-xs bg-stone-50/50 border border-stone-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/30 focus:border-[#58141E] transition-all font-mono"
                      placeholder="••••••••••••"
                      dir="ltr"
                    />
                    <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-stone-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 left-0 pl-3 flex items-center text-stone-400 hover:text-stone-600"
                      aria-label="تبديل إظهار كلمة المرور"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-stone-600">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-300 text-[#58141E] focus:ring-[#58141E]"
                    />
                    <span>حفظ الجلسة على هذا الجهاز المعتمد</span>
                  </label>
                  <span className="text-[11px] text-stone-400">تشديد التحقق الأمني</span>
                </div>

                {loginError && (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold leading-relaxed text-rose-800"
                  >
                    {loginError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full mt-2 py-3 px-4 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] disabled:cursor-wait disabled:opacity-70 text-white font-bold text-xs shadow-md shadow-[#58141E]/20 hover:shadow-lg transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
                >
                  <ShieldCheck className="w-4 h-4 text-[#C5A059]" />
                  <span>{isSubmitting ? 'جارٍ التحقق من بيانات الدخول...' : 'دخول النظام ومتابعة القسم'}</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </form>
            </div>

            <div className="mt-6 pt-4 border-t border-stone-100">
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200/60 text-[11px] text-amber-900 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>تنبيه قضائي ونظامي:</strong> هذا النظام مخصص لتقييد وتداول المعاملات الرسمية للنيابة العامة. يحظر الوصول لغير المصرح لهم أو تجاوز نطاق القسم، وتخضع كافة العمليات للتسجيل والتدقيق الآلي الصارم.
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full py-3 px-4 text-center text-xs text-stone-500 border-t border-stone-200/60 bg-white">
        النيابة العامة – مكتب معالي النائب العام © 2026 م / 1448 هـ. جميع الحقوق محفوظة للسلطة القضائية.
      </footer>
    </div>
  );
};
