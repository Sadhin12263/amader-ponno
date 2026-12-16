// ============================================================
// আমাদের পণ্য — ডাটা লেয়ার (window.DB)
// ============================================================
// এই ফাইলটাই সাইটের সব ডাটা সামলায়। দুইভাবে চলতে পারে:
// 1) Demo মোড: Firebase কনফিগ না থাকলে ডাটা থাকে ব্রাউজারের
//    localStorage-এ (কী: 'ap_db_v1')। শুধু এই ডিভাইসে কাজ করে।
// 2) Firebase মোড: assets/firebase-config.js-এ আসল config বসালে
//    ডাটা Firestore-এ যায়, সব ডিভাইসে একই ডাটা দেখা যায়।
//
// সাইটের বাকি কোড শুধু window.DB-এর ফাংশন ডাকবে —
// ভেতরে Demo নাকি Firebase, তা জানার দরকার নেই।
// সব ফাংশন async (Promise ফেরত দেয়), তাই await দিয়ে ডাকুন:
//   await DB.init();
//   const products = await DB.getProducts();
// ============================================================

(function () {
  'use strict';

  // ---------- ধ্রুবক (Constants) ----------
  var DB_KEY = 'ap_db_v1';            // Demo ডাটাবেসের localStorage কী
  var CRED_KEY = 'ap_admin_cred';     // Demo অ্যাডমিন পাসওয়ার্ডের হ্যাশ
  var VISITOR_KEY = 'ap_visitor';     // ভিজিটর আইডি
  var ADMIN_FLAG_KEY = 'ap_admin_created'; // Firebase-এ অ্যাডমিন তৈরি হয়েছে কিনা
  var ADMIN_SESSION_KEY = 'ap_admin_session'; // Demo মোডে লগইন সেশন
  var VISIT_SESSION_KEY = 'ap_visit_recorded'; // এক সেশনে একবার ভিজিট গণনা
  var FIREBASE_VERSION = '10.12.2';
  var ORDER_STATUSES = ['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
  var DEFAULT_COUPONS = [{ code: 'FIRST100', amount: 100, minOrder: 1000, active: true, expiry: null }];

  // ---------- অবস্থা (State) ----------
  var mode = 'demo';        // 'demo' অথবা 'firebase'
  var fbDb = null;          // Firestore হ্যান্ডল
  var fbAuth = null;        // Auth হ্যান্ডল
  var fbUser = null;        // বর্তমান Firebase ব্যবহারকারী
  var initialized = false;

  // ---------- ছোট সাহায্যকারী ফাংশন ----------

  function nowISO() { return new Date().toISOString(); }

  function todayKey(d) {
    var dt = d || new Date();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var day = String(dt.getDate()).padStart(2, '0');
    return dt.getFullYear() + '-' + m + '-' + day;
  }

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  // SHA-256 হ্যাশ (crypto.subtle থাকলে), না থাকলে সহজ ফলব্যাক হ্যাশ।
  // ফোন নম্বরের হ্যাশ ও Demo পাসওয়ার্ড — দুই জায়গাতেই ব্যবহার হয়।
  async function sha256Hex(text) {
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        var buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
        return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
      }
    } catch (e) { /* ফলব্যাকে যান */ }
    return simpleHash(String(text));
  }

  // crypto.subtle না থাকলে (যেমন file://) ব্যবহারের সহজ হ্যাশ।
  // এটি শুধু Demo মোডের জন্য; আসল নিরাপত্তা Firebase Auth দেয়।
  function simpleHash(text) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 'fb' + (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
  }

  // ফোন নম্বর থেকে শুধু সংখ্যা নিয়ে হ্যাশ বানায়।
  // অর্ডার ট্র্যাকিংয়ে আসল নম্বর না রেখে এই হ্যাশ মেলানো হয়।
  // +880 দিয়ে লিখলেও (8801...) যাতে 01...-এর সাথে মেলে,
  // দেশের কোড 880 থাকলে তা 0 দিয়ে বদলে স্বাভাবিক করা হয়।
  async function phoneHash(phone) {
    var digits = String(phone || '').replace(/\D/g, '');
    if (digits.length === 13 && digits.indexOf('880') === 0) digits = '0' + digits.slice(3);
    return sha256Hex(digits);
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('স্ক্রিপ্ট লোড করা যায়নি: ' + src)); };
      document.head.appendChild(s);
    });
  }

  // Firebase কল ব্যর্থ হলে বাংলায় বন্ধুসুলভ ত্রুটি ছোড়ে।
  function fbError(e, msg) {
    console.error('[DB]', e);
    return new Error(msg || 'ডাটা লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।');
  }

  // রিভিউ থেকে পণ্যের রেটিং ও রিভিউ সংখ্যা হিসাব করে।
  // অনুমোদিত (approved !== false) রিভিউ থাকলে সেটাই প্রাধান্য পায়,
  // না থাকলে সিডের মান থাকে।
  function withComputedRating(product, allReviews) {
    var mine = (allReviews || []).filter(function (r) {
      return r.productId === product.id && r.approved !== false;
    });
    var p = clone(product);
    if (mine.length > 0) {
      var sum = mine.reduce(function (a, r) { return a + (Number(r.rating) || 0); }, 0);
      p.rating = Math.round((sum / mine.length) * 10) / 10;
      p.reviewCount = mine.length;
    }
    return p;
  }

  // ---------- Demo ব্যাকএন্ড (localStorage) ----------

  // SEED থেকে Demo ডাটাবেসের প্রথম রূপ বানায়।
  // পণ্যের ভেতরের reviews/qna আলাদা তালিকায় ছড়িয়ে দেওয়া হয়।
  function buildDemoFromSeed() {
    var seed = window.SEED || { settings: {}, categories: [], products: [] };
    var products = [], reviews = [], qna = [];
    (seed.products || []).forEach(function (p) {
      var copy = clone(p);
      (copy.reviews || []).forEach(function (r) {
        var rev = clone(r);
        rev.productId = p.id;
        if (rev.approved === undefined) rev.approved = true;
        reviews.push(rev);
      });
      (copy.qna || []).forEach(function (q) {
        var item = clone(q);
        item.productId = p.id;
        qna.push(item);
      });
      delete copy.reviews;
      delete copy.qna;
      products.push(copy);
    });
    return {
      products: products,
      categories: clone(seed.categories || []),
      settings: clone(seed.settings || {}),
      privateSettings: {},
      orders: [],
      orderStatus: {},
      reviews: reviews,
      qna: qna,
      coupons: clone(DEFAULT_COUPONS),
      leads: [],
      stats: { visits: {}, searches: [] },
      blocklist: [],
      orderSeq: 0,
      seeded: true,
      seedVersion: (window.SEED && window.SEED.seedVersion) || 1
    };
  }

  function loadDemo() {
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) {
        var db = JSON.parse(raw);
        if (db && db.seeded) {
          // সিডের নতুন সংস্করণ এলে পণ্য/ক্যাটাগরি/রিভিউ হালনাগাদ হয়,
          // কিন্তু অর্ডার, কার্টের হিসাব আর অ্যাডমিনের সেটিংস অক্ষত থাকে।
          var want = (window.SEED && window.SEED.seedVersion) || 1;
          if ((db.seedVersion || 1) !== want) {
            var fresh = buildDemoFromSeed();
            db.products = fresh.products;
            db.categories = fresh.categories;
            db.reviews = fresh.reviews;
            db.qna = fresh.qna;
            db.seedVersion = want;
            saveDemo(db);
          }
          return db;
        }
      }
    } catch (e) { console.warn('[DB] Demo ডাটা পড়া যায়নি, নতুন করে সিড করা হচ্ছে।', e); }
    var fresh = buildDemoFromSeed();
    saveDemo(fresh);
    return fresh;
  }

  function saveDemo(db) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); }
    catch (e) { console.error('[DB] Demo ডাটা সংরক্ষণ করা যায়নি।', e); }
  }

  function ensureVisitor() {
    try {
      var v = localStorage.getItem(VISITOR_KEY);
      if (!v) { v = uid('v'); localStorage.setItem(VISITOR_KEY, v); }
      return v;
    } catch (e) { return 'v-unknown'; }
  }

  // ---------- Firebase চালু করা ----------

  async function initFirebase() {
    var base = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
    await loadScript(base + 'firebase-app-compat.js');
    await loadScript(base + 'firebase-firestore-compat.js');
    await loadScript(base + 'firebase-auth-compat.js');
    if (!window.firebase) throw new Error('Firebase লোড হয়নি।');
    if (!window.firebase.apps || window.firebase.apps.length === 0) {
      window.firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    fbDb = window.firebase.firestore();
    fbAuth = window.firebase.auth();
    // লগইন অবস্থা জানতে প্রথম onAuthStateChanged পর্যন্ত অপেক্ষা করুন
    await new Promise(function (resolve) {
      var unsub = fbAuth.onAuthStateChanged(function (user) {
        fbUser = user;
        unsub();
        resolve();
      });
    });
    fbAuth.onAuthStateChanged(function (user) { fbUser = user; });
  }

  // Firestore ডকুমেন্টকে সাধারণ অবজেক্টে রূপান্তর (id সহ)
  function docToObj(doc) {
    var data = doc.data() || {};
    data.id = doc.id;
    return data;
  }

  async function fbGetAll(collection) {
    var snap = await fbDb.collection(collection).get();
    var out = [];
    snap.forEach(function (d) { out.push(docToObj(d)); });
    return out;
  }

  // ---------- মূল DB অবজেক্ট ----------
  var DB = {};
  DB.ORDER_STATUSES = ORDER_STATUSES;

  // সাইট শুরুর সময় একবার ডাকুন। Firebase config থাকলে
  // Firebase মোড, না থাকলে Demo মোড বেছে নেয়।
  DB.init = async function () {
    if (initialized) return mode;
    ensureVisitor();
    if (window.FIREBASE_CONFIG) {
      try {
        await initFirebase();
        mode = 'firebase';
      } catch (e) {
        console.error('[DB] Firebase চালু করা যায়নি, Demo মোডে যাচ্ছি।', e);
        mode = 'demo';
        loadDemo();
      }
    } else {
      mode = 'demo';
      loadDemo();
    }
    initialized = true;
    return mode;
  };

  // Firebase মোডে আছে কিনা (await করলেও চলবে, সরাসরি পড়লেও চলবে)
  DB.isFirebase = function () { return mode === 'firebase'; };

  DB.phoneHash = phoneHash;

  // ---------- পণ্য ও ক্যাটাগরি ----------

  DB.getProducts = async function () {
    if (mode === 'firebase') {
      try {
        var products = await fbGetAll('products');
        var reviews = await fbGetAll('reviews');
        return products.map(function (p) { return withComputedRating(p, reviews); });
      } catch (e) { throw fbError(e, 'পণ্যের তালিকা লোড করা যায়নি। আবার চেষ্টা করুন।'); }
    }
    var db = loadDemo();
    return db.products.map(function (p) { return withComputedRating(p, db.reviews); });
  };

  DB.getProduct = async function (id) {
    if (mode === 'firebase') {
      try {
        var doc = await fbDb.collection('products').doc(id).get();
        if (!doc.exists) return null;
        var reviews = await DB.listReviews(id);
        return withComputedRating(docToObj(doc), reviews);
      } catch (e) { throw fbError(e, 'পণ্যটি লোড করা যায়নি।'); }
    }
    var db = loadDemo();
    var found = db.products.filter(function (p) { return p.id === id; })[0];
    return found ? withComputedRating(found, db.reviews) : null;
  };

  DB.getCategories = async function () {
    if (mode === 'firebase') {
      try { return await fbGetAll('categories'); }
      catch (e) { throw fbError(e, 'ক্যাটাগরি লোড করা যায়নি।'); }
    }
    return clone(loadDemo().categories);
  };

  DB.saveProduct = async function (p) {
    var product = clone(p || {});
    if (!product.id) product.id = uid('p');
    if (!product.createdAt) product.createdAt = nowISO();
    delete product.reviews;
    delete product.qna;
    if (mode === 'firebase') {
      try {
        await fbDb.collection('products').doc(product.id).set(product, { merge: true });
        return product;
      } catch (e) { throw fbError(e, 'পণ্য সংরক্ষণ করা যায়নি। অ্যাডমিন লগইন আছে কিনা দেখুন।'); }
    }
    var db = loadDemo();
    var idx = db.products.findIndex(function (x) { return x.id === product.id; });
    if (idx >= 0) db.products[idx] = Object.assign({}, db.products[idx], product);
    else db.products.push(product);
    saveDemo(db);
    return product;
  };

  DB.deleteProduct = async function (id) {
    if (mode === 'firebase') {
      try { await fbDb.collection('products').doc(id).delete(); return true; }
      catch (e) { throw fbError(e, 'পণ্য মোছা যায়নি।'); }
    }
    var db = loadDemo();
    db.products = db.products.filter(function (p) { return p.id !== id; });
    saveDemo(db);
    return true;
  };

  DB.saveCategory = async function (c) {
    var cat = clone(c || {});
    if (!cat.id) cat.id = uid('cat');
    if (mode === 'firebase') {
      try { await fbDb.collection('categories').doc(cat.id).set(cat, { merge: true }); return cat; }
      catch (e) { throw fbError(e, 'ক্যাটাগরি সংরক্ষণ করা যায়নি।'); }
    }
    var db = loadDemo();
    var idx = db.categories.findIndex(function (x) { return x.id === cat.id; });
    if (idx >= 0) db.categories[idx] = Object.assign({}, db.categories[idx], cat);
    else db.categories.push(cat);
    saveDemo(db);
    return cat;
  };

  DB.deleteCategory = async function (id) {
    if (mode === 'firebase') {
      try { await fbDb.collection('categories').doc(id).delete(); return true; }
      catch (e) { throw fbError(e, 'ক্যাটাগরি মোছা যায়নি।'); }
    }
    var db = loadDemo();
    db.categories = db.categories.filter(function (c) { return c.id !== id; });
    saveDemo(db);
    return true;
  };

  // ---------- সেটিংস ----------
  // দুই ভাগে থাকে:
  //  settings/public  — ক্রেতাদের দেখানোর তথ্য (পেমেন্ট নম্বর, WhatsApp,
  //                     ডেলিভারি চার্জ)। সবাই পড়তে পারে, বদলায় শুধু অ্যাডমিন।
  //                     আসল নম্বর থাকে Firestore-এ, GitHub কোডে নয়।
  //  settings/private — গোপন তথ্য (নোট, সাপ্লায়ারের যোগাযোগ, টোকেন)।
  //                     শুধু লগইন করা অ্যাডমিন পড়তে/লিখতে পারে।

  DB.getSettings = async function () {
    var defaults = clone((window.SEED && window.SEED.settings) || {});
    if (mode === 'firebase') {
      try {
        var doc = await fbDb.collection('settings').doc('public').get();
        if (doc.exists) return Object.assign(defaults, doc.data());
        return defaults;
      } catch (e) { throw fbError(e, 'সেটিংস লোড করা যায়নি।'); }
    }
    return Object.assign(defaults, clone(loadDemo().settings));
  };

  DB.saveSettings = async function (patch) {
    if (mode === 'firebase') {
      try {
        await fbDb.collection('settings').doc('public').set(patch || {}, { merge: true });
        return DB.getSettings();
      } catch (e) { throw fbError(e, 'সেটিংস সংরক্ষণ করা যায়নি। অ্যাডমিন লগইন আছে কিনা দেখুন।'); }
    }
    var db = loadDemo();
    db.settings = Object.assign({}, db.settings, patch || {});
    saveDemo(db);
    return clone(db.settings);
  };

  // গোপন সেটিংস — শুধু অ্যাডমিন প্যানেল থেকে ডাকুন, স্টোরফ্রন্ট থেকে নয়।
  DB.getPrivateSettings = async function () {
    if (mode === 'firebase') {
      try {
        var doc = await fbDb.collection('settings').doc('private').get();
        return doc.exists ? doc.data() : {};
      } catch (e) { throw fbError(e, 'গোপন সেটিংস লোড করা যায়নি। অ্যাডমিন লগইন আছে কিনা দেখুন।'); }
    }
    return clone(loadDemo().privateSettings || {});
  };

  DB.savePrivateSettings = async function (patch) {
    if (mode === 'firebase') {
      try {
        await fbDb.collection('settings').doc('private').set(patch || {}, { merge: true });
        return DB.getPrivateSettings();
      } catch (e) { throw fbError(e, 'গোপন সেটিংস সংরক্ষণ করা যায়নি। অ্যাডমিন লগইন আছে কিনা দেখুন।'); }
    }
    var db = loadDemo();
    db.privateSettings = Object.assign({}, db.privateSettings || {}, patch || {});
    saveDemo(db);
    return clone(db.privateSettings);
  };

  // ---------- অর্ডার ----------

  // অর্ডারের আইটেম থেকে পণ্যের আইডি ও পরিমাণ বের করে
  function itemProductId(item) { return item.productId || item.id; }
  function itemQty(item) { return Number(item.qty || item.quantity || 1) || 1; }

  // নতুন অর্ডার তৈরি করে: আইডি দেয়, স্টক কমায়,
  // ট্র্যাকিংয়ের জন্য orderStatus-এ ফোন হ্যাশসহ এন্ট্রি রাখে।
  DB.createOrder = async function (order) {
    var o = clone(order || {});
    var phone = (o.customer && o.customer.phone) || o.phone || '';
    var hash = await phoneHash(phone);
    var ts = nowISO();
    o.status = o.status || 'pending';
    o.createdAt = ts;
    o.updatedAt = ts;
    o.items = o.items || [];
    o.total = Number(o.total) || 0;
    o.phoneHash = hash;
    // "আমার অর্ডার" পেজের জন্য পাবলিক-নিরাপদ সারসংক্ষেপ (নাম/ঠিকানা ছাড়া)
    var statusSummary = {
      phoneHash: hash, status: o.status, total: o.total,
      subtotal: Number(o.subtotal) || 0, delivery: Number(o.delivery) || 0, discount: Number(o.discount) || 0,
      paymentMethod: (o.payment && o.payment.method) || 'cod',
      items: o.items.map(function (it) {
        return { productId: itemProductId(it), name: it.name || '', price: Number(it.price) || 0, qty: itemQty(it), image: it.image || '' };
      }),
      createdAt: ts, updatedAt: ts
    };

    if (mode === 'firebase') {
      try {
        // সময়ভিত্তিক আইডি; আগে থেকে থাকলে এক বাড়িয়ে আবার দেখে
        var seq = Date.now();
        var id = 'AP-' + String(seq).slice(-6);
        var existing = await fbDb.collection('orders').doc(id).get();
        while (existing.exists) {
          seq += 1;
          id = 'AP-' + String(seq).slice(-6);
          existing = await fbDb.collection('orders').doc(id).get();
        }
        o.id = id;
        var statusDoc = Object.assign({ id: id }, statusSummary);
        // যেসব পণ্য Firestore-এ আছে, সেগুলোর স্টক কমানো হবে
        var batch = fbDb.batch();
        batch.set(fbDb.collection('orders').doc(id), o);
        batch.set(fbDb.collection('orderStatus').doc(id), statusDoc);
        // ফোন নম্বর দিয়ে "আমার অর্ডার" খোঁজার ইনডেক্স (শুধু অর্ডার আইডির তালিকা)
        batch.set(fbDb.collection('orderIndex').doc(hash),
          { orderIds: window.firebase.firestore.FieldValue.arrayUnion(id) }, { merge: true });
        var FieldValue = window.firebase.firestore.FieldValue;
        for (var i = 0; i < o.items.length; i++) {
          var pid = itemProductId(o.items[i]);
          if (!pid) continue;
          var pdoc = await fbDb.collection('products').doc(pid).get();
          if (pdoc.exists) {
            batch.update(fbDb.collection('products').doc(pid), {
              stock: FieldValue.increment(-itemQty(o.items[i])),
              soldCount: FieldValue.increment(itemQty(o.items[i]))
            });
          }
        }
        await batch.commit();
        return o;
      } catch (e) { throw fbError(e, 'অর্ডার দেওয়া যায়নি। আবার চেষ্টা করুন, অথবা WhatsApp-এ অর্ডার করুন।'); }
    }

    var db = loadDemo();
    db.orderSeq = (db.orderSeq || 0) + 1;
    o.id = 'AP-' + (1000 + db.orderSeq);
    db.orders.push(o);
    db.orderStatus[o.id] = Object.assign({ id: o.id }, statusSummary);
    o.items.forEach(function (item) {
      var pid = itemProductId(item);
      var prod = db.products.filter(function (p) { return p.id === pid; })[0];
      if (prod) {
        prod.stock = Math.max(0, (Number(prod.stock) || 0) - itemQty(item));
        prod.soldCount = (Number(prod.soldCount) || 0) + itemQty(item);
      }
    });
    saveDemo(db);
    return clone(o);
  };

  // অর্ডার আইডি + ফোন নম্বর মিললে স্ট্যাটাস ফেরত দেয়, নাহলে null।
  DB.getOrderStatus = async function (orderId, phone) {
    var hash = await phoneHash(phone);
    var entry = null;
    if (mode === 'firebase') {
      try {
        var doc = await fbDb.collection('orderStatus').doc(String(orderId || '')).get();
        if (doc.exists) entry = doc.data();
      } catch (e) { throw fbError(e, 'অর্ডারের অবস্থা জানা যায়নি। আবার চেষ্টা করুন।'); }
    } else {
      entry = loadDemo().orderStatus[String(orderId || '')] || null;
    }
    if (!entry || entry.phoneHash !== hash) return null;
    return { status: entry.status, total: entry.total, createdAt: entry.createdAt, updatedAt: entry.updatedAt };
  };

  // ---------- আমার অর্ডার (কাস্টমারের নিজের অর্ডার তালিকা) ----------
  // ফেরত দেয়: [{id, createdAt, status, total, subtotal, delivery, discount,
  //   paymentMethod, items:[{productId,name,price,qty,image}]}] — নতুন আগে।
  function normalizeMyOrder(src) {
    if (!src) return null;
    return {
      id: src.id,
      createdAt: src.createdAt || '',
      status: src.status || 'pending',
      total: Number(src.total) || 0,
      subtotal: Number(src.subtotal) || 0,
      delivery: Number(src.delivery) || 0,
      discount: Number(src.discount) || 0,
      paymentMethod: src.paymentMethod || (src.payment && src.payment.method) || 'cod',
      items: (src.items || []).map(function (it) {
        return { productId: itemProductId(it), name: it.name || '', price: Number(it.price) || 0, qty: itemQty(it), image: it.image || '' };
      })
    };
  }
  function sortNewest(list) {
    return list.filter(Boolean).sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  }

  // ফোন নম্বর দিয়ে কাস্টমারের সব অর্ডার (হ্যাশ মিলিয়ে, নম্বর কোথাও পাঠানো হয় না)।
  DB.listMyOrders = async function (phone) {
    var hash = await phoneHash(phone);
    if (mode === 'firebase') {
      try {
        var idx = await fbDb.collection('orderIndex').doc(hash).get();
        var ids = (idx.exists && idx.data().orderIds) || [];
        var out = [];
        for (var i = 0; i < ids.length; i++) {
          var doc = await fbDb.collection('orderStatus').doc(ids[i]).get();
          if (doc.exists && doc.data().phoneHash === hash) out.push(normalizeMyOrder(docToObj(doc)));
        }
        return sortNewest(out);
      } catch (e) { throw fbError(e, 'আপনার অর্ডার লোড করা যায়নি। আবার চেষ্টা করুন।'); }
    }
    var db = loadDemo();
    var mine = db.orders.filter(function (o) {
      var st = db.orderStatus[o.id];
      return st && st.phoneHash === hash;
    });
    return sortNewest(clone(mine).map(normalizeMyOrder));
  };

  // এই ডিভাইসে সেভ করা অর্ডার আইডিগুলোর বিবরণ (ফোন লাগে না — নিজের ডিভাইস)।
  DB.getOrdersByIds = async function (ids) {
    var wanted = (ids || []).map(String);
    if (!wanted.length) return [];
    if (mode === 'firebase') {
      try {
        var out = [];
        for (var i = 0; i < wanted.length; i++) {
          var doc = await fbDb.collection('orderStatus').doc(wanted[i]).get();
          if (doc.exists) out.push(normalizeMyOrder(docToObj(doc)));
        }
        return sortNewest(out);
      } catch (e) { throw fbError(e, 'আপনার অর্ডার লোড করা যায়নি। আবার চেষ্টা করুন।'); }
    }
    var db = loadDemo();
    var mine = db.orders.filter(function (o) { return wanted.indexOf(String(o.id)) !== -1; });
    return sortNewest(clone(mine).map(normalizeMyOrder));
  };

  DB.listOrders = async function () {
    if (mode === 'firebase') {
      try {
        var orders = await fbGetAll('orders');
        return orders.sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
      } catch (e) { throw fbError(e, 'অর্ডারের তালিকা লোড করা যায়নি। অ্যাডমিন লগইন আছে কিনা দেখুন।'); }
    }
    return clone(loadDemo().orders).sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  };

  // অর্ডার বদলায়; স্ট্যাটাস বদলালে ট্র্যাকিং এন্ট্রিও বদলে যায়।
  DB.updateOrder = async function (id, patch) {
    var p = clone(patch || {});
    p.updatedAt = nowISO();
    if (mode === 'firebase') {
      try {
        await fbDb.collection('orders').doc(id).update(p);
        if (p.status) {
          await fbDb.collection('orderStatus').doc(id).update({ status: p.status, updatedAt: p.updatedAt });
        }
        var doc = await fbDb.collection('orders').doc(id).get();
        return doc.exists ? docToObj(doc) : null;
      } catch (e) { throw fbError(e, 'অর্ডার আপডেট করা যায়নি।'); }
    }
    var db = loadDemo();
    var order = db.orders.filter(function (o) { return o.id === id; })[0];
    if (!order) return null;
    Object.assign(order, p);
    if (p.status && db.orderStatus[id]) {
      db.orderStatus[id].status = p.status;
      db.orderStatus[id].updatedAt = p.updatedAt;
    }
    saveDemo(db);
    return clone(order);
  };

  // ---------- কুপন ----------

  // স্টোরফ্রন্টের জন্য: শুধু চালু (active) কুপন। Firestore রুলসও
  // পাবলিক পড়া শুধু active কুপনেই সীমাবদ্ধ রাখে।
  DB.getCoupons = async function () {
    if (mode === 'firebase') {
      try {
        var snap = await fbDb.collection('coupons').where('active', '==', true).get();
        var coupons = [];
        snap.forEach(function (d) { coupons.push(docToObj(d)); });
        return coupons.length ? coupons : clone(DEFAULT_COUPONS);
      } catch (e) { throw fbError(e, 'কুপন লোড করা যায়নি।'); }
    }
    var db = loadDemo();
    var all = db.coupons && db.coupons.length ? db.coupons : DEFAULT_COUPONS;
    return clone(all.filter(function (c) { return c.active !== false; }));
  };

  // অ্যাডমিনের জন্য: সব কুপন (বন্ধগুলোসহ)।
  DB.getAllCoupons = async function () {
    if (mode === 'firebase') {
      try {
        var coupons = await fbGetAll('coupons');
        return coupons.length ? coupons : clone(DEFAULT_COUPONS);
      } catch (e) { throw fbError(e, 'কুপন লোড করা যায়নি।'); }
    }
    var db = loadDemo();
    return clone(db.coupons && db.coupons.length ? db.coupons : DEFAULT_COUPONS);
  };

  DB.saveCoupon = async function (c) {
    var coupon = clone(c || {});
    coupon.code = String(coupon.code || '').trim().toUpperCase();
    if (!coupon.code) throw new Error('কুপনের কোড দিন।');
    if (coupon.active === undefined) coupon.active = true;
    if (coupon.expiry === undefined) coupon.expiry = null;
    if (mode === 'firebase') {
      try { await fbDb.collection('coupons').doc(coupon.code).set(coupon, { merge: true }); return coupon; }
      catch (e) { throw fbError(e, 'কুপন সংরক্ষণ করা যায়নি।'); }
    }
    var db = loadDemo();
    var idx = db.coupons.findIndex(function (x) { return x.code === coupon.code; });
    if (idx >= 0) db.coupons[idx] = Object.assign({}, db.coupons[idx], coupon);
    else db.coupons.push(coupon);
    saveDemo(db);
    return coupon;
  };

  DB.deleteCoupon = async function (code) {
    var c = String(code || '').trim().toUpperCase();
    if (mode === 'firebase') {
      try { await fbDb.collection('coupons').doc(c).delete(); return true; }
      catch (e) { throw fbError(e, 'কুপন মোছা যায়নি।'); }
    }
    var db = loadDemo();
    db.coupons = db.coupons.filter(function (x) { return x.code !== c; });
    saveDemo(db);
    return true;
  };

  // ---------- রিভিউ ----------

  DB.addReview = async function (r) {
    var rev = clone(r || {});
    if (!rev.id) rev.id = uid('r');
    rev.rating = Math.min(5, Math.max(1, Number(rev.rating) || 5));
    rev.date = rev.date || todayKey();
    rev.createdAt = rev.createdAt || nowISO();
    if (rev.helpful === undefined) rev.helpful = 0;
    if (rev.verified === undefined) rev.verified = false;
    if (rev.approved === undefined) rev.approved = false; // অ্যাডমিন অনুমোদন দিলে দেখাবে
    if (mode === 'firebase') {
      try { await fbDb.collection('reviews').doc(rev.id).set(rev); return rev; }
      catch (e) { throw fbError(e, 'রিভিউ দেওয়া যায়নি। আবার চেষ্টা করুন।'); }
    }
    var db = loadDemo();
    db.reviews.push(rev);
    saveDemo(db);
    return clone(rev);
  };

  // পণ্যের পেজের জন্য: শুধু অনুমোদিত (approved) রিভিউ।
  // Firestore রুলসও পাবলিক পড়া শুধু approved রিভিউতেই সীমাবদ্ধ রাখে।
  DB.listReviews = async function (productId) {
    var all;
    if (mode === 'firebase') {
      try {
        var q = fbDb.collection('reviews').where('approved', '==', true);
        if (productId) q = q.where('productId', '==', productId);
        var snap = await q.get();
        all = [];
        snap.forEach(function (d) { all.push(docToObj(d)); });
      } catch (e) { throw fbError(e, 'রিভিউ লোড করা যায়নি।'); }
    } else {
      all = clone(loadDemo().reviews).filter(function (r) { return r.approved === true; });
      if (productId) all = all.filter(function (r) { return r.productId === productId; });
    }
    return all.sort(function (a, b) { return String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')); });
  };

  // অ্যাডমিনের জন্য: সব রিভিউ (অপেক্ষমাণসহ)। Firebase মোডে অ্যাডমিন
  // লগইন থাকলেই রুলস এই পড়া অনুমোদন করে।
  DB.listAllReviews = async function () {
    var all;
    if (mode === 'firebase') {
      try { all = await fbGetAll('reviews'); }
      catch (e) { throw fbError(e, 'রিভিউ লোড করা যায়নি।'); }
    } else {
      all = clone(loadDemo().reviews);
    }
    return all.sort(function (a, b) { return String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')); });
  };

  // রিভিউ অনুমোদন/উত্তর দেওয়ার জন্য: patch = { approved, reply }
  DB.moderateReview = async function (id, patch) {
    var p = clone(patch || {});
    if (mode === 'firebase') {
      try {
        await fbDb.collection('reviews').doc(id).update(p);
        var doc = await fbDb.collection('reviews').doc(id).get();
        return doc.exists ? docToObj(doc) : null;
      } catch (e) { throw fbError(e, 'রিভিউ আপডেট করা যায়নি।'); }
    }
    var db = loadDemo();
    var rev = db.reviews.filter(function (r) { return r.id === id; })[0];
    if (!rev) return null;
    Object.assign(rev, p);
    saveDemo(db);
    return clone(rev);
  };

  DB.deleteReview = async function (id) {
    if (mode === 'firebase') {
      try { await fbDb.collection('reviews').doc(id).delete(); return true; }
      catch (e) { throw fbError(e, 'রিভিউ মোছা যায়নি।'); }
    }
    var db = loadDemo();
    db.reviews = db.reviews.filter(function (r) { return r.id !== id; });
    saveDemo(db);
    return true;
  };

  // ---------- প্রশ্ন-উত্তর (Q&A) ----------

  DB.addQna = async function (q) {
    var item = clone(q || {});
    if (!item.id) item.id = uid('q');
    item.date = item.date || todayKey();
    item.createdAt = item.createdAt || nowISO();
    if (item.a === undefined) item.a = '';
    if (mode === 'firebase') {
      try { await fbDb.collection('qna').doc(item.id).set(item); return item; }
      catch (e) { throw fbError(e, 'প্রশ্ন পাঠানো যায়নি। আবার চেষ্টা করুন।'); }
    }
    var db = loadDemo();
    db.qna.push(item);
    saveDemo(db);
    return clone(item);
  };

  DB.listQna = async function (productId) {
    var all;
    if (mode === 'firebase') {
      try {
        if (productId) {
          var snap = await fbDb.collection('qna').where('productId', '==', productId).get();
          all = [];
          snap.forEach(function (d) { all.push(docToObj(d)); });
        } else {
          all = await fbGetAll('qna');
        }
      } catch (e) { throw fbError(e, 'প্রশ্নোত্তর লোড করা যায়নি।'); }
    } else {
      all = clone(loadDemo().qna);
      if (productId) all = all.filter(function (x) { return x.productId === productId; });
    }
    return all.sort(function (a, b) { return String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')); });
  };

  DB.answerQna = async function (id, answer) {
    var patch = { a: String(answer || ''), answeredAt: nowISO() };
    if (mode === 'firebase') {
      try {
        await fbDb.collection('qna').doc(id).update(patch);
        var doc = await fbDb.collection('qna').doc(id).get();
        return doc.exists ? docToObj(doc) : null;
      } catch (e) { throw fbError(e, 'উত্তর সংরক্ষণ করা যায়নি।'); }
    }
    var db = loadDemo();
    var item = db.qna.filter(function (x) { return x.id === id; })[0];
    if (!item) return null;
    Object.assign(item, patch);
    saveDemo(db);
    return clone(item);
  };

  // ---------- ভিজিট ও সার্চ পরিসংখ্যান ----------

  // প্রতি ব্রাউজার সেশনে একবারই ভিজিট গণনা হয়।
  DB.recordVisit = async function () {
    try {
      if (sessionStorage.getItem(VISIT_SESSION_KEY)) return false;
      sessionStorage.setItem(VISIT_SESSION_KEY, '1');
    } catch (e) { /* sessionStorage না থাকলেও গণনা চলবে */ }
    var key = todayKey();
    if (mode === 'firebase') {
      try {
        var FieldValue = window.firebase.firestore.FieldValue;
        await fbDb.collection('stats').doc('visits_' + key).set(
          { date: key, count: FieldValue.increment(1) }, { merge: true }
        );
        return true;
      } catch (e) { console.warn('[DB] ভিজিট গণনা করা যায়নি।', e); return false; }
    }
    var db = loadDemo();
    db.stats.visits[key] = (db.stats.visits[key] || 0) + 1;
    saveDemo(db);
    return true;
  };

  DB.recordSearch = async function (term, resultCount) {
    var entry = { term: String(term || ''), results: Number(resultCount) || 0, at: nowISO() };
    if (mode === 'firebase') {
      try { await fbDb.collection('searches').add(entry); return entry; }
      catch (e) { console.warn('[DB] সার্চ লগ রাখা যায়নি।', e); return entry; }
    }
    var db = loadDemo();
    db.stats.searches.push(entry);
    if (db.stats.searches.length > 200) db.stats.searches = db.stats.searches.slice(-200);
    saveDemo(db);
    return entry;
  };

  // আজ / ৭ দিন / ৩০ দিনের ভিজিট ও সাম্প্রতিক সার্চ ফেরত দেয়।
  DB.getStats = async function () {
    var visits = {};
    var searches = [];
    if (mode === 'firebase') {
      try {
        var jobs = [];
        for (var i = 0; i < 30; i++) {
          var d = new Date();
          d.setDate(d.getDate() - i);
          (function (key) {
            jobs.push(fbDb.collection('stats').doc('visits_' + key).get().then(function (doc) {
              if (doc.exists) visits[key] = Number(doc.data().count) || 0;
            }));
          })(todayKey(d));
        }
        await Promise.all(jobs);
        var snap = await fbDb.collection('searches').orderBy('at', 'desc').limit(50).get();
        snap.forEach(function (doc) { searches.push(docToObj(doc)); });
      } catch (e) { throw fbError(e, 'পরিসংখ্যান লোড করা যায়নি।'); }
    } else {
      var db = loadDemo();
      visits = db.stats.visits || {};
      searches = (db.stats.searches || []).slice().sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); }).slice(0, 50);
    }
    function sumDays(n) {
      var total = 0;
      for (var i = 0; i < n; i++) {
        var d = new Date();
        d.setDate(d.getDate() - i);
        total += Number(visits[todayKey(d)]) || 0;
      }
      return total;
    }
    return {
      visitsToday: Number(visits[todayKey()]) || 0,
      visits7: sumDays(7),
      visits30: sumDays(30),
      searches: searches
    };
  };

  // ---------- লিড (কলব্যাক অনুরোধ) ----------

  DB.addLead = async function (lead) {
    var item = clone(lead || {});
    if (!item.id) item.id = uid('lead');
    item.createdAt = item.createdAt || nowISO();
    if (mode === 'firebase') {
      try { await fbDb.collection('leads').doc(item.id).set(item); return item; }
      catch (e) { throw fbError(e, 'অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।'); }
    }
    var db = loadDemo();
    db.leads.push(item);
    saveDemo(db);
    return clone(item);
  };

  DB.listLeads = async function () {
    if (mode === 'firebase') {
      try {
        var leads = await fbGetAll('leads');
        return leads.sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
      } catch (e) { throw fbError(e, 'লিডের তালিকা লোড করা যায়নি।'); }
    }
    return clone(loadDemo().leads).sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
  };

  // ---------- ব্লকলিস্ট ----------

  DB.getBlocklist = async function () {
    if (mode === 'firebase') {
      try {
        var doc = await fbDb.collection('blocklist').doc('main').get();
        return doc.exists ? (doc.data().phones || []) : [];
      } catch (e) { throw fbError(e, 'ব্লকলিস্ট লোড করা যায়নি।'); }
    }
    return clone(loadDemo().blocklist || []);
  };

  DB.saveBlocklist = async function (phones) {
    var list = Array.isArray(phones) ? phones.map(function (p) { return String(p); }) : [];
    if (mode === 'firebase') {
      try { await fbDb.collection('blocklist').doc('main').set({ phones: list }); return list; }
      catch (e) { throw fbError(e, 'ব্লকলিস্ট সংরক্ষণ করা যায়নি।'); }
    }
    var db = loadDemo();
    db.blocklist = list;
    saveDemo(db);
    return clone(list);
  };

  // ---------- Firestore-এ সিড পাঠানো (শুধু Firebase মোডে) ----------

  // অ্যাডমিন প্যানেল থেকে একবার চালালে SEED-এর পণ্য, ক্যাটাগরি,
  // সেটিংস, কুপন, রিভিউ ও প্রশ্নোত্তর Firestore-এ উঠে যায়।
  DB.seedToFirestore = async function () {
    if (mode !== 'firebase') throw new Error('Firebase চালু নেই। আগে firebase-config.js-এ আসল config বসান।');
    var seed = window.SEED;
    if (!seed) throw new Error('সিড ডাটা পাওয়া যায়নি (seed-data.js লোড হয়নি)।');
    try {
      var batch = fbDb.batch();
      (seed.categories || []).forEach(function (c) {
        batch.set(fbDb.collection('categories').doc(c.id), clone(c));
      });
      (seed.products || []).forEach(function (p) {
        var copy = clone(p);
        var revs = copy.reviews || [];
        var qnas = copy.qna || [];
        delete copy.reviews;
        delete copy.qna;
        batch.set(fbDb.collection('products').doc(p.id), copy);
        revs.forEach(function (r) {
          var rev = clone(r);
          rev.productId = p.id;
          if (rev.approved === undefined) rev.approved = true;
          batch.set(fbDb.collection('reviews').doc(rev.id), rev);
        });
        qnas.forEach(function (q) {
          var item = clone(q);
          item.productId = p.id;
          batch.set(fbDb.collection('qna').doc(item.id), item);
        });
      });
      batch.set(fbDb.collection('settings').doc('public'), clone(seed.settings || {}));
      DEFAULT_COUPONS.forEach(function (c) {
        batch.set(fbDb.collection('coupons').doc(c.code), clone(c));
      });
      await batch.commit();
      return true;
    } catch (e) { throw fbError(e, 'সিড ডাটা Firestore-এ পাঠানো যায়নি। অ্যাডমিন লগইন ও Rules ঠিক আছে কিনা দেখুন।'); }
  };

  // ---------- অ্যাডমিন লগইন (Auth) ----------
  // কোনো ডিফল্ট পাসওয়ার্ড কোডে নেই। প্রথমবার অ্যাডমিন নিজে
  // পাসওয়ার্ড সেট করেন (setupAdmin), তারপর সেই পাসওয়ার্ডেই লগইন।
  // Demo মোডে পাসওয়ার্ডের সল্টসহ হ্যাশ থাকে, আসল পাসওয়ার্ড নয়।
  // Firebase মোডে Firebase Authentication ব্যবহার হয়।

  function adminEmail() { return window.ADMIN_EMAIL || 'admin@amaderponno.shop'; }

  function loadCred() {
    try {
      var raw = localStorage.getItem(CRED_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  async function hashPassword(salt, password) {
    return sha256Hex(salt + ':' + String(password));
  }

  // অ্যাডমিন অ্যাকাউন্ট তৈরি হয়েছে কিনা।
  // Firebase-এ সরাসরি জানার উপায় নেই, তাই স্থানীয় ফ্ল্যাগ ও
  // বর্তমান লগইন অবস্থা দেখে বলা হয়।
  DB.adminExists = async function () {
    if (mode === 'firebase') {
      if (fbUser) return true;
      try { return localStorage.getItem(ADMIN_FLAG_KEY) === '1'; } catch (e) { return false; }
    }
    return !!loadCred();
  };

  // প্রথমবার অ্যাডমিন পাসওয়ার্ড সেট করে এবং লগইন অবস্থায় রাখে।
  DB.setupAdmin = async function (password) {
    if (!password || String(password).length < 6) {
      throw new Error('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
    }
    if (mode === 'firebase') {
      try {
        var cred = await fbAuth.createUserWithEmailAndPassword(adminEmail(), String(password));
        fbUser = cred.user;
        try { localStorage.setItem(ADMIN_FLAG_KEY, '1'); } catch (e) {}
        return true;
      } catch (e) {
        if (e && e.code === 'auth/email-already-in-use') {
          try { localStorage.setItem(ADMIN_FLAG_KEY, '1'); } catch (err) {}
          throw new Error('অ্যাডমিন অ্যাকাউন্ট ইতিমধ্যে আছে। পাসওয়ার্ড দিয়ে লগইন করুন।');
        }
        if (e && e.code === 'auth/weak-password') throw new Error('পাসওয়ার্ড দুর্বল। আরও শক্ত পাসওয়ার্ড দিন।');
        throw fbError(e, 'অ্যাডমিন অ্যাকাউন্ট তৈরি করা যায়নি। Firebase-এ Email/Password লগইন চালু আছে কিনা দেখুন।');
      }
    }
    if (loadCred()) throw new Error('অ্যাডমিন ইতিমধ্যে তৈরি আছে। লগইন করুন।');
    var salt = uid('salt') + Math.random().toString(36).slice(2);
    var hash = await hashPassword(salt, password);
    try { localStorage.setItem(CRED_KEY, JSON.stringify({ salt: salt, hash: hash })); }
    catch (e) { throw new Error('পাসওয়ার্ড সংরক্ষণ করা যায়নি। ব্রাউজারের স্টোরেজ চালু আছে কিনা দেখুন।'); }
    try { sessionStorage.setItem(ADMIN_SESSION_KEY, '1'); } catch (e) {}
    return true;
  };

  // পাসওয়ার্ড মিললে true, না মিললে false ফেরত দেয়।
  DB.loginAdmin = async function (password) {
    if (mode === 'firebase') {
      try {
        var cred = await fbAuth.signInWithEmailAndPassword(adminEmail(), String(password || ''));
        fbUser = cred.user;
        try { localStorage.setItem(ADMIN_FLAG_KEY, '1'); } catch (e) {}
        return true;
      } catch (e) {
        console.warn('[DB] অ্যাডমিন লগইন ব্যর্থ।', e && e.code);
        return false;
      }
    }
    var stored = loadCred();
    if (!stored) return false;
    var hash = await hashPassword(stored.salt, password);
    if (hash === stored.hash) {
      try { sessionStorage.setItem(ADMIN_SESSION_KEY, '1'); } catch (e) {}
      return true;
    }
    return false;
  };

  DB.logoutAdmin = async function () {
    if (mode === 'firebase') {
      try { await fbAuth.signOut(); } catch (e) { console.warn('[DB] লগআউটে সমস্যা।', e); }
      fbUser = null;
      return true;
    }
    try { sessionStorage.removeItem(ADMIN_SESSION_KEY); } catch (e) {}
    return true;
  };

  // লগইন করা থাকলে { email } (Firebase-এ uid-সহ), না থাকলে null।
  DB.currentAdmin = async function () {
    if (mode === 'firebase') {
      var user = fbUser || (fbAuth && fbAuth.currentUser);
      return user ? { email: user.email, uid: user.uid } : null;
    }
    try {
      return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1' ? { email: adminEmail() } : null;
    } catch (e) { return null; }
  };

  // পুরোনো পাসওয়ার্ড যাচাই করে নতুন পাসওয়ার্ড বসায়।
  DB.changePassword = async function (oldPw, newPw) {
    if (!newPw || String(newPw).length < 6) throw new Error('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
    if (mode === 'firebase') {
      var user = fbUser || (fbAuth && fbAuth.currentUser);
      if (!user) throw new Error('আগে অ্যাডমিন লগইন করুন।');
      try {
        var credential = window.firebase.auth.EmailAuthProvider.credential(user.email, String(oldPw || ''));
        await user.reauthenticateWithCredential(credential);
        await user.updatePassword(String(newPw));
        return true;
      } catch (e) {
        if (e && (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential')) {
          throw new Error('পুরোনো পাসওয়ার্ড মিলছে না।');
        }
        throw fbError(e, 'পাসওয়ার্ড বদলানো যায়নি। আবার চেষ্টা করুন।');
      }
    }
    var stored = loadCred();
    if (!stored) throw new Error('অ্যাডমিন অ্যাকাউন্ট পাওয়া যায়নি।');
    var oldHash = await hashPassword(stored.salt, oldPw);
    if (oldHash !== stored.hash) throw new Error('পুরোনো পাসওয়ার্ড মিলছে না।');
    var salt = uid('salt') + Math.random().toString(36).slice(2);
    var hash = await hashPassword(salt, newPw);
    try { localStorage.setItem(CRED_KEY, JSON.stringify({ salt: salt, hash: hash })); }
    catch (e) { throw new Error('নতুন পাসওয়ার্ড সংরক্ষণ করা যায়নি।'); }
    return true;
  };

  window.DB = DB;
})();
