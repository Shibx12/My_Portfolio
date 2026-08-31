import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.3/firebase-app.js";
import { getFirestore, doc } from "https://www.gstatic.com/firebasejs/10.12.3/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.3/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCIeWwLmOi6k1fxp72BfQNwNk_Rw_6tGx0",
  authDomain: "my-portfolio-4c52c.firebaseapp.com",
  projectId: "my-portfolio-4c52c",
  storageBucket: "my-portfolio-4c52c.firebasestorage.app",
  messagingSenderId: "825658095690",
  appId: "1:825658095690:web:f72d24d37af0b8e4010eb3",
  measurementId: "G-928CRXDC9F",
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);

export const getUserDocRef = (userId) =>
  doc(db, "users", String(userId || "missing-user-id"));
