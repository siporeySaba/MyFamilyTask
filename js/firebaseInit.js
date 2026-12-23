import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBA47vn_dm5Sceb-yJQAVpBsikv9LBO51I",
  authDomain: "myfamilytask.firebaseapp.com",
  projectId: "myfamilytask",
  storageBucket: "myfamilytask.firebasestorage.app",
  messagingSenderId: "710040904471",
  appId: "1:710040904471:web:a2c06576255043c0e9cd52",
};

// מסך ניהול-העל רץ באפליקציית Firebase בשם נפרד, ולכן החיבור שלו (חשבון Google) עצמאי:
// אפשר להיות מחוברים בו עם מייל אחד ובמסכים האחרים עם מייל אחר, באותו דפדפן ובאותו מכשיר.
const isSuper = typeof location !== 'undefined' && location.pathname.includes('/superadmin/');
export const app = isSuper ? initializeApp(firebaseConfig, 'super') : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
