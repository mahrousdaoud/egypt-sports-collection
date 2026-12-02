import { useEffect, useState } from "react";
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import StudentDetailModal from "./StudentDetailModal";

export default function AdminStudents() {
  const { isSuperAdmin, adminTeamIds, adminSchoolIds } = useAuth();
  const [students, setStudents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [schools, setSchools] = useState([]);
  const [search, setSearch] = useState("");
  const [teamFilter, setTeamFilter] = useState("");
  const [schoolFilter, setSchoolFilter] = useState("");
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (isSuperAdmin) return onSnapshot(query(collection(db, "students"), orderBy("name", "asc")), s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    if (adminTeamIds.length > 0) {
      return onSnapshot(query(collection(db, "students"), where("teamId", "in", adminTeamIds.slice(0, 10))), s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    }
    if (adminSchoolIds.length > 0) {
      return onSnapshot(query(collection(db, "students"), where("schoolId", "in", adminSchoolIds.slice(0, 10))), s => setStudents(s.docs.map(d => ({ id: d.id, ...d.data() }))));
    }
  }, [isSuperAdmin, adminTeamIds.join(","), adminSchoolIds.join(",")]);

  useEffect(() => onSnapshot(query(collection(db, "teams"), orderBy("name", "asc")), s => setTeams(s.docs.map(d => ({ id: d.id, ...d.data() })))), []);
  useEffect(() => onSnapshot(query(collection(db, "schools"), orderBy("name", "asc")), s => setSchools(s.docs.map(d => ({ id: d.id, ...d.data() })))), []);

  const remove = async (id, name) => {
    if (confirm(`متأكد إنك عايز تمسح ${name}؟`)) await deleteDoc(doc(db, "students", id));
  };

  const scoped = students.filter(s => isSuperAdmin || adminTeamIds.includes(s.teamId) || (s.schoolId && adminSchoolIds.includes(s.schoolId)));
  const filtered = scoped.filter(s => `${s.name} ${s.teamName} ${s.region} ${s.phone}`.toLowerCase().includes(search.toLowerCase()) && (!teamFilter || s.teamId === teamFilter) && (!schoolFilter || s.schoolId === schoolFilter));

  const exportCSV = () => {
    const headers = ["الاسم", "الصفة", "الفريق", "الموبايل", "المنطقة", "السن", "النوع", "التعهد المدفوع (شهور)"];
    const rows = filtered.map(s => [
      s.name,
      ((s.adminTeamIds || []).length > 0 || s.accountRole === "leader") ? "قائد" : "عضو",
      s.teamName,
      s.phone,
      s.region,
      s.age,
      s.gender === "male" ? "ولد" : "بنت",
      (s.paidMonths || []).length
    ]);
    const csvContent = "﻿" + [headers, ...rows].map(e => e.join(",")).join("
");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "كشف_أعضاء_الفريق.csv";
    a.click();
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3 mb-4">
        <input placeholder="دور بالاسم أو الموبايل أو المنطقة..." value={search} onChange={e => setSearch(e.target.value)} className="field-input flex-1 min-w-[220px]" />
        {isSuperAdmin && (
          <>
            <select value={teamFilter} onChange={e => setTeamFilter(e.target.value)} className="field-input w-auto">
              <option value="">كل الفرق</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select value={schoolFilter} onChange={e => setSchoolFilter(e.target.value)} className="field-input w-auto">
              <option value="">كل المدارس</option>
              {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </>
        )}
        <button onClick={exportCSV} className="bg-teal-900 text-sand-50 px-4 py-2 rounded-xl text-xs font-body font-bold">
          📥 تصدير كشف الفريق (Excel)
        </button>
      </div>

      <div className="card overflow-hidden overflow-x-auto">
        <table className="w-full text-sm font-body">
          <thead className="bg-sand-100">
            <tr>
              <th className="text-right px-4 py-2.5">العضو</th>
              <th className="text-right px-4 py-2.5">الصفة</th>
              <th className="text-right px-4 py-2.5">الفريق</th>
              <th className="text-right px-4 py-2.5">الموبايل</th>
              <th className="text-right px-4 py-2.5">المنطقة</th>
              <th className="px-4 py-2.5"></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(s => {
              const isLeader = (s.adminTeamIds || []).length > 0 || s.accountRole === "leader";
              return (
                <tr key={s.id} onClick={() => setSelected(s)} className="border-t hover:bg-sand-50 cursor-pointer">
                  <td className="px-4 py-2.5 font-medium flex items-center gap-2.5">
                    {s.photoURL ? (
                      <img src={s.photoURL} alt="" className="w-8 h-8 rounded-full object-cover border border-gold-500 shrink-0" />
                    ) : (
                      <span className="w-8 h-8 rounded-full bg-teal-900/10 text-teal-900 flex items-center justify-center text-xs font-bold shrink-0">
                        {s.name?.[0]}
                      </span>
                    )}
                    <span>{s.name}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    {isLeader ? (
                      <span className="bg-gold-500/20 text-teal-950 font-bold text-xs px-2 py-0.5 rounded-full">⭐ قائد</span>
                    ) : (
                      <span className="text-ink/60 text-xs">عضو</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">{s.teamName}</td>
                  <td className="px-4 py-2.5" dir="ltr">{s.phone}</td>
                  <td className="px-4 py-2.5">{s.region}</td>
                  <td className="px-4 py-2.5 text-left">
                    <button onClick={e => { e.stopPropagation(); remove(s.id, s.name); }} className="text-bad text-xs">حذف</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filtered.length && <p className="p-6 text-center text-ink/40 font-body">لا يوجد أعضاء مسجلين في فريقك حتى الآن</p>}
      </div>
      {selected && <StudentDetailModal student={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
