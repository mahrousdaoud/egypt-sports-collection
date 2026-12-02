import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, doc, onSnapshot, query, where, orderBy, setDoc, updateDoc, Timestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import TopBar from "../components/TopBar";
import { sendAppNotification } from "../lib/notifications";
import { uploadProfileAvatar } from "../lib/imageUtils";

function monthsBetween(startDate, endDate) {
  if (!startDate) return 0;
  const s = startDate.toDate ? startDate.toDate() : new Date(startDate);
  return Math.max((endDate.getFullYear() - s.getFullYear()) * 12 + endDate.getMonth() - s.getMonth(), 0);
}

export default function StudentDashboard() {
  const { user, profile, teams, isTeamAdmin, isSuperAdmin } = useAuth();
  const [meetings, setMeetings] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [availability, setAvailability] = useState({});
  const [posts, setPosts] = useState([]);
  const [postText, setPostText] = useState("");
  const [postImage, setPostImage] = useState(null);
  const [postScope, setPostScope] = useState("team"); // "team" = فريقي فقط | "all" = كل الفرق
  const [posting, setPosting] = useState(false);
  const [excuseOpen, setExcuseOpen] = useState(null);
  const [excuseReason, setExcuseReason] = useState("");
  const [excuses, setExcuses] = useState([]);
  const [showIdCard, setShowIdCard] = useState(false);
  const [updatingAvatar, setUpdatingAvatar] = useState(false);

  useEffect(() => {
    if (!profile?.teamId) return;
    const q = query(collection(db, "meetings"), where("date", ">=", new Date()), orderBy("date", "asc"));
    return onSnapshot(q, (snap) => setMeetings(snap.docs.map(d => ({id:d.id,...d.data()}))
      .filter(m => !m.teamId || m.teamId === profile.teamId)));
  }, [profile?.teamId]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db,"attendanceRecords"), where("studentId","==",user.uid)),
      snap => setAttendance(snap.docs.map(d=>d.data())));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db,"availability"), where("studentId","==",user.uid)),
      snap => { const map={}; snap.docs.forEach(d=>map[d.data().eventId]=d.data().available); setAvailability(map); });
  }, [user]);

  useEffect(() => {
    if (!user || !profile) return;
    return onSnapshot(query(collection(db,"teamPosts")),
      snap => {
        const list = snap.docs
          .map(d => ({ id: d.id, ...d.data() }))
          .filter(p => !p.scope || p.scope === "all" || p.teamId === profile.teamId || isSuperAdmin)
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setPosts(list);
      });
  }, [user, profile?.teamId, isSuperAdmin]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(query(collection(db,"excuses"), where("studentId","==",user.uid)),
      snap => setExcuses(snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0))));
  }, [user]);

  const handleAvatarUpdate = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUpdatingAvatar(true);
    try {
      const url = await uploadProfileAvatar(file, user.uid);
      await updateDoc(doc(db, "students", user.uid), { photoURL: url });
    } catch (err) {
      alert("تعذر تحديث الصورة: " + err.message);
    } finally {
      setUpdatingAvatar(false);
    }
  };

  const toggleAvailability = async (meetingId) => {
    const current = !!availability[meetingId];
    try {
      await setDoc(doc(db,"availability",`${meetingId}_${user.uid}`), {
        eventId: meetingId, studentId: user.uid, teamId: profile.teamId, schoolId: profile.schoolId || null, available: !current, updatedAt: Timestamp.now()
      });
    } catch (err) {
      alert("حصل خطأ ومقدرناش نأكد حضورك، جرب تاني: " + err.message);
    }
  };

  const publishPost = async (e) => {
    e.preventDefault();
    if (!postText.trim() && !postImage) return;
    setPosting(true);
    try {
      let imageUrl = "";
      if (postImage) {
        const safe = postImage.name.replace(/[^a-zA-Z0-9._-]/g,"_");
        const storageRef = ref(storage, `teamPosts/${postScope === "all" ? "all" : profile.teamId}/${user.uid}/${Date.now()}_${safe}`);
        await uploadBytes(storageRef, postImage);
        imageUrl = await getDownloadURL(storageRef);
      }

      const isGlobal = postScope === "all";
      await addDoc(collection(db,"teamPosts"), {
        teamId: profile.teamId || null,
        schoolId: profile.schoolId || null,
        teamName: profile.teamName || "",
        scope: isGlobal ? "all" : "team",
        authorId: user.uid,
        authorName: profile.name,
        authorPhoto: profile.photoURL || "",
        text: postText.trim(),
        imageUrl,
        createdAt: Timestamp.now()
      });

      // إشعار ذكي: لو المنشور خاص بالفريق يسمّع عند الفريق بس، ولو عام يسمّع عند الكل
      await sendAppNotification({
        title: isGlobal
          ? `منشور عام من ${profile.name} (${profile.teamName})`
          : `منشور جديد في فريق ${profile.teamName}`,
        body: postText.trim() ? postText.trim().slice(0, 110) : "قام بمشاركة صورة جديدة في المجموعة",
        targetTeamId: isGlobal ? "all" : profile.teamId,
        targetTeamName: isGlobal ? "كل الفرق" : profile.teamName,
        type: "post",
        createdBy: profile.name,
      });

      setPostText(""); setPostImage(null);
      const fileInput = document.getElementById("post-image-input");
      if (fileInput) fileInput.value = "";
    } catch (err) {
      alert("حصل خطأ ومقدرناش ننشر، جرب تاني: " + err.message);
    } finally { setPosting(false); }
  };

  const sendExcuse = async () => {
    if (!excuseOpen || !excuseReason.trim()) return;
    try {
      await addDoc(collection(db,"excuses"), {
        meetingId: excuseOpen.id, meetingTitle: excuseOpen.title, meetingDate: excuseOpen.date,
        teamId: profile.teamId, schoolId: profile.schoolId || null, studentId: user.uid, studentName: profile.name,
        reason: excuseReason.trim(), status: "new", createdAt: Timestamp.now()
      });
      await sendAppNotification({
        title: `اعتذار جديد من ${profile.name}`,
        body: `اعتذار عن: ${excuseOpen.title} — السبب: ${excuseReason.trim()}`,
        targetTeamId: profile.teamId,
        targetTeamName: profile.teamName,
        type: "excuse",
        createdBy: profile.name,
      });
      setExcuseOpen(null); setExcuseReason("");
    } catch (err) {
      alert("حصل خطأ ومقدرناش نبعت الاعتذار، جرب تاني: " + err.message);
    }
  };

  const presentCount = attendance.filter(a=>a.present).length;
  const absentCount = attendance.filter(a=>a.present === false).length;
  const monthsSinceJoin = useMemo(()=>monthsBetween(profile?.createdAt,new Date()) || 1,[profile]);
  const paidCount = profile?.paidMonths?.length || 0;
  const remainingMonths = Math.max(monthsSinceJoin-paidCount,0);
  const teamData = teams.find(t=>t.id===profile?.teamId);
  const teamCash = teamData?.cashNumber || (profile?.teamName==="ديرمواس" ? "01282802083" : "");
  const engagementScore = presentCount * 10 + paidCount * 5 + 10;

  const meetingList = meetings.filter(m => m.type !== "event");
  const eventList = meetings.filter(m => m.type === "event");

  return (
    <div className="min-h-screen bg-sand-50 pb-10">
      <TopBar />
      <div className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        {/* بطاقة البروفايل والعضوية */}
        <div className="bg-teal-900 text-sand-50 rounded-xl2 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
          <div className="flex items-center gap-4">
            <label className="relative cursor-pointer group shrink-0" title="اضغط لتغيير صورتك الشخصية">
              {profile?.photoURL ? (
                <img src={profile.photoURL} className="w-16 h-16 rounded-full object-cover border-2 border-gold-500 shadow" alt={profile?.name} />
              ) : (
                <div className="w-16 h-16 rounded-full bg-teal-800 border-2 border-gold-500 flex items-center justify-center font-display font-bold text-lg">
                  {profile?.name?.[0] || "؟"}
                </div>
              )}
              <span className="absolute -bottom-1 -left-1 bg-gold-500 text-teal-950 text-[10px] font-bold px-1.5 py-0.5 rounded-full shadow">
                {updatingAvatar ? "..." : "📷"}
              </span>
              <input type="file" accept="image/*" onChange={handleAvatarUpdate} className="hidden" />
            </label>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-display font-bold text-lg">{profile?.name}</p>
                {(isTeamAdmin || profile?.accountRole === "leader") && (
                  <span className="text-[11px] font-body font-bold px-2.5 py-0.5 rounded-full bg-gold-500 text-teal-950">
                    ⭐ قائد فريق
                  </span>
                )}
              </div>
              <p className="font-body text-teal-100/80 text-sm">فريق {profile?.teamName} · منطقة {profile?.region} · {profile?.age} سنة</p>
              <div className="flex flex-wrap gap-2 mt-1.5">
                <span className="text-xs font-body px-2 py-0.5 rounded-full bg-gold-500/20 text-gold-400">
                  {profile?.memberType==="new"?"مدرسة جديدة":"مدرسة قديمة"}
                </span>
                <span className="text-xs font-body px-2 py-0.5 rounded-full bg-white/10 text-sand-50">
                  🏆 {engagementScore} نقطة التزام
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setShowIdCard(true)}
            className="bg-white/10 hover:bg-white/20 text-sand-50 border border-gold-400/40 px-4 py-2.5 rounded-xl font-body text-xs font-bold self-start sm:self-center whitespace-nowrap"
          >
            🪪 بطاقة العضوية الرقمية
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <StatCard label="الحضور" value={presentCount} tone="good" />
          <StatCard label="الغياب" value={absentCount} tone="bad" />
          <StatCard label="فريقي" value={profile?.teamName || "—"} tone="neutral" />
          <StatCard label="نقاط الخدمة" value={engagementScore} tone="neutral" />
        </div>

        <section className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-5">
          <h2 className="font-display font-bold text-teal-950 mb-3">التعهد</h2>
          <div className="flex justify-between text-sm font-body mb-2"><span className="text-ink/60">شهور تم دفعها</span><span className="font-bold text-good">{paidCount}</span></div>
          <div className="flex justify-between text-sm font-body"><span className="text-ink/60">باقي عليك</span><span className="font-bold text-bad">{remainingMonths} شهر</span></div>
          {teamCash && <p className="mt-4 text-sm font-body bg-gold-500/10 rounded-xl p-3">كاش فريق {profile?.teamName}: <b dir="ltr">{teamCash}</b><br/><span className="text-ink/60">للدفع أو التواصل مع قائد الفريق.</span></p>}
          <div className="w-full bg-sand-100 rounded-full h-2 mt-4 overflow-hidden"><div className="bg-gold-500 h-2 rounded-full" style={{width:`${Math.min(100,(paidCount/monthsSinceJoin)*100)}%`}}/></div>
        </section>

        <section className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-5">
          <h2 className="font-display font-bold text-teal-950 mb-4">اللقاءات</h2>
          <MeetingList items={meetingList} availability={availability} onAvailability={toggleAvailability} onExcuse={setExcuseOpen} />
        </section>

        <section className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-5">
          <h2 className="font-display font-bold text-teal-950 mb-4">الأحداث</h2>
          <MeetingList items={eventList} availability={availability} onAvailability={toggleAvailability} onExcuse={setExcuseOpen} event />
        </section>

        {/* مجموعة المنشورات والتأملات بإشعارات موجهة */}
        <section className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-display font-bold text-teal-950">مجموعة خدمة الرياضة بمصر</h2>
              <p className="text-xs font-body text-ink/50">اكتب تأمل أو شارك صورة وحدد هل هي لفريقك فقط أم لكل فرق الخدمة.</p>
            </div>
          </div>
          <form onSubmit={publishPost} className="space-y-3 mb-5">
            <textarea value={postText} onChange={e=>setPostText(e.target.value)} rows={3} placeholder="اكتب تأمل، إعلان، أو كلمة تشجيع..." className="field-input resize-none"/>
            <div className="flex flex-wrap gap-2 items-center justify-between">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPostScope("team")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                    postScope === "team" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 text-ink border-ink/10"
                  }`}
                >
                  ⚽ لفريق {profile?.teamName} فقط
                </button>
                <button
                  type="button"
                  onClick={() => setPostScope("all")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-body font-bold border ${
                    postScope === "all" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 text-ink border-ink/10"
                  }`}
                >
                  📢 عام لكل الفرق
                </button>
              </div>
              <span className="text-[11px] font-body text-ink/50">
                {postScope === "team" ? "سيصل إشعار لأعضاء فريقك فقط" : "سيصل إشعار لجميع فرق الخدمة"}
              </span>
            </div>
            <div className="flex gap-2 items-center">
              <input id="post-image-input" type="file" accept="image/*" onChange={e=>setPostImage(e.target.files?.[0]||null)} className="text-xs font-body flex-1"/>
              <button disabled={posting} className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl font-body font-semibold disabled:opacity-50">{posting?"جاري النشر...":"نشر"}</button>
            </div>
          </form>
          <div className="space-y-4">
            {posts.map(p=><article key={p.id} className="border-t border-ink/5 pt-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {p.authorPhoto && <img src={p.authorPhoto} alt="" className="w-8 h-8 rounded-full object-cover border border-gold-500" />}
                  <div>
                    <p className="font-body font-bold text-teal-900 text-sm">{p.authorName}</p>
                    <p className="text-[10px] font-body text-ink/45">فريق {p.teamName || "الخدمة"}</p>
                  </div>
                </div>
                <span className={`text-[10px] font-body px-2 py-0.5 rounded-full ${
                  p.scope === "team" ? "bg-gold-500/15 text-teal-950 font-semibold" : "bg-teal-900/10 text-teal-900"
                }`}>
                  {p.scope === "team" ? `خاص بفريق ${p.teamName}` : "عام لكل الفرق"}
                </span>
              </div>
              {p.text && <p className="font-body text-ink/80 whitespace-pre-wrap mt-2 leading-7">{p.text}</p>}
              {p.imageUrl && <img src={p.imageUrl} alt="" className="mt-3 max-h-72 w-full object-contain rounded-xl bg-sand-50"/>}
              <p className="text-[11px] text-ink/40 font-body mt-2">{p.createdAt?.toDate?.().toLocaleString("ar-EG")}</p>
            </article>)}
            {!posts.length && <p className="text-sm font-body text-ink/40">لسه مفيش منشورات في مجموعة الخدمة.</p>}
          </div>
        </section>

        <section className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-5">
          <h2 className="font-display font-bold text-teal-950 mb-2">اعتذاراتي</h2>
          <p className="text-xs font-body text-ink/50 mb-4">الاعتذار خاص بك وبقادة فريقك فقط.</p>
          <div className="space-y-2">{excuses.map(x=><div key={x.id} className="bg-sand-50 rounded-xl p-3 text-sm font-body"><b>{x.meetingTitle}</b> — {x.reason}<span className="block text-xs text-ink/40 mt-1">{x.status==="new"?"في انتظار رد القائد":x.status==="accepted"?"✓ القائد قبل اعتذارك":"القائد رفض الاعتذار، كلم قائد فريقك"}</span></div>)}</div>
        </section>
      </div>

      {/* نافذة الاعتذار */}
      {excuseOpen && <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={()=>setExcuseOpen(null)}>
        <div className="bg-white rounded-xl2 p-6 max-w-md w-full" onClick={e=>e.stopPropagation()}>
          <h3 className="font-display font-bold text-teal-950">إرسال اعتذار خاص للقائد</h3>
          <p className="font-body text-sm text-ink/50 mt-1">{excuseOpen.title}</p>
          <textarea value={excuseReason} onChange={e=>setExcuseReason(e.target.value)} rows={4} className="field-input mt-4" placeholder="اكتب سبب الاعتذار..."/>
          <div className="flex gap-2 mt-4"><button onClick={sendExcuse} className="flex-1 bg-teal-900 text-sand-50 py-2.5 rounded-xl font-body font-semibold">إرسال</button><button onClick={()=>setExcuseOpen(null)} className="px-4 border rounded-xl font-body">إلغاء</button></div>
        </div>
      </div>}

      {/* نافذة بطاقة العضوية الرقمية */}
      {showIdCard && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setShowIdCard(false)}>
          <div className="bg-gradient-to-br from-teal-950 via-teal-900 to-teal-800 text-sand-50 rounded-2xl max-w-sm w-full p-6 shadow-2xl border-2 border-gold-500 relative overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/15 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <img src="/logo.png" alt="Logo" className="w-10 h-10 object-contain" />
                <div>
                  <p className="font-display font-extrabold text-sm text-gold-400">خدمة الرياضة بمصر</p>
                  <p className="font-body text-[10px] text-teal-100/70">بطاقة عضوية رسمية</p>
                </div>
              </div>
              <span className="text-xs font-body bg-gold-500 text-teal-950 font-bold px-2.5 py-0.5 rounded-full">
                {(isTeamAdmin || profile?.accountRole === "leader") ? "قائد فريق" : "عضو"}
              </span>
            </div>

            <div className="flex flex-col items-center text-center my-4">
              {profile?.photoURL ? (
                <img src={profile.photoURL} alt={profile.name} className="w-24 h-24 rounded-full object-cover border-4 border-gold-500 shadow-lg mb-3" />
              ) : (
                <div className="w-24 h-24 rounded-full bg-white/10 border-4 border-gold-500 flex items-center justify-center text-3xl font-bold mb-3">
                  {profile?.name?.[0]}
                </div>
              )}
              <h3 className="font-display font-extrabold text-xl">{profile?.name}</h3>
              <p className="font-body text-gold-400 font-bold text-sm mt-0.5">فريق {profile?.teamName}</p>
              <p className="font-body text-xs text-teal-100/75 mt-1">{profile?.region} · {profile?.age} سنة</p>
            </div>

            <div className="bg-white/10 rounded-xl p-3 text-xs font-body space-y-1.5 mb-4">
              <div className="flex justify-between"><span className="text-teal-100/70">رقم العضوية:</span><span className="font-mono font-bold" dir="ltr">#{user?.uid?.slice(0, 8).toUpperCase()}</span></div>
              <div className="flex justify-between"><span className="text-teal-100/70">المدرسة:</span><span>{profile?.memberType === "new" ? "مدرسة جديدة" : "مدرسة قديمة"}</span></div>
              <div className="flex justify-between"><span className="text-teal-100/70">نقاط الالتزام:</span><span className="text-gold-400 font-bold">{engagementScore} نقطة</span></div>
            </div>

            <button onClick={() => setShowIdCard(false)} className="w-full bg-gold-500 text-teal-950 font-body font-bold py-2.5 rounded-xl">
              إغلاق البطاقة
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MeetingList({items,availability,onAvailability,onExcuse,event=false}) {
  if (!items.length) return <p className="text-sm font-body text-ink/40">مفيش {event?"أحداث":"لقاءات"} مجدولة دلوقتي</p>;
  return <ul className="space-y-3">{items.map(m=>{
    const available=!!availability[m.id];
    return <li key={m.id} className="border-b border-ink/5 pb-3 last:border-0">
      <div className="flex justify-between gap-3"><div><p className="font-body font-semibold">{m.title}</p><p className="text-xs text-ink/50 font-body">📍 {m.location||"المكان غير محدد"}</p>{m.notes&&<p className="text-xs text-ink/50 font-body">{m.notes}</p>}{m.attachmentURL&&<a href={m.attachmentURL} target="_blank" rel="noreferrer" className="text-xs text-teal-800 font-body underline block mt-1">📎 {m.attachmentName||"الملف المرفق"}</a>}</div><span className="text-sm text-teal-800 font-body whitespace-nowrap">{m.date?.toDate?.().toLocaleString("ar-EG")}</span></div>
      <div className="grid grid-cols-2 gap-2 mt-2">
        <button onClick={()=>onAvailability(m.id)} className={`py-2 rounded-lg text-sm font-body font-semibold ${available?"bg-good/10 text-good border border-good":"bg-sand-50 text-ink/60 border border-ink/10"}`}>{available?"✓ فوت — متاح":"فوت — أكّد حضورك المتوقع"}</button>
        <button onClick={()=>onExcuse(m)} className="py-2 rounded-lg text-sm font-body font-semibold border border-bad/20 text-bad bg-bad/5">أعتذر</button>
      </div>
    </li>;
  })}</ul>;
}
function StatCard({label,value,tone="neutral"}) {
  const color=tone==="good"?"text-good":tone==="bad"?"text-bad":"text-teal-900";
  return <div className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-4 text-center"><p className={`font-display font-extrabold text-2xl ${color}`}>{value}</p><p className="font-body text-ink/60 text-sm mt-1">{label}</p></div>;
}
