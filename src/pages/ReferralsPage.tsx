import {
  BookUser,
  Check,
  Copy,
  ExternalLink,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import type { AppRoute } from '../components/AppShell';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyStatePanel, ErrorRetryPanel, SkeletonTableRows } from '../components/DataStates';
import { GoogleSignInButton } from '../components/GoogleSignInButton';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import {
  buildKenyanWhatsAppInviteUrl,
  createGoogleContact,
  deleteGoogleContact,
  fetchGoogleContacts,
  fetchMyGoogleProfile,
  PeopleAuthExpiredError,
  updateGoogleContact,
  type GoogleContactItem,
  type GoogleSelfProfile,
} from '../lib/googleContacts';
import { formatEAT, formatKes, WHATSAPP_COMMUNITY_URL, type LeaderboardEntry } from '../types';

type PendingMutation =
  | {
      kind: 'create';
      payload: {
        givenName: string;
        familyName: string;
        phone: string;
        email: string;
        organization: string;
      };
    }
  | {
      kind: 'update';
      contact: GoogleContactItem;
      payload: {
        givenName: string;
        familyName: string;
        phone: string;
        email: string;
        organization: string;
      };
    }
  | {
      kind: 'delete';
      contact: GoogleContactItem;
    };

export function ReferralsPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const {
    firebaseUser,
    profile,
    googleAccessToken,
    connectGoogleContacts,
    clearGoogleAccessToken,
  } = useAuth();

  // Leaderboard state
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrySeed, setRetrySeed] = useState(0);
  const [campusFilter, setCampusFilter] = useState('All');
  const [copied, setCopied] = useState(false);

  // Google Contacts state
  const [contacts, setContacts] = useState<GoogleContactItem[]>([]);
  const [myGoogleProfile, setMyGoogleProfile] = useState<GoogleSelfProfile | null>(null);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactsError, setContactsError] = useState<string | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [contactNotice, setContactNotice] = useState<string | null>(null);

  // Add / Edit Contact inline form state
  const [showContactForm, setShowContactForm] = useState(false);
  const [editingContact, setEditingContact] = useState<GoogleContactItem | null>(null);
  const [formGivenName, setFormGivenName] = useState('');
  const [formFamilyName, setFormFamilyName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formOrg, setFormOrg] = useState('');

  // Mandatory confirmation dialog state for mutating Google Contacts API calls
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [mutatingContact, setMutatingContact] = useState(false);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    const q = query(
      collection(db, 'leaderboard'),
      orderBy('totalEarnings', 'desc'),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setEntries(snap.docs.map((d) => d.data() as LeaderboardEntry));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        setLoadError(error.message || 'Imeshindwa kupakia Campus Leaderboard. Jaribu tena.');
      }
    );
    return () => unsub();
  }, [retrySeed]);

  async function loadContactsWithToken(token: string) {
    setContactsLoading(true);
    setContactsError(null);
    try {
      const [list, me] = await Promise.all([
        fetchGoogleContacts(token),
        fetchMyGoogleProfile(token).catch(() => null),
      ]);
      setContacts(list);
      if (me) setMyGoogleProfile(me);
    } catch (err) {
      if (err instanceof PeopleAuthExpiredError) {
        clearGoogleAccessToken();
      }
      setContactsError(err instanceof Error ? err.message : 'Imeshindwa kupakia Google Contacts.');
    } finally {
      setContactsLoading(false);
    }
  }

  useEffect(() => {
    if (googleAccessToken) {
      loadContactsWithToken(googleAccessToken);
    } else {
      setContacts([]);
      setMyGoogleProfile(null);
    }
  }, [googleAccessToken]);

  async function handleConnectContacts() {
    setConnectingGoogle(true);
    setContactsError(null);
    setContactNotice(null);
    try {
      await connectGoogleContacts();
    } catch (err) {
      setContactsError(err instanceof Error ? err.message : 'Imeshindwa kuunganisha Google Contacts.');
    } finally {
      setConnectingGoogle(false);
    }
  }

  function openNewContactForm() {
    setEditingContact(null);
    setFormGivenName('');
    setFormFamilyName('');
    setFormPhone('');
    setFormEmail('');
    setFormOrg('');
    setShowContactForm(true);
  }

  function openEditContactForm(c: GoogleContactItem) {
    setEditingContact(c);
    setFormGivenName(c.givenName || c.displayName);
    setFormFamilyName(c.familyName || '');
    setFormPhone(c.phone || '');
    setFormEmail(c.email || '');
    setFormOrg(c.organization || '');
    setShowContactForm(true);
  }

  function handleContactFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formGivenName.trim()) return;
    const payload = {
      givenName: formGivenName.trim(),
      familyName: formFamilyName.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim(),
      organization: formOrg.trim(),
    };
    if (editingContact) {
      setPendingMutation({ kind: 'update', contact: editingContact, payload });
    } else {
      setPendingMutation({ kind: 'create', payload });
    }
  }

  async function executeConfirmedMutation() {
    if (!pendingMutation || !googleAccessToken) return;
    setMutatingContact(true);
    setContactsError(null);
    setContactNotice(null);
    try {
      if (pendingMutation.kind === 'create') {
        const created = await createGoogleContact(googleAccessToken, pendingMutation.payload);
        setContacts((prev) => [created, ...prev]);
        setContactNotice(`Contact "${created.displayName}" imeongezwa kwa Google Contacts.`);
        setShowContactForm(false);
      } else if (pendingMutation.kind === 'update') {
        const updated = await updateGoogleContact(
          googleAccessToken,
          pendingMutation.contact,
          pendingMutation.payload
        );
        setContacts((prev) =>
          prev.map((item) => (item.resourceName === updated.resourceName ? updated : item))
        );
        setContactNotice(`Contact "${updated.displayName}" imesasishwa.`);
        setShowContactForm(false);
        setEditingContact(null);
      } else if (pendingMutation.kind === 'delete') {
        await deleteGoogleContact(googleAccessToken, pendingMutation.contact.resourceName);
        setContacts((prev) =>
          prev.filter((item) => item.resourceName !== pendingMutation.contact.resourceName)
        );
        setContactNotice(`Contact "${pendingMutation.contact.displayName}" imefutwa kutoka Google Contacts.`);
      }
      setPendingMutation(null);
    } catch (err) {
      if (err instanceof PeopleAuthExpiredError) {
        clearGoogleAccessToken();
      }
      setContactsError(err instanceof Error ? err.message : 'Mabadiliko hayakukamilika.');
      setPendingMutation(null);
    } finally {
      setMutatingContact(false);
    }
  }

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.organization.toLowerCase().includes(q)
    );
  }, [contacts, contactSearch]);

  const campuses = useMemo(() => {
    const set = new Set(entries.map((e) => e.campus).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [entries]);

  const filtered = useMemo(() => {
    if (campusFilter === 'All') return entries;
    return entries.filter((e) => e.campus === campusFilter);
  }, [entries, campusFilter]);

  function copyReferral() {
    if (!profile?.referralCode) return;
    navigator.clipboard.writeText(profile.referralCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB]">
        <div>
          <h1 className="font-display text-[20px] font-bold text-[#0A2540]">
            Referrals, Contacts & Campus Guild
          </h1>
          <p className="mt-0.5 text-[14px] text-gray-600">
            Code yako ya campus, alika marafiki kutoka Google Contacts, na top earners wa wiki.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-[12px] text-gray-600 font-medium">
          <Lock className="w-3.5 h-3.5 text-[#1BB954]" />
          <span>Secured by Paystack</span>
        </div>
      </div>

      {/* Referral Code & Guild Card */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-[#E5E7EB] rounded p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                Referral code yako
              </h2>
              <p className="mt-0.5 text-[13px] text-gray-600">
                Malipo ni kwa task zilizopitishwa pekee (6:00 AM EAT drop). Tumia code hii kualika wenzako wa campus.
              </p>
            </div>
            <Users className="w-4 h-4 text-[#0A2540] shrink-0 mt-0.5" />
          </div>

          {firebaseUser && profile?.referralCode ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <div className="flex-1 h-12 px-4 bg-[#F9FAFB] border border-[#E5E7EB] rounded flex items-center justify-between">
                <span className="text-[12px] text-gray-500">Code yako</span>
                <span className="font-mono text-[15px] font-bold text-[#0A2540] tracking-wider">
                  {profile.referralCode}
                </span>
              </div>
              <button
                type="button"
                onClick={copyReferral}
                className="h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-4 h-4 text-[#1BB954]" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied' : 'Copy Code'}</span>
              </button>
            </div>
          ) : (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/auth')}
                className="h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
              >
                Ingia kuona referral code yako
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-[#E5E7EB] grid grid-cols-3 gap-3 text-[12px]">
            <div>
              <p className="text-gray-500">Task Drop</p>
              <p className="mt-0.5 font-mono font-semibold text-[#0A2540]">06:00 EAT</p>
            </div>
            <div>
              <p className="text-gray-500">Proof Review</p>
              <p className="mt-0.5 font-mono font-semibold text-[#0A2540]">Under 12h</p>
            </div>
            <div>
              <p className="text-gray-500">Payout Rail</p>
              <p className="mt-0.5 font-mono font-semibold text-[#1BB954]">M-Pesa B2C</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-[#E5E7EB] rounded p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
              CampusEarn Kenya WhatsApp Guild
            </h2>
            <p className="mt-1 text-[13px] text-gray-600 leading-snug">
              Pata briefing ya task za leo, proof walkthroughs, na updates za M-Pesa batch payouts pamoja na students wengine.
            </p>
          </div>
          <a
            href={WHATSAPP_COMMUNITY_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-12 px-4 bg-[#1BB954] text-white text-[14px] font-semibold rounded hover:bg-[#17A34A] inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span>Join WhatsApp Group</span>
            <ExternalLink className="w-4 h-4 shrink-0" />
          </a>
        </div>
      </section>

      {/* Google Contacts & Campus Invites */}
      <section className="bg-white border border-[#E5E7EB] rounded p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
          <div className="flex items-start gap-2.5">
            <BookUser className="w-5 h-5 text-[#0A2540] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
                Google Contacts — Alika Campus Friends
              </h2>
              <p className="text-[13px] text-gray-600">
                Vuta contacts zako kutoka Google, tuma invite ya WhatsApp na code yako, au hifadhi campus contacts.
              </p>
            </div>
          </div>

          {googleAccessToken && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={contactsLoading}
                onClick={() => loadContactsWithToken(googleAccessToken)}
                className="h-10 px-3 bg-white border border-[#E5E7EB] rounded text-[13px] font-semibold text-[#0A2540] hover:bg-gray-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${contactsLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={openNewContactForm}
                className="h-10 px-3.5 bg-[#0A2540] text-white rounded text-[13px] font-semibold hover:bg-[#133558] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Contact</span>
              </button>
            </div>
          )}
        </div>

        {contactNotice && (
          <div className="p-3 bg-[#F9FAFB] border border-[#1BB954] rounded text-[13px] text-[#0A2540] flex items-center justify-between gap-3">
            <span>{contactNotice}</span>
            <button
              type="button"
              onClick={() => setContactNotice(null)}
              className="text-[12px] font-semibold underline cursor-pointer shrink-0"
            >
              Funga
            </button>
          </div>
        )}

        {contactsError && (
          <ErrorRetryPanel
            title="Hitilafu kwenye Google Contacts"
            message={contactsError}
            onRetry={() => {
              if (googleAccessToken) {
                loadContactsWithToken(googleAccessToken);
              } else {
                handleConnectContacts();
              }
            }}
          />
        )}

        {!googleAccessToken ? (
          <div className="bg-[#F9FAFB] border border-[#E5E7EB] rounded p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1 max-w-lg">
              <p className="text-[14px] font-semibold text-[#0A2540]">
                Unganisha Google Contacts zako
              </p>
              <p className="text-[13px] text-gray-600">
                Kwa ruhusa yako, tunaweza kusoma contacts zako, kukuonyesha namba zao kwa mialiko ya WhatsApp, na kuhifadhi contacts mpya za campus.
              </p>
            </div>
            <div className="sm:w-64 shrink-0">
              <GoogleSignInButton
                onClick={handleConnectContacts}
                disabled={connectingGoogle}
                label={connectingGoogle ? 'Connecting...' : 'Sign in with Google'}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {myGoogleProfile && (myGoogleProfile.phone || myGoogleProfile.organization) && (
              <div className="px-3.5 py-2.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded text-[12px] text-gray-700 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold text-[#0A2540]">Google Account: {myGoogleProfile.name || myGoogleProfile.email}</span>
                {myGoogleProfile.phone && <span className="font-mono">Phone: {myGoogleProfile.phone}</span>}
                {myGoogleProfile.organization && <span>Org: {myGoogleProfile.organization}</span>}
              </div>
            )}

            {showContactForm && (
              <form
                onSubmit={handleContactFormSubmit}
                className="bg-[#F9FAFB] border border-[#E5E7EB] rounded p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-[15px] font-bold text-[#0A2540] inline-flex items-center gap-2">
                    <UserPlus className="w-4 h-4" />
                    <span>{editingContact ? `Hariri Contact: ${editingContact.displayName}` : 'Ongeza Campus Contact'}</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setShowContactForm(false);
                      setEditingContact(null);
                    }}
                    className="text-[12px] font-semibold text-gray-600 hover:text-[#0A2540] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12px] font-medium text-gray-700 mb-1">First Name</label>
                    <input
                      type="text"
                      required
                      value={formGivenName}
                      onChange={(e) => setFormGivenName(e.target.value)}
                      placeholder="Kevin"
                      className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-gray-700 mb-1">Last Name</label>
                    <input
                      type="text"
                      value={formFamilyName}
                      onChange={(e) => setFormFamilyName(e.target.value)}
                      placeholder="Otieno"
                      className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-gray-700 mb-1">Phone / M-Pesa</label>
                    <input
                      type="tel"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="0712345678"
                      className="w-full h-11 px-3 text-[14px] font-mono border border-[#E5E7EB] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] font-medium text-gray-700 mb-1">Email</label>
                    <input
                      type="email"
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      placeholder="kevin@students.uonbi.ac.ke"
                      className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[12px] font-medium text-gray-700 mb-1">Campus / Organization</label>
                  <input
                    type="text"
                    value={formOrg}
                    onChange={(e) => setFormOrg(e.target.value)}
                    placeholder="University of Nairobi"
                    className="w-full h-11 px-3 text-[14px] border border-[#E5E7EB] rounded bg-white"
                  />
                </div>

                <button
                  type="submit"
                  className="h-12 px-5 bg-[#0A2540] text-white text-[14px] font-semibold rounded hover:bg-[#133558] cursor-pointer"
                >
                  {editingContact ? 'Review Update' : 'Review & Save Contact'}
                </button>
              </form>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-sm">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={contactSearch}
                  onChange={(e) => setContactSearch(e.target.value)}
                  placeholder="Tafuta jina, namba, au email..."
                  className="w-full h-11 pl-9 pr-3 text-[13px] border border-[#E5E7EB] rounded bg-white focus:outline-none focus:border-[#0A2540]"
                />
              </div>
              <span className="font-mono text-[12px] text-gray-500">
                {filteredContacts.length} contacts
              </span>
            </div>

            {contactsLoading ? (
              <SkeletonTableRows rows={4} />
            ) : filteredContacts.length === 0 ? (
              <EmptyStatePanel
                icon={BookUser}
                title="Hakuna contacts zilizopatikana"
                description="Akaunti hii haina contacts zinazolingana na search yako, au unaweza kuongeza contact mpya."
                actionLabel="Ongeza Contact"
                onAction={openNewContactForm}
              />
            ) : (
              <div className="border border-[#E5E7EB] rounded overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[12px] text-gray-500">
                      <th className="py-2.5 px-4 font-medium">Name</th>
                      <th className="py-2.5 px-4 font-medium">Phone</th>
                      <th className="py-2.5 px-4 font-medium">Email / Campus</th>
                      <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {filteredContacts.slice(0, 40).map((c) => (
                      <tr key={c.resourceName} className="hover:bg-[#F9FAFB]">
                        <td className="py-3 px-4 font-semibold text-[#0A2540] whitespace-nowrap">
                          {c.displayName}
                        </td>
                        <td className="py-3 px-4 font-mono text-[12px] text-gray-700 whitespace-nowrap">
                          {c.phone || '—'}
                        </td>
                        <td className="py-3 px-4 text-[12px] text-gray-600">
                          <div>{c.email || '—'}</div>
                          {c.organization && <div className="text-gray-400">{c.organization}</div>}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={buildKenyanWhatsAppInviteUrl(
                                c.phone,
                                profile?.referralCode || '',
                                profile?.name || ''
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 px-3 bg-[#1BB954] text-white text-[12px] font-semibold rounded hover:bg-[#17A34A] inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Invite</span>
                            </a>
                            {c.source === 'connections' && c.etag && (
                              <>
                                <button
                                  type="button"
                                  aria-label={`Edit ${c.displayName}`}
                                  onClick={() => openEditContactForm(c)}
                                  className="h-9 w-9 border border-[#E5E7EB] rounded inline-flex items-center justify-center text-[#0A2540] hover:bg-gray-100 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${c.displayName}`}
                                  onClick={() => setPendingMutation({ kind: 'delete', contact: c })}
                                  className="h-9 w-9 border border-[#E5E7EB] rounded inline-flex items-center justify-center text-red-600 hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Live Campus Leaderboard */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#0A2540]" />
            <h2 className="font-display text-[16px] font-bold text-[#0A2540]">
              Campus Leaderboard
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="campus-filter" className="text-[12px] font-medium text-gray-600">
              Campus:
            </label>
            <select
              id="campus-filter"
              value={campusFilter}
              onChange={(e) => setCampusFilter(e.target.value)}
              className="h-10 px-3 text-[13px] border border-[#E5E7EB] rounded bg-white text-[#0A2540]"
            >
              {campuses.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <SkeletonTableRows rows={5} />
        ) : loadError ? (
          <ErrorRetryPanel
            title="Leaderboard haikupakia"
            message={loadError}
            onRetry={() => setRetrySeed((n) => n + 1)}
          />
        ) : filtered.length === 0 ? (
          <EmptyStatePanel
            icon={Trophy}
            title="Hakuna student earners kwenye orodha bado"
            description="Kamilisha task za leo na zipitishwe ili jina lako lionekane kwenye leaderboard."
            actionLabel="Angalia Task za leo"
            onAction={() => onNavigate('/tasks')}
          />
        ) : (
          <div className="bg-white border border-[#E5E7EB] rounded overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[12px] text-gray-500">
                  <th className="py-2.5 px-4 font-medium">Rank</th>
                  <th className="py-2.5 px-4 font-medium">Student</th>
                  <th className="py-2.5 px-4 font-medium">Campus</th>
                  <th className="py-2.5 px-4 font-medium">Tier</th>
                  <th className="py-2.5 px-4 font-medium text-right">Tasks</th>
                  <th className="py-2.5 px-4 font-medium text-right">Updated</th>
                  <th className="py-2.5 px-4 font-medium text-right">Total Earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {filtered.map((entry, idx) => (
                  <tr key={entry.userID} className="hover:bg-[#F9FAFB]">
                    <td className="py-3 px-4 font-mono text-[12px] font-semibold text-gray-500 tabular-nums">
                      #{idx + 1}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0A2540] whitespace-nowrap">
                      {entry.displayName}
                    </td>
                    <td className="py-3 px-4 text-gray-600">{entry.campus}</td>
                    <td className="py-3 px-4 text-[12px] capitalize font-medium text-[#0A2540]">
                      {entry.packageType}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-gray-700">
                      {entry.tasksCompleted}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[11px] text-gray-500 whitespace-nowrap">
                      {formatEAT(entry.updatedAt)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#1BB954] whitespace-nowrap">
                      {formatKes(entry.totalEarnings)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Mandatory User Confirmation Dialog for Mutating Google Contacts Operations */}
      <ConfirmDialog
        open={Boolean(pendingMutation)}
        busy={mutatingContact}
        destructive={pendingMutation?.kind === 'delete'}
        title={
          pendingMutation?.kind === 'delete'
            ? 'Futa contact kutoka Google Contacts?'
            : pendingMutation?.kind === 'update'
              ? 'Sasisha contact kwenye Google Contacts?'
              : 'Ongeza contact mpya kwa Google Contacts?'
        }
        description={
          pendingMutation?.kind === 'delete'
            ? `Je, una uhakika unataka kufuta "${pendingMutation.contact.displayName}" kabisa kutoka Google Contacts zako?`
            : pendingMutation?.kind === 'update'
              ? `Maelezo ya "${pendingMutation.contact.displayName}" yatabadilishwa kwenye akaunti yako ya Google Contacts.`
              : 'Contact hii mpya itahifadhiwa moja kwa moja kwenye akaunti yako ya Google Contacts.'
        }
        details={
          pendingMutation?.kind === 'delete'
            ? [
                `Name: ${pendingMutation.contact.displayName}`,
                `Phone: ${pendingMutation.contact.phone || '—'}`,
                `Email: ${pendingMutation.contact.email || '—'}`,
              ]
            : pendingMutation
              ? [
                  `Name: ${pendingMutation.payload.givenName} ${pendingMutation.payload.familyName}`.trim(),
                  `Phone: ${pendingMutation.payload.phone || '—'}`,
                  `Email: ${pendingMutation.payload.email || '—'}`,
                ]
              : []
        }
        confirmLabel={
          pendingMutation?.kind === 'delete'
            ? 'Confirm Delete'
            : pendingMutation?.kind === 'update'
              ? 'Confirm Update'
              : 'Confirm Save'
        }
        onConfirm={executeConfirmedMutation}
        onCancel={() => {
          if (!mutatingContact) setPendingMutation(null);
        }}
      />
    </div>
  );
}
