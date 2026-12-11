import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL as string) || 'http://localhost:4000';

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  onlineUsers: Set<string>;
  lastSeenMap: Record<string, string>;
}

const SocketContext = createContext<SocketContextValue>({
  socket: null,
  connected: false,
  onlineUsers: new Set(),
  lastSeenMap: {},
});

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, getAccessToken } = useAuth();
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, string>>({});
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    let active = true;

    async function connectSocket() {
      if (!user) {
        if (socketRef.current) {
          socketRef.current.disconnect();
          socketRef.current = null;
        }
        setConnected(false);
        setOnlineUsers(new Set());
        return;
      }

      const token = await getAccessToken();
      if (!active || !token) return;

      const s = io(SOCKET_URL, {
        auth: { token },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
      });

      socketRef.current = s;

      s.on('connect', () => setConnected(true));
      s.on('disconnect', () => setConnected(false));
      s.on('presence:list', (userIds: string[]) => setOnlineUsers(new Set(userIds)));
      s.on('presence:online', ({ userId }: { userId: string }) => {
        setOnlineUsers((prev) => new Set(prev).add(userId));
      });
      s.on('presence:offline', ({ userId, last_seen_at }: { userId: string; last_seen_at?: string }) => {
        setOnlineUsers((prev) => {
          const next = new Set(prev);
          next.delete(userId);
          return next;
        });
        if (last_seen_at) {
          setLastSeenMap((prev) => ({ ...prev, [userId]: last_seen_at }));
        }
      });
    }

    connectSocket();

    return () => {
      active = false;
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
    };
  }, [user, getAccessToken]);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected, onlineUsers, lastSeenMap }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = (): SocketContextValue => useContext(SocketContext);
