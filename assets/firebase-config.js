// ============================================================
// আমাদের পণ্য — Firebase কনফিগারেশন
// ============================================================
// এখন Firebase বন্ধ আছে (null), তাই সাইট Demo মোডে চলবে
// (ডাটা ব্রাউজারের localStorage-এ থাকবে, শুধু এই ডিভাইসে)।
//
// আসল Firebase চালু করতে যা করবেন:
// 1. https://console.firebase.google.com -এ যান, প্রজেক্ট বানান/খুলুন।
// 2. Project settings (গিয়ার আইকন) → "Your apps" → Web app (</>) যোগ করুন।
// 3. Firebase যে firebaseConfig অবজেক্টটা দেখাবে, সেটা GitHub রিপোর
//    Settings → Secrets and variables → Actions-এ সিক্রেট হিসেবে রাখুন।
// 4. ডিপ্লয়ের সময় GitHub Actions সেই সিক্রেট থেকে আসল config বসিয়ে দেবে।
//    এই ফাইলে কখনো আসল config/কী লিখবেন না — রিপোতে শুধু প্লেসহোল্ডার থাকবে।
//    config-এর আকারটা এমন (শুধু প্লেসহোল্ডার, আসল মান নয়):
//
//    window.FIREBASE_CONFIG = {
//      apiKey: "YOUR_API_KEY",
//      authDomain: "YOUR_PROJECT.firebaseapp.com",
//      projectId: "YOUR_PROJECT",
//      storageBucket: "YOUR_PROJECT.appspot.com",
//      messagingSenderId: "YOUR_SENDER_ID",
//      appId: "YOUR_APP_ID"
//    };
//
// 5. Firebase console-এ Firestore Database চালু করুন এবং
//    Authentication → Sign-in method → Email/Password চালু করুন।
// 6. firestore.rules ফাইলের নিয়মগুলো Firestore → Rules-এ বসিয়ে Publish করুন।
// 7. সাইটের Admin পেজে প্রথমবার পাসওয়ার্ড সেট করুন, তারপর
//    Admin থেকে "Seed to Firestore" চালিয়ে ডেমো পণ্যগুলো আপলোড করুন।
//
// মনে রাখুন: আসল নিরাপত্তা দেয় firestore.rules + Firebase Auth +
// API key-এর domain restriction। তবু আসল config কখনো GitHub কোডে
// বসাবেন না — শুধু GitHub Actions সিক্রেট থেকে ডিপ্লয়ে বসবে।
// ============================================================

window.FIREBASE_CONFIG = null;

// অ্যাডমিন ইমেইল — Firebase Authentication-এ এই ইমেইল দিয়েই
// অ্যাডমিন অ্যাকাউন্ট তৈরি হবে। firestore.rules-এও একই ইমেইল আছে;
// বদলালে দুই জায়গাতেই বদলাতে হবে।
window.ADMIN_EMAIL = 'admin@amaderponno.shop';
