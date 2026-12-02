import { useEffect, useState } from "react";
import { arrayUnion, collection, doc, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { Link } from "react-router-dom";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";

export default function TopBar({ title = "خدمة الرياضة بمصر" }) {
  const { user, profile, isAnyAdmin, isSuperAdmin, adminTeamIds, signOut } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [openNotifs, setOpenNotifs] = useState(false);

  useEffect(() => {
    if (!user || !profile) return;
    const q = query(collection(db, "notifications"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => {
      const myTeams = new Set([
        ...(profile.teamId ? [profile.teamId] : []),
        ...(adminTeamIds || []),
      ]);
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((n) => {
          // إشعار عام لكل الفرق
          if (!n.targetTeamId || n.targetTeamId === "all") return true;
          // السوبر أدمن يرى كل الإشعارات أو حسب التصفية
          if (isSuperAdmin) return true;
          // إشعار خاص بفريق محدد -> يسمع عند أعضاء وقادة هذا الفريق فقط
          return myTeams.has(n.targetTeamId);
        })
        .slice(0, 30);
      setNotifications(list);
    });
  }, [user, profile?.teamId, isSuperAdmin, adminTeamIds?.join(",")]);

  const unreadCount = notifications.filter((n) => !(n.readBy || []).includes(user?.uid)).length;

  const markAllRead = async () => {
    if (!user) return;
    const unread = notifications.filter((n) => !(n.readBy || []).includes(user.uid));
    await Promise.all(
      unread.map((n) =>
        updateDoc(doc(db, "notifications", n.id), {
          readBy: arrayUnion(user.uid),
        }).catch(() => {})
      )
    );
  };

  const toggleBell = () => {
    const next = !openNotifs;
    setOpenNotifs(next);
    if (next && unreadCount > 0) {
      markAllRead();
    }
  };

  return (
    <div className="bg-teal-950 text-sand-50 sticky top-0 z-40 shadow-md">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 min-w-0">
          <img src="/logo.png" className="w-10 h-10 object-contain shrink-0" alt="شعار خدمة الرياضة بمصر" />
          <div className="truncate">
            <p className="font-display font-bold text-sm leading-tight truncate">{title}</p>
            <p className="font-body text-[11px] text-teal-100/70 truncate">
              {profile?.teamName ? `فريق ${profile.teamName}` : user?.email}
            </p>
          </div>
        </Link>

        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          <Link to="/about" className="text-xs font-body text-teal-100/80 hover:text-white hidden sm:inline">من نحن</Link>
          <Link to="/regulations" className="text-xs font-body text-teal-100/80 hover:text-white">اللائحة</Link>

          {/* جرس الإشعارات الذكي */}
          <div className="relative">
            <button
              onClick={toggleBell}
              aria-label="الإشعارات"
              className="relative p-2 rounded-lg bg-white/10 hover:bg-white/15 transition text-sand-50"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-gold-500 text-teal-950 font-display font-extrabold text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                  {unreadCount > 9 ? "+9" : unreadCount}
                </span>
              )}
            </button>

            {openNotifs && (
              <div className="fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-11 sm:w-96 bg-white text-ink rounded-xl2 shadow-2xl border border-teal-900/10 z-50 overflow-hidden">
                <div className="bg-teal-900 text-sand-50 px-4 py-3 flex items-center justify-between">
                  <span className="font-display font-bold text-sm">الإشعارات والتنبيهات</span>
                  <button onClick={() => setOpenNotifs(false)} className="text-xs text-teal-100/80 hover:text-white">إغلاق ✕</button>
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-ink/5">
                  {notifications.map((n) => (
                    <div key={n.id} className="p-3.5 hover:bg-sand-50 transition">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className={`text-[10px] font-body font-bold px-2 py-0.5 rounded-full ${
                          n.targetTeamId === "all"
                            ? "bg-teal-900/10 text-teal-900"
                            : "bg-gold-500/20 text-teal-950"
                        }`}>
                          {n.targetTeamId === "all" ? "📢 عام لكل الفرق" : `⚽ فريق ${n.targetTeamName || profile?.teamName}`}
                        </span>
                        <span className="text-[10px] font-body text-ink/40">
                          {n.createdAt?.toDate?.().toLocaleDateString("ar-EG")}
                        </span>
                      </div>
                      <p className="font-display font-bold text-xs text-teal-950">{n.title}</p>
                      <p className="font-body text-xs text-ink/75 mt-0.5 leading-5">{n.body}</p>
                    </div>
                  ))}
                  {notifications.length === 0 && (
                    <p className="p-6 text-center text-xs font-body text-ink/40">لا توجد إشعارات جديدة حالياً</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {isAnyAdmin && (
            <Link to="/admin" className="text-xs font-body bg-gold-500 text-teal-950 font-bold px-3 py-1.5 rounded-lg shadow-sm">
              لوحة القائد
            </Link>
          )}

          {profile?.photoURL && (
            <img src={profile.photoURL} alt={profile.name} className="w-8 h-8 rounded-full object-cover border border-gold-400 hidden sm:block" />
          )}

          <button onClick={signOut} className="text-xs font-body text-teal-100/70 hover:text-sand-50">خروج</button>
        </div>
      </div>
    </div>
  );
}
