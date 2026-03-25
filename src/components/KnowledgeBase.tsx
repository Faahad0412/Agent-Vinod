import React, { useState, useEffect } from 'react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc, updateDoc, serverTimestamp, getDocs } from 'firebase/firestore';
import { KnowledgeItem } from '../types';
import { User } from 'firebase/auth';
import { Plus, Trash2, Edit2, Save, X, BookOpen, Search, Filter, MessageSquare, Sparkles, Loader2, History, Info } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { extractKnowledgeFromText } from '../services/gemini';

interface KnowledgeBaseProps {
  user: User;
  canAdd: boolean;
}

export const KnowledgeBase: React.FC<KnowledgeBaseProps> = ({ user, canAdd }) => {
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({ title: '', content: '', tags: '' });
  const [chatTranscript, setChatTranscript] = useState('');
  const [analysisResults, setAnalysisResults] = useState<{ title: string, content: string, isUpdate: boolean, existingId?: string }[]>([]);
  const [isLoadingAnalysis, setIsLoadingAnalysis] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!user) return;
    const q = query(collection(db, 'knowledge'), orderBy('createdAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const newItems = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as KnowledgeItem[];
      setItems(newItems);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'knowledge');
    });
    return () => unsubscribe();
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title || !formData.content) return;

    const data = {
      title: formData.title,
      content: formData.content,
      tags: formData.tags.split(',').map(tag => tag.trim()).filter(tag => tag),
      updatedAt: serverTimestamp(),
      source: 'manual' as const,
    };

    try {
      if (editingId) {
        await updateDoc(doc(db, 'knowledge', editingId), data);
        setEditingId(null);
      } else {
        await addDoc(collection(db, 'knowledge'), {
          ...data,
          authorUid: user.uid,
          createdAt: serverTimestamp(),
        });
        setIsAdding(false);
      }
      setFormData({ title: '', content: '', tags: '' });
    } catch (error) {
      console.error("KnowledgeBase Error:", error);
    }
  };

  const handleAnalyzeChat = async () => {
    if (!chatTranscript.trim()) return;
    setIsLoadingAnalysis(true);
    try {
      const results = await extractKnowledgeFromText(chatTranscript, items);
      setAnalysisResults(results);
    } catch (error) {
      console.error("Analysis Error:", error);
    } finally {
      setIsLoadingAnalysis(false);
    }
  };

  const handleSaveAnalysisResult = async (result: typeof analysisResults[0]) => {
    const data = {
      title: result.title,
      content: result.content,
      updatedAt: serverTimestamp(),
      source: 'chat_analysis' as const,
      sourceDetail: chatTranscript.substring(0, 500) + (chatTranscript.length > 500 ? '...' : ''),
    };

    try {
      if (result.isUpdate && result.existingId) {
        await updateDoc(doc(db, 'knowledge', result.existingId), data);
      } else {
        await addDoc(collection(db, 'knowledge'), {
          ...data,
          authorUid: user.uid,
          createdAt: serverTimestamp(),
        });
      }
      setAnalysisResults(prev => prev.filter(r => r !== result));
    } catch (error) {
      console.error("Save Analysis Error:", error);
    }
  };

  const handleEdit = (item: KnowledgeItem) => {
    setEditingId(item.id!);
    setFormData({
      title: item.title,
      content: item.content,
      tags: item.tags?.join(', ') || '',
    });
    setIsAdding(true);
    setIsAnalyzing(false);
  };

  const handleDelete = async (id: string) => {
    if (window.confirm("Are you sure you want to delete this knowledge item?")) {
      try {
        await deleteDoc(doc(db, 'knowledge', id));
      } catch (error) {
        console.error("Delete Error:", error);
      }
    }
  };

  const filteredItems = items.filter(item => 
    item.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.content.toLowerCase().includes(searchTerm.toLowerCase()) ||
    item.tags?.some(tag => tag.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  return (
    <div className="flex flex-col h-full bg-slate-50 overflow-hidden">
      <div className="p-6 border-b bg-white shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-100 rounded-lg text-blue-600">
            <BookOpen className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-800">Knowledge Base</h2>
            <p className="text-sm text-slate-500">Manage the data Agent Vinod uses to answer questions.</p>
          </div>
        </div>
        <div className="flex gap-2">
          {canAdd && (
            <>
              <button
                onClick={() => { setIsAnalyzing(!isAnalyzing); setIsAdding(false); setAnalysisResults([]); setChatTranscript(''); }}
                className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors shadow-md"
              >
                {isAnalyzing ? <X className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
                {isAnalyzing ? 'Cancel' : 'Analyze Chat'}
              </button>
              <button
                onClick={() => { setIsAdding(!isAdding); setIsAnalyzing(false); setEditingId(null); setFormData({ title: '', content: '', tags: '' }); }}
                className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-md"
              >
                {isAdding ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                {isAdding ? 'Cancel' : 'Add Knowledge'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
        <AnimatePresence>
          {isAdding && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="bg-white p-6 rounded-xl shadow-lg border border-blue-100"
            >
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Title / Question</label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-slate-900"
                      placeholder="e.g., What is our refund policy?"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Content / Answer</label>
                    <textarea
                      value={formData.content}
                      onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all min-h-[150px] text-slate-900"
                      placeholder="Provide the detailed information here..."
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Tags (comma separated)</label>
                    <input
                      type="text"
                      value={formData.tags}
                      onChange={(e) => setFormData({ ...formData, tags: e.target.value })}
                      className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all text-slate-900"
                      placeholder="e.g., policy, refund, customer-service"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => { setIsAdding(false); setEditingId(null); }}
                    className="px-4 py-2 text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-md"
                  >
                    <Save className="w-4 h-4" />
                    {editingId ? 'Update Knowledge' : 'Save Knowledge'}
                  </button>
                </div>
              </form>
            </motion.div>
          )}

          {isAnalyzing && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="bg-white p-6 rounded-xl shadow-lg border border-purple-100"
            >
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-purple-600 mb-2">
                  <Sparkles className="w-5 h-5" />
                  <h3 className="font-bold">Analyze Chat Transcript</h3>
                </div>
                <p className="text-sm text-slate-500">Paste a chat between a team member and a customer. Agent Vinod will extract new knowledge or update existing items.</p>
                <textarea
                  value={chatTranscript}
                  onChange={(e) => setChatTranscript(e.target.value)}
                  className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-purple-500 outline-none transition-all min-h-[200px] text-slate-900"
                  placeholder="Paste chat transcript here..."
                />
                <div className="flex justify-end gap-3">
                  <button
                    onClick={handleAnalyzeChat}
                    disabled={isLoadingAnalysis || !chatTranscript.trim()}
                    className="flex items-center gap-2 px-6 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors shadow-md disabled:opacity-50"
                  >
                    {isLoadingAnalysis ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    Analyze Chat
                  </button>
                </div>

                {analysisResults.length > 0 && (
                  <div className="mt-6 space-y-4">
                    <h4 className="font-bold text-slate-800 border-b pb-2">Extracted Knowledge</h4>
                    {analysisResults.map((result, idx) => (
                      <div key={idx} className="p-4 bg-slate-50 rounded-lg border border-slate-200 flex flex-col sm:flex-row justify-between gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <h5 className="font-bold text-slate-800">{result.title}</h5>
                            {result.isUpdate && (
                              <span className="px-2 py-0.5 bg-amber-100 text-amber-600 text-[10px] font-bold rounded-full">UPDATE</span>
                            )}
                          </div>
                          <p className="text-sm text-slate-600">{result.content}</p>
                        </div>
                        <button
                          onClick={() => handleSaveAnalysisResult(result)}
                          className="flex-shrink-0 self-start sm:self-center flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm"
                        >
                          <Save className="w-4 h-4" />
                          Save to KB
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white border rounded-xl shadow-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all"
            placeholder="Search knowledge base..."
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => (
            <motion.div
              layout
              key={item.id}
              className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200/60 hover:shadow-md hover:border-blue-200 transition-all group relative flex flex-col"
            >
              <div className="flex justify-between items-start mb-4">
                <div className="flex flex-col gap-1.5 pr-8">
                  <h3 className="font-bold text-slate-800 line-clamp-2 leading-tight">{item.title}</h3>
                  {item.source && (
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50 w-fit px-2 py-1 rounded-md">
                      {item.source === 'chat_analysis' && <MessageSquare className="w-3 h-3 text-purple-500" />}
                      {item.source === 'user_interaction' && <Sparkles className="w-3 h-3 text-amber-500" />}
                      {item.source === 'manual' && <Edit2 className="w-3 h-3 text-blue-500" />}
                      {item.source.replace('_', ' ')}
                    </div>
                  )}
                </div>
                <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity absolute top-4 right-4 bg-white/90 backdrop-blur-sm p-1 rounded-lg border border-slate-100 shadow-sm">
                  {canAdd && (
                    <button
                      onClick={() => handleEdit(item)}
                      className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                      title="Edit"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                  {(canAdd || item.authorUid === user.uid) && (
                    <button
                      onClick={() => handleDelete(item.id!)}
                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-sm text-slate-600 line-clamp-4 mb-4 whitespace-pre-wrap flex-1 leading-relaxed">{item.content}</p>
              
              {item.sourceDetail && (
                <div className="mb-4 p-3 bg-slate-50/80 rounded-xl border border-dashed border-slate-200 text-[11px] text-slate-500 italic line-clamp-2">
                  <Info className="w-3.5 h-3.5 inline mr-1.5 text-slate-400" />
                  Context: {item.sourceDetail}
                </div>
              )}

              <div className="flex flex-wrap gap-2 mt-auto pt-4 border-t border-slate-100">
                {item.tags?.map((tag, idx) => (
                  <span key={idx} className="px-2.5 py-1 bg-slate-100/80 text-slate-600 text-[10px] font-semibold uppercase tracking-wider rounded-md flex items-center gap-1 border border-slate-200/50">
                    <Filter className="w-3 h-3 text-slate-400" />
                    {tag}
                  </span>
                ))}
              </div>
            </motion.div>
          ))}
          {filteredItems.length === 0 && (
            <div className="col-span-full py-24 flex flex-col items-center justify-center text-center">
              <motion.div 
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="w-20 h-20 bg-slate-50 rounded-3xl flex items-center justify-center text-slate-300 mb-6 border border-slate-100 shadow-inner"
              >
                <Search className="w-10 h-10" />
              </motion.div>
              <h3 className="text-xl font-bold text-slate-700 mb-2">No knowledge found</h3>
              <p className="text-slate-500 max-w-sm">
                {searchTerm ? "We couldn't find anything matching your search." : "Your knowledge base is empty. Start adding information to train Agent Vinod."}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
