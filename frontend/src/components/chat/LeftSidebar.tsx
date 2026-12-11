import React, { useEffect, useMemo, useState } from 'react';
import {
  BookUser,
  LogOut,
  MessageSquarePlus,
  Search,
  Settings,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Conversation, Profile, UserContact } from '../../types';
import api from '../../services/api';
import { Logo } from '../common/Logo';
import { ThemeToggle } from '../common/ThemeToggle';

interface LeftSidebarProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  currentUserId: string;
  profile: Profile | null;
  onlineUsers: Set<string>;
  socketConnected: boolean;
  onSelectConversation: (id: string) => void;
  onStartDirectChat: (targetUserId: string) => Promise<void>;
  onStartContactChat: (contactId: string) => Promise<void>;
  onOpenNewChat: () => void;
  onOpenSyncContacts: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onSignOut: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  conversations,
  activeConversationId,
  currentUserId,
  profile,
  onlineUsers,
  socketConnected,
  onSelectConversation,
  onStartDirectChat,
  onStartContactChat,
  onOpenNewChat,
  onOpenSyncContacts,
  onOpenProfile,
  onOpenSettings,
  onSignOut,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'direct' | 'group'>('all');
  const [matchedContacts, setMatchedContacts] = useState<UserContact[]>([]);
  const [matchedUsers, setMatchedUsers] = useState<Profile[]>([]);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setMatchedContacts([]);
      setMatchedUsers([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const { data } = await api.get<{ contacts: UserContact[]; users: Profile[] }>(
          '/contacts/search',
          { params: { q } }
        );
        setMatchedContacts(data.contacts || []);
        setMatchedUsers(data.users || []);
      } catch {
        setMatchedContacts([]);
        setMatchedUsers([]);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [search]);

  const getConversationTitle = (conv: Conversation) => {
    if (conv.conversation_type === 'group') return conv.name || 'Untitled Group';
    const other = conv.members?.find((m) => m.user_id !== currentUserId)?.profile;
    return other?.full_name || other?.username || 'Direct Message';
  };

  const getOtherUserId = (conv: Conversation) => {
    if (conv.conversation_type === 'group') return null;
    return conv.members?.find((m) => m.user_id !== currentUserId)?.user_id ?? null;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filter !== 'all' && c.conversation_type !== filter) return false;
      if (!q) return true;
      return getConversationTitle(c).toLowerCase().includes(q);
    });
  }, [conversations, filter, search, currentUserId]);

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 md:w-80 lg:w-84">
      {/* Top Bar */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <Logo size="sm" />
        <div className="flex items-center gap-2">
          <span
            title={socketConnected ? 'Real-time connected' : 'Reconnecting...'}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              socketConnected
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            {socketConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {socketConnected ? 'Live' : 'Offline'}
          </span>
          <ThemeToggle />
        </div>
      </div>

      {/* Search & New Conversation */}
      <div className="space-y-3 p-3.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-charcoal-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, @user, or phone..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={onOpenSyncContacts}
            title="Sync Contacts"
            aria-label="Sync Contacts"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-emerald-600 transition hover:bg-emerald-50 dark:border-slate-700 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
          >
            <BookUser className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenNewChat}
            title="New conversation"
            aria-label="New conversation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm transition hover:bg-emerald-700"
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
        </div>

        {/* Filter Pills */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {(['all', 'direct', 'group'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-lg py-1 text-xs font-medium capitalize transition ${
                filter === tab
                  ? 'bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400'
                  : 'text-charcoal-muted hover:text-charcoal dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'direct' ? 'Direct' : 'Groups'}
            </button>
          ))}
        </div>
      </div>

      {/* Supabase Contact & People Search Results */}
      {search.trim().length >= 2 && (matchedUsers.length > 0 || matchedContacts.length > 0) && (
        <div className="border-b border-slate-200 px-2.5 pb-3 dark:border-slate-800">
          <p className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            People &amp; Contacts (Supabase)
          </p>
          <div className="max-h-44 space-y-1 overflow-y-auto">
            {matchedUsers.map((u) => (
              <button
                key={`user-${u.id}`}
                type="button"
                onClick={async () => {
                  await onStartDirectChat(u.id);
                  setSearch('');
                }}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-charcoal dark:text-white">
                    {u.full_name || u.username}
                  </p>
                  <p className="truncate text-[11px] text-charcoal-muted dark:text-slate-400">
                    @{u.username} {u.phone ? `• ${u.phone}` : ''}
                  </p>
                </div>
                <span className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Chat
                </span>
              </button>
            ))}

            {matchedContacts.map((c) => (
              <button
                key={`contact-${c.id}`}
                type="button"
                onClick={async () => {
                  await onStartContactChat(c.id);
                  setSearch('');
                }}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-charcoal dark:text-white">
                    {c.contact_name}
                  </p>
                  <p className="truncate text-[11px] text-charcoal-muted dark:text-slate-400">
                    {c.phone_number || c.email}
                  </p>
                </div>
                <span className="rounded-lg bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Chat
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Conversation List */}
      <div className="custom-scrollbar flex-1 space-y-1 overflow-y-auto px-2.5 pb-3">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-charcoal-muted dark:text-slate-400">
            No conversations found. Search a contact above or click <strong>+</strong> to start a chat.
          </div>
        ) : (
          filtered.map((conv) => {
            const title = getConversationTitle(conv);
            const otherId = getOtherUserId(conv);
            const isOnline = otherId ? onlineUsers.has(otherId) : false;
            const isActive = conv.id === activeConversationId;
            const unread = conv.unread_count ?? 0;

            return (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv.id)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition ${
                  isActive
                    ? 'bg-emerald-50 ring-1 ring-emerald-500/30 dark:bg-emerald-950/50'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-900 text-sm font-bold text-white">
                  {conv.conversation_type === 'group' ? (
                    <Users className="h-5 w-5" />
                  ) : (
                    title.slice(0, 2).toUpperCase()
                  )}
                  {isOnline && (
                    <span className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-charcoal dark:text-white">
                      {title}
                    </span>
                    {unread > 0 && (
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-bold text-white">
                        {unread}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-charcoal-muted dark:text-slate-400">
                    {conv.last_message?.deleted_at
                      ? 'Message deleted'
                      : conv.last_message?.content ||
                        (conv.conversation_type === 'group'
                          ? `${conv.members?.length ?? 0} members`
                          : 'Start chatting')}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* User Footer */}
      <div className="flex items-center justify-between border-t border-slate-200 p-3 dark:border-slate-800">
        <button
          type="button"
          onClick={onOpenProfile}
          className="flex min-w-0 items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-emerald-600 text-xs font-bold text-white">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt={profile.username} className="h-full w-full object-cover" />
            ) : (
              (profile?.full_name || profile?.username || 'U').slice(0, 2).toUpperCase()
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-charcoal dark:text-white">
              {profile?.full_name || 'Your Profile'}
            </p>
            <p className="truncate text-xs text-charcoal-muted dark:text-slate-400">
              @{profile?.username || 'user'}
            </p>
          </div>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            className="rounded-lg p-2 text-charcoal-muted hover:bg-slate-100 hover:text-charcoal dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-lg p-2 text-charcoal-muted hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
