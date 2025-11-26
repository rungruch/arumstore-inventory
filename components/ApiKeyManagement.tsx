"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/app/contexts/AuthContext';
import { createApiKey, getUserApiKeys, revokeApiKey, deleteApiKey, ApiKey } from '@/app/firebase/firestore';
import { Copy, Eye, EyeOff, Trash2, Key, Plus } from 'lucide-react';
import toast from 'react-hot-toast';

export default function ApiKeyManagement() {
  const { currentUser } = useAuth();
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNewKeyModal, setShowNewKeyModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [creatingKey, setCreatingKey] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [visibleKeys, setVisibleKeys] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (currentUser?.uid) {
      loadApiKeys();
    }
  }, [currentUser]);

  const loadApiKeys = async () => {
    if (!currentUser?.uid) return;
    
    setLoading(true);
    try {
      const keys = await getUserApiKeys(currentUser.uid);
      setApiKeys(keys);
    } catch (error) {
      console.error('Error loading API keys:', error);
      toast.error('ไม่สามารถโหลด API keys ได้');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateKey = async () => {
    if (!currentUser?.uid || !currentUser?.email) {
      toast.error('กรุณาเข้าสู่ระบบก่อน');
      return;
    }

    if (!newKeyName.trim()) {
      toast.error('กรุณาระบุชื่อสำหรับ API Key');
      return;
    }

    setCreatingKey(true);
    try {
      const newKey = await createApiKey(
        currentUser.uid,
        currentUser.email,
        newKeyName.trim()
      );
      
      setNewlyCreatedKey(newKey.key);
      setApiKeys([newKey, ...apiKeys]);
      setNewKeyName('');
      toast.success('สร้าง API Key สำเร็จ');
    } catch (error) {
      console.error('Error creating API key:', error);
      toast.error('ไม่สามารถสร้าง API Key ได้');
    } finally {
      setCreatingKey(false);
    }
  };

  const handleCopyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    toast.success('คัดลอก API Key แล้ว');
  };

  const handleRevokeKey = async (keyId: string, keyName: string) => {
    if (!confirm(`คุณต้องการปิดการใช้งาน API Key "${keyName}" หรือไม่?`)) {
      return;
    }

    try {
      await revokeApiKey(keyId);
      setApiKeys(apiKeys.map(k => 
        k.id === keyId ? { ...k, isActive: false } : k
      ));
      toast.success('ปิดการใช้งาน API Key แล้ว');
    } catch (error) {
      console.error('Error revoking API key:', error);
      toast.error('ไม่สามารถปิดการใช้งาน API Key ได้');
    }
  };

  const handleDeleteKey = async (keyId: string, keyName: string) => {
    if (!confirm(`คุณต้องการลบ API Key "${keyName}" ถาวรหรือไม่?`)) {
      return;
    }

    try {
      await deleteApiKey(keyId);
      setApiKeys(apiKeys.filter(k => k.id !== keyId));
      toast.success('ลบ API Key แล้ว');
    } catch (error) {
      console.error('Error deleting API key:', error);
      toast.error('ไม่สามารถลบ API Key ได้');
    }
  };

  const toggleKeyVisibility = (keyId: string) => {
    const newVisible = new Set(visibleKeys);
    if (newVisible.has(keyId)) {
      newVisible.delete(keyId);
    } else {
      newVisible.add(keyId);
    }
    setVisibleKeys(newVisible);
  };

  const maskKey = (key: string) => {
    return key.substring(0, 10) + '•••••••••••••••••••••' + key.substring(key.length - 4);
  };

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '-';
    const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    return date.toLocaleDateString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Key size={24} />
            API Keys
          </h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
            จัดการ API keys สำหรับการเข้าถึง API endpoints
          </p>
        </div>
        <button
          onClick={() => setShowNewKeyModal(true)}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg flex items-center gap-2 transition-colors"
        >
          <Plus size={18} />
          สร้าง API Key ใหม่
        </button>
      </div>

      {loading ? (
        <div className="text-center py-8">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-gray-900 dark:border-gray-100"></div>
        </div>
      ) : apiKeys.length === 0 ? (
        <div className="text-center py-12 bg-gray-50 dark:bg-gray-800 rounded-lg">
          <Key size={48} className="mx-auto text-gray-400 mb-4" />
          <p className="text-gray-600 dark:text-gray-400">ยังไม่มี API Keys</p>
          <p className="text-sm text-gray-500 dark:text-gray-500 mt-2">
            สร้าง API Key เพื่อเริ่มใช้งาน API endpoints
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {apiKeys.map((apiKey) => (
            <div
              key={apiKey.id}
              className={`p-4 rounded-lg border ${
                apiKey.isActive
                  ? 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700'
                  : 'bg-gray-100 dark:bg-gray-900 border-gray-300 dark:border-gray-600 opacity-60'
              }`}
            >
              <div className="flex justify-between items-start mb-3">
                <div>
                  <h3 className="font-semibold text-lg">{apiKey.name}</h3>
                  <div className="flex items-center gap-4 mt-1 text-sm text-gray-600 dark:text-gray-400">
                    <span>สร้างเมื่อ: {formatDate(apiKey.createdAt)}</span>
                    {apiKey.lastUsedAt && (
                      <span>ใช้งานล่าสุด: {formatDate(apiKey.lastUsedAt)}</span>
                    )}
                  </div>
                </div>
                <div className="flex gap-2">
                  {apiKey.isActive ? (
                    <button
                      onClick={() => handleRevokeKey(apiKey.id, apiKey.name)}
                      className="px-3 py-1 text-sm bg-yellow-500 hover:bg-yellow-600 text-white rounded transition-colors"
                    >
                      ปิดการใช้งาน
                    </button>
                  ) : (
                    <span className="px-3 py-1 text-sm bg-gray-400 text-white rounded">
                      ปิดการใช้งานแล้ว
                    </span>
                  )}
                  <button
                    onClick={() => handleDeleteKey(apiKey.id, apiKey.name)}
                    className="p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded transition-colors"
                    title="ลบ API Key"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>

              <div className="flex gap-2 items-center bg-gray-50 dark:bg-gray-900 p-3 rounded font-mono text-sm">
                <code className="flex-1">
                  {visibleKeys.has(apiKey.id) ? apiKey.key : maskKey(apiKey.key)}
                </code>
                <button
                  onClick={() => toggleKeyVisibility(apiKey.id)}
                  className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
                  title={visibleKeys.has(apiKey.id) ? 'ซ่อน' : 'แสดง'}
                >
                  {visibleKeys.has(apiKey.id) ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
                <button
                  onClick={() => handleCopyKey(apiKey.key)}
                  className="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded transition-colors"
                  title="คัดลอก"
                >
                  <Copy size={18} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create New Key Modal */}
      {showNewKeyModal && (
        <div style={{backgroundColor: 'rgba(0, 0, 0, 0.5)'}} className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-lg font-bold mb-4">สร้าง API Key ใหม่</h3>
            
            {newlyCreatedKey ? (
              <div className="space-y-4">
                <div className="bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg p-4">
                  <p className="text-sm text-yellow-800 dark:text-yellow-200 mb-2">
                    ⚠️ <strong>สำคัญ!</strong> คัดลอก API Key นี้ทันที คุณจะไม่สามารถเห็นมันอีกครั้งในรูปแบบเต็ม
                  </p>
                </div>
                
                <div>
                  <label className="block text-sm font-medium mb-2">API Key ของคุณ:</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newlyCreatedKey}
                      readOnly
                      className="flex-1 p-3 border rounded font-mono text-sm bg-gray-50 dark:bg-gray-900"
                    />
                    <button
                      onClick={() => handleCopyKey(newlyCreatedKey)}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded flex items-center gap-2 transition-colors"
                    >
                      <Copy size={18} />
                      คัดลอก
                    </button>
                  </div>
                </div>

                <button
                  onClick={() => {
                    setShowNewKeyModal(false);
                    setNewlyCreatedKey(null);
                  }}
                  className="w-full px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white rounded transition-colors"
                >
                  ปิด
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2">ชื่อ API Key:</label>
                  <input
                    type="text"
                    value={newKeyName}
                    onChange={(e) => setNewKeyName(e.target.value)}
                    placeholder="เช่น Test API, Web API"
                    className="w-full p-3 border rounded dark:bg-gray-700 dark:border-gray-600"
                    autoFocus
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    ตั้งชื่อให้สอดคล้องกับวัตถุประสงค์
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={handleCreateKey}
                    disabled={creatingKey || !newKeyName.trim()}
                    className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white rounded transition-colors"
                  >
                    {creatingKey ? 'กำลังสร้าง...' : 'สร้าง API Key'}
                  </button>
                  <button
                    onClick={() => {
                      setShowNewKeyModal(false);
                      setNewKeyName('');
                    }}
                    className="px-4 py-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 rounded transition-colors"
                  >
                    ยกเลิก
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
