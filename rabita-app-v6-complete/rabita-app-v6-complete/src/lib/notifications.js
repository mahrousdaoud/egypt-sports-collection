import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "./firebase";

/**
 * إرسال إشعار ذكي:
 * - إذا كان targetTeamId = null أو "all" -> يصل لجميع أعضاء خدمة الرياضة بمصر
 * - إذا كان targetTeamId = "معرف الفريق" -> يصل لأعضاء وقادة هذا الفريق فقط
 */
export async function sendAppNotification({
  title,
  body,
  targetTeamId = "all",
  targetTeamName = "كل الفرق",
  type = "general",
  createdBy = "النظام",
  link = "/"
}) {
  try {
    await addDoc(collection(db, "notifications"), {
      title,
      body,
      targetTeamId: targetTeamId || "all",
      targetTeamName: targetTeamId && targetTeamId !== "all" ? targetTeamName : "كل الفرق",
      type,
      createdBy,
      link,
      readBy: [],
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error("Failed to create notification:", err);
  }
}
