import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";

export default function AdminTeamDashboard() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const [teams, setTeams] = useState([]);
  const [students, setStudents] = useState([]);
  const [meetings, setMeetings] = useState([]);
  const [availability, setAvailability] = useState([]);
  const [selectedTeamFilter, setSelectedTeamFilter] = useState("");

  useEffect(() => onSnapshot(query(collection(db, "teams"), orderBy("name", "asc")), s => setTeams(s.docs.map(d => ({ id: d.id, ...d.data() })))), []);

  useEffect(() => {
    const done = s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() })));
    if (isSuperAdmin) return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => onSnapshot(query(collection(db, "meetings"), orderBy("date", "asc")), s => setMeetings(s.docs.map(d => ({ id: d.id, ...d.data() })).filter(m => new Date(m.date?.toDate?.() || m.date) >= new Date() && (isSuperAdmin || !m.teamId || adminTeamIds.includes(m.teamId) || adminSchoolIds.includes(m.schoolId))))), [isSuperAdmin, adminTeamIds.join(",")]);

  useEffect(() => {
    const done = s => setAvailability(s.docs.map(d => d.data()));
    if (isSuperAdmin) return onSnapshot(collection(db, "availability"), done);
    if (adminTeamIds.length > 0) return onSnapshot(query(collection(db, "availability"), where("teamId", "in", adminTeamIds.slice(0, 10))), done);
    if (adminSchoolIds.length > 0) return onSnapshot(query(collection(db, "availability"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), done);
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  const visible = students
    .filter(s => isSuperAdmin || adminTeamIds.includes(s.teamId) || adminSchoolIds.includes(s.schoolId))
    .filter(s => !selectedTeamFilter || s.teamId === selectedTeamFilter);

  const leaders = visible.filter(s => (s.adminTeamIds || []).length > 0 || s.accountRole === "leader");
  const boys = visible.filter(s => s.gender === "male");
  const girls = visible.filter(s => s.gender === "female");
  const old = visible.filter(s => s.memberType === "old");
  const nw = visible.filter(s => s.memberType === "new");
  const next = meetings[0];
  const av = next ? availability.filter(a => a.eventId === next.id && a.available && visible.some(s => s.id === a.studentId)) : [];

  return (
    <div className="space-y-6">
      {isSuperAdmin && (
        <select value={selectedTeamFilter} onChange={e => setSelectedTeamFilter(e.target.value)} className="field-input max-w-sm">
          <option value="">كل الفرق</option>
          {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Box l="إجمالي الأعضاء" v={visible.length} />
        <Box l="قادة الفريق" v={leaders.length} />
        <Box l="ولاد" v={boys.length} />
        <Box l="بنات" v={girls.length} />
      </div>

      {/* قائمة قادة الفريق الحاليين */}
      <div className="card p-5">
        <h3 className="font-display font-bold text-teal-950 mb-3">قادة الفريق ({leaders.length})</h3>
        <div className="flex flex-wrap gap-3">
          {leaders.map(l => (
            <div key={l.id} className="flex items-center gap-2 bg-sand-50 border border-gold-500/40 rounded-xl px-3 py-2">
              {l.photoURL && <img src={l.photoURL} alt="" className="w-8 h-8 rounded-full object-cover border border-gold-500" />}
              <div>
                <p className="font-body font-bold text-xs text-teal-950">{l.name}</p>
                <p className="font-body text-[10px] text-ink/60">فريق {l.teamName}</p>
              </div>
            </div>
          ))}
          {leaders.length === 0 && <p className="text-xs font-body text-ink/40">لا يوجد قادة مسجلين بعد.</p>}
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="card p-5">
          <h3 className="font-display font-bold text-teal-950 mb-4">قديم / جديد</h3>
          <p className="font-body text-sm">مدرسة قديمة: <b>{old.length}</b></p>
          <p className="font-body text-sm mt-2">مدرسة جديدة: <b>{nw.length}</b></p>
        </div>
        <div className="card p-5">
          <h3 className="font-display font-bold text-teal-950 mb-3">مين متاح للحدث/اللقاء الجاي؟</h3>
          {next ? (
            <>
              <p className="font-body text-sm text-ink/60 mb-3">{next.title}</p>
              <div className="flex flex-wrap gap-2">
                {av.map(a => (
                  <span key={a.studentId} className="bg-good/10 text-good px-3 py-1.5 rounded-full text-xs font-body font-semibold">
                    {visible.find(s => s.id === a.studentId)?.name}
                  </span>
                ))}
              </div>
              {!av.length && <p className="text-sm text-ink/40 font-body">لسه محدش أكد حضوره</p>}
            </>
          ) : (
            <p className="text-sm text-ink/40 font-body">مفيش مواعيد قادمة</p>
          )}
        </div>
      </div>
    </div>
  );
}
function Box({ l, v }) {
  return <div className="card p-5 text-center"><p className="font-display font-extrabold text-3xl text-teal-900">{v}</p><p className="font-body text-ink/60 text-sm mt-1">{l}</p></div>;
}
