import {
  ArrowUpRight,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Lock,
  Send,
  Smartphone,
  Wallet,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import type { AppRoute } from '../components/AppShell';
import {
  EmptyStatePanel,
  ErrorRetryPanel,
  SkeletonCardList,
  SkeletonTableRows,
} from '../components/DataStates';
import { useAuth } from '../context/AuthContext';
import { db, ensureFreshVerifiedToken } from '../firebase';
import {
  formatEAT,
  formatKes,
  formatTxCode,
  getTodayEATDate,
  PACKAGE_PLANS,
  type PaymentRecord,
  type PayoutRecord,
  type StudentTask,
} from '../types';

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

type WithdrawStep = 'idle' | 'initializing' | 'waiting_mpesa' | 'verified' | 'error';

export function DashboardPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const {
    firebaseUser,
    profile,
    authReady,
    profileLoading,
    needsEmailVerification,
  } = useAuth();

  const [tasks, setTasks] = useState<StudentTask[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);

  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
  const [proofNotes, setProofNotes] = useState<Record<string, string>>({});
  const [submittingTaskId, setSubmittingTaskId] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);

  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawStep, setWithdrawStep] = useState<WithdrawStep>('idle');
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawReceipt, setWithdrawReceipt] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !firebaseUser || needsEmailVerification) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setLoadError(null);
    const uid = firebaseUser.uid;

    const unsubTasks = onSnapshot(
      query(collection(db, 'tasks'), where('assignedTo', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StudentTask);
        list.sort((a, b) => (b.assignedDate || '').localeCompare(a.assignedDate || ''));
        setTasks(list);
        setLoadingData(false);
      },
      (err) => {
        setLoadingData(false);
        setLoadError(err.message || 'Imeshindwa kupakia task za leo.');
      }
    );

    const unsubPayments = onSnapshot(
      query(collection(db, 'payments'), where('userID', '==', uid)),
      (snap) => setPayments(snap.docs.map((d) => d.data() as PaymentRecord)),
      (err) => setLoadError(err.message || 'Imeshindwa kupakia ledger ya malipo.')
    );

    const unsubPayouts = onSnapshot(
      query(collection(db, 'payouts'), where('userID', '==', uid)),
      (snap) => setPayouts(snap.docs.map((d) => d.data() as PayoutRecord)),
      (err) => setLoadError(err.message || 'Imeshindwa kupakia ledger ya M-Pesa.')
    );

    return () => {
      unsubTasks();
      unsubPayments();
      unsubPayouts();
    };
  }, [authReady, firebaseUser?.uid, needsEmailVerification, retrySeed]);

  const todayEAT = getTodayEATDate();
  const todaysTasks = useMemo(
    () => tasks.filter((t) => t.assignedDate === todayEAT).slice(0, 2),
    [tasks, todayEAT]
  );

  const activePlan = PACKAGE_PLANS.find((p) => p.id === profile?.packageType) || null;

  const recentLedger = useMemo(() => {
    const rows: Array<{
      id: string;
      code: string;
      label: string;
      channel: string;
      amount: number;
      type: 'inflow' | 'payout';
      status: string;
      timeText: string;
      sortMs: number;
    }> = [];

    for (const p of payments) {
      const ms = p.date && typeof p.date.toMillis === 'function' ? p.date.toMillis() : 0;
      rows.push({
        id: p.paymentID,
        code: formatTxCode(p.paystackReference || p.paymentID),
        label: `${p.packageType.toUpperCase()} Package`,
        channel: p.channel || 'M-PESA',
        amount: p.amount,
        type: 'inflow',
        status: p.status,
        timeText: formatEAT(p.date),
        sortMs: ms,
      });
    }

    for (const po of payouts) {
      const ms = po.date && typeof po.date.toMillis === 'function' ? po.date.toMillis() : 0;
      rows.push({
        id: po.payoutID,
        code: formatTxCode(po.paystackTransferCode || po.payoutID),
        label: `Toa pesa -> ${po.mpesaNumber}`,
        channel: 'M-PESA B2C',
        amount: po.amount,
        type: 'payout',
        status: po.status,
        timeText: formatEAT(po.date),
        sortMs: ms,
      });
    }

    rows.sort((a, b) => b.sortMs - a.sortMs);
    return rows.slice(0, 6);
  }, [payments, payouts]);

  // Signed-out dense fintech overview (No AI slop hero, no illustrations, left-aligned)
  if (authReady && !firebaseUser) {
    return (
      <div className="space-y-6">
        <div className="bg-white border border-[#E5E7EB] rounded p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E5E7EB]">
            <div>
              <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
                CampusEarn Kenya · Student Account & Task Ledger
              </h1>
              <p className="mt-1 text-[14px] text-gray-600">
                Fanya task 2 za clients kila siku, pokea malipo yako moja kwa moja kwa M-Pesa kupitia Paystack.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#E5E7EB] rounded bg-[#F9FAFB] text-[12px] text-gray-700">
              <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
              <span>Secured by Paystack</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="border border-[#E5E7EB] rounded p-4 bg-[#F9FAFB]">
              <p className="text-[12px] text-gray-500">Task za leo</p>
              <p className="mt-1 font-mono text-[18px] font-bold text-[#0A2540] tabular-nums">
                2 Tasks / Siku
              </p>
              <p className="mt-1 text-[12px] text-gray-600">Drop saa 06:00 EAT</p>
            </div>
            <div className="border border-[#E5E7EB] rounded p-4 bg-[#F9FAFB]">
              <p className="text-[12px] text-gray-500">Malipo kwa task</p>
              <p className="mt-1 font-mono text-[18px] font-bold text-[#1BB954] tabular-nums">
                KES 100.00 – 400.00
              </p>
              <p className="mt-1 text-[12px] text-gray-600">Primary, Secondary, Premium</p>
            </div>
            <div className="border border-[#E5E7EB] rounded p-4 bg-[#F9FAFB]">
              <p className="text-[12px] text-gray-500">Toa pesa (Minimum)</p>
              <p className="mt-1 font-mono text-[18px] font-bold text-[#0A2540] tabular-nums">
                KES 100.00
              </p>
              <p className="mt-1 text-[12px] text-gray-600">Safaricom M-Pesa · KES</p>
            </div>
          </div>

          <div className="mt-5 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/auth')}
              className="h-12 px-6 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
            >
              Ingia au Fungua Account
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/packages')}
              className="h-12 px-6 bg-white border border-[#E5E7EB] text-[#0A2540] text-[14px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
            >
              Angalia Packages (KES 500 – 2,000)
            </button>
          </div>
        </div>

        {/* Rate Schedule Table */}
        <div className="bg-white border border-[#E5E7EB] rounded overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
            <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
              Package Tariff Schedule (KES)
            </h2>
            <span className="text-[12px] font-mono text-gray-500">EAT Daily Cycle</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[12px] text-gray-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Tier</th>
                  <th className="py-2.5 px-4 font-medium text-right">Fee</th>
                  <th className="py-2.5 px-4 font-medium text-right">Per Task</th>
                  <th className="py-2.5 px-4 font-medium text-right">Daily Max (2 Tasks)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {PACKAGE_PLANS.map((plan) => (
                  <tr key={plan.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-semibold text-[#0A2540]">{plan.name}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatKes(plan.feeKes)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#1BB954] font-semibold">
                      {formatKes(plan.rewardPerTaskKes)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {formatKes(plan.dailyEarningKes)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (!authReady || profileLoading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white border border-[#E5E7EB] rounded animate-pulse" />
        <SkeletonCardList count={2} />
        <SkeletonTableRows rows={3} />
      </div>
    );
  }

  if (needsEmailVerification) {
    return (
      <EmptyStatePanel
        icon={Lock}
        title="Verify email yako kwanza"
        description={`Tuma confirmation link kwa ${firebaseUser?.email} ili kufungua Balance yako na Task za leo.`}
        actionLabel="Verify Email Now"
        onAction={() => onNavigate('/auth')}
      />
    );
  }

  async function handleSubmitProof(task: StudentTask) {
    setTaskError(null);
    const url = (proofUrls[task.taskID] || '').trim();
    const note = (proofNotes[task.taskID] || '').trim();
    if (!isValidHttpUrl(url)) {
      setTaskError('Weka link sahihi ya screenshot au kazi yako (https://...).');
      return;
    }

    setSubmittingTaskId(task.taskID);
    try {
      if (firebaseUser) {
        await ensureFreshVerifiedToken(firebaseUser);
      }
      await updateDoc(doc(db, 'tasks', task.taskID), {
        status: 'completed',
        proofUrl: url.slice(0, 500),
        proofNote: (note || 'Imekamilika').slice(0, 500),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setTaskError(err instanceof Error ? err.message : 'Imeshindwa kutuma proof. Jaribu tena.');
    } finally {
      setSubmittingTaskId(null);
    }
  }

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setWithdrawError(null);
    setWithdrawReceipt(null);

    const amount = Math.floor(Number(withdrawAmount));
    if (!Number.isFinite(amount) || amount < 100) {
      setWithdrawStep('error');
      setWithdrawError('Kiwango cha chini cha kutoa ni KES 100.00.');
      return;
    }
    if (amount > profile.balance) {
      setWithdrawStep('error');
      setWithdrawError('Balance yako haitoshi kiasi hicho.');
      return;
    }
    const mpesa = (profile.mpesaNumber || '').trim();
    if (!/^(?:254|0)[17]\d{8}$/.test(mpesa.replace(/\D/g, ''))) {
      setWithdrawStep('error');
      setWithdrawError('Weka namba sahihi ya Safaricom M-Pesa (07XXXXXXXX) kwenye Wallet.');
      return;
    }

    setWithdrawStep('initializing');
    const payoutID = `po_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`;
    const approvedIds = tasks.filter((t) => t.status === 'approved').slice(0, 20).map((t) => t.taskID);

    try {
      await ensureFreshVerifiedToken(firebaseUser);
      await new Promise((r) => setTimeout(r, 350));
      setWithdrawStep('waiting_mpesa');

      const batch = writeBatch(db);
      batch.set(doc(db, 'payouts', payoutID), {
        payoutID,
        userID: firebaseUser.uid,
        userName: profile.name,
        mpesaNumber: mpesa,
        amount,
        taskIDs: approvedIds,
        paystackTransferCode: '',
        status: 'pending',
        date: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', firebaseUser.uid), {
        balance: profile.balance - amount,
        lastPayoutId: payoutID,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      setWithdrawStep('verified');
      setWithdrawReceipt(formatTxCode(payoutID));
      setWithdrawAmount('');
    } catch (err) {
      setWithdrawStep('error');
      setWithdrawError(err instanceof Error ? err.message : 'M-Pesa request failed. Retry.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Bar Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Dashboard · {profile?.name || 'Student'}
          </h1>
          <p className="text-[12px] text-gray-500 font-mono">
            {profile?.campus || 'Kenya'} · Last active: {formatEAT(profile?.updatedAt)}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#E5E7EB] rounded bg-white text-[12px] text-gray-700 w-fit">
          <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
          <span>Secured by Paystack</span>
        </div>
      </div>

      {/* Dense Balance Ledger Strip */}
      <div className="bg-white border border-[#E5E7EB] rounded grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E5E7EB]">
        <div className="p-4">
          <p className="text-[12px] text-gray-500">Balance yako</p>
          <p className="mt-1 font-mono text-[20px] font-bold text-[#0A2540] tabular-nums">
            {formatKes(profile?.balance || 0)}
          </p>
          <p className="mt-1 text-[11px] text-gray-500 font-mono">
            M-Pesa: {profile?.mpesaNumber || 'Not set'}
          </p>
        </div>
        <div className="p-4 border-l border-[#E5E7EB] lg:border-l-0">
          <p className="text-[12px] text-gray-500">Total Earned</p>
          <p className="mt-1 font-mono text-[20px] font-bold text-[#1BB954] tabular-nums">
            {formatKes(profile?.totalEarnings || 0)}
          </p>
          <p className="mt-1 text-[11px] text-gray-500 font-mono tabular-nums">
            {profile?.tasksCompleted || 0} tasks zimepitishwa
          </p>
        </div>
        <div className="p-4">
          <p className="text-[12px] text-gray-500">Active Package</p>
          <p className="mt-1 font-display text-[18px] font-bold text-[#0A2540] capitalize">
            {activePlan ? activePlan.name : 'Hakuna Package'}
          </p>
          <p className="mt-1 text-[11px] text-gray-500 font-mono">
            {activePlan ? `${formatKes(activePlan.rewardPerTaskKes)} / task` : 'Activate below'}
          </p>
        </div>
        <div className="p-4 border-l border-[#E5E7EB] lg:border-l-0">
          <p className="text-[12px] text-gray-500">Task za leo ({todayEAT})</p>
          <p className="mt-1 font-mono text-[20px] font-bold text-[#0A2540] tabular-nums">
            {todaysTasks.filter((t) => t.status !== 'assigned').length} / 2
          </p>
          <p className="mt-1 text-[11px] text-gray-500">6:00 AM EAT drop</p>
        </div>
      </div>

      {profile?.packageType === 'none' && (
        <div className="bg-white border border-[#0A2540] rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="font-display text-[15px] font-bold text-[#0A2540]">
              Washa package yako uanze kupokea Task za leo
            </p>
            <p className="text-[13px] text-gray-600">
              Lipia mara moja kupitia M-Pesa au Card (Primary KES 500.00 · Secondary KES 1,000.00 · Premium KES 2,000.00).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/packages')}
            className="h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Activate Package
          </button>
        </div>
      )}

      {/* Main Split: Task za leo + Quick Toa Pesa */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Task za leo */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[18px] font-bold text-[#0A2540]">Task za leo</h2>
            <button
              type="button"
              onClick={() => onNavigate('/tasks')}
              className="text-[13px] font-semibold text-[#0A2540] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Zote</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {taskError && (
            <ErrorRetryPanel
              title="Kuna tatizo la kutuma proof"
              message={taskError}
              onRetry={() => setTaskError(null)}
            />
          )}

          {loadingData ? (
            <SkeletonCardList count={2} />
          ) : loadError ? (
            <ErrorRetryPanel
              title="Imeshindwa kupakia task"
              message={loadError}
              onRetry={() => setRetrySeed((s) => s + 1)}
            />
          ) : todaysTasks.length === 0 ? (
            <EmptyStatePanel
              icon={CheckSquare}
              title="Hakuna task za leo bado"
              description={
                profile?.packageType === 'none'
                  ? 'Nunua Primary, Secondary, au Premium package ili kupata task 2 kila siku saa 6:00 AM EAT.'
                  : 'Task za leo bado hazijatumwa na admin kwa 6:00 AM EAT cycle. Angalia tena baada ya muda mfupi.'
              }
              actionLabel={profile?.packageType === 'none' ? 'Chagua Package' : 'Angalia Task Zote'}
              onAction={() => onNavigate(profile?.packageType === 'none' ? '/packages' : '/tasks')}
            />
          ) : (
            todaysTasks.map((task) => (
              <div key={task.taskID} className="bg-white border border-[#E5E7EB] rounded p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 text-[12px] text-gray-500">
                  <span className="truncate">
                    {task.clientName} · {task.type}
                  </span>
                  <span
                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                      task.status === 'approved' ? 'text-[#1BB954]' : 'text-[#0A2540]'
                    }`}
                  >
                    {formatKes(task.reward)} ·{' '}
                    {task.status === 'approved'
                      ? 'Verified'
                      : task.status === 'completed'
                        ? 'In Review'
                        : 'Pending'}
                  </span>
                </div>

                <div>
                  <h3 className="font-display text-[15px] font-bold text-[#0A2540]">{task.title}</h3>
                  <p className="mt-1 text-[14px] text-gray-600 leading-snug">{task.description}</p>
                </div>

                {task.status === 'assigned' ? (
                  <div className="pt-3 border-t border-[#E5E7EB] space-y-2.5">
                    <input
                      type="url"
                      value={proofUrls[task.taskID] || ''}
                      onChange={(e) =>
                        setProofUrls((p) => ({ ...p, [task.taskID]: e.target.value }))
                      }
                      placeholder="Paste screenshot / link proof (https://...)"
                      className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                    />
                    <input
                      type="text"
                      value={proofNotes[task.taskID] || ''}
                      onChange={(e) =>
                        setProofNotes((p) => ({ ...p, [task.taskID]: e.target.value }))
                      }
                      placeholder="Maelezo mafupi (optional)"
                      className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                    />
                    <button
                      type="button"
                      disabled={submittingTaskId === task.taskID}
                      onClick={() => handleSubmitProof(task)}
                      className="w-full sm:w-auto h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {submittingTaskId === task.taskID ? 'Inatuma...' : 'Tuma Proof'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between text-[12px] text-gray-600">
                    <span>Imewasilishwa · {formatEAT(task.updatedAt)}</span>
                    {isValidHttpUrl(task.proofUrl) && (
                      <a
                        href={task.proofUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[#0A2540] underline"
                      >
                        Proof <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </section>

        {/* Right: Quick Toa pesa (M-Pesa) */}
        <section className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#1BB954]" />
              <h2 className="font-display text-[18px] font-bold text-[#0A2540]">Toa pesa</h2>
            </div>
            <span className="text-[11px] font-mono text-gray-500">M-PESA KES</span>
          </div>

          <div className="p-3 bg-[#F9FAFB] border border-[#E5E7EB] rounded">
            <p className="text-[12px] text-gray-500">Balance yako</p>
            <p className="font-mono text-[20px] font-bold text-[#0A2540] tabular-nums">
              {formatKes(profile?.balance || 0)}
            </p>
            <p className="mt-1 text-[12px] text-gray-600 font-mono">
              Namba: {profile?.mpesaNumber || 'Weka namba kwa Wallet'}
            </p>
          </div>

          {withdrawStep === 'error' && withdrawError && (
            <ErrorRetryPanel
              title="M-Pesa request failed"
              message={withdrawError}
              onRetry={() => {
                setWithdrawStep('idle');
                setWithdrawError(null);
              }}
            />
          )}

          {withdrawStep === 'verified' && withdrawReceipt && (
            <div className="p-3 border border-[#1BB954] bg-[#F9FAFB] rounded text-[13px] text-[#0A2540] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#1BB954] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#1BB954]">Verified · Ombi limepokewa</p>
                <p className="text-[12px] font-mono text-gray-600 mt-0.5">
                  Ref: {withdrawReceipt} · Paystack M-Pesa queue
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleWithdraw} className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-gray-700 mb-1">
                Kiasi cha kutoa (Min KES 100.00)
              </label>
              <input
                type="number"
                min={100}
                max={Math.max(100, profile?.balance || 0)}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder="200"
                className="w-full h-12 px-3 text-[14px] font-mono border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
              />
            </div>

            <button
              type="submit"
              disabled={
                withdrawStep === 'initializing' ||
                withdrawStep === 'waiting_mpesa' ||
                (profile?.balance || 0) < 100
              }
              className={`w-full h-12 px-4 text-white text-[14px] font-semibold rounded transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                withdrawStep === 'verified'
                  ? 'bg-[#1BB954]'
                  : 'bg-[#0A2540] hover:bg-[#133558]'
              }`}
            >
              {withdrawStep === 'initializing'
                ? 'Initializing...'
                : withdrawStep === 'waiting_mpesa'
                  ? 'Waiting for M-Pesa...'
                  : withdrawStep === 'verified'
                    ? 'Verified'
                    : 'Toa pesa kwa M-Pesa'}
            </button>
          </form>
        </section>
      </div>

      {/* Dense Bank-Grade Recent Ledger */}
      <section className="bg-white border border-[#E5E7EB] rounded overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#0A2540]" />
            <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
              Recent M-Pesa & Paystack Ledger
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/wallet')}
            className="text-[12px] font-semibold text-[#0A2540] underline cursor-pointer"
          >
            Full Ledger
          </button>
        </div>

        {loadingData ? (
          <SkeletonTableRows rows={3} />
        ) : recentLedger.length === 0 ? (
          <div className="p-5 text-[14px] text-gray-600">
            Hakuna miamala bado. Nunua package au toa pesa ili kuona codes za M-Pesa (mfano QKX7...).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[12px] text-gray-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Tx Code</th>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium">EAT Time</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {recentLedger.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-mono text-[12px] font-semibold text-[#0A2540]">
                      {row.code}
                    </td>
                    <td className="py-3 px-4 text-gray-800">{row.label}</td>
                    <td className="py-3 px-4 font-mono text-[12px] text-gray-500 whitespace-nowrap">
                      {row.timeText}
                    </td>
                    <td
                      className={`py-3 px-4 text-[12px] font-semibold capitalize ${
                        row.status === 'paid' || row.status === 'success'
                          ? 'text-[#1BB954]'
                          : row.status === 'failed'
                            ? 'text-red-600'
                            : 'text-[#0A2540]'
                      }`}
                    >
                      {row.status}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      {formatKes(row.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
