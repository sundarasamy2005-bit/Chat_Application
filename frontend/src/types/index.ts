export type ConversationType = 'direct' | 'group';
export type MemberRole = 'admin' | 'member';
export type MessageType = 'text' | 'image' | 'file' | 'system';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  email: string;
  phone?: string | null;
  avatar_url: string | null;
  bio: string | null;
  last_seen_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserContact {
  id: string;
  owner_id: string;
  contact_name: string;
  phone_number: string;
  email: string;
  matched_user_id: string | null;
  matched_profile?: Profile | null;
  created_at: string;
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  role: MemberRole;
  joined_at: string;
  profile?: Profile;
}

export interface Attachment {
  id: string;
  message_id: string;
  storage_path: string;
  file_name: string;
  file_type: string;
  file_size: number;
  created_at: string;
  public_url?: string;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface MessageReceipt {
  id: string;
  message_id: string;
  user_id: string;
  delivered_at: string | null;
  read_at: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  message_type: MessageType;
  reply_to_id?: string | null;
  forwarded_from_id?: string | null;
  client_message_id?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sender?: Profile;
  attachments?: Attachment[];
  reactions?: MessageReaction[];
  receipts?: MessageReceipt[];
  reply_to?: Pick<Message, 'id' | 'content' | 'sender_id' | 'sender'> | null;
}

export interface Conversation {
  id: string;
  name: string | null;
  conversation_type: ConversationType;
  avatar_url?: string | null;
  created_by: string;
  created_at: string;
  members?: ConversationMember[];
  last_message?: Message | null;
  unread_count?: number;
}
