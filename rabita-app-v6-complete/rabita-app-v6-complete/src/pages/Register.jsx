import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../lib/firebase";
import { useAuth } from "../context/AuthContext";
import { uploadProfileAvatar } from "../lib/imageUtils";

export default function Register() {
  const { user, completeRegistration } = useAuth();
  const [saving, setSaving] = useState(false);
  const [teams, setTeams] = useState([]);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(user?.photoURL || "");
  const [photoError, setPhotoError] = useState("");
  const [form, setForm] = useState({
    accountRole: "member",
    name: user?.displayName || "",
    phone: "",
    region: "",
    teamId: "",
    schoolId: "",
    age: "",
    gender: "",
    contribution: "",
    memberType: "",
  });

  useEffect(() => {
    const unsubTeams = onSnapshot(query(collection(db, "teams"), orderBy("name", "asc")),
      (snap) => setTeams(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
    return () => unsubTeams();
  }, []);

  const update = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError("");
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result);
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.memberType || !form.gender || !form.teamId) return;
    if (!photoFile && !photoPreview) {
      setPhotoError("من فضلك ارفع صورتك الشخصية الأول عشان تظهر في البروفايل.");
      return;
    }
    setSaving(true);
    try {
      const team = teams.find((t) => t.id === form.teamId);
      let finalPhotoURL = photoPreview;
      if (photoFile && user?.uid) {
        finalPhotoURL = await uploadProfileAvatar(photoFile, user.uid);
      }
      await completeRegistration({
        ...form,
        photoURL: finalPhotoURL,
        teamName: team?.name || "",
      });
      localStorage.removeItem("rabita_intro_seen");
    } catch (err) {
      alert("حصل خطأ أثناء التسجيل: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-sand-50 py-8 px-4">
      <div className="max-w-lg mx-auto">
        <div className="text-center mb-6">
          <img src="/logo.png" alt="الشعار" className="w-20 h-20 mx-auto mb-3 object-contain" />
          <h1 className="font-display font-bold text-xl text-teal-950">استمارة بيانات خدمة الرياضة بمصر</h1>
          <p className="font-body text-sm text-ink/60 mt-1">مرحبًا بيك {user?.displayName} — كمّل بياناتك عشان نضمك لفريقك</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-xl2 shadow-sm border border-teal-900/5 p-6 space-y-5">
          {/* رفع الصورة الشخصية المصغرة */}
          <div className="flex flex-col items-center bg-sand-50 rounded-xl p-4 border border-dashed border-teal-900/20">
            <div className="relative">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="صورتك الشخصية"
                  className="w-24 h-24 rounded-full object-cover border-4 border-gold-500 shadow"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-teal-900/10 flex items-center justify-center text-teal-900 font-display font-bold text-xs text-center p-2">
                  صورتك الشخصية
                </div>
              )}
            </div>
            <label className="mt-3 cursor-pointer bg-teal-900 hover:bg-teal-800 text-sand-50 text-xs font-body font-semibold px-4 py-2 rounded-lg transition">
              {photoPreview ? "تغيير الصورة الشخصية" : "📷 ارفع صورتك الشخصية (مطلوب)"}
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
            <p className="text-[11px] font-body text-ink/50 mt-1.5 text-center">
              يتم ضغط الصورة تلقائياً بحجم مصغر وسريع للظهور في البروفايل وبطاقة العضوية
            </p>
            {photoError && <p className="text-xs text-bad font-body mt-1 font-semibold">{photoError}</p>}
          </div>

          {/* نوع الحساب: عضو أم قائد فريق */}
          <div>
            <label className="field-label">صفة التسجيل في الفريق</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, accountRole: "member" }))}
                className={`py-3 px-2 rounded-xl font-body font-bold text-sm border transition ${
                  form.accountRole === "member"
                    ? "bg-teal-900 text-sand-50 border-teal-900 shadow-sm"
                    : "bg-sand-50 text-ink border-ink/10"
                }`}
              >
                👤 عضو في الفريق
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, accountRole: "leader" }))}
                className={`py-3 px-2 rounded-xl font-body font-bold text-sm border transition ${
                  form.accountRole === "leader"
                    ? "bg-gold-500 text-teal-950 border-gold-600 shadow-sm"
                    : "bg-sand-50 text-ink border-ink/10"
                }`}
              >
                ⭐ قائد فريق
              </button>
            </div>
            {form.accountRole === "leader" && (
              <p className="text-xs font-body text-teal-900 bg-gold-500/15 rounded-lg p-2.5 mt-2">
                بصفتك <b>قائد فريق</b>، هتتفتحلك لوحة التحكم الكاملة لإدارة فريقك فقط (رؤية أعضاء فريقك وبياناتهم، تسجيل الحضور، اللقاءات، التعهدات، والاعتذارات)، ويمكن وجود أكثر من قائد لنفس الفريق.
              </p>
            )}
          </div>

          <Choice
            label="إنت تبع المدرسة الجديدة ولا القديمة؟"
            value={form.memberType}
            options={[["new", "مدرسة جديدة"], ["old", "مدرسة قديمة"]]}
            onChange={(v) => setForm((f) => ({ ...f, memberType: v }))}
          />
          <Choice
            label="النوع"
            value={form.gender}
            options={[["male", "ولد"], ["female", "بنت"]]}
            onChange={(v) => setForm((f) => ({ ...f, gender: v }))}
          />

          <Field label="الاسم بالكامل" value={form.name} onChange={update("name")} required />
          <Field label="رقم الموبايل (يفضل واتساب)" value={form.phone} onChange={update("phone")} required type="tel" />
          <Field label="المنطقة / البلد" value={form.region} onChange={update("region")} required />

          <div>
            <label className="field-label">اختر الفريق التابع له</label>
            <select value={form.teamId} onChange={update("teamId")} required className="field-input">
              <option value="">اختر الفريق (مثال: ملوي، ديرمواس...)...</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {teams.length === 0 && (
              <p className="text-xs text-bad font-body mt-1">
                لسه مفيش فرق مضافة في النظام. لازم الأدمن يضيف فريق واحد على الأقل الأول.
              </p>
            )}
          </div>

          <Field label="السن" value={form.age} onChange={update("age")} required type="number" min="4" max="99" />

          <div>
            <label className="field-label">إيه اللي هتقدمه للفريق؟ (المواهب / المهارات)</label>
            <textarea
              value={form.contribution}
              onChange={update("contribution")}
              rows={3}
              placeholder="مثال: تدريب كرة قدم، تنظيم، تصوير، قيادة مجموعات..."
              className="field-input resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !form.memberType || !form.gender || !form.teamId}
            className="w-full bg-gold-500 hover:bg-gold-600 disabled:opacity-50 text-teal-950 font-body font-bold py-3.5 rounded-xl2 shadow"
          >
            {saving ? "جاري رفع الصورة وحفظ البيانات..." : "تسجيل واستكمال الدخول"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Choice({ label, value, options, onChange }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <div className="grid grid-cols-2 gap-3">
        {options.map(([v, l]) => (
          <button
            type="button"
            key={v}
            onClick={() => onChange(v)}
            className={`py-3 rounded-xl font-body font-medium border ${
              value === v ? "bg-teal-900 text-sand-50 border-teal-900" : "bg-sand-50 text-ink border-ink/10"
            }`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}

function Field({ label, ...props }) {
  return (
    <div>
      <label className="field-label">{label}</label>
      <input {...props} className="field-input" />
    </div>
  );
}
