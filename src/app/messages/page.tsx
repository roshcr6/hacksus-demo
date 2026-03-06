"use client";

import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, or, getDocs } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import MessageBox from "@/components/MessageBox";

interface Conversation {
  userId: string;
  userName: string;
  lastMessage: string;
}

export default function MessagesPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedUser, setSelectedUser] = useState<{ id: string; name: string } | null>(null);
  const [newRecipient, setNewRecipient] = useState("");
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [showNewChat, setShowNewChat] = useState(false);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, "messages"),
      or(
        where("sender_id", "==", user.uid),
        where("receiver_id", "==", user.uid)
      )
    );
    const unsub = onSnapshot(q, async (snap) => {
      const msgs = snap.docs.map((d) => d.data());
      const userIds = new Set<string>();
      msgs.forEach((m) => {
        if (m.sender_id !== user.uid) userIds.add(m.sender_id);
        if (m.receiver_id !== user.uid) userIds.add(m.receiver_id);
      });

      const convos: Conversation[] = [];
      for (const uid of userIds) {
        const userMsgs = msgs
          .filter((m) => m.sender_id === uid || m.receiver_id === uid)
          .sort((a, b) => {
            const ta = a.timestamp?.toDate ? a.timestamp.toDate().getTime() : new Date(a.timestamp || 0).getTime();
            const tb = b.timestamp?.toDate ? b.timestamp.toDate().getTime() : new Date(b.timestamp || 0).getTime();
            return tb - ta;
          });
        const lastMsg = userMsgs[0];
        // Get user name from users collection
        const userSnap = await getDocs(query(collection(db, "users"), where("__name__", "==", uid)));
        const userName = userSnap.docs[0]?.data()?.company_name || "Unknown";
        convos.push({
          userId: uid,
          userName,
          lastMessage: lastMsg?.text || "",
        });
      }
      setConversations(convos);
    });
    return () => unsub();
  }, [user]);

  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      setAllUsers(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, []);

  if (!user) return <div className="text-center py-20 text-slate-400">Please sign in to view messages.</div>;

  const filteredUsers = allUsers.filter(
    (u) => u.id !== user.uid && u.company_name?.toLowerCase().includes(newRecipient.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-bold text-slate-900 mb-6">Messages</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Conversations List */}
        <div className="bg-white rounded-xl border border-slate-200/60 shadow-sm">
          <div className="p-4 border-b border-slate-200/60 flex justify-between items-center">
            <h2 className="font-semibold text-slate-900">Conversations</h2>
            <button
              onClick={() => setShowNewChat(!showNewChat)}
              className="text-blue-600 text-sm hover:text-blue-700 font-medium transition-colors duration-200"
            >
              + New
            </button>
          </div>
          {showNewChat && (
            <div className="p-3 border-b border-slate-200/60">
              <input
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="Search companies..."
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
              />
              {newRecipient && (
                <div className="mt-2 max-h-32 overflow-y-auto">
                  {filteredUsers.map((u) => (
                    <button
                      key={u.id}
                      onClick={() => {
                        setSelectedUser({ id: u.id, name: u.company_name });
                        setShowNewChat(false);
                        setNewRecipient("");
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 rounded-lg transition-colors duration-200"
                    >
                      {u.company_name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="divide-y divide-slate-100">
            {conversations.map((c) => (
              <button
                key={c.userId}
                onClick={() => setSelectedUser({ id: c.userId, name: c.userName })}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors duration-200 ${
                  selectedUser?.id === c.userId ? "bg-blue-50" : ""
                }`}
              >
                <p className="font-medium text-slate-900 text-sm">{c.userName}</p>
                <p className="text-xs text-slate-400 truncate">{c.lastMessage}</p>
              </button>
            ))}
            {conversations.length === 0 && !showNewChat && (
              <p className="px-4 py-6 text-sm text-slate-400 text-center">No conversations yet.</p>
            )}
          </div>
        </div>

        {/* Message Box */}
        <div className="md:col-span-2">
          {selectedUser ? (
            <MessageBox otherUserId={selectedUser.id} otherUserName={selectedUser.name} />
          ) : (
            <div className="bg-white rounded-xl border border-slate-200/60 flex items-center justify-center h-[500px] text-slate-400 shadow-sm">
              Select a conversation to start messaging
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
