import type { Timestamp } from 'firebase/firestore';

export const ADMIN_EMAIL = 'kenlangat219@gmail.com';
export const WHATSAPP_COMMUNITY_URL = 'https://chat.whatsapp.com/CampusEarnKenyaGuild';
export const WHATSAPP_HELP_URL = 'https://wa.me/254700000000?text=Niaje%20CampusEarn%20Support%2C%20nahitaji%20usaidizi.';

export type PackageType = 'none' | 'primary' | 'secondary' | 'premium';
export type PaidPackageType = Exclude<PackageType, 'none'>;

export interface PackagePlan {
  id: PaidPackageType;
  name: string;
  tagline: string;
  feeKes: number;
  dailyTasks: number;
  rewardPerTaskKes: number;
  dailyEarningKes: number;
  monthlyPotentialKes: number;
  highlights: string[];
}

export const PACKAGE_PLANS: PackagePlan[] = [
  {
    id: 'primary',
    name: 'Primary',
    tagline: 'Starter campus tier · 2 daily tasks',
    feeKes: 500,
    dailyTasks: 2,
    rewardPerTaskKes: 100,
    dailyEarningKes: 200,
    monthlyPotentialKes: 6000,
    highlights: [
      'Task 2 kila siku saa 6:00 AM EAT',
      'KES 100.00 kwa kila task iliyopitishwa',
      'Toa pesa moja kwa moja kwa M-Pesa',
      'WhatsApp guild & quick guides',
    ],
  },
  {
    id: 'secondary',
    name: 'Secondary',
    tagline: 'Standard student tier · 2x rate',
    feeKes: 1000,
    dailyTasks: 2,
    rewardPerTaskKes: 200,
    dailyEarningKes: 400,
    monthlyPotentialKes: 12000,
    highlights: [
      'Task 2 za kiwango cha kati kila siku',
      'KES 200.00 kwa kila task iliyopitishwa',
      'Priority M-Pesa Paystack settlement',
      'App testing & campus survey briefs',
    ],
  },
  {
    id: 'premium',
    name: 'Premium',
    tagline: 'High-yield tier · maximum daily rate',
    feeKes: 2000,
    dailyTasks: 2,
    rewardPerTaskKes: 400,
    dailyEarningKes: 800,
    monthlyPotentialKes: 24000,
    highlights: [
      'Task 2 za premium kila asubuhi 6:00 AM EAT',
      'KES 400.00 kwa kila task iliyopitishwa',
      'Fastest M-Pesa payout clearance',
      'Client QA & field audit briefs',
    ],
  },
];

export const KENYAN_UNIVERSITIES = [
  'University of Nairobi',
  'Kenyatta University',
  'Strathmore University',
  'Jomo Kenyatta University (JKUAT)',
  'Moi University',
  'Egerton University',
  'Technical University of Kenya',
  'Maseno University',
  'Mount Kenya University',
  'Kabarak University',
  'Other Kenyan College / TVET',
];

export interface UserProfile {
  userID: string;
  name: string;
  email: string;
  phone: string;
  mpesaNumber: string;
  campus: string;
  packageType: PackageType;
  packagePaidDate?: string;
  lastPaymentId?: string;
  lastPayoutId?: string;
  tasksCompleted: number;
  totalEarnings: number;
  balance: number;
  referralCode: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type TaskCategory = 'survey' | 'social' | 'research' | 'testing' | 'content';
export type TaskStatus = 'assigned' | 'completed' | 'approved';

export interface StudentTask {
  taskID: string;
  title: string;
  description: string;
  type: TaskCategory;
  packageTier: PaidPackageType;
  assignedTo: string;
  status: TaskStatus;
  reward: number;
  clientName: string;
  proofUrl: string;
  proofNote: string;
  assignedDate: string;
  createdAt: Timestamp;
  dueDate: string;
  updatedAt: Timestamp;
}

export interface TaskTemplate {
  templateID: string;
  title: string;
  description: string;
  type: TaskCategory;
  clientID: string;
  clientName: string;
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentRecord {
  paymentID: string;
  userID: string;
  amount: number;
  packageType: PaidPackageType;
  paystackReference: string;
  channel: string;
  status: 'pending' | 'success' | 'failed';
  date: Timestamp;
}

export interface PayoutRecord {
  payoutID: string;
  userID: string;
  userName: string;
  mpesaNumber: string;
  amount: number;
  taskIDs: string[];
  paystackTransferCode: string;
  status: 'pending' | 'processing' | 'paid' | 'failed';
  date: Timestamp;
  updatedAt: Timestamp;
}

export interface ClientRecord {
  clientID: string;
  company: string;
  contactEmail: string;
  taskBudget: number;
  tasksRemaining: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LeaderboardEntry {
  userID: string;
  displayName: string;
  campus: string;
  packageType: PackageType;
  tasksCompleted: number;
  totalEarnings: number;
  updatedAt: Timestamp;
}

export interface InquiryRecord {
  inquiryID: string;
  name: string;
  email: string;
  campusOrCompany: string;
  subject: string;
  message: string;
  status: 'new' | 'resolved';
  createdAt: Timestamp;
}

export function getTodayEATDate(): string {
  const now = new Date();
  const eatOffsetMs = 3 * 60 * 60 * 1000;
  const eat = new Date(now.getTime() + eatOffsetMs);
  return eat.toISOString().slice(0, 10);
}

export function formatKes(amount: number): string {
  return `KES ${Number(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatEAT(ts?: Timestamp | string | Date | null): string {
  let d: Date;
  if (!ts) {
    d = new Date();
  } else if (typeof ts === 'string') {
    d = new Date(ts);
  } else if (ts instanceof Date) {
    d = ts;
  } else if (typeof (ts as Timestamp).toDate === 'function') {
    d = (ts as Timestamp).toDate();
  } else {
    d = new Date();
  }
  if (Number.isNaN(d.getTime())) return '—';
  const formatted = new Intl.DateTimeFormat('en-KE', {
    timeZone: 'Africa/Nairobi',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${formatted} EAT`;
}

export function formatTxCode(seed: string): string {
  const clean = (seed || 'CE000000').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const tail = clean.slice(-6).padStart(6, '8');
  return `QKX7${tail}`;
}
