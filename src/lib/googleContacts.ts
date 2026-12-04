import { parseJsonResponse } from './safeJson';

export interface GoogleContactItem {
  resourceName: string;
  etag?: string;
  displayName: string;
  givenName: string;
  familyName: string;
  phone: string;
  email: string;
  organization: string;
  source: 'connections' | 'other';
}

export interface GoogleSelfProfile {
  name: string;
  phone: string;
  email: string;
  organization: string;
  address: string;
  gender: string;
  birthday: string;
}

interface PeoplePerson {
  resourceName?: string;
  etag?: string;
  names?: Array<{ displayName?: string; givenName?: string; familyName?: string }>;
  emailAddresses?: Array<{ value?: string }>;
  phoneNumbers?: Array<{ value?: string; canonicalForm?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
  addresses?: Array<{ formattedValue?: string }>;
  genders?: Array<{ formattedValue?: string; value?: string }>;
  birthdays?: Array<{ date?: { year?: number; month?: number; day?: number } }>;
}

export class PeopleAuthExpiredError extends Error {
  constructor(message = 'Session ya Google Contacts imeisha. Unganisha tena.') {
    super(message);
    this.name = 'PeopleAuthExpiredError';
  }
}

async function peopleFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new PeopleAuthExpiredError(
      'Ruhusa ya Google Contacts inahitaji kuthibitishwa tena (Sign in with Google).'
    );
  }

  if (!res.ok) {
    const { data: errBody } = await parseJsonResponse<{ error?: { message?: string } }>(res);
    throw new Error(
      errBody?.error?.message || `Google Contacts API error (HTTP ${res.status}).`
    );
  }

  if (res.status === 204) {
    return {} as T;
  }

  const { data, rawText, isHtml } = await parseJsonResponse<T>(res);
  if (isHtml) {
    throw new Error(
      `Google Contacts returned an unexpected HTML response (HTTP ${res.status}). Jaribu kuunganisha tena.`
    );
  }
  if (!rawText.trim()) {
    return {} as T;
  }
  if (data === null) {
    throw new Error('Google Contacts returned invalid JSON. Jaribu tena.');
  }
  return data;
}

function mapPersonToContact(
  person: PeoplePerson,
  source: 'connections' | 'other'
): GoogleContactItem {
  const primaryName = person.names?.[0];
  const email = person.emailAddresses?.[0]?.value || '';
  const phone = person.phoneNumbers?.[0]?.canonicalForm || person.phoneNumbers?.[0]?.value || '';
  const org = person.organizations?.[0]?.name || '';
  const displayName =
    primaryName?.displayName ||
    [primaryName?.givenName, primaryName?.familyName].filter(Boolean).join(' ') ||
    email ||
    phone ||
    'Unnamed Contact';

  return {
    resourceName: person.resourceName || '',
    etag: person.etag,
    displayName,
    givenName: primaryName?.givenName || displayName.split(' ')[0] || '',
    familyName: primaryName?.familyName || displayName.split(' ').slice(1).join(' ') || '',
    phone,
    email,
    organization: org,
    source,
  };
}

export async function fetchGoogleContacts(accessToken: string): Promise<GoogleContactItem[]> {
  const connectionsPromise = peopleFetch<{ connections?: PeoplePerson[] }>(
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=100&sortOrder=FIRST_NAME_ASCENDING',
    accessToken
  );

  const otherPromise = peopleFetch<{ otherContacts?: PeoplePerson[] }>(
    'https://people.googleapis.com/v1/otherContacts?readMask=names,emailAddresses,phoneNumbers&pageSize=50',
    accessToken
  ).catch(() => ({ otherContacts: [] }));

  const [connData, otherData] = await Promise.all([connectionsPromise, otherPromise]);

  const primary = (connData.connections || []).map((p) => mapPersonToContact(p, 'connections'));
  const others = (otherData.otherContacts || []).map((p) => mapPersonToContact(p, 'other'));

  const seen = new Set(primary.map((c) => c.resourceName));
  const combined = [...primary];
  for (const item of others) {
    if (!seen.has(item.resourceName)) {
      combined.push(item);
    }
  }
  return combined;
}

export async function fetchMyGoogleProfile(accessToken: string): Promise<GoogleSelfProfile> {
  const data = await peopleFetch<PeoplePerson>(
    'https://people.googleapis.com/v1/people/me?personFields=names,emailAddresses,phoneNumbers,organizations,addresses,genders,birthdays',
    accessToken
  );

  const bday = data.birthdays?.[0]?.date;
  const birthdayStr = bday?.month && bday?.day
    ? `${bday.year ? `${bday.year}-` : ''}${String(bday.month).padStart(2, '0')}-${String(bday.day).padStart(2, '0')}`
    : '';

  return {
    name: data.names?.[0]?.displayName || '',
    phone: data.phoneNumbers?.[0]?.canonicalForm || data.phoneNumbers?.[0]?.value || '',
    email: data.emailAddresses?.[0]?.value || '',
    organization: data.organizations?.[0]?.name || '',
    address: data.addresses?.[0]?.formattedValue || '',
    gender: data.genders?.[0]?.formattedValue || data.genders?.[0]?.value || '',
    birthday: birthdayStr,
  };
}

export async function createGoogleContact(
  accessToken: string,
  input: { givenName: string; familyName?: string; phone?: string; email?: string; organization?: string }
): Promise<GoogleContactItem> {
  const body: Record<string, unknown> = {
    names: [{ givenName: input.givenName.trim(), familyName: (input.familyName || '').trim() }],
  };
  if (input.phone?.trim()) {
    body.phoneNumbers = [{ value: input.phone.trim(), type: 'mobile' }];
  }
  if (input.email?.trim()) {
    body.emailAddresses = [{ value: input.email.trim(), type: 'home' }];
  }
  if (input.organization?.trim()) {
    body.organizations = [{ name: input.organization.trim() }];
  }

  const created = await peopleFetch<PeoplePerson>(
    'https://people.googleapis.com/v1/people:createContact?personFields=names,emailAddresses,phoneNumbers,organizations',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return mapPersonToContact(created, 'connections');
}

export async function updateGoogleContact(
  accessToken: string,
  contact: GoogleContactItem,
  updates: { givenName: string; familyName?: string; phone?: string; email?: string; organization?: string }
): Promise<GoogleContactItem> {
  if (!contact.resourceName || !contact.etag) {
    throw new Error('Contact hii haiwezi kuhaririwa moja kwa moja.');
  }

  const body: Record<string, unknown> = {
    etag: contact.etag,
    names: [{ givenName: updates.givenName.trim(), familyName: (updates.familyName || '').trim() }],
    phoneNumbers: updates.phone?.trim() ? [{ value: updates.phone.trim(), type: 'mobile' }] : [],
    emailAddresses: updates.email?.trim() ? [{ value: updates.email.trim(), type: 'home' }] : [],
    organizations: updates.organization?.trim() ? [{ name: updates.organization.trim() }] : [],
  };

  const updated = await peopleFetch<PeoplePerson>(
    `https://people.googleapis.com/v1/${contact.resourceName}:updateContact?updatePersonFields=names,phoneNumbers,emailAddresses,organizations&personFields=names,emailAddresses,phoneNumbers,organizations`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );
  return mapPersonToContact(updated, 'connections');
}

export async function deleteGoogleContact(
  accessToken: string,
  resourceName: string
): Promise<void> {
  await peopleFetch<Record<string, never>>(
    `https://people.googleapis.com/v1/${resourceName}:deleteContact`,
    accessToken,
    { method: 'DELETE' }
  );
}

export function buildKenyanWhatsAppInviteUrl(phone: string, referralCode: string, senderName: string): string {
  const digits = phone.replace(/\D/g, '');
  let normalized = digits;
  if (digits.startsWith('0') && digits.length === 10) {
    normalized = `254${digits.slice(1)}`;
  } else if (digits.length === 9 && (digits.startsWith('7') || digits.startsWith('1'))) {
    normalized = `254${digits}`;
  }
  const text = encodeURIComponent(
    `Sasa! ${senderName || 'Mimi'} natumia CampusEarn kupata task 2 kila siku na kulipwa via M-Pesa. Tumia referral code yangu ${referralCode || ''} kujiunga.`
  );
  return normalized ? `https://wa.me/${normalized}?text=${text}` : `https://wa.me/?text=${text}`;
}
