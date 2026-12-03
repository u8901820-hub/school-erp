import React, { useState } from 'react';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useErp } from '../context/ErpContext.tsx';

export const SignInGate: React.FC = () => {
  const { signInWithGoogle } = useErp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete sign-in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-slate-950">
      <div className="lg:col-span-7 relative min-h-[320px] lg:min-h-screen overflow-hidden bg-slate-900">
        {!imgError ? (
          <img
            src="/src/assets/images/campus_aerial_banner_1796296290305.jpg"
            alt="Academia Nova Campus Courtyard"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-slate-950/20 flex flex-col justify-end p-8 lg:p-14">
          <div className="max-w-xl">
            <p className="text-xs font-medium text-slate-300 tracking-wide">
              Multi-School Operations · Automated Scheduling · Academic Intelligence
            </p>
            <h1 className="mt-3 text-3xl lg:text-4xl font-semibold text-white tracking-tight text-balance">
              Academia Nova School ERP
            </h1>
            <p className="mt-3 text-sm text-slate-200 leading-relaxed">
              Unified tenant-isolated operations for admissions, student records, constraint-based timetable generation,
              attendance automation, examinations, finance, payroll, transport, library, and parent portals.
            </p>
            <div className="mt-6 flex flex-wrap gap-6 text-xs text-slate-300 tabular-nums">
              <span>16 Core Modules</span>
              <span aria-hidden="true">·</span>
              <span>11 Role Portals</span>
              <span aria-hidden="true">·</span>
              <span>Zero-Conflict Solver</span>
            </div>
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 flex items-center justify-center p-8 lg:p-14 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800">
        <div className="w-full max-w-md">
          <div className="flex items-center gap-3.5 mb-8">
            <img
              src="/src/assets/images/erp_campus_crest_1796296288485.jpg"
              alt="Academia Nova Crest"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
            />
            <div>
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100">Academia Nova ERP</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Enterprise Campus Workspace</div>
            </div>
          </div>

          <h2 className="text-2xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            Sign in to your campus workspace
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Authenticate with your verified Google account to provision or access your multi-school ERP tenant.
          </p>

          {error && (
            <div className="mt-4 p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            disabled={loading}
            className="mt-6 w-full flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-medium rounded-lg bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            {loading ? 'Authenticating...' : 'Continue with Google'}
            <ArrowRight className="w-4 h-4" />
          </button>

          <div className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Strict multi-school tenant isolation & role-based permissions</span>
            </div>
            <div>
              First sign-in automatically provisions two sample campuses, academic calendar, staff, students, and
              baseline schedules so every module is live immediately.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
