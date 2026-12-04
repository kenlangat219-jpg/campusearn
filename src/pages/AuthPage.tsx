import { AlertCircle, CheckCircle2, Loader2, Lock, MailCheck } from 'lucide-react';
import { useState } from 'react';
import type { AppRoute } from '../components/AppShell';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useAuth } from '../context/AuthContext';
import { KENYAN_UNIVERSITIES } from '../types';

export function AuthPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const {
    firebaseUser,
    needsEmailVerification,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    refreshVerificationState,
    sendPasswordReset,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [campus, setCampus] = useState(KENYAN_UNIVERSITIES[0]);
  const [mpesaNumber, setMpesaNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorAction, setErrorAction] = useState<'switch_to_login' | 'enable_email_provider' | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function formatAuthError(err: unknown): {
    message: string;
    action: 'switch_to_login' | 'enable_email_provider' | null;
  } {
    const code = (err as { code?: string })?.code || '';
    const raw = err instanceof Error ? err.message : 'Authentication error.';

    if (code === 'auth/email-already-in-use' || raw.includes('email-already-in-use')) {
      return {
        message:
          'Email hii tayari imesajiliwa. Ingia na password yako, au bonyeza Continue with Google.',
        action: 'switch_to_login',
      };
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      raw.includes('invalid-credential')
    ) {
      return {
        message:
          'Email au password si sahihi. Kama ulitumia Google awali, tumia Continue with Google au Forgot Password.',
        action: null,
      };
    }
    if (code === 'auth/operation-not-allowed' || raw.includes('operation-not-allowed')) {
      return {
        message:
          'Email/Password login haijawashwa kwenye Firebase Console bado. Tumia Sign in with Google (inafanya kazi sasa hivi), au washa Email/Password kwenye Firebase Console.',
        action: 'enable_email_provider',
      };
    }
    if (code === 'auth/unauthorized-domain' || raw.includes('unauthorized-domain')) {
      return {
        message:
          'Domain hii haijaongezwa kwa Firebase Authentication Authorized domains.',
        action: null,
      };
    }
    if (code === 'auth/popup-closed-by-user' || raw.includes('popup-closed-by-user')) {
      return {
        message: 'Google sign-in popup ilifungwa kabla ya kumaliza.',
        action: null,
      };
    }
    if (code === 'auth/weak-password' || raw.includes('weak-password')) {
      return { message: 'Password lazima iwe na angalau herufi 6.', action: null };
    }
    if (code === 'auth/too-many-requests' || raw.includes('too-many-requests')) {
      return { message: 'Umejaribu mara nyingi sana. Subiri dakika moja kisha jaribu tena.', action: null };
    }
    return { message: raw, action: null };
  }

  if (firebaseUser && !needsEmailVerification) {
    return (
      <div className="max-w-md space-y-4">
        <div className="bg-white border border-[#E5E7EB] rounded p-6 space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#1BB954] shrink-0 mt-0.5" />
            <div>
              <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
                Umeingia kwenye akaunti
              </h1>
              <p className="mt-0.5 text-[13px] font-mono text-gray-600">{firebaseUser.email}</p>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="w-full h-12 px-4 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
            >
              Fungua Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/packages')}
              className="w-full h-12 px-4 bg-white border border-[#E5E7EB] text-[#0A2540] text-[14px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
            >
              Angalia Packages
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (needsEmailVerification && firebaseUser) {
    return (
      <div className="max-w-md">
        <div className="bg-white border border-[#E5E7EB] rounded p-6 space-y-4">
          <div className="flex items-start gap-3">
            <MailCheck className="w-5 h-5 text-[#0A2540] shrink-0 mt-0.5" />
            <div>
              <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
                Verify email kuwasha wallet
              </h1>
              <p className="mt-1 text-[14px] text-gray-600 leading-snug">
                Tumetuma link ya uthibitisho kwa <strong className="text-[#0A2540]">{firebaseUser.email}</strong>. Fungua email yako kisha ubonyeze button hapa chini.
              </p>
            </div>
          </div>

          {info && (
            <p className="p-3 bg-[#F9FAFB] border border-[#1BB954] rounded text-[13px] text-[#0A2540]">
              {info}
            </p>
          )}
          {error && (
            <p className="p-3 bg-white border border-red-300 rounded text-[13px] text-red-700">
              {error}
            </p>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                setError(null);
                try {
                  const ok = await refreshVerificationState();
                  if (ok) {
                    onNavigate('/');
                  } else {
                    setError('Email bado haijathibitishwa. Angalia inbox au spam folder.');
                  }
                } catch (err: unknown) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Imeshindwa kuthibitisha akaunti. Jaribu tena.'
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              className="w-full h-12 px-4 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Checking...' : 'Nimeverify — Endelea'}
            </button>
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  await resendVerificationEmail();
                  setInfo('Link nyingine imetumwa kwa email yako.');
                } catch (err: unknown) {
                  const formatted = formatAuthError(err);
                  setError(formatted.message);
                }
              }}
              className="w-full h-12 px-4 bg-white border border-[#E5E7EB] text-[#0A2540] text-[14px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
            >
              Tuma Link Tena
            </button>
          </div>
        </div>
      </div>
    );
  }

  async function handleGoogle() {
    setError(null);
    setErrorAction(null);
    setInfo(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
      onNavigate('/');
    } catch (err: unknown) {
      const formatted = formatAuthError(err);
      setError(formatted.message);
      setErrorAction(formatted.action);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setErrorAction(null);
    setInfo(null);
    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await sendPasswordReset(email);
        setInfo(
          `Link ya kubadilisha password imetumwa kwa ${email.trim()}. Angalia inbox au spam folder kisha uingie.`
        );
      } else if (mode === 'login') {
        await signInWithEmail(email, password);
        onNavigate('/');
      } else {
        if (!name.trim() || !mpesaNumber.trim()) {
          setError('Weka jina kamili na namba ya Safaricom M-Pesa.');
          setSubmitting(false);
          return;
        }
        await signUpWithEmail({ name, email, password, campus, mpesaNumber });
      }
    } catch (err: unknown) {
      const formatted = formatAuthError(err);
      setError(formatted.message);
      setErrorAction(formatted.action);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-md space-y-4">
      <div className="bg-white border border-[#E5E7EB] rounded p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E5E7EB]">
          <div>
            <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
              {mode === 'reset'
                ? 'Rudisha Password'
                : mode === 'login'
                  ? 'Ingia CampusEarn'
                  : 'Fungua Akaunti ya Student'}
            </h1>
            <p className="mt-0.5 text-[13px] text-gray-600">
              {mode === 'reset'
                ? 'Weka email yako upate link ya kubadilisha password.'
                : 'Simamia task za leo, balance yako, na M-Pesa payouts.'}
            </p>
          </div>
          <Lock className="w-4 h-4 text-[#1BB954] shrink-0" />
        </div>

        <div className="mt-4">
          <GoogleSignInButton onClick={handleGoogle} disabled={submitting} />
        </div>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E5E7EB]" />
          <span className="text-[12px] text-gray-400">au tumia email</span>
          <div className="h-px flex-1 bg-[#E5E7EB]" />
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-[#F9FAFB] border border-[#E5E7EB] rounded mb-4">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
              setErrorAction(null);
              setInfo(null);
            }}
            className={`h-10 text-[13px] font-semibold rounded cursor-pointer ${
              mode === 'login' ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
              setErrorAction(null);
              setInfo(null);
            }}
            className={`h-10 text-[13px] font-semibold rounded cursor-pointer ${
              mode === 'signup' ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
            }`}
          >
            Register
          </button>
        </div>

        {info && (
          <div className="mb-4 p-3 bg-[#F9FAFB] border border-[#1BB954] rounded text-[13px] text-[#0A2540]">
            {info}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-white border border-red-300 rounded text-[13px] text-red-700 space-y-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
            {errorAction === 'switch_to_login' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setErrorAction(null);
                  }}
                  className="h-10 px-3.5 bg-[#0A2540] text-white text-[12px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
                >
                  Switch to Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                    setErrorAction(null);
                  }}
                  className="h-10 px-3.5 bg-white border border-[#E5E7EB] text-[#0A2540] text-[12px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
                >
                  Forgot Password
                </button>
              </div>
            )}
            {errorAction === 'enable_email_provider' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogle}
                  className="h-10 px-3.5 bg-[#0A2540] text-white text-[12px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
                >
                  Use Google Sign-In Now
                </button>
                <a
                  href="https://console.firebase.google.com/project/magnetic-portfolio-c07pf/authentication/providers"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-10 px-3.5 bg-white border border-[#E5E7EB] text-[#0A2540] text-[12px] font-semibold rounded hover:bg-gray-50 inline-flex items-center"
                >
                  Enable in Firebase Console
                </a>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-[12px] font-medium text-gray-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Faith Wanjiku"
                  className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium text-gray-700 mb-1">University / College</label>
                <select
                  value={campus}
                  onChange={(e) => setCampus(e.target.value)}
                  className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white focus:outline-none focus:border-[#0A2540]"
                >
                  {KENYAN_UNIVERSITIES.map((uni) => (
                    <option key={uni} value={uni}>
                      {uni}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium text-gray-700 mb-1">Safaricom M-Pesa Number</label>
                <input
                  type="tel"
                  required
                  value={mpesaNumber}
                  onChange={(e) => setMpesaNumber(e.target.value)}
                  placeholder="0712345678"
                  className="w-full h-11 px-3 text-[14px] font-mono border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-[12px] font-medium text-gray-700 mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@students.uonbi.ac.ke"
              className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[12px] font-medium text-gray-700">Password</label>
                {mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setError(null);
                      setErrorAction(null);
                      setInfo(null);
                    }}
                    className="text-[12px] font-semibold text-[#0A2540] hover:underline cursor-pointer"
                  >
                    Forgot Password
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 px-4 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {mode === 'reset'
                ? 'Send Password Reset Link'
                : mode === 'login'
                  ? 'Ingia Akaunti'
                  : 'Fungua Akaunti'}
            </span>
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setInfo(null);
              }}
              className="w-full h-10 text-[13px] font-semibold text-gray-600 hover:text-[#0A2540] cursor-pointer"
            >
              Rudi kwa Sign In
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
