import { useEffect, useState } from "react";
import { collection, addDoc, deleteDoc, doc, onSnapshot, orderBy, query, Timestamp } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { sendAppNotification } from "../../lib/notifications";

export default function AdminMeetings({ type = "meeting" }) {
  const { profile, isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const [items, setItems] = useState([]);
  const [teams, setTeams] = useState([]);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [scope, setScope] = useState("team"); // "team" = فريقي فقط | "all" = كل فرق الخدمة
  const [teamId, setTeamId] = useState("");
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => onSnapshot(query(collection(db, "meetings"), orderBy("date", "desc")),
    (s) => setItems(s.docs.map((d) => ({ id: d.id, ...d.data() })))), []);
  useEffect(() => onSnapshot(query(collection(db, "teams"), orderBy("name", "asc")),
    (s) => setTeams(s.docs.map((d) => ({ id: d.id, ...d.data() })))), []);

  const visible = items.filter((m) =>
    m.type === (type === "event" ? "event" : "meeting") &&
    (isSuperAdmin || !m.teamId || adminTeamIds.includes(m.teamId) || adminSchoolIds.includes(m.schoolId))
  );

  const myLeaderTeams = teams.filter((t) => adminTeamIds.includes(t.id));

  const add = async (e) => {
    e.preventDefault();
    if (!title || !date) return;
    setUploading(true);
    try {
      let effectiveTeamId = null;
      if (isSuperAdmin) {
        effectiveTeamId = teamId || null;
      } else if (scope === "all") {
        effectiveTeamId = null; // عام لكل الفرق
      } else {
        effectiveTeamId = teamId || adminTeamIds[0] || null;
      }

      const effectiveSchoolId = (!isSuperAdmin && !effectiveTeamId && scope !== "all") ? (adminSchoolIds[0] || null) : null;
      const team = teams.find((t) => t.id === effectiveTeamId);

      let attachmentURL = "";
      let attachmentName = "";
      if (file) {
        const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storageRef = ref(storage, `meetingAttachments/${Date.now()}_${safe}`);
        await uploadBytes(storageRef, file);
        attachmentURL = await getDownloadURL(storageRef);
        attachmentName = file.name;
      }

      const labelType = type === "event" ? "حدث" : "لقاء";
      await addDoc(collection(db, "meetings"), {
        title,
        notes,
        location,
        teamId: effectiveTeamId,
        schoolId: effectiveSchoolId,
        teamName: team?.name || "كل الفرق",
        type,
        attachmentURL,
        attachmentName,
        createdBy: profile?.name || "قائد",
        date: Timestamp.fromDate(new Date(date)),
      });

      // إرسال إشعار ذكي: لو عام لكل الفرق يروح للكل، ولو لفريق محدد يروح لأعضاء الفريق ده بس
      const formattedDate = new Date(date).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });
      await sendAppNotification({
        title: `${labelType} جديد: ${title}`,
        body: `الموعد: ${formattedDate}${location ? ` · المكان: ${location}` : ""} (${team?.name || "كل فرق الخدمة"})`,
        targetTeamId: effectiveTeamId || "all",
        targetTeamName: team?.name || "كل الفرق",
        type,
        createdBy: profile?.name || "قائد",
      });

      setTitle(""); setDate(""); setLocation(""); setNotes(""); setFile(null);
      const fi = document.getElementById("meeting-file-input");
      if (fi) fi.value = "";
    } catch (err) {
      alert("حصل خطأ أثناء الإضافة: " + err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="grid md:grid-cols-2 gap-6">
      <form onSubmit={add} className="card p-5 space-y-3 h-fit">
        <h3 className="font-display font-bold text-teal-950">إضافة {type === "event" ? "حدث" : "لقاء"} جديد</h3>
        <input placeholder={type === "event" ? "اسم الحدث" : "عنوان اللقاء"} value={title} onChange={(e) => setTitle(e.target.value)} className="field-input" required />
        <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} className="field-input" required />
        <input placeholder="مكان اللقاء / الحدث" value={location} onChange={(e) => setLocation(e.target.value)} className="field-input" />

        {isSuperAdmin ? (
          <div>
            <label className="field-label">نطاق الإشعار والحضور</label>
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="field-input">
              <option value="">📢 عام — كل فرق خدمة الرياضة بمصر</option>
              {teams.map((t) => <option key={t.id} value={t.id}>⚽ فريق {t.name} فقط</option>)}
            </select>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="field-label">نطاق الإشعار والحضور</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope("team")}
                className={`py-2 px-3 rounded-xl text-xs font-body font-bold border ${
                  scope === "team" ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 text-ink border-ink/10"
                }`}
              >
                ⚽ فريقي فقط
              </button>
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`py-2 px-3 rounded-xl text-xs font-body font-bold border ${
                  scope === "all" ? "bg-gold-500 text-teal-950 border-gold-600" : "bg-sand-50 text-ink border-ink/10"
                }`}
              >
                📢 عام لكل الفرق
              </button>
            </div>
            {scope === "team" && myLeaderTeams.length > 1 && (
              <select value={teamId || myLeaderTeams[0]?.id} onChange={(e) => setTeamId(e.target.value)} className="field-input">
                {myLeaderTeams.map((t) => <option key={t.id} value={t.id}>فريق {t.name}</option>)}
              </select>
            )}
            <p className="text-[11px] font-body text-ink/55">
              {scope === "team"
                ? "هيسمّع إشعار عند أعضاء فريقك بس."
                : "هيسمّع إشعار عام عند كل أعضاء خدمة الرياضة بمصر."}
            </p>
          </div>
        )}

        <textarea placeholder="ملاحظات وتفاصيل اليوم (اختياري)" value={notes} onChange={(e) => setNotes(e.target.value)} className="field-input resize-none" rows={3} />
        <div>
          <label className="field-label">ملف مرفق (PDF أو أي ملف يشرح اليوم — اختياري)</label>
          <input id="meeting-file-input" type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm font-body" />
        </div>
        <button disabled={uploading} className="w-full bg-teal-900 disabled:opacity-50 text-sand-50 font-body font-semibold py-2.5 rounded-xl">
          {uploading ? "جاري الإضافة وإرسال الإشعار..." : "إضافة وإرسال إشعار"}
        </button>
      </form>

      <div className="card p-5">
        <h3 className="font-display font-bold text-teal-950 mb-3">كل {type === "event" ? "الأحداث" : "اللقاءات"}</h3>
        <ul className="space-y-3 max-h-[30rem] overflow-y-auto">
          {visible.map((m) => (
            <li key={m.id} className="flex justify-between gap-3 border-b pb-3">
              <div>
                <p className="font-body font-semibold">{m.title}</p>
                <p className="text-xs text-ink/50 font-body">{m.date?.toDate?.().toLocaleString("ar-EG")} · {m.location || "المكان غير محدد"} · {m.teamName || "كل الفرق"}</p>
                {m.attachmentURL && (
                  <a href={m.attachmentURL} target="_blank" rel="noreferrer" className="text-xs text-teal-800 font-body underline">
                    📎 {m.attachmentName || "الملف المرفق"}
                  </a>
                )}
              </div>
              <button onClick={() => confirm("حذف؟") && deleteDoc(doc(db, "meetings", m.id))} className="text-bad text-xs font-body">حذف</button>
            </li>
          ))}
          {!visible.length && <p className="text-sm text-ink/40 font-body">لا يوجد {type === "event" ? "أحداث" : "لقاءات"}.</p>}
        </ul>
      </div>
    </div>
  );
}
