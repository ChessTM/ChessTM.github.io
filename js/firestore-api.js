// All Firestore reads/writes live here.
// Data model:
//   users/{uid}                          {email, name, role:'admin'|'arbiter', active:true}
//   tournaments/{tid}                    {name,date,venue,rounds,round,status,ownerUid,ownerName,createdAt}
//   tournaments/{tid}/players/{pid}      {name, rating}
//   tournaments/{tid}/rounds/{rNN}       {round, pairings:[{board,white,black,result}]}
import { db } from "./firebase-config.js";
import {
  collection, doc, addDoc, setDoc, getDoc, getDocs, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, where, serverTimestamp, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const rid = n => "r" + String(n).padStart(2, "0");
const mapDocs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));

/* ---------- users ---------- */
export async function getProfile(uid) {
  const s = await getDoc(doc(db, "users", uid));
  return s.exists() ? { uid, ...s.data() } : null;
}
export const createUserProfile = (uid, data) => setDoc(doc(db, "users", uid), data);
export const setUserActive = (uid, active) => updateDoc(doc(db, "users", uid), { active });
export const subscribeArbiters = cb =>
  onSnapshot(query(collection(db, "users"), where("role", "==", "arbiter")), s => cb(mapDocs(s)));

/* ---------- tournaments ---------- */
export const subscribeTournaments = cb =>
  onSnapshot(query(collection(db, "tournaments"), orderBy("createdAt", "desc")), s => cb(mapDocs(s)));

export const subscribeTournament = (tid, cb) =>
  onSnapshot(doc(db, "tournaments", tid), s => cb(s.exists() ? { id: s.id, ...s.data() } : null));

export async function createTournament(data) {
  const ref = await addDoc(collection(db, "tournaments"), { ...data, createdAt: serverTimestamp() });
  return ref.id;
}
export const updateTournament = (tid, patch) => updateDoc(doc(db, "tournaments", tid), patch);

export async function deleteTournament(tid) {
  for (const sub of ["players", "rounds"]) {
    const snap = await getDocs(collection(db, "tournaments", tid, sub));
    const batch = writeBatch(db);
    snap.docs.forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
  await deleteDoc(doc(db, "tournaments", tid));
}

/* ---------- players ---------- */
export const subscribePlayers = (tid, cb) =>
  onSnapshot(collection(db, "tournaments", tid, "players"), s => cb(mapDocs(s)));
export const addPlayer = (tid, name, rating) =>
  addDoc(collection(db, "tournaments", tid, "players"), { name, rating: +rating || 0 });
export async function addPlayersBulk(tid, list) {
  const batch = writeBatch(db);
  list.forEach(p => batch.set(doc(collection(db, "tournaments", tid, "players")), p));
  await batch.commit();
}
export const updatePlayer = (tid, pid, patch) => updateDoc(doc(db, "tournaments", tid, "players", pid), patch);
export const removePlayer = (tid, pid) => deleteDoc(doc(db, "tournaments", tid, "players", pid));

/* ---------- rounds / pairings ---------- */
export const subscribeRounds = (tid, cb) =>
  onSnapshot(query(collection(db, "tournaments", tid, "rounds"), orderBy("round")), s => cb(mapDocs(s)));
export const saveRound = (tid, round, pairings) =>
  setDoc(doc(db, "tournaments", tid, "rounds", rid(round)), { round, pairings });
