import React, { useMemo, useState } from 'react';
import {
  Ban,
  Edit3,
  FileText,
  Flag,
  Image as ImageIcon,
  LogOut,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Conversation, Message, Profile } from '../../types';
import api from '../../services/api';

interface RightSidebarProps {
  conversation: Conversation;
  messages: Message[];
  currentUserId: string;
  onlineUsers: Set<string>;
  onClose: () => void;
  onRefreshConversations: () => Promise<void>;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  conversation,
  messages,
  currentUserId,
  onlineUsers,
  onClose,
  onRefreshConversations,
}) => {
  const [tab, setTab] = useState<'info' | 'media' | 'docs'>('info');
  const [editingName, setEditingName] = useState(false);
  const [groupName, setGroupName] = useState(conversation.name || '');
  const [addUsername, setAddUsername] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const isGroup = conversation.conversation_type === 'group';
  const myMembership = conversation.members?.find((m) => m.user_id === currentUserId);
  const isAdmin = myMembership?.role === 'admin';
  const otherMember = !isGroup
    ? conversation.members?.find((m) => m.user_id !== currentUserId)
    : null;
  const isOtherOnline = otherMember ? onlineUsers.has(otherMember.user_id) : false;
  const lastSeenIso = otherMember?.profile?.last_seen_at;
  const statusText = isOtherOnline
    ? 'Online'
    : lastSeenIso
      ? `Offline • Last seen ${new Date(lastSeenIso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}`
      : 'Offline';

  const { media, docs } = useMemo(() => {
    const allAttachments = messages.flatMap((m) => m.attachments || []);
    return {
      media: allAttachments.filter((a) => a.file_type.startsWith('image/')),
      docs: allAttachments.filter((a) => !a.file_type.startsWith('image/')),
    };
  }, [messages]);

  const handleRenameGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    await api.patch(`/conversations/${conversation.id}`, { name: groupName.trim() });
    setEditingName(false);
    await onRefreshConversations();
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    if (!addUsername.trim()) return;
    try {
      const { data } = await api.get<{ users: Profile[] }>('/users/search', {
        params: { q: addUsername.trim() },
      });
      const target = data.users.find(
        (u) => u.username.toLowerCase() === addUsername.trim().toLowerCase()
      );
      if (!target) {
        setStatusMsg('User not found.');
        return;
      }
      await api.post(`/conversations/${conversation.id}/members`, { userId: target.id });
      setAddUsername('');
      setStatusMsg(`Added @${target.username}`);
      await onRefreshConversations();
    } catch {
      setStatusMsg('Could not add member.');
    }
  };

  const handleRemoveMember = async (userId: string) => {
    await api.delete(`/conversations/${conversation.id}/members/${userId}`);
    await onRefreshConversations();
  };

  const handleLeaveGroup = async () => {
    await api.post(`/conversations/${conversation.id}/leave`);
    await onRefreshConversations();
  };

  const handleBlockUser = async (userId: string) => {
    await api.post(`/users/${userId}/block`);
    setStatusMsg('User blocked.');
  };

  const handleReportUser = async (userId: string) => {
    await api.post(`/users/${userId}/report`, { reason: 'Abusive or inappropriate behavior' });
    setStatusMsg('Report submitted.');
  };

  return (
    <aside className="relative z-20 flex h-full w-full shrink-0 flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:w-80">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <h3 className="text-sm font-bold text-charcoal dark:text-white">Conversation Details</h3>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="rounded-lg p-1.5 text-charcoal-muted hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1 border-b border-slate-200 p-2 dark:border-slate-800">
        {(['info', 'media', 'docs'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
              tab === t
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                : 'text-charcoal-muted hover:text-charcoal dark:text-slate-400'
            }`}
          >
            {t === 'info' ? 'Info' : t === 'media' ? `Media (${media.length})` : `Docs (${docs.length})`}
          </button>
        ))}
      </div>

      <div className="custom-scrollbar flex-1 overflow-y-auto p-4">
        {statusMsg && (
          <div className="mb-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
            {statusMsg}
          </div>
        )}

        {tab === 'info' && (
          <div className="space-y-5">
            <div className="flex flex-col items-center text-center">
              <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-emerald-600 to-emerald-900 text-xl font-bold text-white shadow-md">
                {isGroup ? (
                  <Users className="h-7 w-7" />
                ) : (
                  (otherMember?.profile?.full_name || 'U').slice(0, 2).toUpperCase()
                )}
              </div>

              {isGroup && editingName ? (
                <form onSubmit={handleRenameGroup} className="flex w-full gap-1.5">
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-1.5">
                  <h4 className="text-base font-bold text-charcoal dark:text-white">
                    {isGroup
                      ? conversation.name || 'Untitled Group'
                      : otherMember?.profile?.full_name || 'Direct Chat'}
                  </h4>
                  {isGroup && isAdmin && (
                    <button
                      type="button"
                      onClick={() => setEditingName(true)}
                      aria-label="Rename group"
                      className="rounded p-1 text-charcoal-muted hover:text-emerald-600"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}

              <p className="mt-0.5 text-xs text-charcoal-muted dark:text-slate-400">
                {isGroup
                  ? `${conversation.members?.length ?? 0} members`
                  : `@${otherMember?.profile?.username || 'user'} • ${statusText}`}
              </p>
            </div>

            {/* Group Members */}
            {isGroup && (
              <div className="space-y-3">
                <h5 className="text-xs font-semibold uppercase tracking-wider text-charcoal-muted">
                  Members
                </h5>

                {isAdmin && (
                  <form onSubmit={handleAddMember} className="flex gap-1.5">
                    <input
                      type="text"
                      value={addUsername}
                      onChange={(e) => setAddUsername(e.target.value)}
                      placeholder="Add @username..."
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                    <button
                      type="submit"
                      aria-label="Add member"
                      className="rounded-xl bg-emerald-600 px-2.5 py-1.5 text-white hover:bg-emerald-700"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}

                <div className="space-y-2">
                  {conversation.members?.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/60"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            onlineUsers.has(m.user_id) ? 'bg-emerald-500' : 'bg-slate-300'
                          }`}
                        />
                        <span className="truncate text-xs font-medium text-charcoal dark:text-white">
                          {m.profile?.full_name || m.profile?.username || m.user_id.slice(0, 8)}
                        </span>
                        {m.role === 'admin' && (
                          <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                        )}
                      </div>
                      {isAdmin && m.user_id !== currentUserId && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(m.user_id)}
                          aria-label="Remove member"
                          className="rounded p-1 text-charcoal-muted hover:text-red-600"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleLeaveGroup}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/30"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Leave Group
                </button>
              </div>
            )}

            {/* Direct User Safety Actions */}
            {!isGroup && otherMember && (
              <div className="space-y-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleBlockUser(otherMember.user_id)}
                  className="flex w-full items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-charcoal transition hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:text-slate-200"
                >
                  <Ban className="h-3.5 w-3.5" />
                  Block User
                </button>
                <button
                  type="button"
                  onClick={() => handleReportUser(otherMember.user_id)}
                  className="flex w-full items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-charcoal transition hover:bg-amber-50 hover:text-amber-700 dark:border-slate-700 dark:text-slate-200"
                >
                  <Flag className="h-3.5 w-3.5" />
                  Report User
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'media' && (
          <div className="grid grid-cols-2 gap-2">
            {media.length === 0 ? (
              <div className="col-span-2 py-8 text-center text-xs text-charcoal-muted">
                <ImageIcon className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No shared images yet.
              </div>
            ) : (
              media.map((item) => (
                <a
                  key={item.id}
                  href={item.public_url || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  <img
                    src={item.public_url || ''}
                    alt={item.file_name}
                    className="h-24 w-full object-cover"
                  />
                </a>
              ))
            )}
          </div>
        )}

        {tab === 'docs' && (
          <div className="space-y-2">
            {docs.length === 0 ? (
              <div className="py-8 text-center text-xs text-charcoal-muted">
                <FileText className="mx-auto mb-2 h-6 w-6 opacity-40" />
                No shared documents yet.
              </div>
            ) : (
              docs.map((doc) => (
                <a
                  key={doc.id}
                  href={doc.public_url || '#'}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-2.5 text-xs hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <FileText className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="truncate font-medium text-charcoal dark:text-white">
                    {doc.file_name}
                  </span>
                </a>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
