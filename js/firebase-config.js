// STEP: paste your own Firebase web-app config below (Firebase Console > Project settings > Your apps)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyDPlLoYFRMSJy7l0sFtyl7hx1WmsEYejf0",
  authDomain: "chesstm-d09ca.firebaseapp.com",
  projectId: "chesstm-d09ca",
  storageBucket: "chesstm-d09ca.firebasestorage.app",
  messagingSenderId: "8158053910",
  appId: "1:8158053910:web:618aa7fd7fe54ba67a5737",
  measurementId: "G-GMJJV0HV6E"
};

// WhatsApp number for new ID requests (country code + number, no + or spaces)
export const WHATSAPP = "917637047059";

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
