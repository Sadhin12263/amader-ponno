// ============================================================
// আমাদের পণ্য — অ্যাডমিন প্যানেল (admin.js)
// এই ফাইলটা দোকানের মালিকের প্যানেল চালায়: পণ্য, অর্ডার, কুপন,
// রিভিউ, প্রশ্ন-উত্তর, লিড, অ্যানালিটিক্স ও সেটিংস।
// সব ডেটা আসে window.DB থেকে (data.js) — Firebase থাকলে Firestore,
// না থাকলে এই ব্রাউজারের localStorage (ডেমো মোড)।
// ============================================================
(function () {
  'use strict';

  // ---------- ছোট সাহায্যকারী ফাংশন ----------
  var BN_DIGITS = '০১২৩৪৫৬৭৮৯';
  function bn(n) { // ইংরেজি সংখ্যা → বাংলা সংখ্যা
    return String(n).replace(/[0-9]/g, function (d) { return BN_DIGITS[+d]; });
  }
  function money(n) { // টাকার অঙ্ক: ৳১,২৩৪
    var v = Math.round(Number(n) || 0);
    var s = v.toLocaleString('en-IN');
    return '৳' + bn(s);
  }
  function esc(s) { // HTML এস্কেপ — ব্যবহারকারীর লেখা যেন কোড হয়ে না যায়
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(ts) { // তারিখ সুন্দর করে দেখানো
    if (!ts) return '—';
    var d = new Date(ts);
    if (isNaN(d)) return '—';
    var months = ['জানু', 'ফেব্রু', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টে', 'অক্টো', 'নভে', 'ডিসে'];
    var h = d.getHours(), m = d.getMinutes();
    var ap = h >= 12 ? 'বিকাল' : 'সকাল';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    return bn(d.getDate()) + ' ' + months[d.getMonth()] + ' ' + bn(d.getFullYear()) + ', ' + ap + ' ' + bn(h12) + ':' + bn(String(m).padStart(2, '0'));
  }
  function fmtDateShort(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    if (isNaN(d)) return '—';
    return bn(d.getDate()) + '/' + bn(d.getMonth() + 1) + '/' + bn(d.getFullYear());
  }
  function toast(msg) { // ছোট বার্তা নিচে দেখায়
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function stars(r) {
    var out = '';
    for (var i = 1; i <= 5; i++) out += i <= Math.round(r || 0) ? '★' : '☆';
    return out;
  }
  function toTs(v) { // তারিখকে মিলিসেকেন্ডে বদলানো
    if (!v) return 0;
    if (typeof v === 'number') return v;
    var t = new Date(v).getTime();
    return isNaN(t) ? 0 : t;
  }
  function startOfDay(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }

  // ---------- অর্ডারের স্ট্যাটাস ----------
  var STATUS_BN = {
    pending: 'অপেক্ষমাণ', confirmed: 'নিশ্চিত', packed: 'প্যাক হয়েছে',
    shipped: 'পথে আছে', delivered: 'ডেলিভারি হয়েছে', cancelled: 'বাতিল', returned: 'ফেরত'
  };
  var STATUS_ORDER = ['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
  var NEXT_STATUS = { pending: 'confirmed', confirmed: 'packed', packed: 'shipped', shipped: 'delivered' };
  function statusPill(st) {
    return '<span class="pill pill-' + esc(st) + '">' + esc(STATUS_BN[st] || st) + '</span>';
  }

  // ---------- ঝুঁকির লেবেল (Risk label) ----------
  // নিয়ম: ব্লকলিস্টে থাকলে সবচেয়ে ঝুঁকি; আগে ২+ ফেরত/বাতিল থাকলে ঝুঁকি;
  // প্রথম অর্ডার হলে মাঝারি; বাকিরা নিয়মিত।
  function riskOf(order, allOrders, blocklist) {
    var phone = (order.customer && order.customer.phone) || '';
    if (phone && (blocklist || []).indexOf(phone) !== -1) {
      return { level: 'high', label: 'ব্লকলিস্ট', cls: 'risk-high' };
    }
    var mine = (allOrders || []).filter(function (o) {
      return o.customer && o.customer.phone === phone && o.id !== order.id;
    });
    var bad = mine.filter(function (o) { return o.status === 'returned' || o.status === 'cancelled'; }).length;
    if (bad >= 2) return { level: 'high', label: 'আগে ফেরত দিয়েছে', cls: 'risk-high' };
    if (mine.length === 0) return { level: 'med', label: 'নতুন ক্রেতা', cls: 'risk-med' };
    return { level: 'low', label: 'নিয়মিত', cls: 'risk-low' };
  }
  function riskHtml(order, allOrders, blocklist) {
    var r = riskOf(order, allOrders, blocklist);
    return '<span class="' + r.cls + '">' + esc(r.label) + '</span>';
  }

  // ---------- লগইন লকআউট ----------
  // ৩ বার ভুল পাসওয়ার্ড দিলে ১৫ মিনিট লক। তথ্য থাকে localStorage-এ।
  var LOCK_KEY = 'ap_login_lock';
  function getLock() {
    try { return JSON.parse(localStorage.getItem(LOCK_KEY) || '{"fails":0,"until":0}'); }
    catch (e) { return { fails: 0, until: 0 }; }
  }
  function setLock(o) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(o)); } catch (e) {} }
  function lockRemaining() {
    var l = getLock();
    return Math.max(0, (l.until || 0) - Date.now());
  }
  function fmtCountdown(ms) {
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60); s = s % 60;
    return bn(m) + ' মিনিট ' + bn(String(s).padStart(2, '0')) + ' সেকেন্ড';
  }

  // ---------- মূল অবস্থা ----------
  var root = null;
  var state = {
    route: 'dashboard',
    orderFilter: 'all',
    orderSearch: '',
    reviewFilter: 'pending',
    editingProductId: null,
    editingCategoryId: null,
    editingCouponCode: null,
    openOrderId: null,
    cache: { products: [], categories: [], orders: [], coupons: [], reviews: [], qna: [], leads: [], blocklist: [], settings: {}, stats: {} }
  };

  function demoBanner() {
    if (window.DB && DB.isFirebase && DB.isFirebase()) return '';
    return '<div class="banner-warn">ডেমো মোড: Firebase কানেক্ট হয়নি — ডেটা এই ব্রাউজারেই থাকে। আসল বিক্রির জন্য firebase-setup-guide-bangla.md দেখুন।</div>';
  }
  function loadingHtml() { return '<div class="empty-state">লোড হচ্ছে… একটু অপেক্ষা করুন</div>'; }

  // ---------- বুট ----------
  function boot() {
    root = document.getElementById('adminRoot');
    if (!root) return;
    root.innerHTML = '<div class="admin-wrap">' + loadingHtml() + '</div>';
    Promise.resolve()
      .then(function () { return DB.init(); })
      .then(function () { return DB.adminExists(); })
      .then(function (exists) {
        if (!exists) { renderSetup(); return; }
        var cur = null;
        try { cur = DB.currentAdmin(); } catch (e) {}
        if (cur) renderShell();
        else renderLogin();
      })
      .catch(function (err) {
        root.innerHTML = '<div class="admin-wrap"><div class="admin-card"><h2>সমস্যা হয়েছে</h2><p>' + esc(err && err.message ? err.message : err) + '</p><p>পেজটা রিফ্রেশ করে আবার চেষ্টা করুন।</p></div></div>';
      });
  }

  // ---------- প্রথমবার সেটআপ ----------
  function renderSetup() {
    root.innerHTML =
      '<div class="admin-wrap"><div class="admin-login admin-card">' +
      '<h1>প্রথমবার অ্যাডমিন অ্যাকাউন্ট তৈরি করুন</h1>' +
      '<p>এই দোকানের অ্যাডমিন আপনি। নিচে নিজের পাসওয়ার্ড বসান — এটা দিয়েই পরে লগইন করবেন।</p>' +
      demoBanner() +
      '<form id="setupForm">' +
      '<div class="field"><label>ইউজারনেম</label><input class="input" name="username" value="admin" readonly></div>' +
      '<p class="lock-msg">লগইন ইমেইল: admin@amaderponno.shop (Firebase থাকলে এই ইমেইলেই অ্যাকাউন্ট তৈরি হয়)</p>' +
      '<div class="field"><label>পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)</label><input class="input" type="password" name="password" autocomplete="new-password" required></div>' +
      '<div class="field"><label>পাসওয়ার্ড আবার লিখুন</label><input class="input" type="password" name="confirm" autocomplete="new-password" required></div>' +
      '<p class="lock-msg" id="setupErr"></p>' +
      '<button class="btn btn-lime" type="submit">অ্যাকাউন্ট তৈরি করুন</button>' +
      '</form></div></div>';
    $('#setupForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target;
      var pw = f.password.value, cf = f.confirm.value;
      var err = $('#setupErr');
      if (pw.length < 6) { err.textContent = 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'; return; }
      if (pw !== cf) { err.textContent = 'দুই পাসওয়ার্ড মিলছে না। আবার লিখুন।'; return; }
      var btn = $('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'তৈরি হচ্ছে…';
      Promise.resolve(DB.setupAdmin(pw)).then(function () {
        toast('অ্যাডমিন অ্যাকাউন্ট তৈরি হয়েছে');
        renderShell();
      }).catch(function (ex) {
        err.textContent = 'হয়নি: ' + (ex && ex.message ? ex.message : ex);
        btn.disabled = false; btn.textContent = 'অ্যাকাউন্ট তৈরি করুন';
      });
    });
  }

  // ---------- লগইন ----------
  var lockTimer = null;
  function renderLogin() {
    root.innerHTML =
      '<div class="admin-wrap"><div class="admin-login admin-card">' +
      '<h1>অ্যাডমিন লগইন</h1>' +
      '<p>আমাদের পণ্য — মালিকের প্যানেল</p>' +
      demoBanner() +
      '<form id="loginForm">' +
      '<div class="field"><label>ইউজারনেম</label><input class="input" name="username" value="admin" readonly></div>' +
      '<div class="field"><label>পাসওয়ার্ড</label><input class="input" type="password" name="password" autocomplete="current-password" required></div>' +
      '<p class="lock-msg" id="loginErr"></p>' +
      '<button class="btn btn-lime" type="submit" id="loginBtn">লগইন করুন</button>' +
      '</form></div></div>';
    updateLockUI();
    if (lockTimer) clearInterval(lockTimer);
    lockTimer = setInterval(updateLockUI, 1000);
    $('#loginForm').addEventListener('submit', function (e) {
      e.preventDefault();
      if (lockRemaining() > 0) { updateLockUI(); return; }
      var f = e.target;
      var btn = $('#loginBtn');
      btn.disabled = true; btn.textContent = 'যাচাই হচ্ছে…';
      Promise.resolve(DB.loginAdmin(f.password.value)).then(function (ok) {
        if (ok === false) throw new Error('পাসওয়ার্ড ভুল');
        setLock({ fails: 0, until: 0 });
        if (lockTimer) clearInterval(lockTimer);
        toast('স্বাগতম!');
        renderShell();
      }).catch(function (ex) {
        var l = getLock();
        l.fails = (l.fails || 0) + 1;
        if (l.fails >= 3) { l.until = Date.now() + 15 * 60 * 1000; l.fails = 0; }
        setLock(l);
        var err = $('#loginErr');
        if (lockRemaining() > 0) err.textContent = '৩ বার ভুল হয়েছে — ১৫ মিনিটের জন্য লক।';
        else err.textContent = 'পাসওয়ার্ড ভুল। আর ' + bn(3 - l.fails) + ' বার সুযোগ আছে।';
        btn.disabled = false; btn.textContent = 'লগইন করুন';
        updateLockUI();
      });
    });
  }
  function updateLockUI() {
    var btn = document.getElementById('loginBtn');
    var err = document.getElementById('loginErr');
    if (!btn || !err) return;
    var rem = lockRemaining();
    if (rem > 0) {
      btn.disabled = true;
      err.textContent = 'লক আছে — ' + fmtCountdown(rem) + ' পরে আবার চেষ্টা করুন।';
    } else if (btn.textContent !== 'যাচাই হচ্ছে…') {
      btn.disabled = false;
      if (err.textContent.indexOf('লক আছে') === 0) err.textContent = '';
    }
  }

  // ---------- শেল (সাইডবার + মূল জায়গা) ----------
  var NAV = [
    ['dashboard', 'ড্যাশবোর্ড'], ['products', 'পণ্য'], ['categories', 'ক্যাটাগরি'],
    ['orders', 'অর্ডার'], ['coupons', 'কুপন ও ফ্ল্যাশ সেল'], ['reviews', 'রিভিউ'],
    ['qna', 'প্রশ্ন-উত্তর'], ['leads', 'লিড'], ['analytics', 'অ্যানালিটিক্স'], ['settings', 'সেটিংস']
  ];
  function renderShell() {
    var route = (location.hash || '#/dashboard').replace('#/', '').split('?')[0] || 'dashboard';
    var valid = NAV.map(function (n) { return n[0]; });
    if (valid.indexOf(route) === -1) route = 'dashboard';
    state.route = route;
    var navHtml = NAV.map(function (n) {
      return '<a href="#/' + n[0] + '" class="admin-nav-link' + (route === n[0] ? ' active' : '') + '" data-route="' + n[0] + '">' + esc(n[1]) + '</a>';
    }).join('');
    root.innerHTML =
      '<div class="admin-wrap">' +
      '<aside class="admin-side"><div class="admin-nav">' +
      '<div class="admin-brand">আমাদের পণ্য<br><small>অ্যাডমিন প্যানেল</small></div>' +
      navHtml +
      '<a href="#" class="admin-nav-link" data-action="logout">লগআউট</a>' +
      '</div></aside>' +
      '<main class="admin-main" id="adminMain">' + demoBanner() + '<div id="viewRoot">' + loadingHtml() + '</div></main>' +
      '</div>' +
      '<div id="modalRoot"></div>';
    loadAndRender();
  }

  function loadAll() {
    return Promise.all([
      Promise.resolve(DB.getProducts()).catch(function () { return []; }),
      Promise.resolve(DB.getCategories()).catch(function () { return []; }),
      Promise.resolve(DB.listOrders()).catch(function () { return []; }),
      Promise.resolve((DB.getAllCoupons ? DB.getAllCoupons() : DB.getCoupons())).catch(function () { return []; }),
      Promise.resolve((DB.listAllReviews ? DB.listAllReviews() : DB.listReviews())).catch(function () { return []; }),
      Promise.resolve(DB.listQna()).catch(function () { return []; }),
      Promise.resolve(DB.listLeads()).catch(function () { return []; }),
      Promise.resolve(DB.getBlocklist()).catch(function () { return []; }),
      Promise.resolve(DB.getSettings()).catch(function () { return {}; }),
      Promise.resolve(DB.getStats()).catch(function () { return {}; })
    ]).then(function (r) {
      state.cache.products = r[0] || [];
      state.cache.categories = r[1] || [];
      state.cache.orders = (r[2] || []).slice().sort(function (a, b) { return toTs(b.createdAt) - toTs(a.createdAt); });
      state.cache.coupons = r[3] || [];
      state.cache.reviews = (r[4] || []).slice().sort(function (a, b) { return toTs(b.date) - toTs(a.date); });
      state.cache.qna = r[5] || [];
      state.cache.leads = (r[6] || []).slice().sort(function (a, b) { return toTs(b.at) - toTs(a.at); });
      state.cache.blocklist = r[7] || [];
      state.cache.settings = r[8] || {};
      state.cache.stats = r[9] || {};
    });
  }

  function loadAndRender() {
    var vr = document.getElementById('viewRoot');
    if (vr) vr.innerHTML = loadingHtml();
    loadAll().then(function () { renderView(); }).catch(function (e) {
      if (vr) vr.innerHTML = '<div class="empty-state">ডেটা লোড হয়নি: ' + esc(e && e.message ? e.message : e) + '</div>';
    });
  }

  function renderView() {
    var vr = document.getElementById('viewRoot');
    if (!vr) return;
    $$('.admin-nav-link[data-route]').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('data-route') === state.route);
    });
    var r = state.route;
    if (r === 'dashboard') vr.innerHTML = viewDashboard();
    else if (r === 'products') vr.innerHTML = viewProducts();
    else if (r === 'categories') vr.innerHTML = viewCategories();
    else if (r === 'orders') vr.innerHTML = viewOrders();
    else if (r === 'coupons') vr.innerHTML = viewCoupons();
    else if (r === 'reviews') vr.innerHTML = viewReviews();
    else if (r === 'qna') vr.innerHTML = viewQna();
    else if (r === 'leads') vr.innerHTML = viewLeads();
    else if (r === 'analytics') vr.innerHTML = viewAnalytics();
    else if (r === 'settings') vr.innerHTML = viewSettings();
    afterRender(r);
  }
  function afterRender(r) {
    if (r === 'dashboard') drawSalesChart();
    if (r === 'products') bindProductForm();
    if (r === 'categories') bindCategoryForm();
    if (r === 'coupons') bindCouponForms();
    if (r === 'settings') bindSettingsForms();
  }
  function refresh(msg) {
    if (msg) toast(msg);
    loadAll().then(renderView);
  }
  function productById(id) {
    return state.cache.products.filter(function (p) { return p.id === id; })[0] || null;
  }
  function categoryName(id) {
    var c = state.cache.categories.filter(function (x) { return x.id === id; })[0];
    return c ? c.name : (id || '—');
  }

  // ---------- হিসাব: বিক্রি, লাভ, ফেরতের হার ----------
  function salesSince(days) {
    var from = startOfDay(Date.now()) - (days - 1) * 86400000;
    return state.cache.orders.filter(function (o) {
      return o.status === 'delivered' && toTs(o.createdAt) >= from;
    }).reduce(function (s, o) { return s + (Number(o.total) || 0); }, 0);
  }
  function realProfit() {
    // আসল লাভ = ডেলিভারি হওয়া অর্ডারের মোট − Σ(কেনা দাম × পরিমাণ) − ডেলিভারি খরচ
    return state.cache.orders.filter(function (o) { return o.status === 'delivered'; })
      .reduce(function (sum, o) {
        var cost = (o.items || []).reduce(function (s, it) {
          var p = productById(it.productId);
          return s + ((p && Number(p.cost)) || 0) * (Number(it.qty) || 1);
        }, 0);
        return sum + (Number(o.total) || 0) - cost - (Number(o.delivery) || 0);
      }, 0);
  }
  function returnRate() {
    var done = state.cache.orders.filter(function (o) {
      return o.status === 'delivered' || o.status === 'returned';
    });
    if (!done.length) return 0;
    var ret = done.filter(function (o) { return o.status === 'returned'; }).length;
    return Math.round(ret / done.length * 100);
  }

  // ---------- ড্যাশবোর্ড ----------
  function viewDashboard() {
    var c = state.cache;
    var today = startOfDay(Date.now());
    var ordersToday = c.orders.filter(function (o) { return toTs(o.createdAt) >= today; }).length;
    var pendingReviews = c.reviews.filter(function (r) { return !r.approved; }).length;
    var lowStock = c.products.filter(function (p) { return (Number(p.stock) || 0) <= 5; });
    var cards = [
      ['আজকের ভিজিটর', bn((c.stats && c.stats.visitsToday) || 0)],
      ['৭ দিনের ভিজিটর', bn((c.stats && c.stats.visits7) || 0)],
      ['আজকের অর্ডার', bn(ordersToday)],
      ['৭ দিনের বিক্রি', money(salesSince(7))],
      ['৩০ দিনের বিক্রি', money(salesSince(30))],
      ['আসল লাভ', money(realProfit())],
      ['ফেরতের হার', bn(returnRate()) + '%']
    ].map(function (x) {
      return '<div class="stat-card"><div class="stat-label">' + esc(x[0]) + '</div><div class="stat-value">' + esc(x[1]) + '</div></div>';
    }).join('');

    var recent = c.orders.slice(0, 8).map(function (o) {
      return '<tr><td>' + esc(o.id) + '</td><td>' + esc(o.customer && o.customer.name) + '<br><small>' + esc(o.customer && o.customer.phone) + '</small></td>' +
        '<td>' + money(o.total) + '</td><td>' + statusPill(o.status) + '</td>' +
        '<td>' + riskHtml(o, c.orders, c.blocklist) + '</td>' +
        '<td><button class="btn btn-ghost" data-action="open-order" data-id="' + esc(o.id) + '">দেখুন</button></td></tr>';
    }).join('') || '<tr><td colspan="6"><div class="empty-state">এখনো কোনো অর্ডার আসেনি</div></td></tr>';

    var lowHtml = lowStock.map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td>' + bn(p.stock || 0) + 'টি</td>' +
        '<td><button class="btn btn-ghost" data-action="edit-product" data-id="' + esc(p.id) + '">স্টক বাড়ান</button></td></tr>';
    }).join('') || '<tr><td colspan="3"><div class="empty-state">সব পণ্যের স্টক ঠিক আছে</div></td></tr>';

    return '<h1>ড্যাশবোর্ড</h1>' +
      (pendingReviews > 0 ? '<div class="banner-warn">' + bn(pendingReviews) + 'টি রিভিউ অনুমোদনের অপেক্ষায় আছে। <a href="#/reviews">রিভিউ দেখুন</a></div>' : '') +
      '<div class="stat-grid">' + cards + '</div>' +
      '<p class="lock-msg">আসল লাভের হিসাব: ডেলিভারি হওয়া অর্ডারের মোট − (কেনা দাম × পরিমাণের যোগফল) − ডেলিভারি খরচ।</p>' +
      '<div class="admin-card"><h2>গত ৭ দিনের বিক্রি</h2><div class="chart-box"><canvas id="salesChart" width="640" height="240"></canvas></div></div>' +
      '<div class="admin-card"><h2>সাম্প্রতিক অর্ডার</h2><table class="admin-table"><thead><tr><th>অর্ডার</th><th>ক্রেতা</th><th>মোট</th><th>অবস্থা</th><th>ঝুঁকি</th><th></th></tr></thead><tbody>' + recent + '</tbody></table></div>' +
      '<div class="admin-card"><h2>স্টক কম (৫ বা তার কম)</h2><table class="admin-table"><tbody>' + lowHtml + '</tbody></table></div>';
  }
  function drawSalesChart() { // হাতে আঁকা বার চার্ট — কোনো লাইব্রেরি নয়
    var cv = document.getElementById('salesChart');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d');
    var W = cv.width, H = cv.height;
    var days = [];
    var names = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি'];
    for (var i = 6; i >= 0; i--) {
      var dayStart = startOfDay(Date.now()) - i * 86400000;
      var dayEnd = dayStart + 86400000;
      var sum = state.cache.orders.filter(function (o) {
        var t = toTs(o.createdAt);
        return o.status === 'delivered' && t >= dayStart && t < dayEnd;
      }).reduce(function (s, o) { return s + (Number(o.total) || 0); }, 0);
      days.push({ label: names[new Date(dayStart).getDay()], value: sum });
    }
    var max = Math.max.apply(null, days.map(function (d) { return d.value; }).concat([1]));
    ctx.clearRect(0, 0, W, H);
    var padL = 10, padB = 28, padT = 24;
    var bw = (W - padL * 2) / days.length;
    days.forEach(function (d, idx) {
      var bh = (H - padB - padT) * (d.value / max);
      var x = padL + idx * bw + bw * 0.18;
      var y = H - padB - bh;
      ctx.fillStyle = '#84cc16';
      ctx.fillRect(x, y, bw * 0.64, bh);
      ctx.fillStyle = '#334155';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(d.label, x + bw * 0.32, H - 8);
      ctx.fillText(bn(Math.round(d.value)), x + bw * 0.32, y - 6);
    });
  }

  // ---------- পণ্য ----------
  function viewProducts() {
    var c = state.cache;
    var rows = c.products.map(function (p) {
      var img = (p.images && p.images[0]) || '';
      return '<tr><td>' + (img ? '<img src="' + esc(img) + '" alt="" width="44" height="44" style="object-fit:cover;border-radius:8px">' : '—') + '</td>' +
        '<td>' + esc(p.name) + (p.demo ? ' <span class="pill">ডেমো</span>' : '') + '<br><small>' + esc(p.id) + '</small></td>' +
        '<td>' + esc(categoryName(p.category)) + '</td><td>' + money(p.price) + '</td>' +
        '<td>' + bn(p.stock || 0) + '</td><td>' + bn(p.soldCount || 0) + '</td>' +
        '<td><button class="btn btn-ghost" data-action="edit-product" data-id="' + esc(p.id) + '">বদলান</button> ' +
        '<button class="btn btn-danger" data-action="delete-product" data-id="' + esc(p.id) + '">মুছুন</button></td></tr>';
    }).join('') || '<tr><td colspan="7"><div class="empty-state">কোনো পণ্য নেই — নিচের ফর্মে যোগ করুন</div></td></tr>';

    var editing = state.editingProductId ? productById(state.editingProductId) : null;
    var p = editing || {};
    var colorsText = (p.colors || []).map(function (x) { return x.name + ':' + x.hex; }).join(', ');
    var sizesText = (p.sizes || []).join(', ');
    var specsText = Object.keys(p.specs || {}).map(function (k) { return k + ':' + p.specs[k]; }).join('\n');
    var imagesText = (p.images || []).join('\n');
    var badges = p.badges || [];
    var catOpts = c.categories.map(function (ct) {
      return '<option value="' + esc(ct.id) + '"' + (p.category === ct.id ? ' selected' : '') + '>' + esc(ct.name) + '</option>';
    }).join('');
    var disc = (p.oldPrice && p.price) ? Math.round((1 - p.price / p.oldPrice) * 100) : '';

    return '<h1>পণ্য</h1>' +
      '<div class="admin-card"><table class="admin-table"><thead><tr><th>ছবি</th><th>নাম</th><th>ক্যাটাগরি</th><th>দাম</th><th>স্টক</th><th>বিক্রি</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>' + (editing ? 'পণ্য বদলান' : 'নতুন পণ্য যোগ করুন') + '</h2>' +
      '<form id="productForm"><input type="hidden" name="id" value="' + esc(p.id || '') + '">' +
      '<div class="form-grid">' +
      '<div class="field"><label>পণ্যের নাম *</label><input class="input" name="name" value="' + esc(p.name || '') + '" required></div>' +
      '<div class="field"><label>ক্যাটাগরি</label><select class="select" name="category">' + catOpts + '</select></div>' +
      '<div class="field"><label>আগের দাম (oldPrice)</label><input class="input" type="number" name="oldPrice" value="' + esc(p.oldPrice || '') + '"></div>' +
      '<div class="field"><label>ছাড় % (দিলে দাম নিজে হিসাব হবে)</label><input class="input" type="number" name="discountPct" value="' + esc(disc) + '"></div>' +
      '<div class="field"><label>বিক্রির দাম *</label><input class="input" type="number" name="price" value="' + esc(p.price || '') + '" required></div>' +
      '<div class="field"><label>কেনা দাম (cost — লাভের হিসাবে লাগে)</label><input class="input" type="number" name="cost" value="' + esc(p.cost || '') + '"></div>' +
      '<div class="field"><label>স্টক</label><input class="input" type="number" name="stock" value="' + esc(p.stock != null ? p.stock : '') + '"></div>' +
      '<div class="field"><label>রং (নাম:#hex, কমা দিয়ে)</label><input class="input" name="colors" value="' + esc(colorsText) + '" placeholder="লাল:#ef4444, নীল:#3b82f6"></div>' +
      '<div class="field"><label>সাইজ (কমা দিয়ে)</label><input class="input" name="sizes" value="' + esc(sizesText) + '" placeholder="M, L, XL"></div>' +
      '<div class="field"><label>বিবরণ</label><textarea class="input" name="description" rows="3">' + esc(p.description || '') + '</textarea></div>' +
      '<div class="field"><label>বৈশিষ্ট্য (প্রতি লাইনে নাম:মান)</label><textarea class="input" name="specs" rows="3" placeholder="উপাদান:কাঠ">' + esc(specsText) + '</textarea></div>' +
      '<div class="field"><label>ছবির লিংক (প্রতি লাইনে একটি — প্রথমটা প্রধান ছবি)</label><textarea class="input" name="images" rows="3">' + esc(imagesText) + '</textarea></div>' +
      '<div class="field"><label>ব্যাজ</label>' +
      '<label><input type="checkbox" name="badge_new"' + (badges.indexOf('new') !== -1 ? ' checked' : '') + '> নতুন (new)</label> ' +
      '<label><input type="checkbox" name="badge_hot"' + (badges.indexOf('hot') !== -1 ? ' checked' : '') + '> জনপ্রিয় (hot)</label> ' +
      '<label><input type="checkbox" name="badge_flash"' + (badges.indexOf('flash') !== -1 ? ' checked' : '') + '> ফ্ল্যাশ (flash)</label></div>' +
      '<div class="field"><label><input type="checkbox" name="flash"' + (p.flash ? ' checked' : '') + '> ফ্ল্যাশ সেলে রাখুন</label></div>' +
      '</div>' +
      '<button class="btn btn-lime" type="submit">' + (editing ? 'সেভ করুন' : 'পণ্য যোগ করুন') + '</button> ' +
      (editing ? '<button class="btn btn-ghost" type="button" data-action="cancel-edit-product">বাতিল</button>' : '') +
      '</form></div>';
  }
  function bindProductForm() {
    var f = document.getElementById('productForm');
    if (!f) return;
    function recalc() { // ছাড় % বদলালে দাম নিজে হিসাব হয়
      var old = Number(f.oldPrice.value) || 0;
      var pct = Number(f.discountPct.value);
      if (old > 0 && f.discountPct.value !== '' && !isNaN(pct)) {
        f.price.value = Math.round(old * (1 - pct / 100));
      }
    }
    f.oldPrice.addEventListener('input', recalc);
    f.discountPct.addEventListener('input', recalc);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'সেভ হচ্ছে…';
      var existing = f.id.value ? productById(f.id.value) : null;
      var colors = f.colors.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean).map(function (pair) {
        var parts = pair.split(':');
        return { name: (parts[0] || '').trim(), hex: (parts.slice(1).join(':') || '#cccccc').trim() };
      });
      var specs = {};
      f.specs.value.split('\n').forEach(function (line) {
        var i = line.indexOf(':');
        if (i > 0) specs[line.slice(0, i).trim()] = line.slice(i + 1).trim();
      });
      var badges = [];
      if (f.badge_new.checked) badges.push('new');
      if (f.badge_hot.checked) badges.push('hot');
      if (f.badge_flash.checked) badges.push('flash');
      var prod = {
        id: f.id.value || ('p' + Date.now()),
        name: f.name.value.trim(),
        category: f.category.value,
        price: Number(f.price.value) || 0,
        oldPrice: Number(f.oldPrice.value) || 0,
        cost: Number(f.cost.value) || 0,
        rating: existing ? (existing.rating || 0) : 0,
        reviewCount: existing ? (existing.reviewCount || 0) : 0,
        stock: Number(f.stock.value) || 0,
        colors: colors,
        sizes: f.sizes.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean),
        description: f.description.value.trim(),
        specs: specs,
        images: f.images.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
        badges: badges,
        soldCount: existing ? (existing.soldCount || 0) : 0,
        flash: !!f.flash.checked,
        createdAt: existing ? existing.createdAt : Date.now(),
        demo: existing ? !!existing.demo : false
      };
      Promise.resolve(DB.saveProduct(prod)).then(function () {
        state.editingProductId = null;
        refresh('পণ্য সেভ হয়েছে');
      }).catch(function (ex) {
        toast('সেভ হয়নি: ' + (ex && ex.message ? ex.message : ex));
        btn.disabled = false; btn.textContent = 'আবার চেষ্টা করুন';
      });
    });
  }

  // ---------- ক্যাটাগরি ----------
  function viewCategories() {
    var c = state.cache;
    var rows = c.categories.map(function (ct) {
      var count = c.products.filter(function (p) { return p.category === ct.id; }).length;
      return '<tr><td>' + (ct.image ? '<img src="' + esc(ct.image) + '" alt="" width="44" height="44" style="object-fit:cover;border-radius:8px">' : '—') + '</td>' +
        '<td>' + esc(ct.name) + '<br><small>' + esc(ct.tagline || '') + '</small></td><td>' + bn(count) + 'টি পণ্য</td>' +
        '<td><button class="btn btn-ghost" data-action="edit-category" data-id="' + esc(ct.id) + '">বদলান</button> ' +
        '<button class="btn btn-danger" data-action="delete-category" data-id="' + esc(ct.id) + '">মুছুন</button></td></tr>';
    }).join('') || '<tr><td colspan="4"><div class="empty-state">কোনো ক্যাটাগরি নেই</div></td></tr>';
    var editing = state.editingCategoryId ? c.categories.filter(function (x) { return x.id === state.editingCategoryId; })[0] : null;
    var ct2 = editing || {};
    return '<h1>ক্যাটাগরি</h1>' +
      '<div class="admin-card"><table class="admin-table"><thead><tr><th>ছবি</th><th>নাম</th><th>পণ্য</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>' + (editing ? 'ক্যাটাগরি বদলান' : 'নতুন ক্যাটাগরি') + '</h2>' +
      '<form id="categoryForm"><input type="hidden" name="id" value="' + esc(ct2.id || '') + '">' +
      '<div class="form-grid">' +
      '<div class="field"><label>নাম *</label><input class="input" name="name" value="' + esc(ct2.name || '') + '" required></div>' +
      '<div class="field"><label>ছোট লেখা (tagline)</label><input class="input" name="tagline" value="' + esc(ct2.tagline || '') + '"></div>' +
      '<div class="field"><label>ছবির লিংক</label><input class="input" name="image" value="' + esc(ct2.image || '') + '"></div>' +
      '</div><button class="btn btn-lime" type="submit">সেভ করুন</button> ' +
      (editing ? '<button class="btn btn-ghost" type="button" data-action="cancel-edit-category">বাতিল</button>' : '') +
      '</form></div>';
  }
  function bindCategoryForm() {
    var f = document.getElementById('categoryForm');
    if (!f) return;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'সেভ হচ্ছে…';
      var cat = {
        id: f.id.value || ('c' + Date.now()),
        name: f.name.value.trim(),
        tagline: f.tagline.value.trim(),
        image: f.image.value.trim()
      };
      Promise.resolve(DB.saveCategory(cat)).then(function () {
        state.editingCategoryId = null;
        refresh('ক্যাটাগরি সেভ হয়েছে');
      }).catch(function (ex) {
        toast('সেভ হয়নি: ' + (ex && ex.message ? ex.message : ex));
        btn.disabled = false;
      });
    });
  }

  // ---------- অর্ডার ----------
  function viewOrders() {
    var c = state.cache;
    var chips = ['all'].concat(STATUS_ORDER).map(function (s) {
      var label = s === 'all' ? 'সব' : STATUS_BN[s];
      return '<button class="chip' + (state.orderFilter === s ? ' active' : '') + '" data-action="order-filter" data-filter="' + s + '">' + esc(label) + '</button>';
    }).join(' ');
    var q = (state.orderSearch || '').trim();
    var list = c.orders.filter(function (o) {
      if (state.orderFilter !== 'all' && o.status !== state.orderFilter) return false;
      if (q) {
        var phone = (o.customer && o.customer.phone) || '';
        if (phone.indexOf(q) === -1 && String(o.id).indexOf(q) === -1) return false;
      }
      return true;
    });
    var rows = list.map(function (o) {
      return '<tr><td>' + esc(o.id) + '<br><small>' + fmtDateShort(o.createdAt) + '</small></td>' +
        '<td>' + esc(o.customer && o.customer.name) + '<br><small>' + esc(o.customer && o.customer.phone) + '</small></td>' +
        '<td>' + money(o.total) + '</td><td>' + statusPill(o.status) + '</td>' +
        '<td>' + riskHtml(o, c.orders, c.blocklist) + '</td>' +
        '<td><button class="btn btn-ghost" data-action="open-order" data-id="' + esc(o.id) + '">বিস্তারিত</button></td></tr>';
    }).join('') || '<tr><td colspan="6"><div class="empty-state">এই ফিল্টারে কোনো অর্ডার নেই</div></td></tr>';
    return '<h1>অর্ডার</h1>' +
      '<div class="admin-card"><div>' + chips + '</div>' +
      '<div class="field"><label>মোবাইল নম্বর বা অর্ডার নম্বর দিয়ে খুঁজুন</label><input class="input" id="orderSearch" value="' + esc(q) + '" placeholder="01…"></div>' +
      '<table class="admin-table"><thead><tr><th>অর্ডার</th><th>ক্রেতা</th><th>মোট</th><th>অবস্থা</th><th>ঝুঁকি</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function openOrderModal(orderId) {
    var c = state.cache;
    var o = c.orders.filter(function (x) { return x.id === orderId; })[0];
    if (!o) return;
    state.openOrderId = orderId;
    var items = (o.items || []).map(function (it) {
      return '<tr><td>' + esc(it.name) + (it.color ? '<br><small>রং: ' + esc(it.color) + '</small>' : '') + (it.size ? '<br><small>সাইজ: ' + esc(it.size) + '</small>' : '') + '</td>' +
        '<td>' + money(it.price) + ' × ' + bn(it.qty || 1) + '</td><td>' + money((Number(it.price) || 0) * (Number(it.qty) || 1)) + '</td></tr>';
    }).join('');
    var phone = (o.customer && o.customer.phone) || '';
    var history = c.orders.filter(function (x) { return x.id !== o.id && x.customer && x.customer.phone === phone; });
    var histHtml = history.length ? history.map(function (h) {
      return '<tr><td>' + esc(h.id) + '</td><td>' + fmtDateShort(h.createdAt) + '</td><td>' + money(h.total) + '</td><td>' + statusPill(h.status) + '</td></tr>';
    }).join('') : '<tr><td colspan="4">এই ক্রেতার আগের কোনো অর্ডার নেই</td></tr>';
    var blocked = c.blocklist.indexOf(phone) !== -1;
    var next = NEXT_STATUS[o.status];
    var pay = o.payment || {};
    var mr = document.getElementById('modalRoot');
    mr.innerHTML =
      '<div class="modal"><div class="admin-card">' +
      '<h2>অর্ডার ' + esc(o.id) + '</h2>' + statusPill(o.status) + ' ' + riskHtml(o, c.orders, c.blocklist) +
      '<p>তারিখ: ' + fmtDate(o.createdAt) + '</p>' +
      '<h3>পণ্য</h3><table class="admin-table"><tbody>' + items + '</tbody></table>' +
      '<p>সাবটোটাল: ' + money(o.subtotal) + ' · ডেলিভারি: ' + money(o.delivery) + ' · ছাড়: ' + money(o.discount) + '<br><strong>মোট: ' + money(o.total) + '</strong></p>' +
      '<h3>ক্রেতা</h3><p>' + esc(o.customer && o.customer.name) + '<br>' + esc(phone) + '<br>' +
      esc(o.customer && o.customer.district) + ', ' + esc(o.customer && o.customer.upazila) + '<br>' + esc(o.customer && o.customer.address) + '</p>' +
      '<h3>পেমেন্ট</h3><p>' + esc(pay.method || 'ক্যাশ অন ডেলিভারি') + (pay.trxId ? '<br>TrxID: ' + esc(pay.trxId) : '') + '</p>' +
      '<h3>অবস্থা বদলান</h3><div>' +
      (next ? '<button class="btn btn-lime" data-action="advance-order" data-id="' + esc(o.id) + '">পরের ধাপ: ' + esc(STATUS_BN[next]) + '</button> ' : '') +
      (o.status !== 'cancelled' && o.status !== 'delivered' ? '<button class="btn btn-danger" data-action="cancel-order" data-id="' + esc(o.id) + '">বাতিল করুন</button> ' : '') +
      (o.status === 'delivered' || o.status === 'shipped' ? '<button class="btn btn-ghost" data-action="return-order" data-id="' + esc(o.id) + '">ফেরত হিসেবে চিহ্নিত করুন</button> ' : '') +
      '</div>' +
      '<div class="form-grid">' +
      '<div class="field"><label>কুরিয়ার</label><input class="input" id="courierInput" value="' + esc(o.courier || '') + '" placeholder="যেমন: Pathao, Steadfast"></div>' +
      '<div class="field"><label>ট্র্যাকিং নম্বর</label><input class="input" id="trackingInput" value="' + esc(o.tracking || '') + '"></div>' +
      '</div><button class="btn btn-ghost" data-action="save-courier" data-id="' + esc(o.id) + '">কুরিয়ার তথ্য সেভ করুন</button>' +
      '<h3>এই ক্রেতার আগের অর্ডার</h3><table class="admin-table"><tbody>' + histHtml + '</tbody></table>' +
      '<p><button class="btn ' + (blocked ? 'btn-ghost' : 'btn-danger') + '" data-action="toggle-block" data-phone="' + esc(phone) + '">' +
      (blocked ? 'ব্লকলিস্ট থেকে সরান' : 'এই নম্বর ব্লকলিস্টে রাখুন') + '</button></p>' +
      '<p><button class="btn btn-ghost" data-action="close-modal">বন্ধ করুন</button></p>' +
      '</div></div>';
  }
  function closeModal() {
    var mr = document.getElementById('modalRoot');
    if (mr) mr.innerHTML = '';
    state.openOrderId = null;
  }
  function updateOrderStatus(id, status) {
    Promise.resolve(DB.updateOrder(id, { status: status })).then(function () {
      toast('অর্ডারের অবস্থা: ' + (STATUS_BN[status] || status));
      loadAll().then(function () {
        renderView();
        if (state.openOrderId) openOrderModal(state.openOrderId);
      });
    }).catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
  }

  // ---------- কুপন ও ফ্ল্যাশ সেল ----------
  function viewCoupons() {
    var c = state.cache;
    var rows = c.coupons.map(function (cp) {
      return '<tr><td>' + esc(cp.code) + '</td><td>' + money(cp.amount) + '</td><td>' + money(cp.minOrder) + '</td>' +
        '<td>' + (cp.expiry ? fmtDateShort(cp.expiry) : '—') + '</td><td>' + (cp.active ? '<span class="pill pill-confirmed">চালু</span>' : '<span class="pill pill-cancelled">বন্ধ</span>') + '</td>' +
        '<td><button class="btn btn-ghost" data-action="edit-coupon" data-code="' + esc(cp.code) + '">বদলান</button> ' +
        '<button class="btn btn-danger" data-action="delete-coupon" data-code="' + esc(cp.code) + '">মুছুন</button></td></tr>';
    }).join('') || '<tr><td colspan="6"><div class="empty-state">কোনো কুপন নেই</div></td></tr>';
    var editing = state.editingCouponCode ? c.coupons.filter(function (x) { return x.code === state.editingCouponCode; })[0] : null;
    var cp2 = editing || {};
    var expiryVal = '';
    if (cp2.expiry) {
      var d = new Date(cp2.expiry);
      if (!isNaN(d)) expiryVal = d.toISOString().slice(0, 10);
    }
    var flashVal = '';
    if (c.settings && c.settings.flashEnd) {
      var fd = new Date(c.settings.flashEnd);
      if (!isNaN(fd)) flashVal = new Date(fd.getTime() - fd.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
    return '<h1>কুপন ও ফ্ল্যাশ সেল</h1>' +
      '<div class="admin-card"><table class="admin-table"><thead><tr><th>কোড</th><th>ছাড়</th><th>ন্যূনতম অর্ডার</th><th>মেয়াদ</th><th>অবস্থা</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>' + (editing ? 'কুপন বদলান' : 'নতুন কুপন') + '</h2>' +
      '<form id="couponForm"><div class="form-grid">' +
      '<div class="field"><label>কোড * (যেমন: FIRST100)</label><input class="input" name="code" value="' + esc(cp2.code || '') + '" required></div>' +
      '<div class="field"><label>ছাড়ের পরিমাণ (টাকা) *</label><input class="input" type="number" name="amount" value="' + esc(cp2.amount || '') + '" required></div>' +
      '<div class="field"><label>ন্যূনতম অর্ডার (টাকা)</label><input class="input" type="number" name="minOrder" value="' + esc(cp2.minOrder || '') + '"></div>' +
      '<div class="field"><label>মেয়াদ শেষের তারিখ</label><input class="input" type="date" name="expiry" value="' + esc(expiryVal) + '"></div>' +
      '<div class="field"><label><input type="checkbox" name="active"' + (cp2.active !== false ? ' checked' : '') + '> চালু আছে</label></div>' +
      '</div><button class="btn btn-lime" type="submit">কুপন সেভ করুন</button> ' +
      (editing ? '<button class="btn btn-ghost" type="button" data-action="cancel-edit-coupon">বাতিল</button>' : '') +
      '</form></div>' +
      '<div class="admin-card"><h2>ফ্ল্যাশ সেল</h2>' +
      '<p>ফ্ল্যাশ সেল শেষ হওয়ার সময় বসালে দোকানের পেজে কাউন্টডাউন দেখায়। ফ্ল্যাশে রাখা পণ্যগুলো পণ্য পেজ থেকে বেছে নিন।</p>' +
      '<form id="flashForm"><div class="field"><label>ফ্ল্যাশ সেল শেষ</label><input class="input" type="datetime-local" name="flashEnd" value="' + esc(flashVal) + '"></div>' +
      '<button class="btn btn-lime" type="submit">ফ্ল্যাশ সেলের সময় সেভ করুন</button></form>' +
      (c.settings && c.settings.flashEnd ? '<p class="lock-msg">বর্তমানে সেট করা: ' + fmtDate(c.settings.flashEnd) + '</p>' : '') +
      '</div>';
  }
  function bindCouponForms() {
    var f = document.getElementById('couponForm');
    if (f) f.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'সেভ হচ্ছে…';
      var cp = {
        code: f.code.value.trim().toUpperCase(),
        amount: Number(f.amount.value) || 0,
        minOrder: Number(f.minOrder.value) || 0,
        active: !!f.active.checked,
        expiry: f.expiry.value ? new Date(f.expiry.value).getTime() : null
      };
      Promise.resolve(DB.saveCoupon(cp)).then(function () {
        state.editingCouponCode = null;
        refresh('কুপন সেভ হয়েছে');
      }).catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); btn.disabled = false; });
    });
    var ff = document.getElementById('flashForm');
    if (ff) ff.addEventListener('submit', function (e) {
      e.preventDefault();
      var val = ff.flashEnd.value;
      var ts = val ? new Date(val).getTime() : null;
      Promise.resolve(DB.saveSettings({ flashEnd: ts })).then(function () {
        refresh('ফ্ল্যাশ সেলের সময় সেভ হয়েছে');
      }).catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    });
  }

  // ---------- রিভিউ ----------
  function viewReviews() {
    var c = state.cache;
    var chips =
      '<button class="chip' + (state.reviewFilter === 'pending' ? ' active' : '') + '" data-action="review-filter" data-filter="pending">অপেক্ষমাণ</button> ' +
      '<button class="chip' + (state.reviewFilter === 'approved' ? ' active' : '') + '" data-action="review-filter" data-filter="approved">অনুমোদিত</button>';
    var list = c.reviews.filter(function (r) {
      return state.reviewFilter === 'approved' ? !!r.approved : !r.approved;
    });
    var rows = list.map(function (r) {
      var p = productById(r.productId);
      return '<div class="admin-card">' +
        '<p><strong>' + esc(r.name) + '</strong> · ' + esc(stars(r.rating)) + ' ' + bn((+r.rating || 0).toFixed(1)) + '/৫' +
        (r.verified ? ' <span class="pill pill-confirmed">যাচাইকৃত ক্রেতা</span>' : '') +
        (p && p.demo ? ' <span class="pill">ডেমো পণ্য</span>' : '') + '</p>' +
        '<p>পণ্য: ' + esc(p ? p.name : r.productId) + ' · ' + fmtDateShort(r.date) + '</p>' +
        '<p>' + esc(r.text) + '</p>' +
        (r.reply ? '<p><strong>আপনার উত্তর:</strong> ' + esc(r.reply) + '</p>' : '') +
        '<div class="field"><label>উত্তর লিখুন</label><input class="input" id="reply-' + esc(r.id) + '" value="' + esc(r.reply || '') + '" placeholder="ধন্যবাদ! …"></div>' +
        '<button class="btn btn-ghost" data-action="reply-review" data-id="' + esc(r.id) + '">উত্তর সেভ করুন</button> ' +
        (!r.approved ? '<button class="btn btn-lime" data-action="approve-review" data-id="' + esc(r.id) + '">অনুমোদন করুন</button> ' : '') +
        '<button class="btn btn-danger" data-action="delete-review" data-id="' + esc(r.id) + '">মুছুন</button>' +
        '</div>';
    }).join('') || '<div class="empty-state">এখানে কোনো রিভিউ নেই</div>';
    return '<h1>রিভিউ</h1><div class="admin-card">' + chips + '</div>' + rows;
  }

  // ---------- প্রশ্ন-উত্তর ----------
  function viewQna() {
    var c = state.cache;
    var list = c.qna.slice().sort(function (a, b) {
      var au = !a.a, bu = !b.a;
      if (au !== bu) return au ? -1 : 1; // উত্তরহীন আগে
      return toTs(b.date) - toTs(a.date);
    });
    var rows = list.map(function (q) {
      var p = productById(q.productId);
      return '<div class="admin-card">' +
        '<p><strong>' + esc(q.asker || 'ক্রেতা') + '</strong> · ' + fmtDateShort(q.date) + (q.a ? '' : ' <span class="pill pill-pending">উত্তর বাকি</span>') + '</p>' +
        '<p>পণ্য: ' + esc(p ? p.name : q.productId) + '</p>' +
        '<p><strong>প্রশ্ন:</strong> ' + esc(q.q) + '</p>' +
        (q.a ? '<p><strong>উত্তর:</strong> ' + esc(q.a) + '</p>' : '') +
        '<div class="field"><label>' + (q.a ? 'উত্তর বদলান' : 'উত্তর লিখুন') + '</label><input class="input" id="qna-' + esc(q.id) + '" value="' + esc(q.a || '') + '"></div>' +
        '<button class="btn btn-lime" data-action="answer-qna" data-id="' + esc(q.id) + '">উত্তর পাঠান</button>' +
        '</div>';
    }).join('') || '<div class="empty-state">কোনো প্রশ্ন আসেনি</div>';
    return '<h1>প্রশ্ন-উত্তর</h1>' + rows;
  }

  // ---------- লিড ----------
  function viewLeads() {
    var c = state.cache;
    var rows = c.leads.map(function (l) {
      var detail = '';
      if (l.type === 'checkout') detail = 'কার্ট মোট: ' + money(l.cartTotal);
      else {
        var p = l.productId ? productById(l.productId) : null;
        detail = p ? esc(p.name) : esc(l.productId || '—');
      }
      var typeBn = l.type === 'checkout' ? 'চেকআউট অসম্পূর্ণ' : 'স্টক এলে জানান';
      return '<tr><td>' + esc(typeBn) + '</td><td>' + esc(l.phone) + '</td><td>' + detail + '</td><td>' + fmtDate(l.at) + '</td></tr>';
    }).join('') || '<tr><td colspan="4"><div class="empty-state">কোনো লিড নেই</div></td></tr>';
    return '<h1>লিড</h1>' +
      '<div class="banner-warn">এই নম্বরগুলোতে WhatsApp-এ যোগাযোগ করুন — অর্ডার শেষ করতে সাহায্য চাইতে পারেন বা স্টক এলে জানাতে পারেন।</div>' +
      '<div class="admin-card"><table class="admin-table"><thead><tr><th>ধরন</th><th>মোবাইল</th><th>বিবরণ</th><th>সময়</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  // ---------- অ্যানালিটিক্স ----------
  function viewAnalytics() {
    var c = state.cache;
    var stats = c.stats || {};
    var cards = [
      ['আজকের ভিজিটর', bn(stats.visitsToday || 0)],
      ['৭ দিনের ভিজিটর', bn(stats.visits7 || 0)],
      ['৩০ দিনের ভিজিটর', bn(stats.visits30 || 0)],
      ['ফেরতের হার', bn(returnRate()) + '%'],
      ['৩০ দিনের বিক্রি', money(salesSince(30))],
      ['আসল লাভ (সবসময়)', money(realProfit())]
    ].map(function (x) {
      return '<div class="stat-card"><div class="stat-label">' + esc(x[0]) + '</div><div class="stat-value">' + esc(x[1]) + '</div></div>';
    }).join('');

    var bySold = c.products.slice().sort(function (a, b) { return (b.soldCount || 0) - (a.soldCount || 0); }).slice(0, 10);
    var soldRows = bySold.map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td>' + bn(p.soldCount || 0) + 'টি</td></tr>';
    }).join('') || '<tr><td colspan="2"><div class="empty-state">ডেটা নেই</div></td></tr>';

    var qtyMap = {};
    c.orders.forEach(function (o) {
      (o.items || []).forEach(function (it) {
        qtyMap[it.productId] = (qtyMap[it.productId] || 0) + (Number(it.qty) || 1);
      });
    });
    var byQty = Object.keys(qtyMap).map(function (id) {
      var p = productById(id);
      return { name: p ? p.name : id, qty: qtyMap[id] };
    }).sort(function (a, b) { return b.qty - a.qty; }).slice(0, 10);
    var qtyRows = byQty.map(function (x) {
      return '<tr><td>' + esc(x.name) + '</td><td>' + bn(x.qty) + 'টি</td></tr>';
    }).join('') || '<tr><td colspan="2"><div class="empty-state">ডেটা নেই</div></td></tr>';

    var searchMap = {};
    (stats.searches || []).forEach(function (s) {
      var term = (s.term || '').trim();
      if (!term) return;
      if (!searchMap[term]) searchMap[term] = { count: 0, zero: 0 };
      searchMap[term].count++;
      if (!s.results) searchMap[term].zero++;
    });
    var searchRows = Object.keys(searchMap).sort(function (a, b) { return searchMap[b].count - searchMap[a].count; }).slice(0, 15).map(function (t) {
      return '<tr><td>' + esc(t) + '</td><td>' + bn(searchMap[t].count) + 'বার</td></tr>';
    }).join('') || '<tr><td colspan="2"><div class="empty-state">কোনো সার্চ হয়নি</div></td></tr>';
    var zeroRows = Object.keys(searchMap).filter(function (t) { return searchMap[t].zero > 0; }).map(function (t) {
      return '<tr><td>' + esc(t) + '</td><td>' + bn(searchMap[t].zero) + 'বার ফলাফল ছাড়া</td></tr>';
    }).join('') || '<tr><td colspan="2"><div class="empty-state">ফলাফল-ছাড়া সার্চ নেই — ভালো!</div></td></tr>';

    var payMap = {};
    c.orders.filter(function (o) { return o.status === 'delivered'; }).forEach(function (o) {
      var m = (o.payment && o.payment.method) || 'ক্যাশ অন ডেলিভারি';
      payMap[m] = (payMap[m] || 0) + (Number(o.total) || 0);
    });
    var payRows = Object.keys(payMap).map(function (m) {
      return '<tr><td>' + esc(m) + '</td><td>' + money(payMap[m]) + '</td></tr>';
    }).join('') || '<tr><td colspan="2"><div class="empty-state">ডেলিভারি হওয়া অর্ডার নেই</div></td></tr>';

    return '<h1>অ্যানালিটিক্স</h1>' +
      '<div class="stat-grid">' + cards + '</div>' +
      '<div class="admin-card"><h2>সবচেয়ে বেশি বিক্রিত পণ্য (soldCount অনুযায়ী)</h2><table class="admin-table"><tbody>' + soldRows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>অর্ডারে সবচেয়ে বেশি পরিমাণ</h2><table class="admin-table"><tbody>' + qtyRows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>সবচেয়ে বেশি খোঁজা শব্দ</h2><table class="admin-table"><tbody>' + searchRows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>ফলাফল ছাড়া সার্চ (এই পণ্যগুলো আনতে পারেন)</h2><table class="admin-table"><tbody>' + zeroRows + '</tbody></table></div>' +
      '<div class="admin-card"><h2>পেমেন্ট পদ্ধতি অনুযায়ী আয় (ডেলিভারি হওয়া)</h2><table class="admin-table"><tbody>' + payRows + '</tbody></table></div>';
  }

  // ---------- সেটিংস ----------
  function viewSettings() {
    var c = state.cache;
    var s = c.settings || {};
    var hasDemo = c.products.some(function (p) { return p.demo; });
    var fb = DB.isFirebase && DB.isFirebase();
    var fbHtml = fb
      ? '<p><span class="pill pill-confirmed">Firebase কানেক্ট আছে</span></p>' +
        '<p>প্রথমবার হলে ডেমো পণ্যগুলো Firestore-এ তুলুন, তারপর নিজের পণ্য দিয়ে বদলে নিন।</p>' +
        '<button class="btn btn-lime" data-action="seed-firestore">Firestore-এ ডেমো পণ্য লোড করুন</button>' +
        '<p class="lock-msg" id="seedMsg"></p>'
      : '<p><span class="pill pill-pending">ডেমো মোড</span></p>' +
        '<p>আসল বিক্রির জন্য Firebase কানেক্ট করুন: (১) Firebase প্রজেক্ট বানান, (২) config GitHub Secret FIREBASE_CONFIG_JSON-এ বসান (কোডে নয়), (৩) Firestore ও Email/Password লগইন চালু করুন, (৪) firestore.rules প্রকাশ করুন।</p>' +
        '<p>পুরো ধাপে-ধাপে গাইড: <strong>firebase-setup-guide-bangla.md</strong> ফাইলটি দেখুন।</p>';
    return '<h1>সেটিংস</h1>' +
      (hasDemo ? '<div class="banner-warn">ডেমো পণ্য/রিভিউ আছে — আসল বিক্রির আগে বদলে নিন।</div>' : '') +
      '<div class="admin-card"><h2>দোকানের তথ্য</h2>' +
      '<form id="settingsForm"><div class="form-grid">' +
      '<div class="field"><label>দোকানের নাম</label><input class="input" name="shopName" value="' + esc(s.shopName || '') + '"></div>' +
      '<div class="field"><label>WhatsApp নম্বর</label><input class="input" name="whatsapp" value="' + esc(s.whatsapp || '') + '" placeholder="8801…"></div>' +
      '<div class="field"><label>Messenger লিংক/ইউজারনেম</label><input class="input" name="messenger" value="' + esc(s.messenger || '') + '"></div>' +
      '<div class="field"><label>bKash নম্বর</label><input class="input" name="bkash" value="' + esc(s.bkash || '') + '"></div>' +
      '<div class="field"><label>Nagad নম্বর</label><input class="input" name="nagad" value="' + esc(s.nagad || '') + '"></div>' +
      '<div class="field"><label>Rocket নম্বর</label><input class="input" name="rocket" value="' + esc(s.rocket || '') + '"></div>' +
      '<div class="field"><label>Upay নম্বর</label><input class="input" name="upay" value="' + esc(s.upay || '') + '"></div>' +
      '<div class="field"><label>ঢাকার ভিতরে ডেলিভারি চার্জ (টাকা)</label><input class="input" type="number" name="deliveryInside" value="' + esc(s.deliveryInside != null ? s.deliveryInside : '') + '"></div>' +
      '<div class="field"><label>ঢাকার বাইরে ডেলিভারি চার্জ (টাকা)</label><input class="input" type="number" name="deliveryOutside" value="' + esc(s.deliveryOutside != null ? s.deliveryOutside : '') + '"></div>' +
      '<div class="field"><label>ফ্রি ডেলিভারির সীমা (এই টাকার ওপরে অর্ডারে ফ্রি)</label><input class="input" type="number" name="freeThreshold" value="' + esc(s.freeThreshold != null ? s.freeThreshold : '') + '"></div>' +
      '<div class="field"><label>হোমপেজের বড় শিরোনাম</label><input class="input" name="heroTitle" value="' + esc(s.heroTitle || '') + '"></div>' +
      '<div class="field"><label>হোমপেজের ছোট লেখা</label><input class="input" name="heroSub" value="' + esc(s.heroSub || '') + '"></div>' +
      '</div><button class="btn btn-lime" type="submit">সেটিংস সেভ করুন</button></form></div>' +
      '<div class="admin-card"><h2>পাসওয়ার্ড বদলান</h2>' +
      '<form id="pwForm"><div class="form-grid">' +
      '<div class="field"><label>পুরনো পাসওয়ার্ড</label><input class="input" type="password" name="oldPw" autocomplete="current-password" required></div>' +
      '<div class="field"><label>নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)</label><input class="input" type="password" name="newPw" autocomplete="new-password" required></div>' +
      '<div class="field"><label>নতুন পাসওয়ার্ড আবার</label><input class="input" type="password" name="confirmPw" autocomplete="new-password" required></div>' +
      '</div><p class="lock-msg" id="pwErr"></p><button class="btn btn-lime" type="submit">পাসওয়ার্ড বদলান</button></form></div>' +
      '<div class="admin-card"><h2>গোপন নোট (শুধু অ্যাডমিন)</h2>' +
      '<p>এখানকার তথ্য Firestore-এর settings/private-এ থাকে — ক্রেতা দেখতে পায় না, GitHub কোডেও থাকে না। সাপ্লায়ারের যোগাযোগ, নিজের নোট ইত্যাদি রাখুন।</p>' +
      '<form id="privateForm"><div class="form-grid">' +
      '<div class="field"><label>গোপন নোট</label><textarea class="input" name="privateNotes" rows="3"></textarea></div>' +
      '<div class="field"><label>সাপ্লায়ারের যোগাযোগ</label><textarea class="input" name="supplierContacts" rows="3"></textarea></div>' +
      '</div><button class="btn btn-lime" type="submit">গোপন নোট সেভ করুন</button></form></div>' +
      '<div class="admin-card"><h2>Firebase</h2>' + fbHtml + '</div>';
  }
  function bindSettingsForms() {
    var f = document.getElementById('settingsForm');
    if (f) f.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', f);
      btn.disabled = true; btn.textContent = 'সেভ হচ্ছে…';
      var patch = {
        shopName: f.shopName.value.trim(),
        whatsapp: f.whatsapp.value.trim(),
        messenger: f.messenger.value.trim(),
        bkash: f.bkash.value.trim(),
        nagad: f.nagad.value.trim(),
        rocket: f.rocket.value.trim(),
        upay: f.upay.value.trim(),
        deliveryInside: Number(f.deliveryInside.value) || 0,
        deliveryOutside: Number(f.deliveryOutside.value) || 0,
        freeThreshold: Number(f.freeThreshold.value) || 0,
        heroTitle: f.heroTitle.value.trim(),
        heroSub: f.heroSub.value.trim()
      };
      Promise.resolve(DB.saveSettings(patch)).then(function () {
        refresh('সেটিংস সেভ হয়েছে');
      }).catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); btn.disabled = false; });
    });
    var prv = document.getElementById('privateForm');
    if (prv && DB.getPrivateSettings) {
      Promise.resolve(DB.getPrivateSettings()).then(function (ps) {
        ps = ps || {};
        prv.privateNotes.value = ps.privateNotes || '';
        prv.supplierContacts.value = ps.supplierContacts || '';
      }).catch(function () { /* গোপন নোট লোড না হলেও বাকি সেটিংস চলবে */ });
      prv.addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = $('button[type=submit]', prv);
        btn.disabled = true; btn.textContent = 'সেভ হচ্ছে…';
        Promise.resolve(DB.savePrivateSettings({
          privateNotes: prv.privateNotes.value.trim(),
          supplierContacts: prv.supplierContacts.value.trim()
        })).then(function () {
          toast('গোপন নোট সেভ হয়েছে');
          btn.disabled = false; btn.textContent = 'গোপন নোট সেভ করুন';
        }).catch(function (ex) {
          toast('হয়নি: ' + (ex && ex.message ? ex.message : ex));
          btn.disabled = false; btn.textContent = 'গোপন নোট সেভ করুন';
        });
      });
    }
    var pf = document.getElementById('pwForm');
    if (pf) pf.addEventListener('submit', function (e) {
      e.preventDefault();
      var err = $('#pwErr');
      if (pf.newPw.value.length < 6) { err.textContent = 'নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'; return; }
      if (pf.newPw.value !== pf.confirmPw.value) { err.textContent = 'নতুন পাসওয়ার্ড দুইবার মিলছে না।'; return; }
      var btn = $('button[type=submit]', pf);
      btn.disabled = true; btn.textContent = 'বদলানো হচ্ছে…';
      Promise.resolve(DB.changePassword(pf.oldPw.value, pf.newPw.value)).then(function () {
        toast('পাসওয়ার্ড বদলে গেছে');
        pf.reset();
        btn.disabled = false; btn.textContent = 'পাসওয়ার্ড বদলান';
      }).catch(function (ex) {
        err.textContent = 'হয়নি: ' + (ex && ex.message ? ex.message : ex);
        btn.disabled = false; btn.textContent = 'পাসওয়ার্ড বদলান';
      });
    });
  }

  // ---------- ক্লিক হ্যান্ডলিং (ইভেন্ট ডেলিগেশন) ----------
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');
    if (action === 'logout') {
      e.preventDefault();
      Promise.resolve(DB.logoutAdmin()).then(function () { location.hash = '#/dashboard'; renderLogin(); }).catch(function () { renderLogin(); });
    } else if (action === 'edit-product') {
      state.editingProductId = id;
      if (state.route !== 'products') { location.hash = '#/products'; }
      else { renderView(); window.scrollTo(0, document.body.scrollHeight); }
    } else if (action === 'cancel-edit-product') {
      state.editingProductId = null; renderView();
    } else if (action === 'delete-product') {
      var p = productById(id);
      if (!confirm('"' + (p ? p.name : id) + '" পণ্যটা মুছে ফেলবেন? এটা ফেরত আনা যাবে না।')) return;
      Promise.resolve(DB.deleteProduct(id)).then(function () { refresh('পণ্য মুছে গেছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'edit-category') {
      state.editingCategoryId = id; renderView();
    } else if (action === 'cancel-edit-category') {
      state.editingCategoryId = null; renderView();
    } else if (action === 'delete-category') {
      var count = state.cache.products.filter(function (p) { return p.category === id; }).length;
      var msg = count > 0
        ? 'সতর্কতা: এই ক্যাটাগরিতে ' + bn(count) + 'টি পণ্য আছে। তবুও মুছবেন?'
        : 'এই ক্যাটাগরি মুছে ফেলবেন?';
      if (!confirm(msg)) return;
      Promise.resolve(DB.deleteCategory(id)).then(function () { refresh('ক্যাটাগরি মুছে গেছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'order-filter') {
      state.orderFilter = el.getAttribute('data-filter'); renderView();
    } else if (action === 'open-order') {
      openOrderModal(id);
    } else if (action === 'close-modal') {
      closeModal();
    } else if (action === 'advance-order') {
      var o = state.cache.orders.filter(function (x) { return x.id === id; })[0];
      if (o && NEXT_STATUS[o.status]) updateOrderStatus(id, NEXT_STATUS[o.status]);
    } else if (action === 'cancel-order') {
      if (!confirm('এই অর্ডার বাতিল করবেন?')) return;
      updateOrderStatus(id, 'cancelled');
    } else if (action === 'return-order') {
      if (!confirm('এই অর্ডার ফেরত হিসেবে চিহ্নিত করবেন?')) return;
      updateOrderStatus(id, 'returned');
    } else if (action === 'save-courier') {
      var courier = ($('#courierInput') || {}).value || '';
      var tracking = ($('#trackingInput') || {}).value || '';
      Promise.resolve(DB.updateOrder(id, { courier: courier.trim(), tracking: tracking.trim() })).then(function () {
        toast('কুরিয়ার তথ্য সেভ হয়েছে');
        loadAll().then(function () { renderView(); if (state.openOrderId) openOrderModal(state.openOrderId); });
      }).catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'toggle-block') {
      var phone = el.getAttribute('data-phone') || '';
      if (!phone) return;
      var list = state.cache.blocklist.slice();
      var idx = list.indexOf(phone);
      if (idx === -1) list.push(phone); else list.splice(idx, 1);
      Promise.resolve(DB.saveBlocklist(list)).then(function () {
        toast(idx === -1 ? 'নম্বর ব্লকলিস্টে গেছে' : 'নম্বর ব্লকলিস্ট থেকে সরেছে');
        loadAll().then(function () { renderView(); if (state.openOrderId) openOrderModal(state.openOrderId); });
      }).catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'edit-coupon') {
      state.editingCouponCode = el.getAttribute('data-code'); renderView();
    } else if (action === 'cancel-edit-coupon') {
      state.editingCouponCode = null; renderView();
    } else if (action === 'delete-coupon') {
      var code = el.getAttribute('data-code');
      if (!confirm('"' + code + '" কুপনটা মুছে ফেলবেন?')) return;
      Promise.resolve(DB.deleteCoupon(code)).then(function () { refresh('কুপন মুছে গেছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'review-filter') {
      state.reviewFilter = el.getAttribute('data-filter'); renderView();
    } else if (action === 'approve-review') {
      Promise.resolve(DB.moderateReview(id, { approved: true })).then(function () { refresh('রিভিউ অনুমোদিত হয়েছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'delete-review') {
      if (!confirm('এই রিভিউ মুছে ফেলবেন?')) return;
      Promise.resolve(DB.deleteReview(id)).then(function () { refresh('রিভিউ মুছে গেছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'reply-review') {
      var inp = document.getElementById('reply-' + id);
      var val = inp ? inp.value.trim() : '';
      Promise.resolve(DB.moderateReview(id, { reply: val })).then(function () { refresh('উত্তর সেভ হয়েছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'answer-qna') {
      var qinp = document.getElementById('qna-' + id);
      var ans = qinp ? qinp.value.trim() : '';
      if (!ans) { toast('আগে উত্তর লিখুন'); return; }
      Promise.resolve(DB.answerQna(id, ans)).then(function () { refresh('উত্তর পাঠানো হয়েছে'); })
        .catch(function (ex) { toast('হয়নি: ' + (ex && ex.message ? ex.message : ex)); });
    } else if (action === 'seed-firestore') {
      if (!confirm('ডেমো পণ্যগুলো Firestore-এ লোড করবেন? আগে থেকে থাকলে ওভাররাইট হতে পারে।')) return;
      el.disabled = true; el.textContent = 'লোড হচ্ছে…';
      Promise.resolve(DB.seedToFirestore()).then(function () {
        var m = document.getElementById('seedMsg');
        if (m) m.textContent = 'সফল! ডেমো পণ্য Firestore-এ লোড হয়েছে। এবার দোকানের পেজ খুলে দেখুন পণ্য দেখাচ্ছে কিনা।';
        toast('Firestore-এ ডেমো পণ্য লোড হয়েছে');
        loadAll().then(renderView);
      }).catch(function (ex) {
        var m2 = document.getElementById('seedMsg');
        if (m2) m2.textContent = 'হয়নি: ' + (ex && ex.message ? ex.message : ex);
        el.disabled = false; el.textContent = 'Firestore-এ ডেমো পণ্য লোড করুন';
      });
    }
  });

  // অর্ডার সার্চ — টাইপ করলেই ফিল্টার (ডেলিগেশন)
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'orderSearch') {
      state.orderSearch = e.target.value;
      var pos = e.target.selectionStart;
      renderView();
      var inp = document.getElementById('orderSearch');
      if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (ex) {} }
    }
  });

  // হ্যাশ রাউট বদলালে ভিউ বদলায়
  window.addEventListener('hashchange', function () {
    var cur = null;
    try { cur = DB.currentAdmin(); } catch (e) {}
    if (!cur) return;
    var route = (location.hash || '#/dashboard').replace('#/', '').split('?')[0] || 'dashboard';
    var valid = NAV.map(function (n) { return n[0]; });
    if (valid.indexOf(route) === -1) route = 'dashboard';
    if (route !== state.route) {
      state.route = route;
      closeModal();
      renderView();
    }
  });

  // শুরু
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
