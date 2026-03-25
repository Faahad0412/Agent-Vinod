import React, { useState, useEffect, useRef } from 'react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, addDoc, onSnapshot, query, orderBy, limit, serverTimestamp, doc, deleteDoc, updateDoc, setDoc } from 'firebase/firestore';
import { ChatMessage, KnowledgeItem, ChatSession, UserProfile } from '../types';
import { User } from 'firebase/auth';
import { Send, Bot, User as UserIcon, Loader2, MessageSquare, ChevronLeft } from 'lucide-react';
import { askAgentVinod, extractKnowledgeFromText } from '../services/gemini';
import ReactMarkdown from 'react-markdown';
import { motion, AnimatePresence } from 'motion/react';

interface ChatProps {
  user: User;
  userProfile: UserProfile | null;
  knowledge: KnowledgeItem[];
  currentSessionId: string | null;
  setCurrentSessionId: (id: string | null) => void;
}

export const Chat: React.FC<ChatProps> = ({ user, userProfile, knowledge, currentSessionId, setCurrentSessionId }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Fetch messages for current session
  useEffect(() => {
    if (!currentSessionId) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, `users/${user.uid}/sessions/${currentSessionId}/messages`),
      orderBy('timestamp', 'asc'),
      limit(100)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newMessages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ChatMessage[];
      setMessages(newMessages);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/sessions/${currentSessionId}/messages`);
    });
    return () => unsubscribe();
  }, [user.uid, currentSessionId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    let sessionId = currentSessionId;
    const userMessage = input.trim();
    setInput('');
    setIsLoading(true);

    console.log("Sending message:", userMessage, "Session ID:", sessionId);

    try {
      // Create session if none exists
      if (!sessionId) {
        console.log("No session ID, creating new session...");
        const sessionRef = await addDoc(collection(db, `users/${user.uid}/sessions`), {
          title: userMessage.substring(0, 30) + (userMessage.length > 30 ? '...' : ''),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          userId: user.uid,
          isPinned: false,
        });
        sessionId = sessionRef.id;
        setCurrentSessionId(sessionId);
        console.log("New session created:", sessionId);
      } else {
        // Update session timestamp
        await updateDoc(doc(db, `users/${user.uid}/sessions`, sessionId), {
          updatedAt: serverTimestamp(),
        });
      }

      // Save user message
      const chatData = {
        text: userMessage,
        role: 'user' as const,
        timestamp: serverTimestamp(),
        userId: user.uid,
        userEmail: user.email || 'anonymous',
        userName: userProfile?.displayName || user.displayName || 'User',
        sessionId: sessionId,
      };

      console.log("Saving user message to Firestore...");
      await addDoc(collection(db, `users/${user.uid}/sessions/${sessionId}/messages`), chatData);
      
      try {
        await addDoc(collection(db, 'global_chat_logs'), chatData);
      } catch (logError) {
        console.warn("Failed to save to global logs (likely permission issue), continuing chat...", logError);
      }

      // Asynchronously extract knowledge from user message (Self-learning)
      extractKnowledgeFromText(userMessage, knowledge).then(async (newKnowledge) => {
        for (const item of newKnowledge) {
          const data = {
            title: item.title,
            content: item.content,
            updatedAt: serverTimestamp(),
            source: 'user_interaction' as const,
            sourceDetail: `From chat: "${userMessage.substring(0, 100)}..."`,
            authorUid: user.uid,
          };

          if (item.isUpdate && item.existingId) {
            await updateDoc(doc(db, 'knowledge', item.existingId), data);
          } else {
            await addDoc(collection(db, 'knowledge'), {
              ...data,
              createdAt: serverTimestamp(),
            });
          }
        }
      }).catch(err => console.error("Self-learning error:", err));

      // Get AI response
      console.log("Calling Gemini API...");
      const responseText = await askAgentVinod(userMessage, knowledge);
      console.log("Gemini response received:", responseText);

      // Save AI response
      const aiData = {
        text: responseText,
        role: 'assistant' as const,
        timestamp: serverTimestamp(),
        userId: user.uid,
        userEmail: user.email || 'anonymous',
        userName: 'Agent Vinod',
        sessionId: sessionId,
      };

      await addDoc(collection(db, `users/${user.uid}/sessions/${sessionId}/messages`), aiData);
      
      try {
        await addDoc(collection(db, 'global_chat_logs'), aiData);
      } catch (logError) {
        console.warn("Failed to save AI response to global logs, continuing...", logError);
      }

    } catch (error) {
      console.error("Chat Error:", error);
      // Add an error message to the chat UI if it fails
      const errorMessage: ChatMessage = {
        id: 'error-' + Date.now(),
        text: "I'm sorry, I encountered an error. Please check your connection and try again.",
        role: 'assistant',
        timestamp: { toDate: () => new Date() },
        userId: user.uid
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex h-full bg-slate-50 overflow-hidden">
      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
        <div className="p-6 border-b bg-white shadow-sm flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600 rounded-lg text-white">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-800">Agent Vinod</h2>
              <p className="text-sm text-slate-500">I'm here to help you answer client questions.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-1 bg-green-100 text-green-600 text-xs font-bold rounded-full flex items-center gap-1">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></span>
              Online
            </span>
          </div>
        </div>

        <div 
          ref={scrollRef}
          className="flex-1 overflow-y-auto min-h-0 p-6 space-y-6 scroll-smooth custom-scrollbar"
        >
          {messages.length === 0 && !isLoading && (
            <div className="flex flex-col items-center justify-center py-20 text-center h-full">
              <motion.div 
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", bounce: 0.5 }}
                className="w-24 h-24 bg-gradient-to-br from-blue-100 to-purple-100 rounded-3xl flex items-center justify-center text-blue-600 mb-6 shadow-inner border border-white"
              >
                <Bot className="w-12 h-12" />
              </motion.div>
              <motion.h3 
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="text-2xl font-bold text-slate-800 mb-2"
              >
                Start a conversation
              </motion.h3>
              <motion.p 
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.2 }}
                className="text-slate-500 max-w-sm leading-relaxed"
              >
                Ask me anything about the knowledge base you've built. I'm here to help you find answers quickly.
              </motion.p>
            </div>
          )}

          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className={`flex gap-4 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}
              >
                <div className={`flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${
                  msg.role === 'user' ? 'bg-blue-600 text-white' : 'bg-white text-blue-600 border border-slate-200'
                }`}>
                  {msg.role === 'user' ? <UserIcon className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
                </div>
                <div className={`max-w-[85%] sm:max-w-[75%] p-4 rounded-3xl shadow-sm ${
                  msg.role === 'user' 
                    ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white rounded-tr-sm' 
                    : 'bg-white text-slate-800 rounded-tl-sm border border-slate-200/60 shadow-sm'
                }`}>
                  <div className={`prose prose-sm max-w-none prose-p:leading-relaxed prose-pre:bg-slate-800/90 prose-pre:text-slate-100 prose-pre:border prose-pre:border-slate-700/50 prose-code:text-blue-600 ${msg.role === 'user' ? 'prose-invert prose-code:text-blue-200' : ''}`}>
                    <ReactMarkdown>{msg.text}</ReactMarkdown>
                  </div>
                  <p className={`text-[10px] mt-2 opacity-60 font-medium ${msg.role === 'user' ? 'text-right' : 'text-left'}`}>
                    {msg.timestamp ? msg.timestamp.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '...'}
                  </p>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>

          {isLoading && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex gap-4"
            >
              <div className="flex-shrink-0 w-10 h-10 rounded-xl bg-white text-blue-600 border border-slate-200 flex items-center justify-center shadow-sm">
                <Bot className="w-5 h-5" />
              </div>
              <div className="bg-white p-4 rounded-2xl rounded-tl-none border border-slate-200 shadow-sm flex items-center gap-2">
                <div className="flex space-x-1">
                  <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                  <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                  <div className="w-2 h-2 bg-blue-400 rounded-full animate-bounce"></div>
                </div>
                <span className="text-sm text-slate-500 font-medium italic ml-2">Agent Vinod is thinking...</span>
              </div>
            </motion.div>
          )}
        </div>

        <div className="p-4 sm:p-6 bg-white/80 backdrop-blur-md border-t flex-shrink-0 relative z-10">
          <form onSubmit={handleSend} className="flex gap-3 max-w-4xl mx-auto relative">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
              placeholder="Ask Agent Vinod a question..."
              className="flex-1 px-6 py-4 bg-slate-100/80 border border-slate-200/50 rounded-2xl focus:ring-2 focus:ring-blue-500/50 focus:bg-white focus:border-blue-500 outline-none transition-all disabled:opacity-50 text-slate-900 shadow-sm"
            />
            <button
              type="submit"
              disabled={!input.trim() || isLoading}
              className="absolute right-2 top-2 bottom-2 px-6 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-all disabled:opacity-50 shadow-md flex items-center justify-center min-w-[64px]"
            >
              {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            </button>
          </form>
          <p className="text-[10px] text-center text-slate-400 mt-3 font-medium">
            Agent Vinod answers based on your knowledge base. Accuracy depends on the data provided.
          </p>
        </div>
      </div>
    </div>
  );
};
