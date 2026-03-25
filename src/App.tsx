import React, { useState, useEffect } from 'react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, onSnapshot, query, orderBy, where, getDocs, addDoc, serverTimestamp, deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { Auth } from './components/Auth';
import { Chat } from './components/Chat';
import { KnowledgeBase } from './components/KnowledgeBase';
import { AdminDashboard } from './components/AdminDashboard';
import { KnowledgeItem, ChatSession, UserProfile } from './types';
import { MessageSquare, BookOpen, Settings, Bot, ShieldCheck, HelpCircle, Menu, X, LayoutDashboard, Lock, Plus, Trash2, Edit2, Pin, User as UserIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const [newName, setNewName] = useState('');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'chat' | 'knowledge' | 'admin'>('chat');
  const [knowledge, setKnowledge] = useState<KnowledgeItem[]>([]);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isTeamMember, setIsTeamMember] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canAddKnowledge, setCanAddKnowledge] = useState(false);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editSessionTitle, setEditSessionTitle] = useState('');

  const ADMIN_EMAILS = ['toppickemirates@gmail.com', 'fahad@agentvinod.com'];

  useEffect(() => {
    let unsubscribeProfile: () => void;
    
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      setUser(user);
      if (user) {
        unsubscribeProfile = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
          if (docSnap.exists()) {
            const profile = docSnap.data() as UserProfile;
            
            if (user.email && ADMIN_EMAILS.includes(user.email.toLowerCase())) {
              if (profile.role !== 'admin' || profile.status !== 'approved') {
                updateDoc(doc(db, 'users', user.uid), { role: 'admin', status: 'approved' }).catch(console.error);
              }
              profile.role = 'admin';
              profile.status = 'approved';
            }
            
            setUserProfile(profile);
            setIsAdmin(profile.role === 'admin');
            setIsTeamMember(profile.status === 'approved' || profile.role === 'admin');
            setCanAddKnowledge(profile.role === 'admin' || profile.canEditKnowledge === true);
          } else {
            setShowNamePrompt(true);
          }
          setLoading(false);
        }, (error) => {
          console.error("Profile listener error:", error);
          setLoading(false);
        });
      } else {
        if (unsubscribeProfile) unsubscribeProfile();
        setIsAdmin(false);
        setIsTeamMember(false);
        setCanAddKnowledge(false);
        setUserProfile(null);
        setLoading(false);
      }
    });

    return () => {
      unsubscribeAuth();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, []);

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !newName.trim()) return;

    const isAdminUser = user.email && ADMIN_EMAILS.includes(user.email.toLowerCase());
    const profile: UserProfile = {
      uid: user.uid,
      email: user.email || '',
      displayName: newName.trim(),
      role: isAdminUser ? 'admin' : 'user',
      status: isAdminUser ? 'approved' : 'pending',
      createdAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'users', user.uid), profile);
      setUserProfile(profile);
      setShowNamePrompt(false);
    } catch (error) {
      console.error("Create Profile Error:", error);
    }
  };

  useEffect(() => {
    if (!user || (!isTeamMember && !isAdmin)) {
      setKnowledge([]);
      return;
    }
    const q = query(collection(db, 'knowledge'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newItems = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as KnowledgeItem[];
      setKnowledge(newItems);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'knowledge');
    });
    return () => unsubscribe();
  }, [user, isTeamMember, isAdmin]);

  useEffect(() => {
    if (!user || (!isTeamMember && !isAdmin)) {
      setSessions([]);
      return;
    }
    const q = query(
      collection(db, `users/${user.uid}/sessions`),
      orderBy('isPinned', 'desc'),
      orderBy('updatedAt', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newSessions = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ChatSession[];
      setSessions(newSessions);
      
      if (!currentSessionId && newSessions.length > 0) {
        setCurrentSessionId(newSessions[0].id);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/sessions`);
    });
    return () => unsubscribe();
  }, [user, currentSessionId, isTeamMember, isAdmin]);

  const startNewChat = async () => {
    if (!user) return;
    try {
      const sessionRef = await addDoc(collection(db, `users/${user.uid}/sessions`), {
        title: 'New Chat',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        userId: user.uid,
        isPinned: false,
      });
      setCurrentSessionId(sessionRef.id);
      setActiveTab('chat');
    } catch (error) {
      console.error("New Chat Error:", error);
    }
  };

  const togglePinSession = async (session: ChatSession, e: React.MouseEvent) => {
    if (!user) return;
    e.stopPropagation();
    try {
      await updateDoc(doc(db, `users/${user.uid}/sessions`, session.id), {
        isPinned: !session.isPinned
      });
    } catch (error) {
      console.error("Toggle Pin Error:", error);
    }
  };

  const handleRenameSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingSessionId || !editSessionTitle.trim()) return;
    try {
      await updateDoc(doc(db, `users/${user.uid}/sessions`, editingSessionId), {
        title: editSessionTitle.trim(),
        updatedAt: serverTimestamp()
      });
      setEditingSessionId(null);
    } catch (error) {
      console.error("Rename Session Error:", error);
    }
  };

  const deleteSession = async (sessionId: string, e: React.MouseEvent) => {
    if (!user) return;
    e.stopPropagation();
    try {
      await deleteDoc(doc(db, `users/${user.uid}/sessions`, sessionId));
      if (currentSessionId === sessionId) {
        setCurrentSessionId(null);
      }
      setDeletingSessionId(null);
    } catch (error) {
      console.error("Delete Session Error:", error);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-blue-400 font-medium animate-pulse">Initializing Agent Vinod...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex bg-slate-50 font-sans">
        {/* Left Side - Hero / Branding */}
        <div className="hidden lg:flex lg:w-1/2 bg-slate-900 relative flex-col justify-between p-12 overflow-hidden">
          {/* Background Elements */}
          <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-blue-600/20 blur-[120px] rounded-full"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-purple-600/20 blur-[120px] rounded-full"></div>
          
          <div className="relative z-10">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="flex items-center gap-3 mb-16"
            >
              <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg">
                <Bot className="w-6 h-6 text-white" />
              </div>
              <span className="text-xl font-bold text-white tracking-tight">Agent Vinod</span>
            </motion.div>

            <motion.h1 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="text-5xl xl:text-6xl font-black text-white leading-[1.1] tracking-tight mb-8"
            >
              Your team's <br/>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-400">intelligent</span> <br/>
              knowledge hub.
            </motion.h1>
            
            <motion.p 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="text-lg text-slate-400 max-w-md leading-relaxed mb-12"
            >
              Empower your team with instant answers. Agent Vinod learns from your custom knowledge base to provide accurate, context-aware responses to client questions.
            </motion.p>

            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="space-y-6"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center border border-white/10">
                  <ShieldCheck className="w-5 h-5 text-blue-400" />
                </div>
                <div>
                  <h3 className="text-white font-bold">Enterprise Security</h3>
                  <p className="text-slate-400 text-sm">Role-based access control for your team.</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center border border-white/10">
                  <BookOpen className="w-5 h-5 text-purple-400" />
                </div>
                <div>
                  <h3 className="text-white font-bold">Custom Knowledge Base</h3>
                  <p className="text-slate-400 text-sm">Train the AI on your specific company data.</p>
                </div>
              </div>
            </motion.div>
          </div>

          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.5 }}
            className="relative z-10 text-slate-500 text-sm"
          >
            © {new Date().getFullYear()} Agent Vinod. All rights reserved.
          </motion.div>
        </div>

        {/* Right Side - Auth */}
        <div className="w-full lg:w-1/2 flex flex-col items-center justify-center p-6 relative">
          {/* Mobile Header */}
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="lg:hidden flex items-center gap-3 mb-12"
          >
            <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg">
              <Bot className="w-6 h-6 text-white" />
            </div>
            <span className="text-2xl font-bold text-slate-900 tracking-tight">Agent Vinod</span>
          </motion.div>

          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, delay: 0.2 }}
            className="w-full max-w-md"
          >
            <Auth user={user} />
          </motion.div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-900 text-slate-100 overflow-hidden font-sans">
      {/* Sidebar */}
      <motion.aside 
        initial={false}
        animate={{ width: isSidebarOpen ? '280px' : '80px' }}
        className="flex flex-col bg-slate-900 border-r border-white/10 z-30 transition-all duration-300 relative"
      >
        <div className="p-6 flex items-center justify-between">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="flex-shrink-0 w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-600/20">
              <Bot className="w-6 h-6 text-white" />
            </div>
            {isSidebarOpen && (
              <motion.span 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="font-black text-xl tracking-tight whitespace-nowrap"
              >
                Agent Vinod
              </motion.span>
            )}
          </div>
          <button 
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-2 hover:bg-white/5 rounded-lg transition-colors text-slate-400 hover:text-white"
          >
            {isSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        <nav className="flex-1 px-4 space-y-2 mt-4 overflow-y-auto custom-scrollbar pb-20">
          <div className="space-y-1">
            <button
              onClick={() => setActiveTab('chat')}
              className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all group ${
                activeTab === 'chat' ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <MessageSquare className={`w-5 h-5 ${activeTab === 'chat' ? 'text-white' : 'group-hover:text-blue-400'}`} />
              {isSidebarOpen && <span className="font-semibold">Chat Interface</span>}
            </button>

            {isSidebarOpen && (
              <div className="pl-4 pr-2 py-2 space-y-2">
                <button
                  onClick={startNewChat}
                  className="w-full flex items-center gap-2 px-3 py-2 bg-white/5 text-blue-400 rounded-lg hover:bg-white/10 transition-all text-xs font-bold border border-blue-400/20"
                >
                  <Plus className="w-3 h-3" />
                  New Chat
                </button>
                
                <div className="space-y-1 max-h-[400px] overflow-y-auto pr-1 custom-scrollbar">
                  {sessions.map((session) => (
                    <div
                      key={session.id}
                      onClick={() => {
                        setCurrentSessionId(session.id);
                        setActiveTab('chat');
                      }}
                      className={`group relative flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-all text-[11px] ${
                        currentSessionId === session.id 
                          ? 'bg-blue-600/20 text-blue-400 border border-blue-400/30' 
                          : 'text-slate-500 hover:bg-white/5 hover:text-slate-300'
                      }`}
                    >
                      {session.isPinned ? (
                        <Pin className="w-3 h-3 text-blue-400 fill-blue-400" />
                      ) : (
                        <MessageSquare className="w-3 h-3 flex-shrink-0" />
                      )}
                      
                      {editingSessionId === session.id ? (
                        <form onSubmit={handleRenameSession} className="flex-1" onClick={e => e.stopPropagation()}>
                          <input
                            autoFocus
                            value={editSessionTitle}
                            onChange={e => setEditSessionTitle(e.target.value)}
                            onBlur={() => setEditingSessionId(null)}
                            className="w-full bg-slate-800 border-none outline-none text-[11px] py-0 px-1 rounded"
                          />
                        </form>
                      ) : (
                        <span className="truncate flex-1">{session.title}</span>
                      )}
                      
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => togglePinSession(session, e)}
                          className={`p-1 rounded hover:bg-white/10 ${session.isPinned ? 'text-blue-400' : 'text-slate-600'}`}
                        >
                          <Pin className="w-3 h-3" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingSessionId(session.id);
                            setEditSessionTitle(session.title);
                          }}
                          className="p-1 text-slate-600 hover:text-blue-400 rounded hover:bg-white/10"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        {deletingSessionId === session.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={(e) => deleteSession(session.id, e)}
                              className="p-1 text-red-400 hover:bg-red-400/10 rounded"
                            >
                              <X className="w-3 h-3" />
                            </button>
                            <button
                              onClick={(e) => { e.stopPropagation(); setDeletingSessionId(null); }}
                              className="p-1 text-slate-400 hover:bg-white/10 rounded"
                            >
                              <Menu className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={(e) => { e.stopPropagation(); setDeletingSessionId(session.id); }}
                            className="p-1 text-slate-600 hover:text-red-400 rounded hover:bg-white/10"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {sessions.length === 0 && (
                    <p className="text-[10px] text-slate-600 italic text-center py-4">No recent chats</p>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setActiveTab('knowledge')}
            className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all group ${
              activeTab === 'knowledge' ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20' : 'text-slate-400 hover:bg-white/5 hover:text-white'
            }`}
          >
            <BookOpen className={`w-5 h-5 ${activeTab === 'knowledge' ? 'text-white' : 'group-hover:text-purple-400'}`} />
            {isSidebarOpen && <span className="font-semibold">Knowledge Base</span>}
          </button>
          {isAdmin && (
            <button
              onClick={() => setActiveTab('admin')}
              className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all group ${
                activeTab === 'admin' ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/20' : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <LayoutDashboard className={`w-5 h-5 ${activeTab === 'admin' ? 'text-white' : 'group-hover:text-purple-400'}`} />
              {isSidebarOpen && <span className="font-semibold">Admin Dashboard</span>}
            </button>
          )}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-4">
          {isSidebarOpen && (
            <div className={`px-4 py-3 bg-white/5 rounded-xl border ${isAdmin ? 'border-purple-500/30' : 'border-white/10'}`}>
              <div className="flex items-center gap-2 mb-2">
                <ShieldCheck className={`w-4 h-4 ${isAdmin ? 'text-purple-400' : 'text-blue-400'}`} />
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  {isAdmin ? 'Admin Access' : 'Team Access'}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                {isAdmin 
                  ? 'You are currently logged in as an administrator.' 
                  : 'You are currently logged in as a team member.'}
              </p>
            </div>
          )}
          <Auth user={user} />
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative bg-white">
        <AnimatePresence>
          {showNamePrompt && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4"
            >
              <motion.div
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="bg-white rounded-3xl p-8 max-w-md w-full shadow-2xl border border-slate-200"
              >
                <div className="flex flex-col items-center text-center mb-6">
                  <div className="w-16 h-16 bg-blue-100 rounded-2xl flex items-center justify-center text-blue-600 mb-4">
                    <UserIcon className="w-8 h-8" />
                  </div>
                  <h2 className="text-2xl font-black text-slate-800">Welcome!</h2>
                  <p className="text-slate-500">Please enter your name to complete your profile.</p>
                </div>
                <form onSubmit={handleCreateProfile} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Your Name</label>
                    <input
                      autoFocus
                      type="text"
                      value={newName}
                      onChange={e => setNewName(e.target.value)}
                      placeholder="e.g. John Doe"
                      className="w-full px-4 py-3 bg-slate-100 border-none rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-slate-900 font-medium"
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-4 bg-blue-600 text-white font-bold rounded-xl hover:bg-blue-700 transition-all shadow-lg shadow-blue-600/20"
                  >
                    Get Started
                  </button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="absolute inset-0 z-0 opacity-5 pointer-events-none">
          <div className="absolute top-0 right-0 w-1/2 h-1/2 bg-blue-600 blur-[150px] rounded-full"></div>
          <div className="absolute bottom-0 left-0 w-1/2 h-1/2 bg-purple-600 blur-[150px] rounded-full"></div>
        </div>
        
        <div className="flex-1 z-10 min-h-0 overflow-hidden">
          {!isTeamMember && !isAdmin ? (
            <div className="h-full flex flex-col items-center justify-center p-6 text-center">
              {userProfile?.status === 'pending' ? (
                <>
                  <div className="w-20 h-20 bg-blue-100 rounded-full flex items-center justify-center text-blue-600 mb-6">
                    <ShieldCheck className="w-10 h-10" />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-800 mb-2">Account Pending</h2>
                  <p className="text-slate-500 max-w-md">
                    Your account request for {user.email} is currently pending administrator approval. 
                    You will be able to access Agent Vinod once approved.
                  </p>
                </>
              ) : userProfile?.status === 'rejected' ? (
                <>
                  <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center text-red-600 mb-6">
                    <Lock className="w-10 h-10" />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-800 mb-2">Request Rejected</h2>
                  <p className="text-slate-500 max-w-md">
                    Your account request for {user.email} was not approved. 
                    Please contact the administrator if you believe this is a mistake.
                  </p>
                </>
              ) : (
                <>
                  <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center text-red-600 mb-6">
                    <Lock className="w-10 h-10" />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-800 mb-2">Access Denied</h2>
                  <p className="text-slate-500 max-w-md">
                    Your email ({user.email}) is not authorized to access Agent Vinod. 
                    Please request an account or contact the administrator.
                  </p>
                </>
              )}
              <button 
                onClick={() => auth.signOut()}
                className="mt-8 px-6 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-700 transition-colors"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {activeTab === 'chat' && (
                <motion.div
                  key="chat"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="h-full"
                >
                  <Chat 
                    user={user} 
                    userProfile={userProfile}
                    knowledge={knowledge} 
                    currentSessionId={currentSessionId}
                    setCurrentSessionId={setCurrentSessionId}
                  />
                </motion.div>
              )}
              {activeTab === 'knowledge' && (
                <motion.div
                  key="knowledge"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="h-full"
                >
                  <KnowledgeBase user={user} canAdd={canAddKnowledge} />
                </motion.div>
              )}
              {activeTab === 'admin' && isAdmin && (
                <motion.div
                  key="admin"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="h-full"
                >
                  <AdminDashboard user={user} />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </main>
    </div>
  );
}
