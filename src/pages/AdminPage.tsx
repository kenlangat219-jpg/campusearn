import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Loader2,
  Lock,
  Play,
  Plus,
  Send,
  ShieldAlert,
  Users,
  Wallet,
} from 'lucide-react';
import {
  collection,
  doc,
  increment,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import type { AppRoute } from '../components/AppShell';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonTableRows } from '../components/DataStates';
import { useAuth } from '../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { readApiJson } from '../lib/safeJson';
import {
  ADMIN_EMAIL,
  formatEAT,
  formatKes,
  formatTxCode,
  getTodayEATDate,
  PACKAGE_PLANS,
  type ClientRecord,
  type InquiryRecord,
  type PaidPackageType,
  type PaymentRecord,
  type PayoutRecord,
  type StudentTask,
  type TaskCategory,
  type TaskTemplate,
  type UserProfile,
} from '../types';

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function AdminPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { firebaseUser, authReady, isAdmin } = useAuth();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [tasks, setTasks] = useState<StudentTask[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payouts, setPayouts] = useState<PayoutRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);

  const [tab, setTab] = useState<'tasks' | 'payouts' | 'users' | 'clients'>('tasks');
  const [userSearch, setUserSearch] = useState('');

  // Action states
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [payoutProgressText, setPayoutProgressText] = useState<string>('Sending via Paystack...');
  const [runningDrop, setRunningDrop] = useState(false);

  // New Task Template form
  const [tplTitle, setTplTitle] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [tplType, setTplType] = useState<TaskCategory>('research');
  const [tplClient, setTplClient] = useState('CampusEarn Client Pool');

  // New Client form
  const [clientCompany, setClientCompany] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientBudget, setClientBudget] = useState('25000');
  const [clientTasksRem, setClientTasksRem] = useState('100');

  // Direct Assign Task form
  const [directUserId, setDirectUserId] = useState('');
  const [directTitle, setDirectTitle] = useState('');
  const [directDesc, setDirectDesc] = useState('');
  const [directClient, setDirectClient] = useState('Nairobi Retail Survey');

  useEffect(() => {
    if (!authReady || !isAdmin) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    setLoadError(null);

    const unsubs = [
      onSnapshot(
        collection(db, 'users'),
        (s) => {
          setUsers(s.docs.map((d) => d.data() as UserProfile));
          setLoadingData(false);
        },
        (e) => {
          setLoadingData(false);
          setLoadError(e.message || 'Imeshindwa kupakia users.');
        }
      ),
      onSnapshot(
        collection(db, 'tasks'),
        (s) => {
          const list = s.docs.map((d) => d.data() as StudentTask);
          list.sort((a, b) => (b.assignedDate || '').localeCompare(a.assignedDate || ''));
          setTasks(list);
        },
        (e) => setLoadError(e.message || 'Imeshindwa kupakia tasks.')
      ),
      onSnapshot(
        collection(db, 'taskTemplates'),
        (s) => setTemplates(s.docs.map((d) => d.data() as TaskTemplate)),
        (e) => setLoadError(e.message || 'Imeshindwa kupakia templates.')
      ),
      onSnapshot(
        collection(db, 'payments'),
        (s) => setPayments(s.docs.map((d) => d.data() as PaymentRecord)),
        (e) => setLoadError(e.message || 'Imeshindwa kupakia payments.')
      ),
      onSnapshot(
        collection(db, 'payouts'),
        (s) => setPayouts(s.docs.map((d) => d.data() as PayoutRecord)),
        (e) => setLoadError(e.message || 'Imeshindwa kupakia payouts.')
      ),
      onSnapshot(
        collection(db, 'clients'),
        (s) => setClients(s.docs.map((d) => d.data() as ClientRecord)),
        (e) => setLoadError(e.message || 'Imeshindwa kupakia clients.')
      ),
      onSnapshot(
        collection(db, 'inquiries'),
        (s) => setInquiries(s.docs.map((d) => d.data() as InquiryRecord)),
        (e) => setLoadError(e.message || 'Imeshindwa kupakia inquiries.')
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [authReady, isAdmin, retrySeed]);

  // Unit Economics & Cashflow Guardrail Metrics
  const metrics = useMemo(() => {
    const totalInflow = payments
      .filter((p) => p.status === 'success')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalClientBudgets = clients.reduce((sum, c) => sum + Number(c.taskBudget || 0), 0);
    const totalPaidOut = payouts
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const pendingPayoutQueue = payouts
      .filter((p) => p.status === 'pending' || p.status === 'processing')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const walletBalances = users.reduce((sum, u) => sum + Number(u.balance || 0), 0);
    const totalPayoutOwed = pendingPayoutQueue + walletBalances;
    const netReserve = totalInflow + totalClientBudgets - totalPaidOut - totalPayoutOwed;
    const atRisk =
      totalPayoutOwed + totalPaidOut > (totalInflow + totalClientBudgets) * 0.85 &&
      totalInflow + totalClientBudgets > 0;

    return {
      totalInflow,
      totalClientBudgets,
      totalPaidOut,
      totalPayoutOwed,
      netReserve,
      atRisk,
    };
  }, [payments, clients, payouts, users]);

  const activeStudents = useMemo(
    () => users.filter((u) => u.packageType !== 'none'),
    [users]
  );

  const pendingProofs = useMemo(
    () => tasks.filter((t) => t.status === 'completed'),
    [tasks]
  );

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.campus.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  if (!authReady) {
    return <SkeletonTableRows rows={4} />;
  }

  if (!isAdmin) {
    return (
      <div className="max-w-lg bg-white border border-[#E5E7EB] rounded p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
              Admin Authorization Required
            </h1>
            <p className="mt-1 text-[14px] text-gray-600 leading-snug">
              Ingia na akaunti ya admin ({ADMIN_EMAIL}) kusimamia task za students, kupitisha Paystack M-Pesa payouts, na kuangalia cashflow reserve.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/auth')}
          className="h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
        >
          Ingia kama Admin
        </button>
      </div>
    );
  }

  function getRewardForTier(tier: PaidPackageType): number {
    return PACKAGE_PLANS.find((p) => p.id === tier)?.rewardPerTaskKes || 100;
  }

  async function handleRunDailyTaskDrop() {
    setStatusBanner(null);
    setRunningDrop(true);
    const today = getTodayEATDate();
    const activeTpls = templates.filter((t) => t.active);
    const fallbackTemplates: Array<{
      title: string;
      description: string;
      type: TaskCategory;
      clientName: string;
    }> = [
      {
        title: 'Test Kenyan Fintech Onboarding Flow',
        description:
          'Open the assigned mobile web flow, complete a 3-step UX checklist, and submit a screenshot link showing the final confirmation screen.',
        type: 'testing',
        clientName: 'Nairobi FinLabs',
      },
      {
        title: 'Campus Consumer Pricing Survey (10 Questions)',
        description:
          'Collect and verify 3 student pricing responses on mobile data bundles in your faculty and upload your summary sheet link.',
        type: 'survey',
        clientName: 'EastAfrica Insights',
      },
    ];

    try {
      let createdCount = 0;
      const batch = writeBatch(db);

      for (const student of activeStudents) {
        const tier = student.packageType as PaidPackageType;
        const existingToday = tasks.filter(
          (t) => t.assignedTo === student.userID && t.assignedDate === today
        );
        const needed = Math.max(0, 2 - existingToday.length);
        const reward = getRewardForTier(tier);

        for (let i = 0; i < needed; i++) {
          const tpl = activeTpls.length
            ? activeTpls[(createdCount + i) % activeTpls.length]
            : fallbackTemplates[(existingToday.length + i) % fallbackTemplates.length];

          const taskID = `tsk_${today.replace(/-/g, '')}_${student.userID.slice(0, 6)}_${existingToday.length + i + 1}_${Date.now().toString().slice(-4)}`;
          batch.set(doc(db, 'tasks', taskID), {
            taskID,
            title: tpl.title,
            description: tpl.description,
            type: tpl.type,
            packageTier: tier,
            assignedTo: student.userID,
            status: 'assigned',
            reward,
            clientName: tpl.clientName,
            proofUrl: '',
            proofNote: '',
            assignedDate: today,
            createdAt: serverTimestamp(),
            dueDate: `${today} 23:59 EAT`,
            updatedAt: serverTimestamp(),
          });
          createdCount++;
        }
      }

      if (createdCount === 0) {
        setStatusBanner({
          type: 'ok',
          text: `Students wote ${activeStudents.length} tayari wana task zao 2 za ${today}.`,
        });
      } else {
        await batch.commit();
        setStatusBanner({
          type: 'ok',
          text: `Task ${createdCount} zimetumwa kwa students ${activeStudents.length} (${today}).`,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'tasks');
    } finally {
      setRunningDrop(false);
    }
  }

  async function handleApproveTask(task: StudentTask) {
    setBusyId(task.taskID);
    setStatusBanner(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'tasks', task.taskID), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', task.assignedTo), {
        balance: increment(task.reward),
        totalEarnings: increment(task.reward),
        tasksCompleted: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'leaderboard', task.assignedTo), {
        totalEarnings: increment(task.reward),
        tasksCompleted: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setStatusBanner({
        type: 'ok',
        text: `Approved "${task.title}" · ${formatKes(task.reward)} imeongezwa kwa wallet.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tasks/${task.taskID}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprovePayout(payout: PayoutRecord) {
    if (!firebaseUser) return;
    setBusyId(payout.payoutID);
    setPayoutProgressText('Initializing...');
    setStatusBanner(null);
    try {
      const idToken = await firebaseUser.getIdToken();
      setPayoutProgressText('Waiting for M-Pesa...');
      const res = await fetch('/api/paystack/payout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          payoutID: payout.payoutID,
          userName: payout.userName,
          mpesaNumber: payout.mpesaNumber,
          amount: payout.amount,
        }),
      });
      const data = await readApiJson<{
        success?: boolean;
        transferCode?: string;
        transferStatus?: string;
        error?: string;
      }>(res, 'Paystack M-Pesa transfer haikuwezekana.');

      if (!data.success) {
        setStatusBanner({
          type: 'err',
          text: data.error || 'Paystack M-Pesa transfer haikuwezekana.',
        });
        return;
      }

      setPayoutProgressText('Verified');
      await updateDoc(doc(db, 'payouts', payout.payoutID), {
        status: data.transferStatus === 'success' ? 'paid' : 'processing',
        paystackTransferCode: data.transferCode || `TRF_${Date.now()}`,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({
        type: 'ok',
        text: `Paystack M-Pesa transfer imetumwa kwa ${payout.userName} (${formatTxCode(data.transferCode || payout.payoutID)}).`,
      });
    } catch (error) {
      setStatusBanner({
        type: 'err',
        text: error instanceof Error ? error.message : 'Imeshindwa kutuma payout.',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkPayoutPaidManual(payout: PayoutRecord) {
    setBusyId(payout.payoutID);
    try {
      await updateDoc(doc(db, 'payouts', payout.payoutID), {
        status: 'paid',
        paystackTransferCode: payout.paystackTransferCode || `MANUAL_${Date.now()}`,
        updatedAt: serverTimestamp(),
      });
      setStatusBanner({ type: 'ok', text: `Payout ${formatTxCode(payout.payoutID)} imethibitishwa Paid.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payouts/${payout.payoutID}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleRefundPayout(payout: PayoutRecord) {
    setBusyId(payout.payoutID);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'payouts', payout.payoutID), {
        status: 'failed',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', payout.userID), {
        balance: increment(payout.amount),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setStatusBanner({
        type: 'ok',
        text: `Payout imekataliwa na ${formatKes(payout.amount)} imerudishwa kwa ${payout.userName}.`,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `payouts/${payout.payoutID}`);
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddTemplate(e: React.FormEvent) {
    e.preventDefault();
    const templateID = `tpl_${Date.now()}`;
    try {
      await setDoc(doc(db, 'taskTemplates', templateID), {
        templateID,
        title: tplTitle.trim().slice(0, 140),
        description: tplDesc.trim().slice(0, 1200),
        type: tplType,
        clientID: 'pool',
        clientName: tplClient.trim().slice(0, 120),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTplTitle('');
      setTplDesc('');
      setStatusBanner({ type: 'ok', text: 'Task template imeongezwa kwa rotation ya 06:00 EAT.' });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `taskTemplates/${templateID}`);
    }
  }

  async function handleDirectAssign(e: React.FormEvent) {
    e.preventDefault();
    const target = users.find((u) => u.userID === directUserId);
    if (!target) return;
    const tier: PaidPackageType = target.packageType === 'none' ? 'primary' : target.packageType;
    const reward = getRewardForTier(tier);
    const today = getTodayEATDate();
    const taskID = `tsk_${Date.now()}_${target.userID.slice(0, 6)}`;
    try {
      await setDoc(doc(db, 'tasks', taskID), {
        taskID,
        title: directTitle.trim().slice(0, 140),
        description: directDesc.trim().slice(0, 1200),
        type: 'research',
        packageTier: tier,
        assignedTo: target.userID,
        status: 'assigned',
        reward,
        clientName: directClient.trim().slice(0, 120),
        proofUrl: '',
        proofNote: '',
        assignedDate: today,
        createdAt: serverTimestamp(),
        dueDate: `${today} 23:59 EAT`,
        updatedAt: serverTimestamp(),
      });
      setDirectTitle('');
      setDirectDesc('');
      setStatusBanner({ type: 'ok', text: `Task (${formatKes(reward)}) imetumwa kwa ${target.name}.` });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tasks/${taskID}`);
    }
  }

  async function handleAddClient(e: React.FormEvent) {
    e.preventDefault();
    const clientID = `cli_${Date.now()}`;
    try {
      await setDoc(doc(db, 'clients', clientID), {
        clientID,
        company: clientCompany.trim().slice(0, 120),
        contactEmail: clientEmail.trim().slice(0, 160),
        taskBudget: Math.max(0, Number(clientBudget) || 0),
        tasksRemaining: Math.max(0, Number(clientTasksRem) || 0),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setClientCompany('');
      setClientEmail('');
      setStatusBanner({ type: 'ok', text: 'Client budget imeongezwa.' });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `clients/${clientID}`);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Operations & Cashflow Console
          </h1>
          <p className="mt-0.5 text-[14px] text-gray-600">
            Task drop (06:00 EAT), proof approvals, Paystack M-Pesa payouts, na cashflow reserve.
          </p>
        </div>
        <button
          type="button"
          disabled={runningDrop}
          onClick={handleRunDailyTaskDrop}
          className="h-12 px-5 bg-[#1BB954] text-white text-[13px] font-semibold rounded hover:bg-[#17A34A] inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
        >
          {runningDrop ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          <span>Run Daily 2-Task Drop ({getTodayEATDate()})</span>
        </button>
      </div>

      {/* Unit Economics & Cashflow Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-[#E5E7EB] rounded p-4">
          <p className="text-[12px] text-gray-500">Package Inflow</p>
          <p className="mt-1 font-mono text-[16px] font-bold text-[#0A2540] tabular-nums">
            {formatKes(metrics.totalInflow)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded p-4">
          <p className="text-[12px] text-gray-500">Client Budgets</p>
          <p className="mt-1 font-mono text-[16px] font-bold text-[#0A2540] tabular-nums">
            {formatKes(metrics.totalClientBudgets)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded p-4">
          <p className="text-[12px] text-gray-500">Payouts Paid</p>
          <p className="mt-1 font-mono text-[16px] font-bold text-[#1BB954] tabular-nums">
            {formatKes(metrics.totalPaidOut)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded p-4">
          <p className="text-[12px] text-gray-500">Total Payout Owed</p>
          <p className="mt-1 font-mono text-[16px] font-bold text-amber-700 tabular-nums">
            {formatKes(metrics.totalPayoutOwed)}
          </p>
        </div>
        <div className="bg-white border border-[#E5E7EB] rounded p-4 col-span-2 lg:col-span-1">
          <p className="text-[12px] text-gray-500">Net Reserve</p>
          <p
            className={`mt-1 font-mono text-[16px] font-bold tabular-nums ${
              metrics.netReserve >= 0 ? 'text-[#1BB954]' : 'text-red-600'
            }`}
          >
            {formatKes(metrics.netReserve)}
          </p>
        </div>
      </section>

      {metrics.atRisk && (
        <div className="p-4 bg-white border border-amber-300 rounded flex items-start gap-3 text-[13px] text-gray-800">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-[#0A2540]">Cashflow Warning:</strong> Total payout obligations (paid + owed) zimepita 85% ya inflow + client budgets. Ongeza client budgets kabla ya kuongeza task drops.
          </div>
        </div>
      )}

      {loadError && (
        <ErrorRetryPanel
          title="Hitilafu kupakia data ya Admin"
          message={loadError}
          onRetry={() => setRetrySeed((n) => n + 1)}
        />
      )}

      {statusBanner && (
        <div
          className={`p-3.5 rounded border text-[13px] flex items-center justify-between gap-4 bg-white ${
            statusBanner.type === 'ok'
              ? 'border-[#1BB954] text-[#0A2540]'
              : 'border-red-300 text-red-700'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[12px] font-semibold underline cursor-pointer shrink-0"
          >
            Funga
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E5E7EB] rounded w-fit">
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className={`h-10 px-3.5 text-[13px] font-semibold rounded cursor-pointer ${
            tab === 'tasks' ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
          }`}
        >
          Proofs ({pendingProofs.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('payouts')}
          className={`h-10 px-3.5 text-[13px] font-semibold rounded cursor-pointer ${
            tab === 'payouts' ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
          }`}
        >
          Payouts ({payouts.filter((p) => p.status === 'pending').length})
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`h-10 px-3.5 text-[13px] font-semibold rounded cursor-pointer ${
            tab === 'users' ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
          }`}
        >
          Students ({users.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('clients')}
          className={`h-10 px-3.5 text-[13px] font-semibold rounded cursor-pointer ${
            tab === 'clients' ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
          }`}
        >
          Clients ({clients.length})
        </button>
      </div>

      {loadingData ? (
        <SkeletonTableRows rows={5} />
      ) : (
        <>
          {tab === 'tasks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Proof Review Queue */}
              <div className="lg:col-span-7 space-y-3">
                <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                  Proofs Awaiting Approval
                </h2>
                {pendingProofs.length === 0 ? (
                  <EmptyStatePanel
                    icon={ClipboardCheck}
                    title="Hakuna proof inayosubiri review"
                    description="Students wakituma screenshot/link proof za task zao, zitaonekana hapa."
                  />
                ) : (
                  pendingProofs.map((t) => {
                    const student = users.find((u) => u.userID === t.assignedTo);
                    return (
                      <div key={t.taskID} className="bg-white border border-[#E5E7EB] rounded p-4 space-y-2.5">
                        <div className="flex items-center justify-between text-[12px] text-gray-500">
                          <span>
                            {student?.name || t.assignedTo} · <span className="capitalize">{t.packageTier}</span>
                          </span>
                          <span className="font-mono font-semibold text-[#1BB954] tabular-nums">
                            {formatKes(t.reward)}
                          </span>
                        </div>
                        <h3 className="font-display text-[15px] font-bold text-[#0A2540]">{t.title}</h3>
                        <p className="text-[13px] text-gray-600">{t.proofNote}</p>
                        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                          {isValidHttpUrl(t.proofUrl) ? (
                            <a
                              href={t.proofUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0A2540] underline"
                            >
                              Inspect Proof URL
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          ) : (
                            <span className="text-[12px] text-gray-400">Invalid URL</span>
                          )}
                          <button
                            type="button"
                            disabled={busyId === t.taskID}
                            onClick={() => handleApproveTask(t)}
                            className="h-12 px-4 inline-flex items-center gap-1.5 bg-[#1BB954] text-white text-[13px] font-semibold rounded hover:bg-[#17A34A] cursor-pointer disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Approve & Credit Wallet</span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Add Template + Direct Assign */}
              <div className="lg:col-span-5 space-y-4">
                <form
                  onSubmit={handleAddTemplate}
                  className="bg-white border border-[#E5E7EB] rounded p-5 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#0A2540]" />
                    <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                      Add Daily Task Template
                    </h3>
                  </div>
                  <input
                    type="text"
                    required
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                    placeholder="Task title"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded"
                  />
                  <textarea
                    rows={3}
                    required
                    value={tplDesc}
                    onChange={(e) => setTplDesc(e.target.value)}
                    placeholder="Instructions & expected screenshot/link proof..."
                    className="w-full p-3 text-[14px] border border-[#E5E7EB] rounded"
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <select
                      value={tplType}
                      onChange={(e) => setTplType(e.target.value as TaskCategory)}
                      className="h-11 px-3 text-[13px] border border-[#E5E7EB] rounded bg-white"
                    >
                      <option value="research">research</option>
                      <option value="survey">survey</option>
                      <option value="testing">testing</option>
                      <option value="social">social</option>
                      <option value="content">content</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={tplClient}
                      onChange={(e) => setTplClient(e.target.value)}
                      placeholder="Client Name"
                      className="h-11 px-3 text-[13px] border border-[#E5E7EB] rounded"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full h-12 bg-[#0A2540] text-white text-[13px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
                  >
                    Save Task Template ({templates.length} active)
                  </button>
                </form>

                <form
                  onSubmit={handleDirectAssign}
                  className="bg-white border border-[#E5E7EB] rounded p-5 space-y-3"
                >
                  <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                    Assign Custom Task to Student
                  </h3>
                  <select
                    required
                    value={directUserId}
                    onChange={(e) => setDirectUserId(e.target.value)}
                    className="w-full h-11 px-3 text-[13px] border border-[#E5E7EB] rounded bg-white"
                  >
                    <option value="">Select student...</option>
                    {users.map((u) => (
                      <option key={u.userID} value={u.userID}>
                        {u.name} ({u.packageType})
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={directTitle}
                    onChange={(e) => setDirectTitle(e.target.value)}
                    placeholder="Task title"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded"
                  />
                  <textarea
                    rows={2}
                    required
                    value={directDesc}
                    onChange={(e) => setDirectDesc(e.target.value)}
                    placeholder="Instructions..."
                    className="w-full p-3 text-[14px] border border-[#E5E7EB] rounded"
                  />
                  <input
                    type="text"
                    required
                    value={directClient}
                    onChange={(e) => setDirectClient(e.target.value)}
                    placeholder="Client Name"
                    className="w-full h-11 px-3 text-[13px] border border-[#E5E7EB] rounded"
                  />
                  <button
                    type="submit"
                    className="w-full h-12 bg-[#0A2540] text-white text-[13px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
                  >
                    Assign Task Now
                  </button>
                </form>
              </div>
            </div>
          )}

          {tab === 'payouts' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                  M-Pesa Payout Queue (Paystack Transfers)
                </h2>
                <span className="inline-flex items-center gap-1.5 text-[12px] text-gray-500">
                  <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
                  Secured by Paystack
                </span>
              </div>

              {payouts.length === 0 ? (
                <EmptyStatePanel
                  icon={Wallet}
                  title="Hakuna maombi ya Toa pesa bado"
                  description="Students wakiomba kutoa pesa kwenda M-Pesa, maombi yataonekana hapa."
                />
              ) : (
                <div className="bg-white border border-[#E5E7EB] rounded overflow-x-auto">
                  <table className="w-full text-left text-[13px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[12px] text-gray-500">
                        <th className="py-2.5 px-4 font-medium">Tx Code</th>
                        <th className="py-2.5 px-4 font-medium">Student</th>
                        <th className="py-2.5 px-4 font-medium">M-Pesa</th>
                        <th className="py-2.5 px-4 font-medium">Requested (EAT)</th>
                        <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                        <th className="py-2.5 px-4 font-medium">Status</th>
                        <th className="py-2.5 px-4 font-medium text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {payouts.map((po) => (
                        <tr key={po.payoutID} className="hover:bg-[#F9FAFB]">
                          <td className="py-3 px-4 font-mono text-[12px] text-[#0A2540]">
                            {formatTxCode(po.paystackTransferCode || po.payoutID)}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#0A2540]">{po.userName}</td>
                          <td className="py-3 px-4 font-mono text-[12px] text-gray-700">{po.mpesaNumber}</td>
                          <td className="py-3 px-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                            {formatEAT(po.date)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0A2540]">
                            {formatKes(po.amount)}
                          </td>
                          <td
                            className={`py-3 px-4 text-[12px] capitalize font-semibold ${
                              po.status === 'paid'
                                ? 'text-[#1BB954]'
                                : po.status === 'failed'
                                  ? 'text-red-600'
                                  : 'text-[#0A2540]'
                            }`}
                          >
                            {po.status}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {po.status === 'pending' && (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyId === po.payoutID}
                                  onClick={() => handleApprovePayout(po)}
                                  className="h-10 px-3 inline-flex items-center gap-1.5 bg-[#1BB954] text-white text-[12px] font-semibold rounded hover:bg-[#17A34A] cursor-pointer disabled:opacity-60"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>
                                    {busyId === po.payoutID ? payoutProgressText : 'Send M-Pesa'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === po.payoutID}
                                  onClick={() => handleRefundPayout(po)}
                                  className="h-10 px-3 bg-white border border-[#E5E7EB] text-gray-700 text-[12px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
                                >
                                  Reject
                                </button>
                              </div>
                            )}
                            {po.status === 'processing' && (
                              <button
                                type="button"
                                disabled={busyId === po.payoutID}
                                onClick={() => handleMarkPayoutPaidManual(po)}
                                className="h-10 px-3 bg-[#0A2540] text-white text-[12px] font-semibold rounded cursor-pointer"
                              >
                                Confirm Paid
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'users' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E5E7EB] rounded p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#0A2540]" />
                    <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                      Registered Students
                    </h2>
                  </div>
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search name, email, or campus..."
                    className="h-10 px-3 text-[13px] border border-[#E5E7EB] rounded sm:w-72"
                  />
                </div>

                {filteredUsers.length === 0 ? (
                  <EmptyStatePanel
                    icon={Users}
                    title="Hakuna student aliyeonekana"
                    description="Jaribu search tofauti au subiri students wajisajili."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[12px] text-gray-500">
                          <th className="py-2.5 px-3 font-medium">Name</th>
                          <th className="py-2.5 px-3 font-medium">Campus</th>
                          <th className="py-2.5 px-3 font-medium">M-Pesa</th>
                          <th className="py-2.5 px-3 font-medium">Package</th>
                          <th className="py-2.5 px-3 font-medium text-right">Balance</th>
                          <th className="py-2.5 px-3 font-medium text-right">Earned</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB]">
                        {filteredUsers.map((u) => (
                          <tr key={u.userID} className="hover:bg-[#F9FAFB]">
                            <td className="py-3 px-3">
                              <p className="font-semibold text-[#0A2540]">{u.name}</p>
                              <p className="text-[12px] text-gray-500">{u.email}</p>
                            </td>
                            <td className="py-3 px-3 text-[12px] text-gray-600">{u.campus}</td>
                            <td className="py-3 px-3 font-mono text-[12px] text-gray-700">
                              {u.mpesaNumber || '—'}
                            </td>
                            <td className="py-3 px-3 text-[12px] capitalize font-semibold text-[#0A2540]">
                              {u.packageType}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0A2540]">
                              {formatKes(u.balance)}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1BB954] font-semibold">
                              {formatKes(u.totalEarnings)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded p-5">
                <h2 className="font-display text-[16px] font-bold text-[#0A2540] mb-4">
                  Paystack Package Payments
                </h2>
                {payments.length === 0 ? (
                  <EmptyStatePanel
                    icon={Wallet}
                    title="Hakuna malipo ya Paystack bado"
                    description="Malipo ya Primary, Secondary, na Premium yataonekana hapa."
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px]">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[12px] text-gray-500">
                          <th className="py-2.5 px-3 font-medium">Tx Code / Ref</th>
                          <th className="py-2.5 px-3 font-medium">Tier</th>
                          <th className="py-2.5 px-3 font-medium">Channel</th>
                          <th className="py-2.5 px-3 font-medium">Date (EAT)</th>
                          <th className="py-2.5 px-3 font-medium">Status</th>
                          <th className="py-2.5 px-3 font-medium text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E7EB]">
                        {payments.map((p) => (
                          <tr key={p.paymentID} className="hover:bg-[#F9FAFB]">
                            <td className="py-3 px-3 font-mono text-[12px] text-[#0A2540]">
                              {formatTxCode(p.paystackReference || p.paymentID)}
                            </td>
                            <td className="py-3 px-3 text-[12px] capitalize font-semibold text-[#0A2540]">
                              {p.packageType}
                            </td>
                            <td className="py-3 px-3 text-[12px] text-gray-600">{p.channel}</td>
                            <td className="py-3 px-3 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                              {formatEAT(p.date)}
                            </td>
                            <td className="py-3 px-3 text-[12px] capitalize text-[#1BB954] font-semibold">
                              {p.status}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#0A2540]">
                              {formatKes(p.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'clients' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-[#E5E7EB] rounded p-5">
                  <div className="flex items-center gap-2 mb-4">
                    <Building2 className="w-4 h-4 text-[#0A2540]" />
                    <h2 className="font-display text-[16px] font-bold text-[#0A2540]">Client Budgets</h2>
                  </div>
                  {clients.length === 0 ? (
                    <EmptyStatePanel
                      icon={Building2}
                      title="Hakuna client budget bado"
                      description="Ongeza kampuni inayolipia student tasks kwenye fomu ya pembeni."
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[12px] text-gray-500">
                            <th className="py-2.5 px-3 font-medium">Company</th>
                            <th className="py-2.5 px-3 font-medium text-right">Budget</th>
                            <th className="py-2.5 px-3 font-medium text-right">Tasks Left</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E7EB]">
                          {clients.map((c) => (
                            <tr key={c.clientID}>
                              <td className="py-3 px-3">
                                <p className="font-semibold text-[#0A2540]">{c.company}</p>
                                <p className="text-[12px] text-gray-500">{c.contactEmail}</p>
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-[#1BB954] font-semibold">
                                {formatKes(c.taskBudget)}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-gray-700">
                                {c.tasksRemaining}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E5E7EB] rounded p-5">
                  <h2 className="font-display text-[16px] font-bold text-[#0A2540] mb-4">
                    Support Inquiries ({inquiries.length})
                  </h2>
                  {inquiries.length === 0 ? (
                    <p className="text-[13px] text-gray-500">Hakuna ticket iliyotumwa bado.</p>
                  ) : (
                    <div className="space-y-3">
                      {inquiries.map((inq) => (
                        <div key={inq.inquiryID} className="p-3.5 border border-[#E5E7EB] rounded">
                          <div className="flex items-center justify-between text-[12px] text-gray-500">
                            <span>
                              {inq.name} · {inq.email} · {inq.campusOrCompany}
                            </span>
                            <span className="capitalize font-semibold text-[#0A2540]">{inq.status}</span>
                          </div>
                          <p className="mt-1 text-[13px] font-semibold text-[#0A2540]">{inq.subject}</p>
                          <p className="mt-1 text-[13px] text-gray-600">{inq.message}</p>
                          {inq.status === 'new' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDoc(doc(db, 'inquiries', inq.inquiryID), { status: 'resolved' })
                              }
                              className="mt-2 h-9 px-3 bg-white border border-[#E5E7EB] rounded text-[12px] font-semibold text-[#1BB954] hover:bg-gray-50 cursor-pointer"
                            >
                              Mark Resolved
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <form
                onSubmit={handleAddClient}
                className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded p-5 space-y-3.5 h-fit"
              >
                <h3 className="font-display text-[15px] font-bold text-[#0A2540]">
                  Add Paying Client Budget
                </h3>
                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">Company Name</label>
                  <input
                    type="text"
                    required
                    value={clientCompany}
                    onChange={(e) => setClientCompany(e.target.value)}
                    placeholder="Twiga Foods Research"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">Contact Email</label>
                  <input
                    type="email"
                    required
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="growth@company.co.ke"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-gray-700 mb-1">Budget (KES)</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={clientBudget}
                      onChange={(e) => setClientBudget(e.target.value)}
                      className="w-full h-11 px-3 text-[14px] font-mono border border-[#E5E7EB] rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-gray-700 mb-1">Task Quota</label>
                    <input
                      type="number"
                      required
                      min={0}
                      value={clientTasksRem}
                      onChange={(e) => setClientTasksRem(e.target.value)}
                      className="w-full h-11 px-3 text-[14px] font-mono border border-[#E5E7EB] rounded"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="w-full h-12 bg-[#0A2540] text-white text-[13px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
                >
                  Save Client Budget
                </button>
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
