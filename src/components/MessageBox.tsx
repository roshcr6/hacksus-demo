"use client";

import { useEffect, useRef, useState } from "react";
import { collection, query, where, orderBy, onSnapshot, addDoc, or, Timestamp } from "firebase/firestore";
import { db } from "@/services/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { formatDistanceToNow } from "date-fns";

function toDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value?.toDate) return value.toDate();
  const d = new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

interface Message {
  message_id: string;
  sender_id: string;
  receiver_id: string;
  text: string;
  timestamp: string;
}

export default function MessageBox({ otherUserId, otherUserName }: { otherUserId: string; otherUserName: string }) {
  const { user } = useAuth();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, "messages"),
      or(
        where("sender_id", "==", user.uid),
        where("receiver_id", "==", user.uid)
      ),
      orderBy("timestamp", "asc")
    );
    const unsub = onSnapshot(q, (snap) => {
      const msgs = snap.docs
        .map((d) => ({ message_id: d.id, ...d.data() } as Message))
        .filter(
          (m) =>
            (m.sender_id === user.uid && m.receiver_id === otherUserId) ||
            (m.sender_id === otherUserId && m.receiver_id === user.uid)
        );
      setMessages(msgs);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    });
    return () => unsub();
  }, [user, otherUserId]);

  const sendMessage = async () => {
    if (!user || !text.trim()) return;
    try {
      await addDoc(collection(db, "messages"), {
        sender_id: user.uid,
        receiver_id: otherUserId,
        text: text.trim(),
        timestamp: Timestamp.now(),
      });
      setText("");
    } catch (err) {
      console.error("Failed to send message:", err);
    }
  };

  return (
    <div className="flex flex-col h-[500px] bg-white rounded-xl border border-slate-200/60 shadow-sm">
      <div className="px-5 py-3.5 border-b border-slate-200/60 font-semibold text-slate-900">
        {otherUserName}
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m) => (
          <div key={m.message_id} className={`flex ${m.sender_id === user?.uid ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-xs px-4 py-2.5 rounded-2xl text-sm ${
              m.sender_id === user?.uid ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-900"
            }`}>
              <p>{m.text}</p>
              <p className={`text-xs mt-1 ${m.sender_id === user?.uid ? "text-blue-200" : "text-slate-400"}`}>
                {toDate(m.timestamp) ? formatDistanceToNow(toDate(m.timestamp)!, { addSuffix: true }) : ""}
              </p>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      <div className="p-3 border-t border-slate-200/60 flex space-x-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          placeholder="Type a message..."
          className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 transition-all duration-200"
        />
        <button onClick={sendMessage} className="bg-blue-700 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-800 transition-all duration-200 hover:scale-[1.02] shadow-sm">
          Send
        </button>
      </div>
    </div>
  );
}
