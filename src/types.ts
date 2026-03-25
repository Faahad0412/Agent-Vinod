export interface KnowledgeItem {
  id?: string;
  title: string;
  content: string;
  tags?: string[];
  createdAt: any; // Firestore Timestamp
  updatedAt: any; // Firestore Timestamp
  authorUid: string;
  source?: 'manual' | 'chat_analysis' | 'user_interaction';
  sourceDetail?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: any;
  updatedAt: any;
  userId: string;
  isPinned?: boolean;
}

export interface ChatMessage {
  id?: string;
  text: string;
  role: 'user' | 'assistant';
  timestamp: any; // Firestore Timestamp
  userId: string;
  userEmail?: string;
  userName?: string;
  sessionId?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role?: 'admin' | 'user';
  status?: 'pending' | 'approved' | 'rejected';
  canEditKnowledge?: boolean;
  createdAt: any;
}

export interface UserChatLog extends ChatMessage {
  id: string;
}
