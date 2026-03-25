import React, { useState, useEffect } from 'react';
import { db, handleFirestoreError, OperationType, secondaryAuth } from '../firebase';
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, getDocs, where, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, type User } from 'firebase/auth';
import { Users, MessageSquare, Trash2, Plus, ShieldCheck, Search, Clock, Mail, Edit2, ChevronRight, CheckCircle, XCircle, User as UserIcon } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { KnowledgeItem, UserChatLog, ChatSession, ChatMessage, UserProfile } from '../types';

interface AdminDashboardProps {
  user: User;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ user }) => {
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [chatLogs, setChatLogs] = useState<UserChatLog[]>([]);
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([]);
  const [newMemberEmail, setNewMemberEmail] = useState('');
  const [newMemberPassword, setNewMemberPassword] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<'admin' | 'user'>('user');
  const [newMemberCanEditKnowledge, setNewMemberCanEditKnowledge] = useState(false);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'users' | 'logs' | 'duplicates'>('users');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [deletingKnowledgeId, setDeletingKnowledgeId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserEmail, setSelectedUserEmail] = useState<string | null>(null);
  const [userSessions, setUserSessions] = useState<ChatSession[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessionMessages, setSessionMessages] = useState<ChatMessage[]>([]);
  const [isResettingSessions, setIsResettingSessions] = useState<string | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState<string | null>(null);

  const handleDeleteUser = async (uid: string) => {
    if (!window.confirm("Are you sure you want to permanently delete this user? This action cannot be undone.")) return;
    
    setIsDeletingUser(uid);
    try {
      const response = await fetch(`/api/users/${uid}`, {
        method: 'DELETE',
      });
      
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete user');
      }
      
      alert('User deleted successfully.');
    } catch (error: any) {
      console.error("Delete User Error:", error);
      alert(error.message || 'Failed to delete user. Make sure FIREBASE_SERVICE_ACCOUNT_KEY is set in environment variables.');
    } finally {
      setIsDeletingUser(null);
    }
  };
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    if (!user) return;

    // Fetch users
    const unsubscribeUsers = onSnapshot(collection(db, 'users'), (snapshot) => {
      const usersData = snapshot.docs.map(doc => doc.data() as UserProfile);
      setUsersList(usersData);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    });

    // Fetch all chats
    const qLogs = query(collection(db, 'global_chat_logs'), orderBy('timestamp', 'desc'));
    const unsubscribeLogs = onSnapshot(qLogs, (snapshot) => {
      const logs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as UserChatLog[];
      setChatLogs(logs);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'global_chat_logs');
    });

    // Fetch knowledge for duplicate detection
    const unsubscribeKnowledge = onSnapshot(collection(db, 'knowledge'), (snapshot) => {
      const items = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as KnowledgeItem[];
      setKnowledgeItems(items);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'knowledge');
    });

    return () => {
      unsubscribeUsers();
      unsubscribeLogs();
      unsubscribeKnowledge();
    };
  }, [user]);

  // Fetch sessions for selected user
  useEffect(() => {
    if (!selectedUserId) {
      setUserSessions([]);
      return;
    }
    const q = query(collection(db, `users/${selectedUserId}/sessions`), orderBy('updatedAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const sessions = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ChatSession[];
      setUserSessions(sessions);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${selectedUserId}/sessions`);
    });
    return () => unsubscribe();
  }, [selectedUserId]);

  // Fetch messages for selected session
  useEffect(() => {
    if (!selectedUserId || !selectedSessionId) {
      setSessionMessages([]);
      return;
    }
    const q = query(collection(db, `users/${selectedUserId}/sessions/${selectedSessionId}/messages`), orderBy('timestamp', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const messages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ChatMessage[];
      setSessionMessages(messages);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${selectedUserId}/sessions/${selectedSessionId}/messages`);
    });
    return () => unsubscribe();
  }, [selectedUserId, selectedSessionId]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberEmail.trim() || !newMemberPassword.trim() || !newMemberName.trim()) return;
    setCreateError('');

    try {
      const emailId = newMemberEmail.trim().toLowerCase();
      
      // Create user in Firebase Auth using secondary app
      let newUser;
      try {
        const userCredential = await createUserWithEmailAndPassword(secondaryAuth, emailId, newMemberPassword);
        newUser = userCredential.user;
      } catch (authError: any) {
        if (authError.code === 'auth/email-already-in-use') {
          // Try to sign in to get the UID if the password matches
          try {
            const signInCredential = await signInWithEmailAndPassword(secondaryAuth, emailId, newMemberPassword);
            newUser = signInCredential.user;
          } catch (signInError: any) {
            // If password doesn't match, we can't get the UID to create the profile
            throw new Error('This email is already registered with a different password. Please ask the user to log in themselves, or delete their account from the Firebase Console first.');
          }
        } else {
          throw authError;
        }
      }

      // Create user profile in Firestore
      const profile: UserProfile = {
        uid: newUser.uid,
        email: emailId,
        displayName: newMemberName.trim(),
        role: newMemberRole,
        status: 'approved',
        canEditKnowledge: newMemberCanEditKnowledge,
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'users', newUser.uid), profile);
      
      setNewMemberEmail('');
      setNewMemberPassword('');
      setNewMemberName('');
      setNewMemberRole('user');
      setNewMemberCanEditKnowledge(false);
      setIsAddingMember(false);
      
      // Sign out the secondary auth so it doesn't interfere
      await secondaryAuth.signOut();
    } catch (error: any) {
      console.error("Create User Error:", error);
      setCreateError(error.message || 'Failed to create user');
    }
  };

  const handleUpdateUserStatus = async (uid: string, status: 'approved' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'users', uid), { status });
    } catch (error) {
      console.error("Update Status Error:", error);
    }
  };

  const handleUpdateUserRole = async (uid: string, role: 'admin' | 'user') => {
    try {
      await updateDoc(doc(db, 'users', uid), { role });
    } catch (error) {
      console.error("Update Role Error:", error);
    }
  };

  const handleUpdateUserKnowledgePermission = async (uid: string, canEditKnowledge: boolean) => {
    try {
      await updateDoc(doc(db, 'users', uid), { canEditKnowledge });
    } catch (error) {
      console.error("Update Knowledge Permission Error:", error);
    }
  };

  const handleDeleteKnowledge = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'knowledge', id));
      setDeletingKnowledgeId(null);
    } catch (error) {
      console.error("Delete Knowledge Error:", error);
    }
  };

  const handleResetUserSessions = async (userId: string) => {
    // Using a simpler confirmation for now as window.confirm might be blocked
    setIsResettingSessions(userId);
    try {
      const sessionsRef = collection(db, `users/${userId}/sessions`);
      const snapshot = await getDocs(sessionsRef);
      
      const deletePromises = snapshot.docs.map(async (sessionDoc) => {
        // Delete messages first
        const messagesRef = collection(db, `users/${userId}/sessions/${sessionDoc.id}/messages`);
        const messagesSnap = await getDocs(messagesRef);
        const msgDeletePromises = messagesSnap.docs.map(m => deleteDoc(m.ref));
        await Promise.all(msgDeletePromises);
        
        // Delete session
        return deleteDoc(sessionDoc.ref);
      });
      
      await Promise.all(deletePromises);
      // alert("All user sessions have been reset.");
    } catch (error) {
      console.error("Reset Sessions Error:", error);
    } finally {
      setIsResettingSessions(null);
    }
  };

  const getDuplicates = () => {
    const duplicates: { item: KnowledgeItem; duplicateOf: KnowledgeItem }[] = [];
    const seenTitles = new Map<string, KnowledgeItem>();

    knowledgeItems.forEach(item => {
      const normalizedTitle = item.title.toLowerCase().trim();
      if (seenTitles.has(normalizedTitle)) {
        duplicates.push({ item, duplicateOf: seenTitles.get(normalizedTitle)! });
      } else {
        seenTitles.set(normalizedTitle, item);
      }
    });

    return duplicates;
  };

  const duplicates = getDuplicates();

  // Group logs by user for the user list
  const userGroups = Array.from(chatLogs.reduce((acc, log) => {
    const existing = acc.get(log.userId);
    const isUserMessage = log.role === 'user';
    
    if (!existing) {
      acc.set(log.userId, {
        userId: log.userId,
        userEmail: log.userEmail,
        userName: isUserMessage ? (log.userName || log.userEmail) : log.userEmail,
        lastActive: log.timestamp
      });
    } else if (isUserMessage && (!existing.userName || existing.userName === existing.userEmail)) {
      // Update with real name if we found a user message and didn't have one yet
      existing.userName = log.userName || log.userEmail;
    }
    return acc;
  }, new Map<string, any>()).values());

  const filteredUsers = userGroups.filter(u => 
    u.userEmail.toLowerCase().includes(searchTerm.toLowerCase()) ||
    u.userName.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full bg-slate-50 overflow-hidden">
      <div className="p-6 border-b bg-white shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 z-10 relative">
        <div className="flex items-center gap-4">
          <div className="p-3 bg-gradient-to-br from-purple-100 to-purple-200 rounded-xl text-purple-600 shadow-inner border border-white">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-black text-slate-800 tracking-tight">Admin Dashboard</h2>
            <p className="text-sm text-slate-500 font-medium">Manage team access and monitor interactions.</p>
          </div>
        </div>
      </div>

      <div className="px-6 pt-4 bg-white border-b flex gap-2 overflow-x-auto custom-scrollbar">
        <button
          onClick={() => setActiveSubTab('users')}
          className={`flex items-center gap-2 px-5 py-3 rounded-t-xl transition-all font-semibold border-b-2 ${
            activeSubTab === 'users' 
              ? 'bg-purple-50 text-purple-700 border-purple-600' 
              : 'text-slate-500 border-transparent hover:bg-slate-50 hover:text-slate-700'
          }`}
        >
          <Users className="w-4 h-4" />
          Users
        </button>
        <button
          onClick={() => setActiveSubTab('logs')}
          className={`flex items-center gap-2 px-5 py-3 rounded-t-xl transition-all font-semibold border-b-2 ${
            activeSubTab === 'logs' 
              ? 'bg-purple-50 text-purple-700 border-purple-600' 
              : 'text-slate-500 border-transparent hover:bg-slate-50 hover:text-slate-700'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          Chat Logs
        </button>
        <button
          onClick={() => setActiveSubTab('duplicates')}
          className={`flex items-center gap-2 px-5 py-3 rounded-t-xl transition-all font-semibold border-b-2 ${
            activeSubTab === 'duplicates' 
              ? 'bg-purple-50 text-purple-700 border-purple-600' 
              : 'text-slate-500 border-transparent hover:bg-slate-50 hover:text-slate-700'
          }`}
        >
          <Search className="w-4 h-4" />
          Duplicates
          {duplicates.length > 0 && (
            <span className="ml-1 px-2 py-0.5 bg-red-100 text-red-600 text-[10px] rounded-full">
              {duplicates.length}
            </span>
          )}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
        {activeSubTab === 'users' ? (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-800">User Management</h3>
              <button
                onClick={() => setIsAddingMember(!isAddingMember)}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Create User
              </button>
            </div>

            <AnimatePresence>
              {isAddingMember && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden"
                >
                  <form onSubmit={handleCreateUser} className="bg-white p-6 rounded-xl border border-blue-100 shadow-sm space-y-4">
                    <h4 className="font-bold text-slate-800 mb-4">Create New User</h4>
                    {createError && (
                      <div className="p-3 bg-red-50 text-red-600 rounded-lg text-sm">
                        {createError}
                      </div>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Full Name</label>
                        <input
                          type="text"
                          value={newMemberName}
                          onChange={(e) => setNewMemberName(e.target.value)}
                          placeholder="John Doe"
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-900"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Email Address</label>
                        <input
                          type="email"
                          value={newMemberEmail}
                          onChange={(e) => setNewMemberEmail(e.target.value)}
                          placeholder="john@example.com"
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-900"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Password</label>
                        <input
                          type="password"
                          value={newMemberPassword}
                          onChange={(e) => setNewMemberPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-900"
                          required
                          minLength={6}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Role</label>
                        <select
                          value={newMemberRole}
                          onChange={(e) => setNewMemberRole(e.target.value as 'admin' | 'user')}
                          className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-slate-900"
                        >
                          <option value="user">User</option>
                          <option value="admin">Admin</option>
                        </select>
                      </div>
                      <div className="md:col-span-2 flex items-center gap-2 mt-2">
                        <input
                          type="checkbox"
                          id="canEditKnowledge"
                          checked={newMemberCanEditKnowledge}
                          onChange={(e) => setNewMemberCanEditKnowledge(e.target.checked)}
                          className="w-4 h-4 text-blue-600 rounded border-slate-300"
                        />
                        <label htmlFor="canEditKnowledge" className="text-sm text-slate-700 font-medium cursor-pointer">
                          Allow user to add/edit Knowledge Base
                        </label>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-4">
                      <button
                        type="button"
                        onClick={() => setIsAddingMember(false)}
                        className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                      >
                        Create User
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Pending Users Section */}
            {usersList.filter(u => u.status === 'pending').length > 0 && (
              <div className="mb-8">
                <h4 className="text-sm font-bold text-amber-600 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <Clock className="w-4 h-4" />
                  Pending Approvals
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {usersList.filter(u => u.status === 'pending').map((pendingUser) => (
                    <div key={pendingUser.uid} className="bg-amber-50 p-4 rounded-xl border border-amber-200 flex flex-col gap-4">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 bg-amber-100 rounded-full flex items-center justify-center text-amber-600 shrink-0">
                          <UserIcon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-slate-800 truncate">{pendingUser.displayName}</p>
                          <p className="text-sm text-slate-600 truncate">{pendingUser.email}</p>
                          <p className="text-[10px] text-slate-400 mt-1">Requested: {pendingUser.createdAt?.toDate().toLocaleDateString()}</p>
                        </div>
                      </div>
                      <div className="flex gap-2 mt-auto">
                        <button
                          onClick={() => handleUpdateUserStatus(pendingUser.uid, 'approved')}
                          className="flex-1 flex items-center justify-center gap-1 py-2 bg-green-600 text-white text-sm font-bold rounded-lg hover:bg-green-700 transition-colors"
                        >
                          <CheckCircle className="w-4 h-4" /> Approve
                        </button>
                        <button
                          onClick={() => handleUpdateUserStatus(pendingUser.uid, 'rejected')}
                          className="flex-1 flex items-center justify-center gap-1 py-2 bg-red-100 text-red-700 text-sm font-bold rounded-lg hover:bg-red-200 transition-colors"
                        >
                          <XCircle className="w-4 h-4" /> Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Approved Users Section */}
            <div>
              <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                <Users className="w-4 h-4" />
                Active Users
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {usersList.filter(u => u.status === 'approved').map((activeUser) => (
                  <div key={activeUser.uid} className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col gap-4 group">
                    <div className="flex justify-between items-start">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center text-slate-500 shrink-0">
                          <UserIcon className="w-5 h-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-slate-800 truncate">{activeUser.displayName}</p>
                          <p className="text-sm text-slate-600 truncate">{activeUser.email}</p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${activeUser.role === 'admin' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700'}`}>
                              {activeUser.role}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={() => setEditingUserId(editingUserId === activeUser.uid ? null : activeUser.uid)}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                          title="Edit User"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {editingUserId === activeUser.uid && (
                      <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 space-y-3 animate-in slide-in-from-top-2">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Admin Role</span>
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={activeUser.role === 'admin'}
                                onChange={(e) => handleUpdateUserRole(activeUser.uid, e.target.checked ? 'admin' : 'user')}
                                className="w-4 h-4 text-purple-600 rounded border-slate-300"
                              />
                              <span className="text-xs text-slate-600">Is Administrator</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-500 uppercase">Knowledge Base</span>
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={activeUser.canEditKnowledge || activeUser.role === 'admin'}
                                disabled={activeUser.role === 'admin'}
                                onChange={(e) => handleUpdateUserKnowledgePermission(activeUser.uid, e.target.checked)}
                                className="w-4 h-4 text-blue-600 rounded border-slate-300 disabled:opacity-50"
                              />
                              <span className="text-xs text-slate-600">Can Add/Edit</span>
                            </div>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-slate-200 flex flex-col gap-2">
                          <div className="flex justify-between items-center">
                            <button
                              onClick={() => handleResetUserSessions(activeUser.uid)}
                              disabled={isResettingSessions === activeUser.uid}
                              className="text-[10px] text-orange-600 hover:text-orange-700 font-bold uppercase flex items-center gap-1"
                            >
                              <Clock className="w-3 h-3" />
                              {isResettingSessions === activeUser.uid ? 'Resetting...' : 'Reset Chat Sessions'}
                            </button>
                            <button
                              onClick={() => handleUpdateUserStatus(activeUser.uid, 'rejected')}
                              className="text-[10px] text-red-600 hover:text-red-700 font-bold uppercase flex items-center gap-1"
                            >
                              <XCircle className="w-3 h-3" /> Revoke Access
                            </button>
                          </div>
                          <div className="flex justify-end pt-2 border-t border-slate-100">
                            <button
                              onClick={() => handleDeleteUser(activeUser.uid)}
                              disabled={isDeletingUser === activeUser.uid}
                              className="text-[10px] text-red-600 hover:text-red-700 font-bold uppercase flex items-center gap-1 bg-red-50 px-2 py-1 rounded"
                            >
                              <Trash2 className="w-3 h-3" />
                              {isDeletingUser === activeUser.uid ? 'Deleting...' : 'Delete User Permanently'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {usersList.filter(u => u.status === 'approved').length === 0 && (
                  <div className="col-span-full py-10 text-center text-slate-400">
                    No active users found.
                  </div>
                )}
              </div>
            </div>

            {/* Rejected Users Section */}
            {usersList.filter(u => u.status === 'rejected').length > 0 && (
              <div className="pt-8 border-t border-slate-200">
                <h4 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4 flex items-center gap-2">
                  <XCircle className="w-4 h-4" />
                  Revoked Users
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {usersList.filter(u => u.status === 'rejected').map((rejectedUser) => (
                    <div key={rejectedUser.uid} className="bg-slate-50 p-4 rounded-xl border border-slate-200 flex flex-col gap-4 opacity-75">
                      <div className="flex justify-between items-start">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center text-red-500 shrink-0">
                            <UserIcon className="w-5 h-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-slate-800 truncate line-through">{rejectedUser.displayName}</p>
                            <p className="text-sm text-slate-600 truncate">{rejectedUser.email}</p>
                          </div>
                        </div>
                      </div>
                      <div className="flex gap-2 mt-auto">
                        <button
                          onClick={() => handleUpdateUserStatus(rejectedUser.uid, 'approved')}
                          className="flex-1 flex items-center justify-center gap-1 py-2 bg-green-100 text-green-700 text-sm font-bold rounded-lg hover:bg-green-200 transition-colors"
                        >
                          <CheckCircle className="w-4 h-4" /> Restore Access
                        </button>
                        <button
                          onClick={() => handleDeleteUser(rejectedUser.uid)}
                          disabled={isDeletingUser === rejectedUser.uid}
                          className="flex-1 flex items-center justify-center gap-1 py-2 bg-red-600 text-white text-sm font-bold rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" /> {isDeletingUser === rejectedUser.uid ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : activeSubTab === 'logs' ? (
          <div className="space-y-6">
            <div className="flex flex-col md:flex-row gap-6 h-[600px]">
              {/* User List */}
              <div className="w-full md:w-1/3 flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                <div className="p-4 border-b bg-slate-50">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 bg-white border rounded-lg text-sm outline-none focus:ring-2 focus:ring-purple-500"
                      placeholder="Search users..."
                    />
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto">
                  {filteredUsers.map((u) => (
                    <button
                      key={u.userId}
                      onClick={() => {
                        setSelectedUserId(u.userId);
                        setSelectedUserEmail(u.userEmail);
                        setSelectedSessionId(null);
                      }}
                      className={`w-full p-4 text-left border-b border-slate-100 transition-colors flex items-center justify-between group ${
                        selectedUserId === u.userId ? 'bg-purple-50 border-l-4 border-l-purple-600' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <p className="font-bold text-slate-800 text-sm">{u.userName}</p>
                        <p className="text-xs text-slate-500">{u.userEmail}</p>
                      </div>
                      <ChevronRight className={`w-4 h-4 text-slate-300 transition-transform ${selectedUserId === u.userId ? 'rotate-180 text-purple-600' : ''}`} />
                    </button>
                  ))}
                  {filteredUsers.length === 0 && (
                    <div className="p-10 text-center text-slate-400 text-sm">No users found.</div>
                  )}
                </div>
              </div>

              {/* Sessions and Messages */}
              <div className="flex-1 flex flex-col bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
                {!selectedUserId ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-10 text-center">
                    <MessageSquare className="w-12 h-12 mb-4 opacity-20" />
                    <p>Select a user to view their chat history.</p>
                  </div>
                ) : (
                  <div className="flex flex-col h-full">
                    <div className="p-4 border-b bg-slate-50 flex items-center justify-between">
                      <div>
                        <h4 className="font-bold text-slate-800">Chat History</h4>
                        <p className="text-xs text-slate-500">{selectedUserEmail}</p>
                      </div>
                      <button
                        onClick={() => handleResetUserSessions(selectedUserId)}
                        disabled={isResettingSessions === selectedUserId}
                        className="px-3 py-1.5 bg-red-50 text-red-600 text-[10px] font-bold uppercase rounded-lg hover:bg-red-100 transition-colors flex items-center gap-1"
                      >
                        <Clock className="w-3 h-3" />
                        {isResettingSessions === selectedUserId ? 'Resetting...' : 'Reset All Sessions'}
                      </button>
                    </div>
                    
                    <div className="flex-1 flex overflow-hidden">
                      {/* Session List */}
                      <div className="w-1/3 border-r border-slate-100 overflow-y-auto bg-slate-50/50">
                        {userSessions.map((s) => (
                          <button
                            key={s.id}
                            onClick={() => setSelectedSessionId(s.id)}
                            className={`w-full p-3 text-left border-b border-slate-100 transition-colors ${
                              selectedSessionId === s.id ? 'bg-white text-purple-600 font-bold' : 'text-slate-600 hover:bg-white/50'
                            }`}
                          >
                            <p className="text-xs truncate">{s.title}</p>
                            <p className="text-[9px] text-slate-400 mt-1">{s.updatedAt?.toDate().toLocaleString()}</p>
                          </button>
                        ))}
                        {userSessions.length === 0 && (
                          <div className="p-6 text-center text-slate-400 text-xs italic">No sessions found.</div>
                        )}
                      </div>

                      {/* Message List */}
                      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/30">
                        {!selectedSessionId ? (
                          <div className="h-full flex items-center justify-center text-slate-400 text-xs italic">
                            Select a session to view messages.
                          </div>
                        ) : (
                          <>
                            {sessionMessages.map((m) => (
                              <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                                <span className="text-[10px] font-bold text-slate-400 mb-1 px-1">
                                  {m.role === 'user' ? (m.userName || 'User') : 'Agent Vinod'}
                                </span>
                                <div className={`max-w-[80%] p-3 rounded-2xl text-sm ${
                                  m.role === 'user' ? 'bg-purple-600 text-white rounded-tr-none' : 'bg-white text-slate-800 border border-slate-200 rounded-tl-none'
                                }`}>
                                  <p className="whitespace-pre-wrap">{m.text}</p>
                                </div>
                                <span className="text-[9px] text-slate-400 mt-1">
                                  {m.timestamp?.toDate().toLocaleTimeString()}
                                </span>
                              </div>
                            ))}
                            {sessionMessages.length === 0 && (
                              <div className="p-6 text-center text-slate-400 text-xs italic">No messages in this session.</div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-800">Duplicate Knowledge Detection</h3>
              <p className="text-sm text-slate-500">Items with identical titles detected.</p>
            </div>

            <div className="space-y-4">
              {duplicates.map((dup, index) => (
                <div key={index} className="bg-white rounded-xl border border-amber-200 overflow-hidden shadow-sm">
                  <div className="bg-amber-50 px-4 py-2 border-b border-amber-200 flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-700 uppercase tracking-wider flex items-center gap-2">
                      <Search className="w-3 h-3" />
                      Duplicate Pair Detected
                    </span>
                  </div>
                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">Original Item</span>
                        <span className="text-[10px] text-slate-400">{dup.duplicateOf.createdAt?.toDate().toLocaleString()}</span>
                      </div>
                      <h4 className="font-bold text-slate-800">{dup.duplicateOf.title}</h4>
                      <p className="text-sm text-slate-600 line-clamp-3">{dup.duplicateOf.content}</p>
                      {deletingKnowledgeId === dup.duplicateOf.id ? (
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={() => handleDeleteKnowledge(dup.duplicateOf.id)}
                            className="px-3 py-1 bg-red-600 text-white text-xs font-bold rounded-lg"
                          >
                            Confirm Delete
                          </button>
                          <button
                            onClick={() => setDeletingKnowledgeId(null)}
                            className="px-3 py-1 bg-slate-200 text-slate-600 text-xs font-bold rounded-lg"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setDeletingKnowledgeId(dup.duplicateOf.id)}
                          className="flex items-center gap-2 text-xs text-red-600 hover:text-red-700 font-medium"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete This Version
                        </button>
                      )}
                    </div>
                    <div className="space-y-2 border-t md:border-t-0 md:border-l border-slate-100 md:pl-6 pt-4 md:pt-0">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-bold text-amber-600 uppercase">Duplicate Item</span>
                        <span className="text-[10px] text-slate-400">{dup.item.createdAt?.toDate().toLocaleString()}</span>
                      </div>
                      <h4 className="font-bold text-slate-800">{dup.item.title}</h4>
                      <p className="text-sm text-slate-600 line-clamp-3">{dup.item.content}</p>
                      {deletingKnowledgeId === dup.item.id ? (
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={() => handleDeleteKnowledge(dup.item.id)}
                            className="px-3 py-1 bg-red-600 text-white text-xs font-bold rounded-lg"
                          >
                            Confirm Delete
                          </button>
                          <button
                            onClick={() => setDeletingKnowledgeId(null)}
                            className="px-3 py-1 bg-slate-200 text-slate-600 text-xs font-bold rounded-lg"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setDeletingKnowledgeId(dup.item.id)}
                          className="flex items-center gap-2 text-xs text-red-600 hover:text-red-700 font-medium"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete This Version
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {duplicates.length === 0 && (
                <div className="py-20 text-center text-slate-400 bg-white rounded-xl border border-dashed border-slate-200">
                  No duplicate knowledge items detected.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
