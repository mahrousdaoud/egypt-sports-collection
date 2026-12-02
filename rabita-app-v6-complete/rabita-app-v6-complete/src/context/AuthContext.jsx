import { createContext, useContext, useEffect, useState } from "react";
import { signInWithPopup, signOut as firebaseSignOut, onAuthStateChanged } from "firebase/auth";
import { arrayUnion, collection, doc, getDoc, onSnapshot, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, googleProvider, db, isAdminEmail } from "../lib/firebase";
import { sendAppNotification } from "../lib/notifications";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [teams, setTeams] = useState([]);
  const [schools, setSchools] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubTeams = onSnapshot(collection(db, "teams"), (snap) =>
      setTeams(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const unsubSchools = onSnapshot(collection(db, "schools"), (snap) =>
      setSchools(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    return () => { unsubTeams(); unsubSchools(); };
  }, []);

  useEffect(() => {
    let unsubProfile = null;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      if (unsubProfile) { unsubProfile(); unsubProfile = null; }
      if (fbUser) {
        const ref = doc(db, "students", fbUser.uid);
        const snap = await getDoc(ref);
        setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null);
        // الاستماع الفوري لأي تحديث في بيانات العضو أو صلاحياته كقائد
        unsubProfile = onSnapshot(ref, (s) => {
          if (s.exists()) setProfile({ id: s.id, ...s.data() });
        });
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
    return () => {
      unsub();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const refreshProfile = async () => {
    if (!user) return;
    const snap = await getDoc(doc(db, "students", user.uid));
    setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null);
  };

  const signInWithGoogle = async () => signInWithPopup(auth, googleProvider);
  const signOut = async () => firebaseSignOut(auth);

  const completeRegistration = async (formData) => {
    if (!user) return;
    const team = teams.find((t) => t.id === formData.teamId);
    const school = schools.find((s) => s.id === formData.schoolId);
    const isLeaderSignup = formData.accountRole === "leader";

    const data = {
      name: formData.name,
      email: user.email,
      photoURL: formData.photoURL || user.photoURL || "",
      phone: formData.phone,
      region: formData.region,
      teamId: formData.teamId,
      teamName: team?.name || "",
      schoolId: formData.schoolId || null,
      schoolName: school?.name || "",
      age: Number(formData.age),
      gender: formData.gender,
      contribution: formData.contribution || "",
      memberType: formData.memberType,
      accountRole: isLeaderSignup ? "leader" : "member",
      isAdmin: isAdminEmail(user.email),
      adminTeamIds: isLeaderSignup && formData.teamId ? [formData.teamId] : [],
      adminTeamId: isLeaderSignup && formData.teamId ? formData.teamId : null,
      adminSchoolIds: [],
      paidMonths: [],
      points: 10, // نقاط ترحيبية عند الانضمام
      createdAt: serverTimestamp(),
    };

    await setDoc(doc(db, "students", user.uid), data);

    // إذا سجل كقائد فريق، يُضاف تلقائياً لقائمة قادة الفريق (يدعم تعدد القادة لنفس الفريق)
    if (isLeaderSignup && formData.teamId) {
      try {
        await updateDoc(doc(db, "teams", formData.teamId), {
          adminIds: arrayUnion(user.uid),
        });
      } catch (e) {
        console.warn("Could not append leader to team doc:", e);
      }
    }

    // إشعار لفريق العضو بانضمام عضو/قائد جديد
    if (formData.teamId) {
      await sendAppNotification({
        title: isLeaderSignup ? `قائد جديد في فريق ${team?.name}` : `عضو جديد في فريق ${team?.name}`,
        body: `انضم ${formData.name} (${isLeaderSignup ? "قائد فريق" : "عضو"}) إلى فريق ${team?.name}.`,
        targetTeamId: formData.teamId,
        targetTeamName: team?.name || "",
        type: "member_joined",
        createdBy: formData.name,
      });
    }

    setProfile({ id: user.uid, ...data });
  };

  const isSuperAdmin = !!user && (isAdminEmail(user.email) || !!profile?.isAdmin);
  const adminTeamIds = Array.from(new Set([
    ...(profile?.adminTeamIds || []),
    ...(profile?.adminTeamId ? [profile.adminTeamId] : []),
  ]));
  const adminSchoolIds = profile?.adminSchoolIds || [];
  const isTeamAdmin = adminTeamIds.length > 0;
  const isSchoolAdmin = adminSchoolIds.length > 0;
  const isAnyAdmin = isSuperAdmin || isTeamAdmin || isSchoolAdmin;

  const value = {
    user, profile, loading, teams, schools,
    isSuperAdmin, isTeamAdmin, isSchoolAdmin, isAnyAdmin,
    adminTeamIds, adminSchoolIds,
    adminTeamId: adminTeamIds[0] || null,
    signInWithGoogle, signOut, completeRegistration, refreshProfile,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
