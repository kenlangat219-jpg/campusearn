import { CheckCircle2, Loader2, Lock, Mail, MapPin, MessageSquare } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useState } from 'react';
import { ErrorRetryPanel } from '../components/DataStates';
import { db } from '../firebase';

export function ContactPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [campusOrCompany, setCampusOrCompany] = useState('');
  const [subject, setSubject] = useState('Student Support');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2 || message.trim().length < 5) {
      setError('Weka jina lako na maelezo mafupi ya usaidizi.');
      return;
    }

    setSubmitting(true);
    const inquiryID = `inq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'inquiries', inquiryID), {
        inquiryID,
        name: name.trim().slice(0, 100),
        email: email.trim().slice(0, 160),
        campusOrCompany: (campusOrCompany.trim() || 'Kenya').slice(0, 120),
        subject: subject.trim().slice(0, 140),
        message: message.trim().slice(0, 1500),
        status: 'new',
        createdAt: serverTimestamp(),
      });
      setSubmitted(true);
      setName('');
      setEmail('');
      setCampusOrCompany('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Imeshindwa kutuma ujumbe. Jaribu tena.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Msaada & Client Desk
          </h1>
          <p className="mt-0.5 text-[14px] text-gray-600">
            Usaidizi wa Paystack M-Pesa payouts, task verification, na kampeni za biashara Kenya.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-[12px] text-gray-600 font-medium">
          <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
          <span>Secured by Paystack</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded p-5 space-y-4">
          <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
            Nairobi Operations Desk
          </h2>
          <div className="space-y-4 text-[13px] text-gray-700">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[#0A2540] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0A2540]">Email Desk</p>
                <p className="font-mono text-[12px] text-gray-600">support@campusearn.co.ke</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MessageSquare className="w-4 h-4 text-[#1BB954] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0A2540]">Payout & Review Hours</p>
                <p className="font-mono text-[12px] text-gray-600">Mon – Sat · 07:00 – 20:00 EAT</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#0A2540] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#0A2540]">Hub</p>
                <p className="text-gray-600">Westlands & University Way Corridor, Nairobi</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded p-5">
          {submitted ? (
            <div className="py-4 space-y-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#1BB954] shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                    Ujumbe umepokelewa
                  </h2>
                  <p className="mt-0.5 text-[13px] text-gray-600">
                    Timu yetu ya Nairobi imerekodi ujumbe wako na itakujibu kwa email.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="h-12 px-5 bg-white border border-[#E5E7EB] text-[#0A2540] text-[13px] font-semibold rounded hover:bg-gray-50 cursor-pointer"
              >
                Tuma Ujumbe Mwingine
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                Tuma Ticket ya Msaada
              </h2>
              {error && (
                <ErrorRetryPanel
                  title="Ujumbe haukuweza kutumwa"
                  message={error}
                  onRetry={() => setError(null)}
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Brian Kiprop"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">
                    Campus au Kampuni
                  </label>
                  <input
                    type="text"
                    value={campusOrCompany}
                    onChange={(e) => setCampusOrCompany(e.target.value)}
                    placeholder="JKUAT / Client Partner"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">Topic</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white focus:outline-none focus:border-[#0A2540]"
                  >
                    <option value="Student Support">Student Support & Payouts</option>
                    <option value="Client Campaign">Sponsor Student Tasks (Client)</option>
                    <option value="Campus Ambassador">Campus Ambassador Program</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium text-gray-700 mb-1">Message</label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Andika Paystack reference (QKX7...), swali la M-Pesa, au client brief..."
                  className="w-full p-3 text-[14px] border border-[#E5E7EB] rounded focus:outline-none focus:border-[#0A2540]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="h-12 px-6 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Tuma Ujumbe</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
