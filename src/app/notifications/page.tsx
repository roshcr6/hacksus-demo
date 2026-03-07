"use client";

import { useEffect, useState } from "react";
import { collection, query, where, orderBy, onSnapshot, doc, updateDoc, Timestamp } from "firebase/firestore";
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

interface Notification {
  notification_id: string;
  user_id: string;
  type: string;
  message: string;
  read: boolean;
  timestamp: string;
}

export default function NotificationsPage() {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, "notifications"),
      where("user_id", "==", user.uid),
      orderBy("timestamp", "desc")
    );
    const unsub = onSnapshot(q, (snap) => {
      setNotifications(snap.docs.map((d) => ({ notification_id: d.id, ...d.data() } as Notification)));
    });
    return () => unsub();
  }, [user]);

  const markAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, "notifications", id), { read: true });
    } catch (err) {
      console.error("Failed to mark notification as read:", err);
    }
  };

  const markAllAsRead = async () => {
    try {
      const unread = notifications.filter((n) => !n.read);
      await Promise.all(unread.map((n) => updateDoc(doc(db, "notifications", n.notification_id), { read: true })));
    } catch (err) {
      console.error("Failed to mark all as read:", err);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case "new_proposal": return "📋";
      case "message_received": return "💬";
      case "proposal_accepted": return "✅";
      case "proposal_rejected": return "❌";
      case "deadline_reminder": return "⏰";
      case "new_review": return "⭐";
      default: return "🔔";
    }
  };

  if (!user) return <div className="text-center py-20 text-slate-400">Please sign in to view notifications.</div>;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          {unreadCount > 0 && <p className="text-sm text-slate-400">{unreadCount} unread</p>}
        </div>
        {unreadCount > 0 && (
          <button onClick={markAllAsRead} className="text-sm text-blue-600 hover:text-blue-700 font-medium transition-colors duration-200">
            Mark all as read
          </button>
        )}
      </div>
      <div className="space-y-2">
        {notifications.map((n) => (
          <div
            key={n.notification_id}
            onClick={() => !n.read && markAsRead(n.notification_id)}
            className={`bg-white rounded-xl border px-5 py-4 flex items-start space-x-3 cursor-pointer transition-all duration-200 shadow-sm hover:shadow-md ${
              n.read ? "border-slate-200/60" : "border-blue-200 bg-blue-50/50"
            }`}
          >
            <span className="text-xl mt-0.5">{getIcon(n.type)}</span>
            <div className="flex-1">
              <p className={`text-sm ${n.read ? "text-slate-500" : "text-slate-900 font-medium"}`}>{n.message}</p>
              <p className="text-xs text-slate-400 mt-1">
                {toDate(n.timestamp) ? formatDistanceToNow(toDate(n.timestamp)!, { addSuffix: true }) : ""}
              </p>
            </div>
            {!n.read && <span className="w-2 h-2 bg-blue-600 rounded-full mt-2" />}
          </div>
        ))}
        {notifications.length === 0 && (
          <div className="text-center py-16 text-slate-400">No notifications yet.</div>
        )}
      </div>
    </div>
  );
}
