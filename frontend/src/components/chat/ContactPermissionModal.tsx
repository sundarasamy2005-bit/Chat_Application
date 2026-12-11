import React, { useState } from 'react';
import { BookUser, CheckCircle2, Loader2, ShieldCheck, Upload, UserPlus } from 'lucide-react';
import api from '../../services/api';

interface ContactInput {
  name: string;
  phone: string;
  email: string;
}

interface ContactPermissionModalProps {
  open: boolean;
  onGrantedAndSynced: () => void;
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

  // CSV fallback: name,phone,email
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  for (const line of lines) {
    const [name, phone = '', email = ''] = line.split(',').map((s) => s.trim());
    if (name && name.toLowerCase() !== 'name') {
      results.push({ name, phone, email });
    }
  }
  return results;
}

export const ContactPermissionModal: React.FC<ContactPermissionModalProps> = ({
  open,
  onGrantedAndSynced,
}) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [manualEmail, setManualEmail] = useState('');

  if (!open) return null;

  const syncToBackend = async (contacts: ContactInput[]) => {
    if (contacts.length === 0) {
      setError('No valid contacts found to sync.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post<{ synced: number }>('/contacts/sync', { contacts });
      setStatus(`Synced ${data.synced} contact(s) to Supabase!`);
      window.localStorage.setItem('chatsphere-contacts-allowed', 'true');
      setTimeout(() => onGrantedAndSynced(), 600);
    } catch {
      setError('Failed to store contacts in Supabase. Please check backend connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleAllowDeviceContacts = async () => {
    setError(null);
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
        setError('Contact permission was cancelled or unavailable. You can import a .vcf/.csv file or add a contact below.');
        return;
      }
    }

    // Desktop browsers without Contact Picker API: mark permission allowed & focus import/add
    window.localStorage.setItem('chatsphere-contacts-allowed', 'true');
    setStatus('Permission allowed! Import a .vcf/.csv file or add a contact below to store in Supabase.');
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="liquid-glass w-full max-w-md rounded-3xl p-6">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md">
            <BookUser className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-charcoal dark:text-white">
              Contacts Permission Required
            </h3>
            <p className="text-xs text-charcoal-muted dark:text-slate-400">
              Allow ChatSphere to sync your contacts to Supabase so you can search by name or number.
            </p>
          </div>
        </div>

        <div className="mb-4 flex items-start gap-2 rounded-2xl bg-emerald-50/80 p-3 text-xs text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            Only <strong>Allow</strong> grants contact access. Synced contact names, phone numbers,
            and emails are stored securely in your Supabase database.
          </span>
        </div>

        <button
          type="button"
          onClick={handleAllowDeviceContacts}
          disabled={loading}
          className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/25 transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
          Allow Contact Access
        </button>

        {/* Import VCF / CSV */}
        <label className="mb-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-500/40 py-2.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40">
          <Upload className="h-4 w-4" />
          Import Contacts (.vcf / .csv)
          <input type="file" accept=".vcf,.csv,text/vcard,text/csv" className="hidden" onChange={handleFileImport} />
        </label>

        {/* Manual Contact Sync */}
        <form onSubmit={handleManualAdd} className="space-y-2.5 border-t border-slate-200 pt-4 dark:border-slate-700">
          <p className="text-xs font-semibold text-charcoal dark:text-slate-200">
            Or add a contact directly to Supabase:
          </p>
          <input
            type="text"
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            placeholder="Contact name (e.g. Arun)"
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
            disabled={loading}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-charcoal hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Save Contact &amp; Continue
          </button>
        </form>

        {error && <p className="mt-3 text-xs font-medium text-red-600">{error}</p>}
        {status && <p className="mt-3 text-xs font-medium text-emerald-600">{status}</p>}
      </div>
    </div>
  );
};
