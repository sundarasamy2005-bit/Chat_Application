import React, { useState } from 'react';
import { BookUser, Camera, CheckCircle2, Loader2, Mic, ShieldCheck, X } from 'lucide-react';
import api from '../../services/api';

interface AndroidPermissionsModalProps {
  open: boolean;
  onComplete: () => void;
}

export const AndroidPermissionsModal: React.FC<AndroidPermissionsModalProps> = ({
  open,
  onComplete,
}) => {
  const [contactsGranted, setContactsGranted] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem('chatsphere-contacts-allowed') === 'true'
  );
  const [imagesGranted, setImagesGranted] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem('chatsphere-images-allowed') === 'true'
  );
  const [voiceGranted, setVoiceGranted] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.localStorage.getItem('chatsphere-voice-allowed') === 'true'
  );
  const [busy, setBusy] = useState<'contacts' | 'images' | 'voice' | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  if (!open) return null;

  const requestContacts = async () => {
    setBusy('contacts');
    setStatus(null);
    try {
      const nav = navigator as Navigator & {
        contacts?: {
          select: (
            props: string[],
            opts?: { multiple?: boolean }
          ) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>;
        };
      };
      if (nav.contacts && typeof nav.contacts.select === 'function') {
        const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: true });
        const mapped = picked
          .filter((c) => c.name?.[0])
          .map((c) => ({
            name: c.name![0],
            phone: c.tel?.[0] || '',
            email: c.email?.[0] || '',
          }));
        if (mapped.length > 0) {
          await api.post('/contacts/sync', { contacts: mapped });
        }
      }
      window.localStorage.setItem('chatsphere-contacts-allowed', 'true');
      setContactsGranted(true);
      setStatus('Contacts permission allowed and synced.');
    } catch {
      setStatus('Contacts permission was dismissed or is unavailable in this browser.');
    } finally {
      setBusy(null);
    }
  };

  const requestImages = async () => {
    setBusy('images');
    setStatus(null);
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop());
      }
      window.localStorage.setItem('chatsphere-images-allowed', 'true');
      setImagesGranted(true);
      setStatus('Camera & Images permission allowed.');
    } catch {
      setStatus('Camera/Images permission was denied by the browser.');
    } finally {
      setBusy(null);
    }
  };

  const requestVoice = async () => {
    setBusy('voice');
    setStatus(null);
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      }
      window.localStorage.setItem('chatsphere-voice-allowed', 'true');
      setVoiceGranted(true);
      setStatus('Voice (Microphone) permission allowed.');
    } catch {
      setStatus('Voice (Microphone) permission was denied by the browser.');
    } finally {
      setBusy(null);
    }
  };

  const handleContinue = () => {
    window.localStorage.setItem('chatsphere-android-permissions-done', 'true');
    onComplete();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="liquid-glass w-full max-w-md rounded-3xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-charcoal dark:text-white">
                App Permissions (Android)
              </h3>
              <p className="text-xs text-charcoal-muted dark:text-slate-400">
                Allow Contacts, Images, and Voice for messaging.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleContinue}
            aria-label="Close permissions"
            className="rounded-lg p-1 text-charcoal-muted"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          {/* Contacts */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-slate-900/80">
            <div className="flex items-center gap-3">
              <BookUser className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-charcoal dark:text-white">Contacts</p>
                <p className="text-xs text-charcoal-muted">Find &amp; sync people to Supabase</p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestContacts}
              disabled={busy !== null}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                contactsGranted
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {busy === 'contacts' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : contactsGranted ? (
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Allowed
                </span>
              ) : (
                'Allow'
              )}
            </button>
          </div>

          {/* Images / Camera */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-slate-900/80">
            <div className="flex items-center gap-3">
              <Camera className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-charcoal dark:text-white">
                  Images &amp; Camera
                </p>
                <p className="text-xs text-charcoal-muted">Share photos and profile avatars</p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestImages}
              disabled={busy !== null}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                imagesGranted
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {busy === 'images' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : imagesGranted ? (
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Allowed
                </span>
              ) : (
                'Allow'
              )}
            </button>
          </div>

          {/* Voice / Microphone */}
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-slate-900/80">
            <div className="flex items-center gap-3">
              <Mic className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-charcoal dark:text-white">
                  Voice &amp; Microphone
                </p>
                <p className="text-xs text-charcoal-muted">Record and send voice messages</p>
              </div>
            </div>
            <button
              type="button"
              onClick={requestVoice}
              disabled={busy !== null}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                voiceGranted
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {busy === 'voice' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : voiceGranted ? (
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Allowed
                </span>
              ) : (
                'Allow'
              )}
            </button>
          </div>
        </div>

        {status && <p className="mt-3 text-xs font-medium text-emerald-600">{status}</p>}

        <button
          type="button"
          onClick={handleContinue}
          className="mt-5 w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Continue to ChatSphere
        </button>
      </div>
    </div>
  );
};
