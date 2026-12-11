import React, { useState } from 'react';
import { Loader2, Search, Users, X, Check } from 'lucide-react';
import type { Profile } from '../../types';
import api from '../../services/api';

interface NewConversationModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}

export const NewConversationModal: React.FC<NewConversationModalProps> = ({
  open,
  onClose,
  onCreated,
}) => {
  const [mode, setMode] = useState<'direct' | 'group'>('direct');
  const [groupName, setGroupName] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSearch = async (value: string) => {
    setQuery(value);
    if (value.trim().length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    try {
      const { data } = await api.get<{ users: Profile[] }>('/users/search', {
        params: { q: value.trim() },
      });
      setResults(data.users);
    } catch {
      setResults([]);
    } finally {
      setSearching(false);
    }
  };

  const toggleUser = (id: string) => {
    if (mode === 'direct') {
      setSelectedIds([id]);
    } else {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (selectedIds.length === 0) {
      setError('Select at least one user.');
      return;
    }
    if (mode === 'group' && !groupName.trim()) {
      setError('Please enter a group name.');
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post<{ conversation: { id: string } }>('/conversations', {
        conversation_type: mode,
        name: mode === 'group' ? groupName.trim() : undefined,
        memberIds: selectedIds,
      });
      onCreated(data.conversation.id);
      onClose();
    } catch {
      setError('Failed to create conversation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className="liquid-glass w-full max-w-md rounded-3xl p-6">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-charcoal dark:text-white">New Conversation</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-charcoal-muted hover:bg-slate-200/50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(['direct', 'group'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setSelectedIds([]);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
                mode === m
                  ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-charcoal-muted'
              }`}
            >
              {m === 'direct' ? 'Private Chat' : 'Group Chat'}
            </button>
          ))}
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          {mode === 'group' && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-charcoal dark:text-slate-200">
                Group Name
              </label>
              <div className="relative">
                <Users className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-charcoal-muted" />
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Engineering Team"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-charcoal dark:text-slate-200">
              Find Users
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-charcoal-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search by username or name..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="max-h-44 space-y-1.5 overflow-y-auto">
            {searching ? (
              <div className="flex justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              </div>
            ) : (
              results.map((u) => {
                const selected = selectedIds.includes(u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => toggleUser(u.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition ${
                      selected
                        ? 'bg-emerald-50 ring-1 ring-emerald-500 dark:bg-emerald-950/60'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div>
                      <p className="font-semibold text-charcoal dark:text-white">{u.full_name}</p>
                      <p className="text-xs text-charcoal-muted">@{u.username}</p>
                    </div>
                    {selected && <Check className="h-4 w-4 text-emerald-600" />}
                  </button>
                );
              })
            )}
          </div>

          {error && <p className="text-xs font-medium text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Start Conversation
          </button>
        </form>
      </div>
    </div>
  );
};
