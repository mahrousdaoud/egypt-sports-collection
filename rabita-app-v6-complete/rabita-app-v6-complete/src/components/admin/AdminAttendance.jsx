import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, orderBy, query, setDoc, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";

export default function AdminAttendance() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const [meetings, setMeetings] = useState([]);
  const [students, setStudents] = useState([]);
  const [records, setRecords] = useState({});
  const [meetingId, setMeetingId] = useState("");
  const [memberCodeInput, setMemberCodeInput] = useState("");
  const [quickMsg, setQuickMsg] = useState("");

  useEffect(() => onSnapshot(query(collection(db, "meetings"), orderBy("date", "desc")), s => {
    const x = s.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => m.type !== "event" && (isSuperAdmin || !m.teamId || adminTeamIds.includes(m.teamId) || adminSchoolIds.includes(m.schoolId)));
    setMeetings(x);
    setMeetingId(p => p || x[0]?.id || "");
  }), [isSuperAdmin, adminTeamIds.join(",")]);

  useEffect(() => {
    if (isSuperAdmin) return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() }))));
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => {
    if (!meetingId) return;
    const done = s => {
      const map = {};
      s.docs.forEach(d => { const x = d.data(); if (x.meetingId === meetingId) map[x.studentId] = x.present; });
      setRecords(map);
    };
    if (isSuperAdmin) return onSnapshot(collection(db, "attendanceRecords"), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "attendanceRecords"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "attendanceRecords"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [meetingId, isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  const visible = students.filter(s => isSuperAdmin || adminTeamIds.includes(s.teamId) || adminSchoolIds.includes(s.schoolId));

  const toggle = async (s, present) => {
    const m = meetings.find(x => x.id === meetingId);
    await setDoc(doc(db, "attendanceRecords", `${meetingId}_${s.id}`), {
      meetingId, studentId: s.id, teamId: s.teamId, schoolId: s.schoolId || null, meetingTeamId: m?.teamId || null, present
    });
  };

  // تسجيل حضور سريع برقم بطاقة العضوية
  const handleQuickCode = async (e) => {
    e.preventDefault();
    const code = memberCodeInput.replace("#", "").trim().toLowerCase();
    if (!code || !meetingId) return;
    const found = visible.find(s => s.id.toLowerCase().startsWith(code));
    if (!found) {
      setQuickMsg("❌ الكود غير مطابق لأي عضو في فريقك");
      return;
    }
    await toggle(found, true);
    setQuickMsg(`✓ تم تسجيل حضور ${found.name} بنجاح`);
    setMemberCodeInput("");
    setTimeout(() => setQuickMsg(""), 3500);
  };

  return (
    <div className="space-y-4">
      <div className="grid md:grid-cols-2 gap-3">
        <select value={meetingId} onChange={e => setMeetingId(e.target.value)} className="field-input">
          {meetings.map(m => <option key={m.id} value={m.id}>{m.title} — {m.date?.toDate?.().toLocaleDateString("ar-EG")}</option>)}
        </select>

        <form onSubmit={handleQuickCode} className="flex gap-2">
          <input
            value={memberCodeInput}
            onChange={e => setMemberCodeInput(e.target.value)}
            placeholder="تسجيل حضور سريع بكود العضوية (مثال: A1B2C3D4)"
            className="field-input text-xs"
          />
          <button className="bg-gold-500 text-teal-950 font-body font-bold px-4 rounded-xl text-xs whitespace-nowrap">
            تسجيل ✓
          </button>
        </form>
      </div>
      {quickMsg && <p className="text-xs font-body font-bold text-teal-900 bg-gold-500/20 px-3 py-2 rounded-lg">{quickMsg}</p>}

      <div className="card overflow-x-auto">
        <table className="w-full text-sm font-body">
          <thead className="bg-sand-100">
            <tr>
              <th className="text-right p-3">العضو</th>
              <th className="text-right p-3">كود العضوية</th>
              <th className="text-right p-3">الفريق</th>
              <th className="text-right p-3">الحالة</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(s => (
              <tr key={s.id} className="border-t">
                <td className="p-3 flex items-center gap-2">
                  {s.photoURL && <img src={s.photoURL} alt="" className="w-7 h-7 rounded-full object-cover border border-gold-500" />}
                  <span>{s.name}</span>
                </td>
                <td className="p-3 font-mono text-xs text-ink/60" dir="ltr">#{s.id.slice(0, 8).toUpperCase()}</td>
                <td className="p-3">{s.teamName}</td>
                <td className="p-3">
                  <div className="inline-flex border rounded-lg overflow-hidden">
                    <button onClick={() => toggle(s, true)} className={`px-3 py-1.5 text-xs ${records[s.id] === true ? "bg-good text-white" : "bg-white"}`}>حاضر</button>
                    <button onClick={() => toggle(s, false)} className={`px-3 py-1.5 text-xs ${records[s.id] === false ? "bg-bad text-white" : "bg-white"}`}>غايب</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
