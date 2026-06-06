// Replace this with your actual Firebase Project Configuration
// You can get this from Firebase Console -> Project Settings -> General -> Web Apps
const firebaseConfig = {
  apiKey: "AIzaSyDiEufDNfMxjY632Lxy85ULXrqX-pqSmyU",
  authDomain: "government-portal-b7ae3.firebaseapp.com",
  projectId: "government-portal-b7ae3",
  storageBucket: "government-portal-b7ae3.firebasestorage.app",
  messagingSenderId: "413484150125",
  appId: "1:413484150125:web:9ee592e34b6343a83dfe64",
  measurementId: "G-KB21QGDZZ3"
};

// Initialize Firebase
let db, auth, storage;

try {
    if (firebaseConfig.apiKey !== "YOUR_API_KEY") {
        firebase.initializeApp(firebaseConfig);
        db = firebase.firestore();
        auth = firebase.auth();
        storage = firebase.storage();
        console.log("Firebase initialized successfully.");
    } else {
        console.warn("FIREBASE CONFIG MISSING! Please add your config in firebase-config.js.");
        // We will handle the missing config gracefully in app.js
    }
} catch (e) {
    console.error("Firebase initialization error", e);
}
