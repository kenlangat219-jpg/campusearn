import { CheckSquare, ExternalLink, Send } from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import type { AppRoute } from '../components/AppShell';
import {
  EmptyStatePanel,
  ErrorRetryPanel,
  SkeletonCardList,
} from '../components/DataStates';
import { useAuth } from '../context/AuthContext';
import { db, ensureFreshVerifiedToken } from '../firebase';
import { formatEAT, formatKes, getTodayEATDate, type StudentTask } from '../types';

function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function TasksPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { firebaseUser, profile, authReady, needsEmailVerification } = useAuth();
  const [tasks, setTasks] = useState<StudentTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  const [filter, setFilter] = useState<'all' | 'assigned' | 'completed' | 'approved'>('all');

  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});
  const [proofNotes, setProofNotes] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!authReady || !firebaseUser || needsEmailVerification) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const unsub = onSnapshot(
      query(collection(db, 'tasks'), where('assignedTo', '==', firebaseUser.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as StudentTask);
        list.sort((a, b) => (b.assignedDate || '').localeCompare(a.assignedDate || ''));
        setTasks(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        setError(err.message || 'Imeshindwa kupakia tasks.');
      }
    );
    return () => unsub();
  }, [authReady, firebaseUser?.uid, needsEmailVerification, retrySeed]);

  const filtered = useMemo(() => {
    if (filter === 'all') return tasks;
    return tasks.filter((t) => t.status === filter);
  }, [tasks, filter]);

  const todayEAT = getTodayEATDate();

  if (authReady && !firebaseUser) {
    return (
      <EmptyStatePanel
        icon={CheckSquare}
        title="Ingia kuona Task za leo"
        description="Fungua account au ingia na Google kuona task 2 za kila siku na kutuma proof yako."
        actionLabel="Ingia / Register"
        onAction={() => onNavigate('/auth')}
      />
    );
  }

  async function handleSubmitProof(task: StudentTask) {
    setSubmitError(null);
    const url = (proofUrls[task.taskID] || '').trim();
    const note = (proofNotes[task.taskID] || '').trim();
    if (!isValidHttpUrl(url)) {
      setSubmitError('Weka screenshot au link sahihi inayoanza na https://...');
      return;
    }

    setSubmittingId(task.taskID);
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
      setSubmitError(err instanceof Error ? err.message : 'Imeshindwa kutuma proof.');
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Task za leo & History
          </h1>
          <p className="text-[12px] text-gray-500 font-mono">
            Today (EAT): {todayEAT} · Tier: {profile?.packageType || 'none'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E5E7EB] rounded w-fit">
          {(['all', 'assigned', 'completed', 'approved'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`h-9 px-3 rounded text-[12px] font-semibold capitalize cursor-pointer ${
                filter === key ? 'bg-[#0A2540] text-white' : 'text-gray-600 hover:text-[#0A2540]'
              }`}
            >
              {key === 'completed' ? 'In Review' : key}
            </button>
          ))}
        </div>
      </div>

      {submitError && (
        <ErrorRetryPanel
          title="Proof submission error"
          message={submitError}
          onRetry={() => setSubmitError(null)}
        />
      )}

      {loading ? (
        <SkeletonCardList count={3} />
      ) : error ? (
        <ErrorRetryPanel
          title="Imeshindwa kupakia tasks"
          message={error}
          onRetry={() => setRetrySeed((s) => s + 1)}
        />
      ) : filtered.length === 0 ? (
        <EmptyStatePanel
          icon={CheckSquare}
          title="Hakuna tasks hapa"
          description={
            profile?.packageType === 'none'
              ? 'Chagua Primary, Secondary, au Premium package ili kuanza kupokea task 2 kila siku saa 6:00 AM EAT.'
              : 'Hakuna tasks zinazolingana na filter hii kwa sasa.'
          }
          actionLabel={profile?.packageType === 'none' ? 'Chagua Package' : 'Onyesha Zote'}
          onAction={() => {
            if (profile?.packageType === 'none') {
              onNavigate('/packages');
            } else {
              setFilter('all');
            }
          }}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((task) => (
            <div key={task.taskID} className="bg-white border border-[#E5E7EB] rounded p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-gray-500">
                <span className="font-mono">
                  {task.assignedDate} · {task.clientName} · {task.type}
                </span>
                <span
                  className={`font-mono font-semibold tabular-nums ${
                    task.status === 'approved' ? 'text-[#1BB954]' : 'text-[#0A2540]'
                  }`}
                >
                  {formatKes(task.reward)} ·{' '}
                  {task.status === 'approved'
                    ? 'Verified'
                    : task.status === 'completed'
                      ? 'In Review'
                      : 'Assigned'}
                </span>
              </div>

              <div>
                <h2 className="font-display text-[16px] font-bold text-[#0A2540]">{task.title}</h2>
                <p className="mt-1 text-[14px] text-gray-600 leading-snug">{task.description}</p>
              </div>

              {task.status === 'assigned' ? (
                <div className="pt-3 border-t border-[#E5E7EB] space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="url"
                      value={proofUrls[task.taskID] || ''}
                      onChange={(e) =>
                        setProofUrls((p) => ({ ...p, [task.taskID]: e.target.value }))
                      }
                      placeholder="Screenshot / Deliverable URL (https://...)"
                      className="h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                    />
                    <input
                      type="text"
                      value={proofNotes[task.taskID] || ''}
                      onChange={(e) =>
                        setProofNotes((p) => ({ ...p, [task.taskID]: e.target.value }))
                      }
                      placeholder="Maelezo mafupi"
                      className="h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={submittingId === task.taskID}
                    onClick={() => handleSubmitProof(task)}
                    className="w-full sm:w-auto h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                    <span>{submittingId === task.taskID ? 'Inatuma...' : 'Tuma Proof'}</span>
                  </button>
                </div>
              ) : (
                <div className="pt-2 border-t border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2 text-[12px] text-gray-600">
                  <span>Updated: {formatEAT(task.updatedAt)}</span>
                  {isValidHttpUrl(task.proofUrl) && (
                    <a
                      href={task.proofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#0A2540] underline"
                    >
                      View Proof <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
