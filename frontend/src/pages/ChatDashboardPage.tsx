import React, { useCallback, useEffect, useState } from 'react';
import { v4Fallback } from '../utils/id';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import type { Conversation, Message } from '../types';
import { LeftSidebar } from '../components/chat/LeftSidebar';
import { ChatWindow } from '../components/chat/ChatWindow';
import { RightSidebar } from '../components/chat/RightSidebar';
import { NewConversationModal } from '../components/chat/NewConversationModal';
import { ProfileModal } from '../components/chat/ProfileModal';
import { AndroidPermissionsModal } from '../components/chat/AndroidPermissionsModal';

export const ChatDashboardPage: React.FC = () => {
  const { user, profile, signOut } = useAuth();
  const currentUserId = profile?.id || user?.uid || '';
  const { socket, connected, onlineUsers, lastSeenMap } = useSocket();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingMap, setTypingMap] = useState<Record<string, string[]>>({});
  const [showRightSidebar, setShowRightSidebar] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'menu' | 'profile' | 'contacts'>('menu');
  const [showAndroidPermissions, setShowAndroidPermissions] = useState(() => {
    if (typeof window === 'undefined') return false;
    const isAndroid = /Android/i.test(navigator.userAgent);
    const done = window.localStorage.getItem('chatsphere-android-permissions-done') === 'true';
    return isAndroid && !done;
  });

  const fetchConversations = useCallback(async () => {
    try {
      const { data } = await api.get<{ conversations: Conversation[] }>('/conversations');
      setConversations(data.conversations);
    } catch {
      // Handled gracefully when backend is offline
    }
  }, []);

  const fetchMessages = useCallback(async (conversationId: string) => {
    try {
      const { data } = await api.get<{ messages: Message[] }>(
        `/messages/conversation/${conversationId}`,
        { params: { limit: 50 } }
      );
      setMessages(data.messages);
      await api.post(`/messages/conversation/${conversationId}/read`);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unread_count: 0 } : c))
      );
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
  }, [fetchConversations]);

  useEffect(() => {
    if (!activeId) return;
    fetchMessages(activeId);
    socket?.emit('conversation:join', { conversationId: activeId });
    return () => {
      socket?.emit('conversation:leave', { conversationId: activeId });
    };
  }, [activeId, fetchMessages, socket]);

  useEffect(() => {
    if (!socket) return;

    const handleNewMessage = (msg: Message) => {
      if (msg.conversation_id === activeId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.sender_id !== currentUserId) {
          socket.emit('receipt:read', { messageId: msg.id, conversationId: msg.conversation_id });
        }
      } else if (
        msg.sender_id !== currentUserId &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification('New message in ChatSphere', { body: msg.content });
      }
      fetchConversations();
    };

    const handleUpdatedMessage = (msg: Message) => {
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
    };

    const handleDeletedMessage = ({ messageId }: { messageId: string }) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, deleted_at: new Date().toISOString() } : m
        )
      );
    };

    const handleTypingStart = ({
      conversationId,
      username,
    }: {
      conversationId: string;
      username: string;
    }) => {
      setTypingMap((prev) => {
        const list = prev[conversationId] || [];
        if (list.includes(username)) return prev;
        return { ...prev, [conversationId]: [...list, username] };
      });
    };

    const handleTypingStop = ({
      conversationId,
      username,
    }: {
      conversationId: string;
      username: string;
    }) => {
      setTypingMap((prev) => ({
        ...prev,
        [conversationId]: (prev[conversationId] || []).filter((u) => u !== username),
      }));
    };

    socket.on('message:new', handleNewMessage);
    socket.on('message:updated', handleUpdatedMessage);
    socket.on('message:deleted', handleDeletedMessage);
    socket.on('typing:start', handleTypingStart);
    socket.on('typing:stop', handleTypingStop);

    return () => {
      socket.off('message:new', handleNewMessage);
      socket.off('message:updated', handleUpdatedMessage);
      socket.off('message:deleted', handleDeletedMessage);
      socket.off('typing:start', handleTypingStart);
      socket.off('typing:stop', handleTypingStop);
    };
  }, [socket, activeId, currentUserId, fetchConversations]);

  const activeConversation = conversations.find((c) => c.id === activeId) || null;

  const handleSendMessage = async ({
    content,
    replyToId,
    file,
  }: {
    content: string;
    replyToId?: string | null;
    file?: File | null;
  }) => {
    if (!activeId) return;
    const clientMessageId = v4Fallback();

    if (file) {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('content', content);
      formData.append('client_message_id', clientMessageId);
      if (replyToId) formData.append('reply_to_id', replyToId);
      const { data } = await api.post<{ message: Message }>(
        `/messages/conversation/${activeId}/attachment`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      setMessages((prev) => [...prev, data.message]);
      return;
    }

    if (socket && connected) {
      socket.emit('message:send', {
        conversationId: activeId,
        content,
        replyToId,
        clientMessageId,
      });
    } else {
      const { data } = await api.post<{ message: Message }>(
        `/messages/conversation/${activeId}`,
        { content, reply_to_id: replyToId, client_message_id: clientMessageId }
      );
      setMessages((prev) => [...prev, data.message]);
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    const { data } = await api.patch<{ message: Message }>(`/messages/${messageId}`, { content });
    setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
  };

  const handleDeleteMessage = async (messageId: string, scope: 'self' | 'everyone') => {
    await api.delete(`/messages/${messageId}`, { params: { scope } });
    if (scope === 'self') {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } else {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, deleted_at: new Date().toISOString() } : m
        )
      );
    }
  };

  const handleReactMessage = async (messageId: string, emoji: string) => {
    await api.post(`/messages/${messageId}/reactions`, { emoji });
    if (activeId) await fetchMessages(activeId);
  };

  const handleForwardMessage = async (msg: Message) => {
    if (!activeId) return;
    await api.post(`/messages/conversation/${activeId}`, {
      content: msg.content,
      forwarded_from_id: msg.id,
      client_message_id: v4Fallback(),
    });
    await fetchMessages(activeId);
  };

  const handleSearchMessages = async (q: string) => {
    if (!activeId) return [];
    const { data } = await api.get<{ messages: Message[] }>(
      `/messages/conversation/${activeId}/search`,
      { params: { q } }
    );
    return data.messages;
  };

  const handleTyping = (isTyping: boolean) => {
    if (!socket || !activeId) return;
    socket.emit(isTyping ? 'typing:start' : 'typing:stop', { conversationId: activeId });
  };

  const handleStartDirectChat = async (targetUserId: string) => {
    const { data } = await api.post<{ conversation: { id: string } }>('/conversations', {
      conversation_type: 'direct',
      memberIds: [targetUserId],
    });
    await fetchConversations();
    setActiveId(data.conversation.id);
  };

  const handleStartContactChat = async (contactId: string) => {
    const { data } = await api.post<{ conversation: { id: string } }>(
      `/contacts/${contactId}/chat`
    );
    await fetchConversations();
    setActiveId(data.conversation.id);
  };

  return (
    <div className="flex h-[100dvh] w-full max-w-full overflow-hidden bg-white dark:bg-slate-950">
      <div className={`${activeId ? 'hidden md:flex' : 'flex w-full md:w-auto'} h-full min-w-0 shrink-0`}>
        <LeftSidebar
          conversations={conversations}
          activeConversationId={activeId}
          currentUserId={currentUserId}
          profile={profile}
          onlineUsers={onlineUsers}
          socketConnected={connected}
          onSelectConversation={(id) => setActiveId(id)}
          onStartDirectChat={handleStartDirectChat}
          onStartContactChat={handleStartContactChat}
          onOpenNewChat={() => setShowNewChat(true)}
          onOpenSyncContacts={() => {
            setSettingsTab('contacts');
            setShowSettings(true);
          }}
          onOpenProfile={() => {
            setSettingsTab('profile');
            setShowSettings(true);
          }}
          onOpenSettings={() => {
            setSettingsTab('menu');
            setShowSettings(true);
          }}
          onSignOut={signOut}
        />
      </div>

      <main
        className={`${
          activeId ? (showRightSidebar ? 'hidden lg:flex' : 'flex') : 'hidden md:flex'
        } h-full flex-1 min-w-0`}
      >
        <ChatWindow
          conversation={activeConversation}
          messages={messages}
          currentUserId={currentUserId}
          onlineUsers={onlineUsers}
          lastSeenMap={lastSeenMap}
          typingUsers={activeId ? typingMap[activeId] || [] : []}
          onBackMobile={() => setActiveId(null)}
          onToggleRightSidebar={() => setShowRightSidebar((p) => !p)}
          onSendMessage={handleSendMessage}
          onEditMessage={handleEditMessage}
          onDeleteMessage={handleDeleteMessage}
          onReactMessage={handleReactMessage}
          onForwardMessage={handleForwardMessage}
          onTyping={handleTyping}
          onSearchMessages={handleSearchMessages}
          onClearChat={() => setMessages([])}
        />
      </main>

      {showRightSidebar && activeConversation && (
        <RightSidebar
          conversation={activeConversation}
          messages={messages}
          currentUserId={currentUserId}
          onlineUsers={onlineUsers}
          onClose={() => setShowRightSidebar(false)}
          onRefreshConversations={fetchConversations}
        />
      )}

      <NewConversationModal
        open={showNewChat}
        onClose={() => setShowNewChat(false)}
        onCreated={async (convId) => {
          await fetchConversations();
          setActiveId(convId);
        }}
      />

      <ProfileModal
        open={showSettings}
        initialTab={settingsTab}
        onClose={() => setShowSettings(false)}
      />

      <AndroidPermissionsModal
        open={showAndroidPermissions}
        onComplete={() => setShowAndroidPermissions(false)}
      />
    </div>
  );
};
