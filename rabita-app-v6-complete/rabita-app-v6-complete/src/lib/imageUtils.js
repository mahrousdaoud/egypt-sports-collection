import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { storage } from "./firebase";

/**
 * ضغط الصورة الشخصية لتصبح بحجم مصغر (220x220) وخفيفة جداً (< 35KB)
 * وترفعها على Firebase Storage مع إرجاع رابط الصورة أو نسخة مصغرة
 */
export function compressAvatar(file, maxSize = 220, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onerror = reject;
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onerror = reject;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        // قص مربع مركزي (Square Crop) عشان الصورة تطلع مظبوطة في البروفايل
        const minSide = Math.min(width, height);
        const sx = (width - minSide) / 2;
        const sy = (height - minSide) / 2;

        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, maxSize, maxSize);

        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        canvas.toBlob(
          (blob) => {
            resolve({ blob, dataUrl });
          },
          "image/jpeg",
          quality
        );
      };
    };
  });
}

export async function uploadProfileAvatar(file, uid) {
  const { blob, dataUrl } = await compressAvatar(file, 220, 0.72);
  try {
    const storageRef = ref(storage, `avatars/${uid}_${Date.now()}.jpg`);
    await uploadBytes(storageRef, blob, { contentType: "image/jpeg" });
    return await getDownloadURL(storageRef);
  } catch (err) {
    // في حالة عدم تفعيل Storage أو ضعف الشبكة، نستخدم النسخة المصغرة المضغوطة مباشرة
    console.warn("Storage upload fallback to compressed dataUrl:", err);
    return dataUrl;
  }
}
