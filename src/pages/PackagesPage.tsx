import {
  AlertCircle,
  Check,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  Smartphone,
} from 'lucide-react';
import { useEffect } from 'react';
import type { AppRoute } from '../components/AppShell';
import { ErrorRetryPanel } from '../components/DataStates';
import { useAuth } from '../context/AuthContext';
import { usePaystackCheckout } from '../hooks/usePaystackCheckout';
import { PACKAGE_PLANS, formatKes, type PaidPackageType } from '../types';

export function PackagesPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { firebaseUser, profile, needsEmailVerification } = useAuth();
  const {
    configStatus,
    loadingPackage,
    step,
    error,
    successMessage,
    startCheckout,
    verifyAndActivatePackage,
    getStepLabel,
    clearMessages,
  } = usePaystackCheckout();

  // Handle redirect callback if Paystack returns ?reference=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (ref && firebaseUser && firebaseUser.emailVerified) {
      const match = ref.match(/^ce_(primary|secondary|premium)_/);
      const pkg = (match?.[1] as PaidPackageType | undefined) || 'primary';
      verifyAndActivatePackage(ref, pkg)
        .then(() => {
          window.history.replaceState({}, '', '/packages');
        })
        .catch(() => {
          // Error surfaced by hook
        });
    }
  }, [firebaseUser?.uid, firebaseUser?.emailVerified]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Chagua Package yako
          </h1>
          <p className="mt-0.5 text-[14px] text-gray-600">
            Ada moja pekee ya kuanza · Task 2 kila siku saa 06:00 EAT · Lipa na M-Pesa, Card, au Bank.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-[12px] text-gray-600 font-medium">
          <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
          <span>Secured by Paystack</span>
        </div>
      </div>

      {configStatus && !configStatus.configured && (
        <div className="bg-white border border-amber-300 rounded p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-[13px] text-gray-800">
            <p className="font-semibold text-[#0A2540]">Paystack keys hazijawekwa bado</p>
            <p className="mt-0.5 text-gray-600">
              Weka <code className="font-mono text-[12px] bg-gray-100 px-1 py-0.5 rounded">PAYSTACK_PUBLIC_KEY</code> na{' '}
              <code className="font-mono text-[12px] bg-gray-100 px-1 py-0.5 rounded">PAYSTACK_SECRET_KEY</code> kwa{' '}
              <strong>Settings → Secrets</strong> kuwasha malipo ya M-Pesa & Card.
            </p>
          </div>
        </div>
      )}

      {needsEmailVerification && (
        <div className="bg-white border border-[#E5E7EB] rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-[13px] text-[#0A2540]">
            Verify email yako kwanza kabla ya kuwasha package kupitia Paystack.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/auth')}
            className="h-12 px-5 bg-[#0A2540] text-white text-[13px] font-semibold rounded hover:bg-[#133558] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Verify Email
          </button>
        </div>
      )}

      {error && (
        <ErrorRetryPanel
          title="Malipo ya Paystack hayakukamilika"
          message={error}
          onRetry={clearMessages}
        />
      )}

      {successMessage && (
        <div className="bg-white border border-[#1BB954] rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#1BB954] shrink-0 mt-0.5" />
            <p className="text-[13px] font-medium text-[#0A2540]">{successMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="h-12 px-5 bg-[#1BB954] text-white text-[13px] font-semibold rounded hover:bg-[#17A34A] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Fungua Dashboard
          </button>
        </div>
      )}

      {/* Paystack Live Progression Strip */}
      {loadingPackage && step !== 'idle' && (
        <div className="bg-white border border-[#E5E7EB] rounded px-4 py-3 flex items-center justify-between gap-3 text-[13px]">
          <div className="flex items-center gap-2 text-[#0A2540] font-medium">
            <Loader2 className="w-4 h-4 animate-spin text-[#0A2540]" />
            <span>{getStepLabel(loadingPackage, 'Processing...')}</span>
          </div>
          <span className="font-mono text-[12px] text-gray-500">
            Initializing · Waiting for M-Pesa · Verified
          </span>
        </div>
      )}

      {/* 3 Tier Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {PACKAGE_PLANS.map((plan) => {
          const isCurrent = profile?.packageType === plan.id;
          const isBuying = loadingPackage === plan.id;
          const isFeatured = plan.id === 'secondary';
          const buttonText = isCurrent
            ? 'Active Plan'
            : getStepLabel(plan.id, `Lipa ${formatKes(plan.feeKes)}`);

          return (
            <div
              key={plan.id}
              className={`bg-white rounded p-5 flex flex-col justify-between border ${
                isCurrent
                  ? 'border-[#1BB954]'
                  : isFeatured
                    ? 'border-[#0A2540]'
                    : 'border-[#E5E7EB]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-[17px] font-bold text-[#0A2540]">
                    {plan.name}
                  </h2>
                  {isCurrent ? (
                    <span className="text-[12px] font-semibold text-[#1BB954]">Active</span>
                  ) : isFeatured ? (
                    <span className="text-[12px] font-semibold text-[#0A2540]">Popular</span>
                  ) : null}
                </div>
                <p className="mt-0.5 text-[13px] text-gray-600">{plan.tagline}</p>

                <div className="mt-4 pb-4 border-b border-[#E5E7EB]">
                  <p className="font-mono text-[24px] font-bold text-[#0A2540] tabular-nums">
                    {formatKes(plan.feeKes)}
                  </p>
                  <p className="mt-1 font-mono text-[13px] font-semibold text-[#1BB954] tabular-nums">
                    {formatKes(plan.rewardPerTaskKes)} / task · {formatKes(plan.dailyEarningKes)} / day
                  </p>
                </div>

                <ul className="mt-4 space-y-2.5">
                  {plan.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[13px] text-gray-700">
                      <Check className="w-4 h-4 text-[#1BB954] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 space-y-2">
                <button
                  type="button"
                  disabled={isBuying || isCurrent}
                  onClick={() => startCheckout(plan.id, () => onNavigate('/auth'))}
                  className={`w-full h-12 px-4 rounded text-[14px] font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    isCurrent
                      ? 'bg-[#F9FAFB] text-[#1BB954] border border-[#1BB954]'
                      : 'bg-[#0A2540] text-white hover:bg-[#133558]'
                  }`}
                >
                  {isBuying && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{buttonText}</span>
                </button>
                <p className="text-[11px] text-gray-500 font-mono">
                  M-PESA · Visa / Mastercard · Bank · Secured by Paystack
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tariff & Channel Comparison Table */}
      <section className="bg-white border border-[#E5E7EB] rounded p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
          <div>
            <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
              Tariff Matrix & Payment Rails
            </h2>
            <p className="text-[13px] text-gray-600">
              Daily task allocation na kiwango cha malipo kwa kila tier.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[12px] font-medium text-gray-600">
            <span className="inline-flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#1BB954]" />
              M-Pesa Express
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#0A2540]" />
              Card & Bank
            </span>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] text-[12px] text-gray-500">
                <th className="py-2.5 pr-4 font-medium">Package</th>
                <th className="py-2.5 px-4 font-medium text-right">Fee</th>
                <th className="py-2.5 px-4 font-medium text-right">Tasks / Day</th>
                <th className="py-2.5 px-4 font-medium text-right">Pay / Task</th>
                <th className="py-2.5 pl-4 font-medium text-right">30-Day Cap</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB]">
              {PACKAGE_PLANS.map((plan) => (
                <tr key={plan.id} className="hover:bg-[#F9FAFB]">
                  <td className="py-3 pr-4 font-semibold text-[#0A2540]">{plan.name}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0A2540]">
                    {formatKes(plan.feeKes)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-700">
                    {plan.dailyTasks}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1BB954] font-semibold">
                    {formatKes(plan.rewardPerTaskKes)}
                  </td>
                  <td className="py-3 pl-4 text-right font-mono tabular-nums text-[#0A2540] font-semibold">
                    {formatKes(plan.monthlyPotentialKes)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
