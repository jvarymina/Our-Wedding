// تهيئة Firebase (النسخة المجانية Spark)
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export * from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
export const app = initializeApp(window.APP_CONFIG.firebase);
export const db = getFirestore(app);
