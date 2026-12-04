import { CheckCircle2, Lock, RefreshCw, Smartphone, Wallet } from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import type { AppRoute } from '../components/AppShell';
import {
  EmptyStatePanel,
  ErrorRetryPanel,
  SkeletonTableRows,
} from '../components/DataStates';
import { useAuth } from '../context/AuthContext';
import { db, ensureFreshVerifiedToken } from '../firebase';
import { fetchMyGoogleProfile, PeopleAuthExpiredError } from '../lib/googleContacts';
import {
  formatEAT,
  formatKes,
  formatTxCode,
  KENYAN_UNIVERSITIES,
  type PaymentRecord,
  type PayoutRecord,
  type StudentTask,
} from '../types';

type WithdrawStep = 'idle' | 'initializing' | 'waiting_mpesa' | 'verified' | 'error';

export function WalletPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const {
    firebaseUser,
    profile,
    authReady,
    needsEmailVerification,
    googleAccessToken,
    connectGoogleContacts,
    clearGoogleAccessToken,
    updateStudentProfile,
  } = useAuth();

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [tasks, setTasks] = useState<StudentTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);

  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawStep, setWithdrawStep] = useState<WithdrawStep>('idle');
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [withdrawCode, setWithdrawCode] = useState<string | null>(null);

  const [editName, setEditName] = useState('');
  const [editCampus, setEditCampus] = useState(KENYAN_UNIVERSITIES[0]);
  const [editMpesa, setEditMpesa] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [syncingGoogle, setSyncingGoogle] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setEditName(profile.name || '');
      setEditCampus(profile.campus || KENYAN_UNIVERSITIES[0]);
      setEditMpesa(profile.mpesaNumber || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!authReady || !firebaseUser || needsEmailVerification) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    const uid = firebaseUser.uid;

    const u1 = onSnapshot(
      query(collection(db, 'payments'), where('userID', '==', uid)),
      (s) => {
        setPayments(s.docs.map((d) => d.data() as PaymentRecord));
        setLoading(false);
      },
      (e) => {
        setLoading(false);
        setLoadError(e.message || 'Imeshindwa kupakia malipo.');
      }
    );

    const u2 = onSnapshot(
      query(collection(db, 'payouts'), where('userID', '==', uid)),
      (s) => setPayouts(s.docs.map((d) => d.data() as PayoutRecord)),
      (e) => setLoadError(e.message || 'Imeshindwa kupakia payouts.')
    );

    const u3 = onSnapshot(
      query(collection(db, 'tasks'), where('assignedTo', '==', uid)),
      (s) => setTasks(s.docs.map((d) => d.data() as StudentTask)),
      () => {}
    );

    return () => {
      u1();
      u2();
      u3();
    };
  }, [authReady, firebaseUser?.uid, needsEmailVerification, retrySeed]);

  const ledger = useMemo(() => {
    const rows: Array<{
      id: string;
      code: string;
      desc: string;
      channel: string;
      timeText: string;
      status: string;
      amount: number;
      sortMs: number;
    }> = [];

    for (const p of payments) {
      const ms = p.date && typeof p.date.toMillis === 'function' ? p.date.toMillis() : 0;
      rows.push({
        id: p.paymentID,
        code: formatTxCode(p.paystackReference || p.paymentID),
        desc: `${p.packageType.toUpperCase()} Package Fee`,
        channel: p.channel || 'Paystack M-PESA',
        timeText: formatEAT(p.date),
        status: p.status,
        amount: p.amount,
        sortMs: ms,
      });
    }

    for (const po of payouts) {
      const ms = po.date && typeof po.date.toMillis === 'function' ? po.date.toMillis() : 0;
      rows.push({
        id: po.payoutID,
        code: formatTxCode(po.paystackTransferCode || po.payoutID),
        desc: `Toa pesa -> ${po.mpesaNumber}`,
        channel: 'M-PESA Transfer',
        timeText: formatEAT(po.date),
        status: po.status,
        amount: po.amount,
        sortMs: ms,
      });
    }

    rows.sort((a, b) => b.sortMs - a.sortMs);
    return rows;
  }, [payments, payouts]);

  if (authReady && !firebaseUser) {
    return (
      <EmptyStatePanel
        icon={Wallet}
        title="Ingia kufungua Wallet yako"
        description="Angalia Balance yako, weka namba ya Safaricom M-Pesa, na utoe pesa moja kwa moja."
        actionLabel="Ingia / Register"
        onAction={() => onNavigate('/auth')}
      />
    );
  }

  async function handleWithdraw(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setWithdrawError(null);
    setWithdrawCode(null);

    const amount = Math.floor(Number(withdrawAmount));
    if (!Number.isFinite(amount) || amount < 100) {
      setWithdrawStep('error');
      setWithdrawError('Kiwango cha chini ni KES 100.00.');
      return;
    }
    if (amount > profile.balance) {
      setWithdrawStep('error');
      setWithdrawError('Balance yako haitoshi.');
      return;
    }
    const mpesa = (profile.mpesaNumber || '').trim();
    if (!/^(?:254|0)[17]\d{8}$/.test(mpesa.replace(/\D/g, ''))) {
      setWithdrawStep('error');
      setWithdrawError('Save namba sahihi ya M-Pesa (07XXXXXXXX) hapa chini kwanza.');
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
      setWithdrawCode(formatTxCode(payoutID));
      setWithdrawAmount('');
    } catch (err) {
      setWithdrawStep('error');
      setWithdrawError(err instanceof Error ? err.message : 'M-Pesa withdrawal failed. Retry.');
    }
  }

  async function handleSaveMpesa(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);
    try {
      await updateStudentProfile({
        name: editName,
        phone: editMpesa,
        mpesaNumber: editMpesa,
        campus: editCampus,
      });
      setProfileMsg('Namba ya M-Pesa na campus zimehifadhiwa.');
    } catch (err) {
      setProfileErr(err instanceof Error ? err.message : 'Imeshindwa kuhifadhi maelezo.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSyncGooglePhone() {
    setSyncingGoogle(true);
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const token = googleAccessToken || (await connectGoogleContacts());
      if (!token) {
        setProfileErr('Imeshindwa kupata ruhusa ya Google. Jaribu tena.');
        return;
      }
      const me = await fetchMyGoogleProfile(token);
      if (me.name) setEditName(me.name);
      if (me.phone) {
        setEditMpesa(me.phone);
        setProfileMsg(`Namba imevutwa kutoka Google (${me.phone}). Bonyeza Save M-Pesa Details.`);
      } else {
        setProfileMsg('Jina limevutwa. Akaunti yako ya Google haina namba ya simu iliyohifadhiwa.');
      }
    } catch (err) {
      if (err instanceof PeopleAuthExpiredError) {
        clearGoogleAccessToken();
      }
      setProfileErr(err instanceof Error ? err.message : 'Imeshindwa kusync Google profile.');
    } finally {
      setSyncingGoogle(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Wallet & M-Pesa Ledger
          </h1>
          <p className="text-[12px] text-gray-500 font-mono">
            Last active: {formatEAT(profile?.updatedAt)}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-[#E5E7EB] rounded bg-white text-[12px] text-gray-700">
          <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
          <span>Secured by Paystack</span>
        </div>
      </div>

      {/* Balance yako + Toa pesa + M-Pesa settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3">
            <div>
              <p className="text-[12px] text-gray-500">Balance yako</p>
              <p className="font-mono text-[24px] font-bold text-[#0A2540] tabular-nums">
                {formatKes(profile?.balance || 0)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/packages')}
              className="h-10 px-3.5 border border-[#E5E7EB] rounded text-[13px] font-semibold text-[#0A2540] hover:bg-gray-50 cursor-pointer"
            >
              Upgrade Tier
            </button>
          </div>

          {withdrawStep === 'error' && withdrawError && (
            <ErrorRetryPanel
              title="M-Pesa failed"
              message={withdrawError}
              onRetry={() => {
                setWithdrawStep('idle');
                setWithdrawError(null);
              }}
            />
          )}

          {withdrawStep === 'verified' && withdrawCode && (
            <div className="p-3 border border-[#1BB954] bg-[#F9FAFB] rounded text-[13px] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#1BB954] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#1BB954]">Verified · Payout imetumwa kwa foleni</p>
                <p className="font-mono text-[12px] text-gray-600">
                  Tx Code: {withdrawCode} · {formatEAT(new Date())}
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleWithdraw} className="space-y-3">
            <div>
              <label className="block text-[12px] font-medium text-gray-700 mb-1">
                Toa pesa kwenda M-Pesa ({profile?.mpesaNumber || 'No number'})
              </label>
              <input
                type="number"
                min={100}
                max={Math.max(100, profile?.balance || 0)}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder="KES 100+"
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
              className={`w-full h-12 px-4 text-white text-[14px] font-semibold rounded cursor-pointer disabled:opacity-50 ${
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
                    : 'Toa pesa'}
            </button>
          </form>
        </div>

        {/* M-Pesa Receiver Details */}
        <form
          onSubmit={handleSaveMpesa}
          className="lg:col-span-6 bg-white border border-[#E5E7EB] rounded p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] pb-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#0A2540]" />
              <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                M-Pesa Number & Campus
              </h2>
            </div>
            <button
              type="button"
              disabled={syncingGoogle}
              onClick={handleSyncGooglePhone}
              className="h-9 px-3 border border-[#E5E7EB] rounded text-[12px] font-semibold text-[#0A2540] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingGoogle ? 'animate-spin' : ''}`} />
              <span>{syncingGoogle ? 'Syncing...' : 'Sync from Google'}</span>
            </button>
          </div>

          {profileMsg && (
            <p className="p-2.5 border border-[#1BB954] bg-[#F9FAFB] rounded text-[12px] font-medium text-[#1BB954]">
              {profileMsg}
            </p>
          )}
          {profileErr && (
            <p className="p-2.5 border border-red-300 bg-white rounded text-[12px] font-medium text-red-700">
              {profileErr}
            </p>
          )}

          <div>
            <label className="block text-[12px] font-medium text-gray-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-gray-700 mb-1">
              Safaricom M-Pesa Number
            </label>
            <input
              type="tel"
              required
              value={editMpesa}
              onChange={(e) => setEditMpesa(e.target.value)}
              placeholder="0712345678"
              className="w-full h-11 px-3 text-[14px] font-mono border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-gray-700 mb-1">Campus</label>
            <select
              value={editCampus}
              onChange={(e) => setEditCampus(e.target.value)}
              className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white focus:outline-none focus:border-[#0A2540]"
            >
              {KENYAN_UNIVERSITIES.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full h-12 px-4 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer disabled:opacity-60"
          >
            {savingProfile ? 'Inahifadhi...' : 'Save M-Pesa Details'}
          </button>
        </form>
      </div>

      {/* Full Transaction Ledger */}
      <div className="bg-white border border-[#E5E7EB] rounded overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E7EB] flex items-center justify-between">
          <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
            Transaction Statement (EAT)
          </h2>
          <span className="font-mono text-[12px] text-gray-500">{ledger.length} entries</span>
        </div>

        {loading ? (
          <SkeletonTableRows rows={4} />
        ) : loadError ? (
          <div className="p-4">
            <ErrorRetryPanel
              title="Imeshindwa kupakia ledger"
              message={loadError}
              onRetry={() => setRetrySeed((s) => s + 1)}
            />
          </div>
        ) : ledger.length === 0 ? (
          <div className="p-4">
            <EmptyStatePanel
              icon={Wallet}
              title="Hakuna miamala bado"
              description="Malipo yako ya package au maombi ya Toa pesa yataonekana hapa na codes za QKX7..."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#F9FAFB] border-b border-[#E5E7EB] text-[12px] text-gray-500">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Tx Code</th>
                  <th className="py-2.5 px-4 font-medium">Details</th>
                  <th className="py-2.5 px-4 font-medium">Channel</th>
                  <th className="py-2.5 px-4 font-medium">EAT Time</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {ledger.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-mono text-[12px] font-semibold text-[#0A2540]">
                      {row.code}
                    </td>
                    <td className="py-3 px-4 text-gray-800">{row.desc}</td>
                    <td className="py-3 px-4 text-[12px] text-gray-600">{row.channel}</td>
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
      </div>
    </div>
  );
}
