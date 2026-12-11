import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit2,
  Forward,
  Info,
  Paperclip,
  Reply,
  Search,
  Send,
  Smile,
  Trash2,
  X,
  FileText,
} from 'lucide-react';
import EmojiPicker, { type EmojiClickData } from 'emoji-picker-react';
import type { Conversation, Message } from '../../types';
import { EmeraldSphere3D } from '../three/EmeraldSphere3D';

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'sh',
  'ps1',
  'msi',
  'dll',
  'js',
  'vbs',
  'scr',
  'com',
  'jar',
]);

interface ChatWindowProps {
  conversation: Conversation | null;
  messages: Message[];
  currentUserId: string;
  onlineUsers: Set<string>;
  typingUsers: string[];
  onBackMobile?: () => void;
  onToggleRightSidebar: () => void;
  onSendMessage: (payload: {
    content: string;
    replyToId?: string | null;
    file?: File | null;
  }) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string, scope: 'self' | 'everyone') => Promise<void>;
  onReactMessage: (messageId: string, emoji: string) => Promise<void>;
  onForwardMessage: (message: Message) => void;
  onTyping: (isTyping: boolean) => void;
  onSearchMessages: (q: string) => Promise<Message[]>;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  conversation,
  messages,
  currentUserId,
  onlineUsers,
  typingUsers,
  onBackMobile,
  onToggleRightSidebar,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onReactMessage,
  onForwardMessage,
  onTyping,
  onSearchMessages,
}) => {
  const [text, setText] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Message[] | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation?.id]);

  if (!conversation) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-slate-50/70 p-8 text-center emerald-aurora dark:bg-slate-950">
        <div className="h-56 w-56">
          <EmeraldSphere3D className="h-full w-full" />
        </div>
        <h2 className="mt-2 text-2xl font-bold text-charcoal dark:text-white">
          Welcome to ChatSphere
        </h2>
        <p className="mt-2 max-w-sm text-sm text-charcoal-muted dark:text-slate-400">
          Select a conversation from the sidebar or start a new private or group chat to begin
          messaging in real time.
        </p>
      </div>
    );
  }

  const isGroup = conversation.conversation_type === 'group';
  const otherMember = !isGroup
    ? conversation.members?.find((m) => m.user_id !== currentUserId)
    : null;
  const title = isGroup
    ? conversation.name || 'Untitled Group'
    : otherMember?.profile?.full_name || otherMember?.profile?.username || 'Direct Message';
  const isOtherOnline = otherMember ? onlineUsers.has(otherMember.user_id) : false;

  const handleTextChange = (val: string) => {
    setText(val);
    onTyping(true);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTyping(false), 1800);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (BLOCKED_EXTENSIONS.has(ext)) {
      setFileError(`Executable or unsafe file type (.${ext}) is not permitted.`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setFileError('File exceeds maximum size of 10 MB.');
      return;
    }
    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingMsg) {
      if (!text.trim()) return;
      await onEditMessage(editingMsg.id, text.trim());
      setEditingMsg(null);
      setText('');
      return;
    }

    if (!text.trim() && !selectedFile) return;
    onTyping(false);
    await onSendMessage({
      content: text.trim() || (selectedFile ? selectedFile.name : ''),
      replyToId: replyTo?.id ?? null,
      file: selectedFile,
    });
    setText('');
    setReplyTo(null);
    setSelectedFile(null);
    setShowEmoji(false);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const found = await onSearchMessages(searchQuery.trim());
    setSearchResults(found);
  };

  const displayedMessages = searchResults ?? messages;

  return (
    <section className="flex h-full flex-1 flex-col bg-slate-50/50 dark:bg-slate-950">
      {/* Header */}
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              aria-label="Back to conversations"
              className="rounded-lg p-1.5 text-charcoal-muted hover:bg-slate-100 md:hidden dark:hover:bg-slate-800"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          )}
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-emerald-900 text-sm font-bold text-white">
            {title.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-charcoal dark:text-white">{title}</h2>
            <p className="text-xs text-charcoal-muted dark:text-slate-400">
              {typingUsers.length > 0 ? (
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  {typingUsers.join(', ')} typing...
                </span>
              ) : isGroup ? (
                `${conversation.members?.length ?? 0} members`
              ) : isOtherOnline ? (
                <span className="text-emerald-600 dark:text-emerald-400">Online</span>
              ) : (
                'Offline'
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => !prev);
              setSearchResults(null);
            }}
            aria-label="Search messages"
            className="rounded-xl p-2 text-charcoal-muted hover:bg-slate-100 hover:text-charcoal dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onToggleRightSidebar}
            aria-label="Conversation info"
            className="rounded-xl p-2 text-charcoal-muted hover:bg-slate-100 hover:text-charcoal dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Search Bar */}
      {searchOpen && (
        <form
          onSubmit={handleSearch}
          className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search messages in this conversation..."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-emerald-600 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Find
          </button>
          {searchResults && (
            <button
              type="button"
              onClick={() => {
                setSearchResults(null);
                setSearchQuery('');
              }}
              className="text-xs text-charcoal-muted underline"
            >
              Clear
            </button>
          )}
        </form>
      )}

      {/* Messages List */}
      <div className="custom-scrollbar flex-1 space-y-3 overflow-y-auto px-4 py-5">
        {displayedMessages.map((msg) => {
          const isMine = msg.sender_id === currentUserId;
          const isDeleted = Boolean(msg.deleted_at);
          const isRead = msg.receipts?.some((r) => r.user_id !== currentUserId && r.read_at);
          const isDelivered = msg.receipts?.some(
            (r) => r.user_id !== currentUserId && r.delivered_at
          );

          return (
            <div
              key={msg.id}
              className={`group flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
            >
              {!isMine && isGroup && (
                <span className="mb-1 ml-1 text-[11px] font-semibold text-charcoal-muted dark:text-slate-400">
                  {msg.sender?.full_name || msg.sender?.username || 'Member'}
                </span>
              )}

              <div className="flex max-w-[82%] items-end gap-1.5 sm:max-w-[70%]">
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                    isMine
                      ? 'rounded-br-sm bg-emerald-600 text-white'
                      : 'rounded-bl-sm border border-slate-200 bg-white text-charcoal dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {msg.reply_to && (
                    <div
                      className={`mb-2 rounded-lg border-l-2 px-2.5 py-1 text-xs ${
                        isMine
                          ? 'border-emerald-200 bg-emerald-700/50 text-emerald-50'
                          : 'border-emerald-600 bg-slate-100 text-charcoal-muted dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      <p className="truncate font-semibold">
                        {msg.reply_to.sender?.username || 'Reply'}
                      </p>
                      <p className="truncate opacity-80">{msg.reply_to.content}</p>
                    </div>
                  )}

                  {isDeleted ? (
                    <span className="italic opacity-75">This message was deleted</span>
                  ) : (
                    <>
                      {msg.attachments?.map((att) =>
                        att.file_type.startsWith('image/') ? (
                          <a
                            key={att.id}
                            href={att.public_url || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="mb-2 block overflow-hidden rounded-xl"
                          >
                            <img
                              src={att.public_url || ''}
                              alt={att.file_name}
                              className="max-h-60 rounded-xl object-cover"
                            />
                          </a>
                        ) : (
                          <a
                            key={att.id}
                            href={att.public_url || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="mb-2 flex items-center gap-2 rounded-xl bg-black/10 px-3 py-2 text-xs font-medium"
                          >
                            <FileText className="h-4 w-4 shrink-0" />
                            <span className="truncate">{att.file_name}</span>
                          </a>
                        )
                      )}
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    </>
                  )}

                  <div
                    className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                      isMine ? 'text-emerald-100' : 'text-charcoal-muted dark:text-slate-400'
                    }`}
                  >
                    {msg.updated_at !== msg.created_at && !isDeleted && <span>(edited)</span>}
                    <span>
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {isMine &&
                      (isRead ? (
                        <CheckCheck className="h-3.5 w-3.5 text-emerald-200" />
                      ) : isDelivered ? (
                        <CheckCheck className="h-3.5 w-3.5 opacity-70" />
                      ) : (
                        <Check className="h-3.5 w-3.5 opacity-70" />
                      ))}
                  </div>
                </div>

                {/* Hover Actions */}
                {!isDeleted && (
                  <div className="hidden items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-0.5 shadow-sm group-hover:flex dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => onReactMessage(msg.id, '👍')}
                      title="React"
                      className="rounded-lg p-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      👍
                    </button>
                    <button
                      type="button"
                      onClick={() => setReplyTo(msg)}
                      title="Reply"
                      className="rounded-lg p-1 text-charcoal-muted hover:text-emerald-600"
                    >
                      <Reply className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onForwardMessage(msg)}
                      title="Forward"
                      className="rounded-lg p-1 text-charcoal-muted hover:text-emerald-600"
                    >
                      <Forward className="h-3.5 w-3.5" />
                    </button>
                    {isMine && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsg(msg);
                            setText(msg.content);
                          }}
                          title="Edit"
                          className="rounded-lg p-1 text-charcoal-muted hover:text-emerald-600"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMessage(msg.id, 'everyone')}
                          title="Delete for everyone"
                          className="rounded-lg p-1 text-charcoal-muted hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Reactions Row */}
              {msg.reactions && msg.reactions.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {Object.entries(
                    msg.reactions.reduce<Record<string, number>>((acc, r) => {
                      acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                      return acc;
                    }, {})
                  ).map(([emoji, count]) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onReactMessage(msg.id, emoji)}
                      className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-xs shadow-sm dark:border-slate-700 dark:bg-slate-800"
                    >
                      {emoji} {count}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="relative border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        {showEmoji && (
          <div className="absolute bottom-20 left-4 z-30">
            <EmojiPicker
              onEmojiClick={(emojiData: EmojiClickData) =>
                setText((prev) => prev + emojiData.emoji)
              }
            />
          </div>
        )}

        {(replyTo || editingMsg || selectedFile || fileError) && (
          <div className="mb-2 flex items-center justify-between rounded-xl bg-slate-100 px-3 py-1.5 text-xs dark:bg-slate-800">
            <span className="truncate font-medium text-charcoal dark:text-slate-200">
              {fileError ? (
                <span className="text-red-600">{fileError}</span>
              ) : editingMsg ? (
                `Editing: ${editingMsg.content}`
              ) : replyTo ? (
                `Replying to: ${replyTo.content}`
              ) : (
                `Attached: ${selectedFile?.name}`
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setReplyTo(null);
                setEditingMsg(null);
                setSelectedFile(null);
                setFileError(null);
              }}
              className="p-0.5 text-charcoal-muted hover:text-charcoal"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowEmoji((p) => !p)}
            aria-label="Emoji picker"
            className="rounded-xl p-2.5 text-charcoal-muted hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
          >
            <Smile className="h-5 w-5" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={handleFileSelect}
            accept="image/*,.pdf,.doc,.docx,.txt,.csv,.zip"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach file"
            className="rounded-xl p-2.5 text-charcoal-muted hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
          >
            <Paperclip className="h-5 w-5" />
          </button>

          <input
            type="text"
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Write a message..."
            className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />

          <button
            type="submit"
            aria-label="Send message"
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
