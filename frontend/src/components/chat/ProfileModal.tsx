import React, { useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookUser,
  Camera,
  CheckCircle2,
  ChevronRight,
  Loader2,
  ShieldCheck,
  Upload,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';

interface ContactInput {
  name: string;
  phone: string;
  email: string;
}

function parseVcfOrCsv(text: string): ContactInput[] {
  const results: ContactInput[] = [];
  if (text.includes('BEGIN:VCARD')) {
    const cards = text.split('BEGIN:VCARD').slice(1);
    for (const card of cards) {
      const fnMatch = card.match(/FN[^:]*:(.+)/i);
      const telMatch = card.match(/TEL[^:]*:(.+)/i);
      const emailMatch = card.match(/EMAIL[^:]*:(.+)/i);
      const name = fnMatch?.[1]?.trim();
      if (name) {
        results.push({
          name,
          phone: telMatch?.[1]?.trim() || '',
          email: emailMatch?.[1]?.trim() || '',
        });
      }
    }
    return results;
  }

  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  for (const line of lines) {
    const [name, phone = '', email = ''] = line.split(',').map((s) => s.trim());
    if (name && name.toLowerCase() !== 'name') {
      results.push({ name, phone, email });
    }
  }
  return results;
}

interface ProfileModalProps {
  open: boolean;
  initialTab?: 'menu' | 'profile' | 'contacts';
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  open,
  initialTab = 'menu',
  onClose,
}) => {
  const { profile, refreshProfile } = useAuth();
  const [tab, setTab] = useState<'menu' | 'profile' | 'contacts'>(initialTab);

  // Profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Contacts permission & sync state
  const [contactAllowed, setContactAllowed] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem('chatsphere-contacts-allowed') === 'true'
  );
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setEditingProfile(false);
      setMessage(null);
      setFullName(profile?.full_name || '');
      setPhone(profile?.phone || '');
      setBio(profile?.bio || '');
    }
  }, [open, initialTab, profile]);

  if (!open) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      await api.patch('/users/me', {
        full_name: fullName.trim(),
        phone: phone.trim(),
        bio: bio.trim(),
      });
      await refreshProfile();
      setMessage('Profile updated!');
      setEditingProfile(false);
    } catch {
      setMessage('Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append('avatar', file);
      await api.post('/users/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      await refreshProfile();
      setMessage('Avatar uploaded!');
    } catch {
      setMessage('Avatar upload failed (image must be under 5MB).');
    } finally {
      setUploading(false);
    }
  };

  const requestNotifications = async () => {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setMessage(`Browser notifications: ${perm}`);
  };

  const syncToBackend = async (contacts: ContactInput[]) => {
    if (contacts.length === 0) {
      setContactError('No valid contacts found to sync.');
      return;
    }
    setSyncingContacts(true);
    setContactError(null);
    setContactMsg(null);
    try {
      const { data } = await api.post<{ synced: number }>('/contacts/sync', { contacts });
      window.localStorage.setItem('chatsphere-contacts-allowed', 'true');
      setContactAllowed(true);
      setContactMsg(`Synced ${data.synced} contact(s) to Supabase!`);
      setManualName('');
      setManualPhone('');
      setManualEmail('');
    } catch {
      setContactError('Failed to store contacts in Supabase.');
    } finally {
      setSyncingContacts(false);
    }
  };

  const handleAllowDeviceContacts = async () => {
    setContactError(null);
    setContactMsg(null);
    const nav = navigator as Navigator & {
      contacts?: {
        select: (
          props: string[],
          opts?: { multiple?: boolean }
        ) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>;
      };
    };

    if (nav.contacts && typeof nav.contacts.select === 'function') {
      try {
        const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: true });
        const mapped: ContactInput[] = picked
          .filter((c) => c.name?.[0])
          .map((c) => ({
            name: c.name![0],
            phone: c.tel?.[0] || '',
            email: c.email?.[0] || '',
          }));
        await syncToBackend(mapped);
        return;
      } catch {
        setContactError('Contact picker cancelled. You can import .vcf/.csv or add a contact below.');
        return;
      }
    }

    window.localStorage.setItem('chatsphere-contacts-allowed', 'true');
    setContactAllowed(true);
    setContactMsg('Contact permission allowed! Import a .vcf/.csv file or add a contact below.');
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseVcfOrCsv(text);
    await syncToBackend(parsed);
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;
    await syncToBackend([
      { name: manualName.trim(), phone: manualPhone.trim(), email: manualEmail.trim() },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="liquid-glass w-full max-w-md rounded-3xl p-6">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {tab !== 'menu' && (
              <button
                type="button"
                onClick={() => {
                  if (tab === 'profile' && editingProfile) {
                    setEditingProfile(false);
                  } else {
                    setTab('menu');
                  }
                }}
                aria-label="Back to settings"
                className="rounded-lg p-1 text-charcoal-muted hover:bg-slate-200/40 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <h3 className="text-lg font-bold text-charcoal dark:text-white">
              {tab === 'menu'
                ? 'Settings'
                : tab === 'profile'
                  ? editingProfile
                    ? 'Edit Profile'
                    : 'Profile Details'
                  : 'Contacts & Sync'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1 text-charcoal-muted hover:bg-slate-200/40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {tab === 'menu' ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white/80 p-4 text-left transition hover:border-emerald-500/40 hover:bg-emerald-50/60 dark:border-slate-700 dark:bg-slate-900/80 dark:hover:bg-emerald-950/30"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-charcoal dark:text-white">Profile</p>
                  <p className="text-xs text-charcoal-muted dark:text-slate-400">
                    Avatar, full name, phone number, bio &amp; notifications
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-charcoal-muted" />
            </button>

            <button
              type="button"
              onClick={() => setTab('contacts')}
              className="flex w-full items-center justify-between rounded-2xl border border-slate-200 bg-white/80 p-4 text-left transition hover:border-emerald-500/40 hover:bg-emerald-50/60 dark:border-slate-700 dark:bg-slate-900/80 dark:hover:bg-emerald-950/30"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                  <BookUser className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-charcoal dark:text-white">
                    Contacts &amp; Sync
                  </p>
                  <p className="text-xs text-charcoal-muted dark:text-slate-400">
                    Allow contact permission, import .vcf/.csv, or add contacts
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-charcoal-muted" />
            </button>
          </div>
        ) : tab === 'profile' ? (
          !editingProfile ? (
            <div className="space-y-5">
              <div className="flex flex-col items-center text-center">
                <div className="mb-3 flex h-20 w-20 items-center justify-center overflow-hidden rounded-3xl bg-emerald-600 text-2xl font-bold text-white shadow-md">
                  {profile?.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={profile.username}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (profile?.full_name || 'U').slice(0, 2).toUpperCase()
                  )}
                </div>
                <h4 className="text-lg font-bold text-charcoal dark:text-white">
                  {profile?.full_name || 'Your Name'}
                </h4>
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  @{profile?.username || 'user'}
                </p>
              </div>

              <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs dark:border-slate-700 dark:bg-slate-900/70">
                <div className="flex justify-between gap-3">
                  <span className="font-semibold text-charcoal-muted dark:text-slate-400">
                    Email
                  </span>
                  <span className="truncate font-medium text-charcoal dark:text-white">
                    {profile?.email || 'Not set'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="font-semibold text-charcoal-muted dark:text-slate-400">
                    Phone
                  </span>
                  <span className="font-medium text-charcoal dark:text-white">
                    {profile?.phone || 'Not set'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="font-semibold text-charcoal-muted dark:text-slate-400">
                    Bio
                  </span>
                  <span className="max-w-[220px] text-right font-medium text-charcoal dark:text-white">
                    {profile?.bio || 'No bio added yet'}
                  </span>
                </div>
              </div>

              {message && <p className="text-center text-xs font-medium text-emerald-600">{message}</p>}

              <button
                type="button"
                onClick={() => {
                  setMessage(null);
                  setEditingProfile(true);
                }}
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700"
              >
                Change Profile
              </button>
            </div>
          ) : (
            <>
              <div className="mb-5 flex items-center gap-4">
                <div className="relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-emerald-600 text-lg font-bold text-white">
                  {profile?.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={profile.username}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (profile?.full_name || 'U').slice(0, 2).toUpperCase()
                  )}
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-charcoal hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
                  {uploading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  Upload Avatar
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleAvatarChange}
                  />
                </label>
              </div>

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal dark:text-slate-200">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal dark:text-slate-200">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-charcoal dark:text-slate-200">
                    Bio
                  </label>
                  <textarea
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Tell others a bit about yourself..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>

                <button
                  type="button"
                  onClick={requestNotifications}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Enable Browser Notifications
                </button>

                {message && <p className="text-xs font-medium text-emerald-600">{message}</p>}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingProfile(false)}
                    className="rounded-xl border border-slate-200 py-2.5 text-sm font-semibold text-charcoal hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save Changes
                  </button>
                </div>
              </form>
            </>
          )
        ) : (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-2xl bg-emerald-50/80 p-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Contact permission:{' '}
                <strong>{contactAllowed ? 'Allowed' : 'Not granted yet'}</strong>. Synced contacts
                are stored in Supabase so you can search and chat by name or number.
              </span>
            </div>

            <button
              type="button"
              onClick={handleAllowDeviceContacts}
              disabled={syncingContacts}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {syncingContacts ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {contactAllowed ? 'Sync Device Contacts' : 'Allow Contact Access'}
            </button>

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-500/40 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40">
              <Upload className="h-4 w-4" />
              Import Contacts (.vcf / .csv)
              <input
                type="file"
                accept=".vcf,.csv,text/vcard,text/csv"
                className="hidden"
                onChange={handleFileImport}
              />
            </label>

            <form
              onSubmit={handleManualAdd}
              className="space-y-2.5 border-t border-slate-200 pt-3.5 dark:border-slate-700"
            >
              <p className="text-xs font-semibold text-charcoal dark:text-slate-200">
                Add contact to Supabase:
              </p>
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Contact name (e.g. Alice)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  placeholder="Phone (+91...)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
                <input
                  type="email"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  placeholder="Email (optional)"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
              <button
                type="submit"
                disabled={syncingContacts}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-charcoal hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Save Contact to Supabase
              </button>
            </form>

            {contactError && <p className="text-xs font-medium text-red-600">{contactError}</p>}
            {contactMsg && <p className="text-xs font-medium text-emerald-600">{contactMsg}</p>}
          </div>
        )}
      </div>
    </div>
  );
};
