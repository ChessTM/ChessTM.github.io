// Login, logout, forgot password, and admin-side arbiter creation.
import { auth, firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, signOut, sendPasswordResetEmail,
  onAuthStateChanged, createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { createUserProfile } from "./firestore-api.js";

export const login = (email, pw) => signInWithEmailAndPassword(auth, email, pw);
export const logout = () => signOut(auth);
export const resetPassword = email => sendPasswordResetEmail(auth, email);
export const onAuth = cb => onAuthStateChanged(auth, cb);

// Admin creates an arbiter. A temporary second Firebase app is used so the admin stays logged in.
export async function createArbiterAccount(email, password, name) {
  const sec = initializeApp(firebaseConfig, "secondary-" + Date.now());
  const secAuth = getAuth(sec);
  const cred = await createUserWithEmailAndPassword(secAuth, email, password);
  await signOut(secAuth);
  await createUserProfile(cred.user.uid, { email, name, role: "arbiter", active: true });
  return cred.user.uid;
}

export function friendlyError(e) {
  const m = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/invalid-email": "Invalid email address.",
    "auth/user-not-found": "No account with this email.",
    "auth/too-many-requests": "Too many attempts. Try again later.",
    "auth/email-already-in-use": "This email already has an account.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "permission-denied": "You do not have permission for this action."
  };
  return m[e.code] || e.message;
}
