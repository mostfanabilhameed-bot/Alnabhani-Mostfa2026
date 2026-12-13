import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { JudicialEmblem } from './JudicialEmblem';

interface LoginPageProps {
  onLogin: (username: string, password: string) => Promise<void>;
}

export const LoginPage: React.FC<LoginPageProps> = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setLoginError('');

    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setLoginError('يرجى إدخال اسم المستخدم.');
      return;
    }
    if (!password) {
      setLoginError('يرجى إدخال كلمة المرور.');
      return;
    }

    setIsSubmitting(true);
    try {
      await onLogin(cleanUsername, password);
    } catch (err: any) {
      setLoginError(err?.message || 'تعذر تسجيل الدخول. تحقق من اسم المستخدم وكلمة المرور.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F6F3] flex flex-col justify-between relative overflow-hidden font-sans" dir="rtl">
      <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[radial-gradient(#58141E_1px,transparent_1px)] [background-size:20px_20px]" />

      <header className="w-full bg-[#58141E] text-white py-2.5 px-4 sm:px-8 border-b border-[#C5A059]/40 shadow-sm flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#C5A059]" />
          <span className="font-bold">النيابة العامة – مكتب معالي النائب العام</span>
        </div>
        <div className="text-amber-200/90 font-medium hidden sm:block">
          بوابة تسجيل الدخول المؤمنة
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-stone-200/90 overflow-hidden">
          <div className="bg-gradient-to-br from-[#4A0E17] via-[#58141E] to-[#380B12] text-white px-6 py-6 border-b border-[#8B2635]/40">
            <div className="flex items-center justify-between gap-3">
              <JudicialEmblem variant="gold" size="md" subtitle="نظام إدارة الوارد والمعاملات" />
              <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#C5A059]/40 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#C5A059]" />
              </div>
            </div>
            <h1 className="text-lg font-bold tracking-tight text-white mt-4">
              تسجيل الدخول للنظام
            </h1>
            <p className="text-xs text-amber-100/80 mt-1">
              أدخل اسم المستخدم وكلمة المرور للوصول إلى قسمك وصلاحياتك
            </p>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-username" className="block text-xs font-semibold text-stone-700 mb-1.5">
                  اسم المستخدم
                </label>
                <div className="relative">
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    dir="auto"
                    placeholder="أدخل اسم المستخدم"
                    className="w-full pr-10 pl-3 py-2.5 text-xs bg-stone-50/60 border border-stone-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/30 focus:border-[#58141E] transition-all"
                  />
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-stone-400">
                    <UserIcon className="w-4 h-4" />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-xs font-semibold text-stone-700 mb-1.5">
                  كلمة المرور
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    dir="auto"
                    placeholder="أدخل كلمة المرور"
                    className="w-full pr-10 pl-10 py-2.5 text-xs bg-stone-50/60 border border-stone-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#58141E]/30 focus:border-[#58141E] transition-all"
                  />
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-stone-400">
                    <Lock className="w-4 h-4" />
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 left-0 pl-3 flex items-center text-stone-400 hover:text-stone-600"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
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
                className="w-full py-3 px-4 rounded-xl bg-[#58141E] hover:bg-[#4A0E17] disabled:cursor-wait disabled:opacity-70 text-white font-bold text-xs shadow-md shadow-[#58141E]/20 hover:shadow-lg transition-all flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                <ShieldCheck className="w-4 h-4 text-[#C5A059]" />
                <span>{isSubmitting ? 'جارٍ التحقق...' : 'تسجيل الدخول'}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </form>

            <div className="pt-3 border-t border-stone-100">
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/70 border border-amber-200/60 text-[11px] text-amber-900 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  الوصول مقتصر على الحسابات المعتمدة من الإدارة، وتخضع كافة العمليات للتسجيل والتدقيق الأمني.
                </span>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="w-full py-3 px-4 text-center text-xs text-stone-500 border-t border-stone-200/60 bg-white">
        النيابة العامة – مكتب معالي النائب العام © 2026 م / 1448 هـ
      </footer>
    </div>
  );
};
