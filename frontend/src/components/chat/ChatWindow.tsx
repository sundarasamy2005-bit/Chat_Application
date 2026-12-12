import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit2,
  Forward,
  Mic,
  MoreVertical,
  Palette,
  Paperclip,
  Reply,
  Search,
  Send,
  Smile,
  Sparkles,
  Square,
  Trash2,
  X,
  FileText,
} from 'lucide-react';
import EmojiPicker, { type EmojiClickData } from 'emoji-picker-react';
import type { Conversation, Message } from '../../types';
import { TypingDots } from '../common/TypingDots';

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
  lastSeenMap?: Record<string, string>;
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
  onClearChat?: () => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  conversation,
  messages,
  currentUserId,
  onlineUsers,
  lastSeenMap = {},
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
  onClearChat,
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
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bgTheme, setBgTheme] = useState<'default' | 'aurora' | 'grid'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('chatsphere-bg-theme') : null;
    return saved === 'aurora' || saved === 'grid' ? saved : 'default';
  });
  const [chatTheme, setChatTheme] = useState<'emerald' | 'blue' | 'violet'>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('chatsphere-chat-theme') : null;
    return saved === 'blue' || saved === 'violet' ? saved : 'emerald';
  });

  const bottomRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, conversation?.id]);

  if (!conversation) {
    return (
      <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden bg-slate-50/70 p-8 text-center dark:bg-slate-950">
        <img
          src="/logo.png"
          alt="ChatSphere"
          className="mb-4 h-16 w-16 rounded-2xl object-contain"
        />
        <h2 className="text-2xl font-bold text-charcoal dark:text-white">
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
  const lastSeenIso = otherMember
    ? lastSeenMap[otherMember.user_id] || otherMember.profile?.last_seen_at
    : null;
  const lastSeenText = lastSeenIso
    ? `Offline • Last seen ${new Date(lastSeenIso).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : 'Offline';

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

  const clearVoicePreview = () => {
    if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
    setVoicePreviewUrl(null);
    setSelectedFile(null);
  };

  const toggleVoiceRecording = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      if (recordingTimerRef.current) {
        window.clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      return;
    }
    try {
      clearVoicePreview();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const voiceFile = new File([blob], `voice-${Date.now()}.webm`, { type: 'audio/webm' });
        setSelectedFile(voiceFile);
        setVoicePreviewUrl(URL.createObjectURL(blob));
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingSeconds(0);
      setRecording(true);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setFileError('Microphone permission denied or unavailable.');
    }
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
    clearVoicePreview();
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

  const bgThemeClass =
    bgTheme === 'aurora'
      ? 'emerald-aurora bg-slate-50/70 dark:bg-slate-950'
      : bgTheme === 'grid'
        ? 'bg-[radial-gradient(#05966922_1px,transparent_1px)] [background-size:18px_18px] bg-slate-50 dark:bg-slate-950'
        : 'bg-slate-50/50 dark:bg-slate-950';

  const bubbleMineClass =
    chatTheme === 'blue'
      ? 'bg-sky-600 text-white'
      : chatTheme === 'violet'
        ? 'bg-violet-600 text-white'
        : 'bg-emerald-600 text-white';

  const cycleBgTheme = () => {
    const next = bgTheme === 'default' ? 'aurora' : bgTheme === 'aurora' ? 'grid' : 'default';
    setBgTheme(next);
    window.localStorage.setItem('chatsphere-bg-theme', next);
  };

  const cycleChatTheme = () => {
    const next = chatTheme === 'emerald' ? 'blue' : chatTheme === 'blue' ? 'violet' : 'emerald';
    setChatTheme(next);
    window.localStorage.setItem('chatsphere-chat-theme', next);
  };

  return (
    <section className={`flex h-full w-full min-w-0 max-w-full flex-1 flex-col overflow-x-hidden ${bgThemeClass}`}>
      {/* Header */}
      <header className="relative flex w-full min-w-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-3 sm:px-4 dark:border-slate-800 dark:bg-slate-900">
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
          <button
            type="button"
            onClick={onToggleRightSidebar}
            title="Open Conversation Details"
            className="flex items-center gap-3 min-w-0 rounded-xl p-1 text-left transition hover:bg-slate-100 dark:hover:bg-slate-800"
          >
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
                  lastSeenText
                )}
              </p>
            </div>
          </button>
        </div>

        <div className="relative flex items-center gap-1.5">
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
            onClick={() => setMenuOpen((p) => !p)}
            aria-label="Chat menu"
            className="rounded-xl p-2 text-charcoal-muted hover:bg-slate-100 hover:text-charcoal dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="liquid-glass absolute right-0 top-11 z-40 w-52 rounded-2xl p-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  onClearChat?.();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Cache / Chat
              </button>
              <button
                type="button"
                onClick={() => {
                  cycleBgTheme();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-charcoal transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                  Background Theme
                </span>
                <span className="text-[10px] capitalize text-charcoal-muted">{bgTheme}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  cycleChatTheme();
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-semibold text-charcoal transition hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <span className="flex items-center gap-2.5">
                  <Palette className="h-3.5 w-3.5 text-emerald-600" />
                  Chat Theme
                </span>
                <span className="text-[10px] capitalize text-charcoal-muted">{chatTheme}</span>
              </button>
            </div>
          )}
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
                      ? `rounded-br-sm ${bubbleMineClass}`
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
                        ) : att.file_type.startsWith('audio/') ? (
                          <audio
                            key={att.id}
                            controls
                            src={att.public_url || ''}
                            className="mb-2 max-w-full"
                          />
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
        {typingUsers.length > 0 && (
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <TypingDots size="sm" />
              <span className="text-xs text-charcoal-muted dark:text-slate-400">
                {typingUsers.join(', ')}
              </span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="relative w-full min-w-0 border-t border-slate-200 bg-white px-2.5 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:p-3 dark:border-slate-800 dark:bg-slate-900">
        {showEmoji && (
          <div className="absolute bottom-20 left-2 z-30 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl shadow-xl sm:left-4">
            <EmojiPicker
              width="100%"
              onEmojiClick={(emojiData: EmojiClickData) =>
                setText((prev) => prev + emojiData.emoji)
              }
            />
          </div>
        )}

        {recording && (
          <div className="mb-2 flex items-center justify-between rounded-xl border border-red-300/60 bg-red-50 px-3 py-2 text-xs dark:border-red-500/30 dark:bg-red-950/40">
            <div className="flex items-center gap-2 font-semibold text-red-600 dark:text-red-300">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
              Recording voice... {Math.floor(recordingSeconds / 60)}:
              {String(recordingSeconds % 60).padStart(2, '0')}
            </div>
            <button
              type="button"
              onClick={toggleVoiceRecording}
              className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
            >
              Stop
            </button>
          </div>
        )}

        {voicePreviewUrl && selectedFile && !recording && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50/70 px-3 py-2 dark:border-emerald-700/50 dark:bg-emerald-950/40">
            <audio controls src={voicePreviewUrl} className="h-8 max-w-xs" />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={clearVoicePreview}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 dark:border-red-800 dark:bg-slate-900 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    setFileError(null);
                    await onSendMessage({
                      content: text.trim() || 'Voice message',
                      replyToId: replyTo?.id ?? null,
                      file: selectedFile,
                    });
                    setText('');
                    setReplyTo(null);
                    clearVoicePreview();
                  } catch {
                    setFileError('Failed to send voice message. Ensure migration 005 ran in Supabase.');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" />
                Send Voice
              </button>
            </div>
          </div>
        )}

        {(replyTo || editingMsg || (selectedFile && !voicePreviewUrl) || fileError) && (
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

        <form onSubmit={handleSubmit} className="flex w-full min-w-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setShowEmoji((p) => !p)}
            aria-label="Emoji picker"
            className="shrink-0 rounded-xl p-2 text-charcoal-muted hover:bg-slate-100 hover:text-emerald-600 sm:p-2.5 dark:hover:bg-slate-800"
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
            className="shrink-0 rounded-xl p-2 text-charcoal-muted hover:bg-slate-100 hover:text-emerald-600 sm:p-2.5 dark:hover:bg-slate-800"
          >
            <Paperclip className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={toggleVoiceRecording}
            aria-label={recording ? 'Stop voice recording' : 'Record voice message'}
            className={`shrink-0 rounded-xl p-2 transition sm:p-2.5 ${
              recording
                ? 'bg-red-500 text-white animate-pulse'
                : 'text-charcoal-muted hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800'
            }`}
          >
            {recording ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
          </button>

          <input
            type="text"
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="Write a message..."
            className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-charcoal outline-none transition focus:border-emerald-600 focus:bg-white sm:px-4 sm:py-2.5 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />

          <button
            type="submit"
            aria-label="Send message"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-md shadow-emerald-600/25 transition hover:bg-emerald-700 sm:h-10 sm:w-10"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </section>
  );
};
