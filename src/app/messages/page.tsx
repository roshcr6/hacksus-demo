"use client";

import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, or, doc, getDoc } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import MessageBox from "@/components/MessageBox";

interface Conversation {
  userId: string;
  userName: string;
  lastMessage: string;
}

export default function MessagesPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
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
        const userSnap = await getDoc(doc(db, "users", uid));
        const userName = userSnap.exists() ? (userSnap.data()?.company_name || "Unknown") : "Unknown";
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

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [user, loading, router]);

  if (!user) return <div className="min-h-[60vh] flex items-center justify-center"><div className="w-8 h-8 border-3 border-[var(--primary)] border-t-transparent rounded-full animate-spin" /></div>;

  const filteredUsers = allUsers.filter(
    (u) => u.id !== user.uid && u.company_name?.toLowerCase().includes(newRecipient.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-2xl font-semibold text-[var(--foreground)] mb-6">Messages</h1>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Conversations List */}
        <div className="card !p-0 overflow-hidden">
          <div className="p-4 border-b border-[var(--divider)] flex justify-between items-center">
            <h2 className="font-semibold text-[var(--foreground)]">Conversations</h2>
            <button
              onClick={() => setShowNewChat(!showNewChat)}
              className="text-[var(--primary)] text-sm hover:underline font-medium"
            >
              + New
            </button>
          </div>
          {showNewChat && (
            <div className="p-3 border-b border-[var(--divider)]">
              <input
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="Search companies..."
                className="input-field w-full"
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
                      className="w-full text-left px-3 py-2 text-sm hover:bg-[var(--surface)] rounded-lg transition-colors"
                    >
                      {u.company_name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          <div className="divide-y divide-[var(--divider)]">
            {conversations.map((c) => (
              <button
                key={c.userId}
                onClick={() => setSelectedUser({ id: c.userId, name: c.userName })}
                className={`w-full text-left px-4 py-3 hover:bg-[var(--surface)] transition-colors ${
                  selectedUser?.id === c.userId ? "bg-[var(--surface)]" : ""
                }`}
              >
                <p className="font-medium text-[var(--foreground)] text-sm">{c.userName}</p>
                <p className="text-xs text-[var(--muted)] truncate">{c.lastMessage}</p>
              </button>
            ))}
            {conversations.length === 0 && !showNewChat && (
              <p className="px-4 py-6 text-sm text-[var(--muted)] text-center">No conversations yet.</p>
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
