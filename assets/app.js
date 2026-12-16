/* ============================================================
   আমাদের পণ্য — স্টোরফ্রন্ট লজিক (assets/app.js)
   GitHub Pages + Firebase (window.DB) — কোনো এক্সটার্নাল লাইব্রেরি নয়
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- হেল্পার ---------------- */
  var BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  function bn(n) {
    return String(n).replace(/[0-9]/g, function (d) { return BN_DIGITS[+d]; });
  }
  function money(n) {
    var v = Math.round(+n || 0);
    return '৳' + bn(String(v));
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function stars(rating) {
    var r = Math.round(+rating || 0);
    var out = '<span class="stars" style="color:#f5a623;letter-spacing:1px" aria-label="' + (+rating || 0).toFixed(1) + ' স্টার">';
    for (var i = 1; i <= 5; i++) out += (i <= r ? '★' : '☆');
    return out + '</span>';
  }
  function discountPct(p) {
    var price = +p.price || 0, old = +p.oldPrice || 0;
    if (!old || old <= price) return 0;
    return Math.round(((old - price) / old) * 100);
  }
  function fmtDate(d) {
    try {
      var dt = new Date(d);
      if (isNaN(dt)) return '';
      return bn(dt.toLocaleDateString('en-GB'));
    } catch (e) { return ''; }
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function debounce(fn, ms) {
    var t; return function () { var a = arguments, c = this; clearTimeout(t); t = setTimeout(function () { fn.apply(c, a); }, ms); };
  }
  function imgOf(p) {
    if (p && p.images && p.images.length) return p.images[0];
    return 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=80&auto=format&fit=crop';
  }

  /* ---------------- স্টেট ---------------- */
  var settings = {
    whatsapp: '', messenger: '', bkash: '', nagad: '', rocket: '', upay: '',
    deliveryInside: 60, deliveryOutside: 120, freeThreshold: 1000,
    heroTitle: 'ঘর সাজান নিজের মতো করে', heroSub: 'সেরা দামে সেরা পণ্য — ক্যাশ অন ডেলিভারিতে',
    flashEnd: '', shopName: 'আমাদের পণ্য'
  };
  var products = [], categories = [], coupons = [];
  var cart = load('ap_cart', []);            // [{productId,color,size,qty}]
  var wishlist = load('ap_wishlist', []);    // [ids]
  var recent = load('ap_recent', []);        // [ids]
  var helpfulDone = load('ap_helpful', []);  // [reviewIds]
  var couponApplied = null;                  // {code,type,value}
  var shopState = { query: '', category: '', min: '', max: '', rating4: false, inStock: false, onSale: false, color: '', size: '', sort: 'popular' };
  var pdState = { id: '', color: '', size: '', qty: 1, imgIndex: 0, ratingInput: 5 };
  var countdownTimer = null;
  var leadSent = false;
  var lastOrder = null;

  function load(key, fallback) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; }
    catch (e) { return fallback; }
  }
  function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }

  /* ---------------- জেলা তালিকা ---------------- */
  var DHAKA_DISTRICTS = ['ঢাকা', 'গাজীপুর', 'নারায়ণগঞ্জ', 'টাঙ্গাইল', 'কিশোরগঞ্জ', 'মানিকগঞ্জ', 'মুন্সীগঞ্জ', 'রাজবাড়ী', 'মাদারীপুর', 'গোপালগঞ্জ', 'ফরিদপুর', 'শরীয়তপুর', 'নরসিংদী'];
  var ALL_DISTRICTS = DHAKA_DISTRICTS.concat([
    'চট্টগ্রাম', 'কক্সবাজার', 'রাঙ্গামাটি', 'বান্দরবান', 'খাগড়াছড়ি', 'ফেনী', 'লক্ষ্মীপুর', 'চাঁদপুর', 'নোয়াখালী', 'ব্রাহ্মণবাড়িয়া', 'কুমিল্লা',
    'রাজশাহী', 'নাটোর', 'জয়পুরহাট', 'চাঁপাইনবাবগঞ্জ', 'নওগাঁ', 'বগুড়া', 'পাবনা', 'সিরাজগঞ্জ',
    'খুলনা', 'সাতক্ষীরা', 'মেহেরপুর', 'নড়াইল', 'চুয়াডাঙ্গা', 'কুষ্টিয়া', 'মাগুরা', 'ঝিনাইদহ', 'যশোর', 'বাগেরহাট',
    'বরিশাল', 'ঝালকাঠি', 'পটুয়াখালী', 'পিরোজপুর', 'ভোলা', 'বরগুনা',
    'সিলেট', 'মৌলভীবাজার', 'হবিগঞ্জ', 'সুনামগঞ্জ',
    'রংপুর', 'পঞ্চগড়', 'দিনাজপুর', 'লালমনিরহাট', 'নীলফামারী', 'গাইবান্ধা', 'ঠাকুরগাঁও', 'কুড়িগ্রাম',
    'ময়মনসিংহ', 'শেরপুর', 'জামালপুর', 'নেত্রকোণা'
  ]);

  /* ---------------- সার্চ সিনোনিম ---------------- */
  var SYNONYMS = {
    'lamp': ['ল্যাম্প', 'লাইট'], 'ল্যাম্প': ['ল্যাম্প', 'লাইট'], 'light': ['ল্যাম্প', 'লাইট'], 'লাইট': ['ল্যাম্প', 'লাইট'], 'বাতি': ['ল্যাম্প', 'লাইট'],
    'jama': ['পাঞ্জাবি'], 'জামা': ['পাঞ্জাবি'], 'panjabi': ['পাঞ্জাবি'], 'পাঞ্জাবি': ['পাঞ্জাবি'],
    'watch': ['ওয়াচ'], 'ঘড়ি': ['ওয়াচ'], 'ghori': ['ওয়াচ'],
    'earbuds': ['ইয়ারবাডস'], 'ইয়ারবাডস': ['ইয়ারবাডস'], 'হেডফোন': ['ইয়ারবাডস'],
    'kettle': ['কেটলি'], 'কেটলি': ['কেটলি'],
    'fan': ['ফ্যান'], 'ফ্যান': ['ফ্যান'],
    'bag': ['ব্যাগ'], 'ব্যাগ': ['ব্যাগ'],
    'shoe': ['জুতা'], 'জুতা': ['জুতা'],
    'hijab': ['হিজাব'], 'হিজাব': ['হিজাব'],
    'chopper': ['চপার'], 'চপার': ['চপার'],
    'bottle': ['বোতল'], 'বোতল': ['বোতল'],
    'strip': ['স্ট্রিপ'], 'স্ট্রিপ': ['স্ট্রিপ'],
    'moon': ['মুন', 'চাঁদ'], 'মুন': ['মুন', 'চাঁদ'], 'চাঁদ': ['মুন', 'চাঁদ'],
    'crystal': ['ক্রিস্টাল'], 'ক্রিস্টাল': ['ক্রিস্টাল']
  };
  function searchTokens(term) {
    var t = String(term || '').toLowerCase().trim();
    if (!t) return [];
    var tokens = [t];
    Object.keys(SYNONYMS).forEach(function (k) {
      if (t.indexOf(k) !== -1) SYNONYMS[k].forEach(function (s) { if (tokens.indexOf(s) === -1) tokens.push(s); });
    });
    t.split(/\s+/).forEach(function (w) { if (w && tokens.indexOf(w) === -1) tokens.push(w); });
    return tokens;
  }
  function catName(catId) {
    var c = categories.filter(function (x) { return x.id === catId || x.name === catId; })[0];
    return c ? c.name : (catId || '');
  }
  function matchProduct(p, tokens) {
    if (!tokens.length) return true;
    var hay = (p.name + ' ' + p.category + ' ' + catName(p.category) + ' ' + (p.description || '')).toLowerCase();
    return tokens.some(function (tok) { return hay.indexOf(tok.toLowerCase()) !== -1; });
  }
  function searchProducts(term) {
    var tokens = searchTokens(term);
    return products.filter(function (p) { return matchProduct(p, tokens); });
  }

  /* ---------------- টোস্ট / মডাল ---------------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast'); if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }
  function openModal(html) {
    var root = $('#modalRoot'); if (!root) return;
    root.innerHTML = '<div class="modal"><div class="modal-card">' + html + '</div></div>';
  }
  function closeModal() { var r = $('#modalRoot'); if (r) r.innerHTML = ''; }

  /* ---------------- কার্ট ---------------- */
  function cartQtyTotal() { return cart.reduce(function (s, i) { return s + (+i.qty || 0); }, 0); }
  function productById(id) { return products.filter(function (p) { return String(p.id) === String(id); })[0] || null; }
  function cartSubtotal() {
    return cart.reduce(function (s, i) { var p = productById(i.productId); return s + (p ? (+p.price || 0) * i.qty : 0); }, 0);
  }
  function computeDiscount(subtotal) {
    if (!couponApplied) return 0;
    if (couponApplied.minOrder && subtotal < couponApplied.minOrder) return 0;
    var d = couponApplied.type === 'percent' ? Math.round(subtotal * couponApplied.value / 100) : (+couponApplied.value || 0);
    return Math.min(d, subtotal);
  }
  function deliveryCharge(subtotal, district) {
    if (!cart.length || subtotal <= 0) return 0;
    if (subtotal >= (+settings.freeThreshold || Infinity)) return 0;
    if (district) return DHAKA_DISTRICTS.indexOf(district) !== -1 ? (+settings.deliveryInside || 0) : (+settings.deliveryOutside || 0);
    return +settings.deliveryInside || 0;
  }
  function updateCartBadges() {
    var n = cartQtyTotal();
    $$('#bnCartBadge, .cart-badge').forEach(function (el) {
      el.textContent = bn(n);
      el.hidden = n <= 0;
    });
  }
  function renderCart() {
    var box = $('#cartItems'); if (!box) return;
    var title = $('#cartTitle'); if (title) title.textContent = 'আপনার কার্ট (' + bn(cartQtyTotal()) + ')';
    if (!cart.length) {
      box.innerHTML = '<div class="empty-state"><p style="font-size:40px">🛒</p><p>কার্ট খালি আছে</p><p>পছন্দের পণ্য যোগ করুন</p></div>';
    } else {
      box.innerHTML = cart.map(function (item, idx) {
        var p = productById(item.productId); if (!p) return '';
        var variant = [item.color, item.size].filter(Boolean).join(' • ');
        return '<div class="cart-item">' +
          '<img class="ci-img" src="' + esc(imgOf(p)) + '" alt="' + esc(p.name) + '">' +
          '<div class="ci-info"><div class="ci-name">' + esc(p.name) + '</div>' +
          (variant ? '<div class="ci-variant">' + esc(variant) + '</div>' : '') +
          '<div class="ci-price">' + money(p.price) + '</div>' +
          '<span class="ci-qty"><button type="button" data-cart-dec="' + idx + '">−</button><span class="qty-val">' + bn(item.qty) + '</span><button type="button" data-cart-inc="' + idx + '">+</button></span> ' +
          '<button type="button" class="ci-remove" data-cart-remove="' + idx + '">মুছুন</button></div>' +
          '<div class="ci-price">' + money(p.price * item.qty) + '</div></div>';
      }).join('');
    }
    var subtotal = cartSubtotal();
    var threshold = +settings.freeThreshold || 0;
    var remaining = threshold - subtotal;
    var freeText = $('#freeBarText'), freeFill = $('#freeBarFill');
    if (freeText) freeText.textContent = !cart.length ? '' : (remaining > 0 ? 'আর ' + money(remaining) + ' কিনলেই ডেলিভারি ফ্রি' : 'ডেলিভারি ফ্রি পেয়েছেন! 🎉');
    if (freeFill) freeFill.style.width = (threshold > 0 ? Math.min(100, Math.round(subtotal / threshold * 100)) : 100) + '%';
    var delivery = deliveryCharge(subtotal);
    var discount = computeDiscount(subtotal);
    var total = subtotal + delivery - discount;
    var totals = $('#cartTotals');
    if (totals) {
      totals.innerHTML =
        '<div class="total-row"><span>সাবটোটাল</span><span>' + money(subtotal) + '</span></div>' +
        '<div class="total-row"><span>ডেলিভারি <small>(জেলা অনুযায়ী বদলাতে পারে)</small></span><span>' + (delivery === 0 && cart.length ? 'ফ্রি' : money(delivery)) + '</span></div>' +
        (discount > 0 ? '<div class="total-row"><span>ছাড় (' + esc(couponApplied.code) + ') <button type="button" data-remove-coupon>✕</button></span><span class="disc">−' + money(discount) + '</span></div>' : '') +
        '<div class="total-row grand"><span>মোট</span><span>' + money(total) + '</span></div>';
    }
    updateCartBadges();
  }
  function openCart() {
    renderCart();
    var o = $('#cartOverlay'), d = $('#cartDrawer');
    if (o) { o.hidden = false; requestAnimationFrame(function () { o.classList.add('open'); }); }
    if (d) d.classList.add('open');
    document.body.style.overflow = 'hidden';
  }
  function closeCart() {
    var o = $('#cartOverlay'), d = $('#cartDrawer');
    if (o) {
      o.classList.remove('open');
      setTimeout(function () { if (!o.classList.contains('open')) o.hidden = true; }, 360);
    }
    if (d) d.classList.remove('open');
    document.body.style.overflow = '';
  }
  function playHandAnim(done) {
    var ha = $('#handAnim');
    if (!ha) { if (done) done(); return; }
    ha.hidden = false;
    ha.classList.remove('play');
    void ha.offsetWidth;
    ha.classList.add('play');
    // CSS অ্যানিমেশন পুরোটা (হাত→বাক্স→ব্যাগ) শেষ হতে ~২.১ সেকেন্ড লাগে
    setTimeout(function () { ha.classList.remove('play'); ha.hidden = true; if (done) done(); }, 2100);
  }
  function addToCartSilent(productId, opts) {
    opts = opts || {};
    var p = productById(productId); if (!p) return false;
    if ((+p.stock || 0) <= 0) { toast('দুঃখিত, স্টক শেষ'); return false; }
    var color = opts.color || (p.colors && p.colors[0] ? p.colors[0].name : '');
    var size = opts.size || (p.sizes && p.sizes[0] ? p.sizes[0] : '');
    var qty = opts.qty || 1;
    var found = cart.filter(function (i) { return String(i.productId) === String(productId) && i.color === color && i.size === size; })[0];
    if (found) found.qty = Math.min(found.qty + qty, +p.stock || 99);
    else cart.push({ productId: p.id, color: color, size: size, qty: Math.min(qty, +p.stock || 99) });
    save('ap_cart', cart);
    updateCartBadges();
    return true;
  }
  function addToCart(productId, opts) {
    if (!addToCartSilent(productId, opts)) return;
    playHandAnim(function () { openCart(); });
  }

  /* ---------------- উইশলিস্ট / রিসেন্ট ---------------- */
  function toggleWishlist(id) {
    var idx = wishlist.map(String).indexOf(String(id));
    if (idx === -1) { wishlist.push(id); toast('উইশলিস্টে যোগ হয়েছে ❤️'); }
    else { wishlist.splice(idx, 1); toast('উইশলিস্ট থেকে সরানো হয়েছে'); }
    save('ap_wishlist', wishlist);
    $$('[data-heart="' + id + '"]').forEach(function (el) {
      el.classList.toggle('active', idx === -1);
    });
    if (location.hash === '#/wishlist') renderWishlist();
  }
  function pushRecent(id) {
    recent = recent.filter(function (x) { return String(x) !== String(id); });
    recent.unshift(id);
    recent = recent.slice(0, 12);
    save('ap_recent', recent);
  }

  /* ---------------- প্রোডাক্ট কার্ড ---------------- */
  function productCard(p) {
    var pct = discountPct(p);
    var wished = wishlist.map(String).indexOf(String(p.id)) !== -1;
    var badge = pct > 0 ? '-' + pct + '%' : (p.badges && p.badges[0] ? p.badges[0] : '');
    if ((+p.stock || 0) <= 0) badge = 'স্টক শেষ';
    return '<article class="product-card" data-product="' + esc(p.id) + '">' +
      '<div class="pc-img"><img src="' + esc(imgOf(p)) + '" alt="' + esc(p.name) + '" loading="lazy">' +
      (badge ? '<span class="pc-badge">' + esc(badge) + '</span>' : '') + '</div>' +
      '<div class="pc-body"><div class="pc-name">' + esc(p.name) + '</div>' +
      '<div class="pc-price-row"><span class="pc-price">' + money(p.price) + '</span>' + (pct > 0 ? '<span class="pc-old">' + money(p.oldPrice) + '</span>' : '') + '</div>' +
      '<div class="pc-rating">' + stars(p.rating) + ' <span class="rc-num">' + (+p.rating || 0).toFixed(1) + ' • ' + (+p.reviewCount || 0) + ' রিভিউ</span></div>' +
      '<div class="pc-actions"><button type="button" class="pc-heart' + (wished ? ' active' : '') + '" data-heart="' + esc(p.id) + '" aria-label="উইশলিস্ট"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 20.5C7 16.5 3.5 13.3 3.5 9.6 3.5 6.9 5.6 5 8 5c1.7 0 3.2.9 4 2.3C12.8 5.9 14.3 5 16 5c2.4 0 4.5 1.9 4.5 4.6 0 3.7-3.5 6.9-8.5 10.9z"/></svg></button>' +
      '<button type="button" class="pc-add" data-add="' + esc(p.id) + '"' + ((+p.stock || 0) <= 0 ? ' disabled' : '') + '>' + ((+p.stock || 0) <= 0 ? 'স্টক শেষ' : '🛒 যোগ করুন') + '</button></div>' +
      '</div></article>';
  }
  function gridHTML(list) {
    return '<div class="product-grid">' + list.map(productCard).join('') + '</div>';
  }
  function sectionHead(title, linkHash, linkText, icon) {
    return '<div class="section-head"><h2><span class="sh-chip" aria-hidden="true">' + (icon || '✦') + '</span>' + esc(title) + '</h2>' + (linkHash ? '<a href="' + linkHash + '">' + esc(linkText || 'সব দেখুন') + ' →</a>' : '') + '</div>';
  }

  /* ---------------- ফুটার ---------------- */
  function isFirebase() { try { return !!(window.DB && DB.isFirebase && DB.isFirebase()); } catch (e) { return false; } }
  function footerHTML() {
    return '<footer class="footer"><div class="logo">' + esc(settings.shopName || 'আমাদের পণ্য') + '</div>' +
      '<p>সারা দেশে ক্যাশ অন ডেলিভারি</p><nav class="footer-links">' +
      '<a href="#/orders">আমার অর্ডার</a><a href="#/policies/shipping">ডেলিভারি নীতি</a><a href="#/policies/return">রিটার্ন নীতি</a>' +
      '<a href="#/policies/faq">সাধারণ জিজ্ঞাসা</a><a href="#/policies/about">আমাদের সম্পর্কে</a><a href="#/policies/contact">যোগাযোগ</a>' +
      '<a href="admin.html">অ্যাডমিন</a></nav>' +
      (isFirebase() ? '' : '<p>ডেমো সংস্করণ</p>') +
      '<p>© ' + bn(new Date().getFullYear()) + ' ' + esc(settings.shopName || 'আমাদের পণ্য') + '</p></footer>';
  }
  function faqHTML() {
    var faqs = [
      ['ডেলিভারি পেতে কতদিন লাগবে?', 'ঢাকার ভিতরে ১-২ দিন, ঢাকার বাইরে ২-৪ দিন।'],
      ['ক্যাশ অন ডেলিভারি আছে কি?', 'হ্যাঁ, পণ্য হাতে পেয়ে টাকা পরিশোধ করতে পারবেন। বিকাশ/নগদেও পেমেন্ট করা যায়।'],
      ['পণ্য ফেরত দেওয়া যাবে কি?', '৭ দিনের মধ্যে অব্যবহৃত বা ত্রুটিপূর্ণ পণ্য ফেরত দেওয়া যাবে। বিস্তারিত রিটার্ন নীতিতে দেখুন।'],
      ['অর্ডার ট্র্যাক করবো কীভাবে?', 'অর্ডার নম্বর ও মোবাইল নম্বর দিয়ে "অর্ডার ট্র্যাক" পেজে অবস্থা দেখতে পারবেন।']
    ];
    return faqs.map(function (f) { return '<details class="faq-item"><summary>' + esc(f[0]) + '</summary><p class="faq-a">' + esc(f[1]) + '</p></details>'; }).join('');
  }

  /* ---------------- হোম ---------------- */
  function svgIcon(name) {
    var st = 'fill="none" stroke="#111827" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
    var paths = {
      flame: '<path d="M12 2.8c.6 2.8-.6 4.3-1.9 5.8C8.9 10 8 11.2 8 13a4 4 0 008 0c0-1.2-.5-2.3-1.1-3.2-.3 1-.9 1.7-1.7 2.1.3-2.9-.2-6.4-1.2-9.1zM12 21a6.5 6.5 0 01-6.5-6.5c0-2.7 1.6-4.6 3.2-6.6C10.3 5.9 11.6 4 12 2.8c.4 1.2 1.7 3.1 3.3 5.1 1.6 2 3.2 3.9 3.2 6.6A6.5 6.5 0 0112 21z" ' + st + '/>',
      star: '<path d="M12 3.5l2.6 5.5 6 .7-4.4 4.1 1.2 5.9L12 16.9l-5.4 2.8 1.2-5.9L3.4 9.7l6-.7z" ' + st + '/>',
      gift: '<rect x="3.5" y="8" width="17" height="3.6" ' + st + '/><path d="M5.5 11.6V20h13v-8.4M12 8v12M12 8c-3.4 0-4.4-3.4-2.2-4.2C11.3 3.2 12 5.4 12 8zm0 0c3.4 0 4.4-3.4 2.2-4.2C12.7 3.2 12 5.4 12 8z" ' + st + '/>',
      house: '<path d="M4 11l8-6.5L20 11M6 9.5V20h12V9.5M10 20v-5h4v5" ' + st + '/>',
      hanger: '<path d="M12 4a1.8 1.8 0 011.8 1.8c0 1.3-1.8 1.6-1.8 3" ' + st + '/><path d="M12 9L3 18.5h18z" ' + st + '/>',
      truck: '<path d="M2.5 6.5h11V16h-11zM13.5 10h3.6l3.4 3.4V16h-7" fill="#84CC16" stroke="#111827" stroke-width="1.6" stroke-linejoin="round"/><circle cx="6" cy="18" r="1.8" fill="#111827"/><circle cx="17" cy="18" r="1.8" fill="#111827"/>',
      pin: '<path d="M12 21s-6.5-5.4-6.5-10.3A6.5 6.5 0 0112 4.5a6.5 6.5 0 016.5 6.2C18.5 15.6 12 21 12 21z" fill="#84CC16" stroke="#111827" stroke-width="1.6"/><circle cx="12" cy="10.8" r="2.3" fill="#fff"/>',
      cash: '<rect x="2.5" y="6.5" width="19" height="11" rx="2" fill="#84CC16" stroke="#111827" stroke-width="1.6"/><circle cx="12" cy="12" r="2.8" fill="#fff"/>',
      ret: '<path d="M5 9.5a7.5 7.5 0 111 6M4.5 4v5.5H10" stroke="#111827" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
      shield: '<path d="M12 3l7.5 2.8v5.7c0 4.6-3.2 8.3-7.5 10-4.3-1.7-7.5-5.4-7.5-10V5.8z" fill="#84CC16" stroke="#111827" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.8 12l2.2 2.2 4.2-4.2" stroke="#111827" stroke-width="2" fill="none" stroke-linecap="round"/>'
    };
    return '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">' + (paths[name] || paths.star) + '</svg>';
  }
  function storyRowHTML() {
    var fashionCat = categories.filter(function (c) { return c.id === 'fashion'; })[0];
    var fashionImg = (fashionCat && fashionCat.image) || imgOf(products.filter(function (p) { return p.category === 'fashion'; })[0] || products[0] || {});
    var lightImg = imgOf(productById('p2') || products.filter(function (p) { return p.category === 'lights'; })[0] || products[1] || {});
    var items = [
      { label: 'নতুন', icon: '<span class="story-emoji">' + svgIcon('flame') + '</span>', action: 'new' },
      { label: 'বেস্টসেলার', icon: '<span class="story-emoji">' + svgIcon('star') + '</span>', action: 'popular' },
      { label: 'অফার', icon: '<span class="story-emoji">' + svgIcon('gift') + '</span>', action: 'sale' },
      { label: 'পোশাক', icon: '<img src="' + esc(fashionImg) + '" alt="">', action: 'cat:fashion' },
      { label: 'হোম', icon: '<span class="story-emoji">' + svgIcon('house') + '</span>', action: 'cat:home-decor' },
      { label: 'ফ্যাশন', icon: '<span class="story-emoji">' + svgIcon('hanger') + '</span>', action: 'cat:fashion' },
      { label: 'লাইট', icon: '<img src="' + esc(lightImg) + '" alt="">', action: 'cat:lights' }
    ];
    return '<div class="story-row">' + items.map(function (it) {
      return '<button type="button" class="story-item" data-story="' + esc(it.action) + '"><span class="story-ring">' + it.icon + '</span><span>' + esc(it.label) + '</span></button>';
    }).join('') + '</div>';
  }
  function catProducts(catId) {
    var c = categories.filter(function (x) { return x.id === catId; })[0];
    return products.filter(function (p) { return p.category === catId || (c && p.category === c.name); });
  }
  function bentoHTML() {
    function tile(catId, cls, fallbackName) {
      var list = catProducts(catId);
      var cat = categories.filter(function (c) { return c.id === catId; })[0];
      var p = list[0];
      var img = (cat && cat.image) ? cat.image : (p ? imgOf(p) : 'https://images.unsplash.com/photo-1556228453-efd6c1ff04f6?w=800&q=80&auto=format&fit=crop');
      var best = list.reduce(function (m, x) { return Math.max(m, discountPct(x)); }, 0);
      var avg = list.length ? (list.reduce(function (s, x) { return s + (+x.rating || 0); }, 0) / list.length) : 4.8;
      var reviews = list.reduce(function (s, x) { return s + (+x.reviewCount || 0); }, 0) || 122;
      if (cls === 'bento-big') {
        return '<a class="bento-tile ' + cls + '" href="#/category/' + esc(catId) + '"><img src="' + esc(img) + '" alt="' + esc(catName(catId) || fallbackName) + '">' +
          (best > 0 ? '<span class="tile-badge">-' + best + '%</span>' : '') +
          '<span class="tile-info"><span class="tile-name">' + esc(catName(catId) || fallbackName) + '</span><br>' +
          '<span class="tile-rating">' + stars(avg) + ' ' + avg.toFixed(1) + ' • ' + reviews + ' রিভিউ</span></span></a>';
      }
      var shortNames = { 'lights': 'লাইট', 'fashion': 'পোশাক', 'gadgets': 'গ্যাজেট', 'kitchen': 'রান্নাঘর' };
      return '<a class="bento-tile ' + cls + '" href="#/category/' + esc(catId) + '">' +
        '<span class="tile-media"><img src="' + esc(img) + '" alt="' + esc(catName(catId) || fallbackName) + '"></span>' +
        '<span class="tile-label">' + esc(shortNames[catId] || catName(catId) || fallbackName) + '</span></a>';
    }
    return '<section class="section">' + sectionHead('ক্যাটাগরি', null, null, '🛍️') + '<div class="bento">' +
      tile('home-decor', 'bento-big', 'হোম ডেকর') + tile('fashion', 'bento-fashion', 'ফ্যাশন') + tile('lights', 'bento-lights', 'লাইট') +
      tile('gadgets', 'bento-gadgets', 'গ্যাজেট') + tile('kitchen', 'bento-kitchen', 'কিচেন') + '</div></section>';
  }
  function flashTarget() {
    var t = settings.flashEnd ? new Date(settings.flashEnd) : null;
    var now = new Date();
    if (!t || isNaN(t) || t <= now) { t = new Date(now); t.setHours(23, 59, 59, 999); if (t <= now) t.setDate(t.getDate() + 1); }
    return t;
  }
  function startCountdown() {
    clearInterval(countdownTimer);
    var target = flashTarget();
    function tick() {
      var el = $('#flashCountdown'); if (!el) { clearInterval(countdownTimer); return; }
      var diff = Math.max(0, target - new Date());
      var h = Math.floor(diff / 3600000), m = Math.floor(diff % 3600000 / 60000), s = Math.floor(diff % 60000 / 1000);
      el.textContent = '🕐 শেষ হতে বাকি ' + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }
    tick();
    countdownTimer = setInterval(tick, 1000);
  }
  function mascotSVG() {
    /* ছোট 2D হাত-নাড়া স্টিকার (মকআপের মতো) */
    return '<svg viewBox="0 0 120 120" style="width:100%;height:auto;display:block" aria-hidden="true">' +
      '<path d="M38 108c-2-14-3-24-3-34 0-6 8-7 9-1l1 8V52c0-6 9-6 9 0v-16c0-7 10-7 10 0v14c0-6 9-6 9 0v18c0-5 8-5 8 1v22c0 10-4 17-9 22l-4 4H42z" fill="#FFDFC4" stroke="#111827" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="55" cy="88" r="3" fill="#111827"/><circle cx="70" cy="88" r="3" fill="#111827"/>' +
      '<path d="M54 97c3 4 9 4 12 0" fill="none" stroke="#111827" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="48" cy="94" r="4" fill="#F9A8D4"/><circle cx="78" cy="94" r="4" fill="#F9A8D4"/>' +
      '<path d="M40 110h42v8H40z" fill="#84CC16" stroke="#111827" stroke-width="3"/>' +
      '<path d="M18 30l3 7 7 3-7 3-3 7-3-7-7-3 7-3zM100 22l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="#FACC15"/>' +
      '</svg>';
  }
  function renderHome() {
    var app = $('#app'); if (!app) return;
    var flash = products.filter(function (p) { return p.flash === true; });
    if (!flash.length) flash = products.slice().sort(function (a, b) { return discountPct(b) - discountPct(a); }).filter(function (p) { return discountPct(p) > 0; });
    flash = flash.slice(0, 8);
    var topSelling = products.slice().sort(function (a, b) { return (+b.soldCount || 0) - (+a.soldCount || 0); }).slice(0, 8);
    var newArrivals = products.slice().sort(function (a, b) { return new Date(b.createdAt || 0) - new Date(a.createdAt || 0); }).slice(0, 8);
    var recentList = recent.map(productById).filter(Boolean).slice(0, 8);
    app.innerHTML =
      storyRowHTML() +
      '<div class="hero-wrap"><section class="hero"><div class="hero-imgwrap"><img class="hero-img" src="https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=1200&q=80&auto=format&fit=crop" alt=""></div>' +
      '<svg class="hero-blob" viewBox="0 0 440 500" preserveAspectRatio="none" aria-hidden="true" focusable="false"><defs><linearGradient id="heroBlobGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#A3E635"/><stop offset=".35" stop-color="#93D93B"/><stop offset=".58" stop-color="#7E6BD8"/><stop offset="1" stop-color="#7C3AED"/></linearGradient></defs><path d="M81 480 C22 442 4 366 13 284 C21 212 51 150 103 110 C143 80 187 64 227 75 C257 84 271 104 297 113 C332 124 374 140 396 178 C416 214 407 254 374 280 C352 302 340 322 338 356 C330 406 288 452 224 472 C167 486 117 494 81 480 Z" fill="url(#heroBlobGrad)"/></svg><div class="hero-body"><h1 class="hero-title">' + esc(settings.heroTitle || 'ঘরে আনুন আলোর জাদু!').replace('আলোর', '<br>আলোর') + '</h1><p class="hero-sub">' + esc(settings.heroSub || '') + '</p></div>' +
      '<a class="hero-cta" href="#/shop?cat=lights">এখনই কিনুন →</a></section><div class="mascot">' + mascotSVG() + '</div></div>' +
      bentoHTML() +
      '<div class="trust-strip">' +
      '<div class="trust-item"><span class="ti-icon">' + svgIcon('truck') + '</span><b>ক্যাশ অন ডেলিভারি</b></div>' +
      '<div class="trust-item"><span class="ti-icon">' + svgIcon('pin') + '</span><b>সারাদেশে ডেলিভারি</b></div>' +
      '<div class="trust-item"><span class="ti-icon">' + svgIcon('ret') + '</span><b>সহজ রিটার্ন</b></div>' +
      '<div class="trust-item"><span class="ti-icon">' + svgIcon('shield') + '</span><b>মান যাচাই</b></div></div>' +
      '<section class="section section-tint-lime"><div class="flash-head"><h2><span class="flash-bolt">⚡</span> Flash Deal</h2><span class="countdown-pill" id="flashCountdown">🕐 শেষ হতে বাকি 00:00:00</span></div>' + gridHTML(flash) + '</section>' +
      '<div class="strip-coupon"><div class="sc-text"><span class="sc-big">🎁 প্রথম অর্ডারে ১০০ টাকা ছাড়!</span><span class="sc-small">কোডটি কপি করে কার্টে বসান — ১০০০ টাকার বেশি অর্ডারে প্রযোজ্য</span></div><span class="sc-code">FIRST100</span><button type="button" class="btn sc-btn" data-copy-coupon="FIRST100">কপি করুন</button></div>' +
      '<section class="section">' + sectionHead('টপ সেলিং', '#/shop', null, '🔥') + gridHTML(topSelling) + '</section>' +
      '<section class="section section-tint-lav">' + sectionHead('নতুন এসেছে', '#/shop', null, '✨') + gridHTML(newArrivals) + '</section>' +
      (recentList.length ? '<section class="section">' + sectionHead('সম্প্রতি দেখেছেন', null, null, '🕐') + gridHTML(recentList) + '</section>' : '') +
      '<section class="section">' + sectionHead('সাধারণ জিজ্ঞাসা', '#/policies/faq', 'আরও', '❓') + faqHTML() + '</section>' +
      footerHTML();
    startCountdown();
  }

  /* ---------------- শপ / ক্যাটাগরি ---------------- */
  function applyFilters(list) {
    var tokens = searchTokens(shopState.query);
    var out = list.filter(function (p) {
      if (!matchProduct(p, tokens)) return false;
      if (shopState.min !== '' && (+p.price || 0) < +shopState.min) return false;
      if (shopState.max !== '' && (+p.price || 0) > +shopState.max) return false;
      if (shopState.rating4 && (+p.rating || 0) < 4) return false;
      if (shopState.inStock && (+p.stock || 0) <= 0) return false;
      if (shopState.onSale && discountPct(p) <= 0) return false;
      if (shopState.color && !(p.colors || []).some(function (c) { return c.name === shopState.color; })) return false;
      if (shopState.size && (p.sizes || []).indexOf(shopState.size) === -1) return false;
      return true;
    });
    var sort = shopState.sort;
    out.sort(function (a, b) {
      if (sort === 'price-asc') return (+a.price || 0) - (+b.price || 0);
      if (sort === 'price-desc') return (+b.price || 0) - (+a.price || 0);
      if (sort === 'new') return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      if (sort === 'rating') return (+b.rating || 0) - (+a.rating || 0);
      return (+b.soldCount || 0) - (+a.soldCount || 0); // popular
    });
    return out;
  }
  function shopResultsHTML() {
    var base = shopState.category ? catProducts(shopState.category) : products;
    var list = applyFilters(base);
    if (!list.length) {
      var popular = products.slice().sort(function (a, b) { return (+b.soldCount || 0) - (+a.soldCount || 0); }).slice(0, 4);
      return '<div class="empty-state"><p style="font-size:40px">🔍</p><p>পাওয়া যায়নি</p><p>অন্য কিছু খুঁজে দেখুন, অথবা জনপ্রিয় পণ্যগুলো দেখুন</p></div>' +
        sectionHead('জনপ্রিয় পণ্য') + gridHTML(popular);
    }
    return '<p style="opacity:.7">' + bn(list.length) + 'টি পণ্য পাওয়া গেছে</p>' + gridHTML(list);
  }
  function updateShopResults() {
    var box = $('#shopResults'); if (box) box.innerHTML = shopResultsHTML();
  }
  function renderShop(categoryId) {
    shopState.category = categoryId || '';
    var app = $('#app'); if (!app) return;
    var colors = [];
    products.forEach(function (p) { (p.colors || []).forEach(function (c) { if (colors.indexOf(c.name) === -1) colors.push(c.name); }); });
    var sizes = [];
    products.forEach(function (p) { (p.sizes || []).forEach(function (s) { if (sizes.indexOf(s) === -1) sizes.push(s); }); });
    var heading = shopState.category ? (catName(shopState.category) || 'ক্যাটাগরি') : 'সব পণ্য';
    app.innerHTML =
      '<section class="section"><h1 class="page-title">' + esc(heading) + '</h1>' +
      '<div class="filter-bar">' +
      '<input class="input" id="shopSearch" type="search" placeholder="পণ্য খুঁজুন…" value="' + esc(shopState.query) + '">' +
      '<div class="filter-group"><button type="button" class="chip" data-price-preset="0-500">৳৫০০ এর নিচে</button><button type="button" class="chip" data-price-preset="500-1000">৳৫০০–১০০০</button><button type="button" class="chip" data-price-preset="1000-">৳১০০০+</button>' +
      '<input class="input" id="priceMin" type="number" placeholder="সর্বনিম্ন" value="' + esc(shopState.min) + '" style="width:110px">' +
      '<input class="input" id="priceMax" type="number" placeholder="সর্বোচ্চ" value="' + esc(shopState.max) + '" style="width:110px"></div>' +
      '<div class="filter-group">' +
      '<label class="chip' + (shopState.rating4 ? ' active' : '') + '"><input type="checkbox" id="fRating4"' + (shopState.rating4 ? ' checked' : '') + '> রেটিং ৪+</label>' +
      '<label class="chip' + (shopState.inStock ? ' active' : '') + '"><input type="checkbox" id="fInStock"' + (shopState.inStock ? ' checked' : '') + '> স্টকে আছে</label>' +
      '<label class="chip' + (shopState.onSale ? ' active' : '') + '"><input type="checkbox" id="fOnSale"' + (shopState.onSale ? ' checked' : '') + '> অফারে আছে</label></div>' +
      '<div class="filter-row">' +
      '<select class="sort-select" id="colorFilter"><option value="">সব রঙ</option>' + colors.map(function (c) { return '<option value="' + esc(c) + '"' + (shopState.color === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<select class="sort-select" id="sizeFilter"><option value="">সব সাইজ</option>' + sizes.map(function (s) { return '<option value="' + esc(s) + '"' + (shopState.size === s ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
      '<select class="sort-select" id="sortSelect">' +
      [['popular', 'জনপ্রিয়'], ['new', 'নতুন'], ['price-asc', 'দাম: কম থেকে বেশি'], ['price-desc', 'দাম: বেশি থেকে কম'], ['rating', 'রেটিং']].map(function (o) {
        return '<option value="' + o[0] + '"' + (shopState.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') + '</select></div></div>' +
      '<div id="shopResults">' + shopResultsHTML() + '</div></section>' + footerHTML();
  }
  function goShop(opts) {
    opts = opts || {};
    if (opts.sort) shopState.sort = opts.sort;
    if (opts.onSale != null) shopState.onSale = !!opts.onSale;
    if (opts.query != null) shopState.query = opts.query;
    if (location.hash === '#/shop') renderShop('');
    else location.hash = '#/shop';
  }

  /* ---------------- প্রোডাক্ট পেজ ---------------- */
  function ratingDistribution(reviews, reviewCount) {
    var approved = reviews.filter(function (r) { return r.approved === true; });
    if (!approved.length && reviews.length && reviews.every(function (r) { return r.approved === undefined; })) approved = reviews;
    if (approved.length) {
      var counts = [0, 0, 0, 0, 0];
      approved.forEach(function (r) { var s = Math.min(5, Math.max(1, Math.round(+r.rating || 5))); counts[5 - s]++; });
      return counts.map(function (c) { return Math.round(c / approved.length * 100); });
    }
    return [78, 15, 4, 2, 1];
  }
  function reviewCardHTML(r, featured) {
    var initials = String(r.name || '?').trim().split(/\s+/).map(function (w) { return w[0]; }).slice(0, 2).join('');
    var done = helpfulDone.map(String).indexOf(String(r.id)) !== -1;
    return '<div class="review-card">' +
      '<div class="review-head"><span style="width:40px;height:40px;border-radius:50%;background:#a3e635;display:inline-flex;align-items:center;justify-content:center;font-weight:800">' + esc(initials) + '</span>' +
      '<b>' + esc(r.name) + '</b> ' + (r.verified ? '<span class="verified-badge">✓ যাচাইকৃত ক্রেতা</span>' : '') +
      '<span>' + stars(r.rating) + ' <small>' + fmtDate(r.date) + '</small></span></div>' +
      '<p>' + esc(r.text) + '</p>' +
      (r.reply ? '<p style="background:#f4f4f4;padding:8px;border-radius:8px"><b>দোকানের উত্তর:</b> ' + esc(r.reply) + '</p>' : '') +
      '<button type="button" class="btn btn-ghost" data-helpful="' + esc(r.id) + '"' + (done ? ' disabled' : '') + '>👍 সহায়ক (<span data-helpful-count="' + esc(r.id) + '">' + bn(r.helpful || 0) + '</span>)</button></div>';
  }
  async function renderProduct(id) {
    var app = $('#app'); if (!app) return;
    var p = productById(id);
    if (!p) { app.innerHTML = '<div class="empty-state"><p>পণ্যটি পাওয়া যায়নি</p><a class="btn btn-lime" href="#/shop">শপে ফিরুন</a></div>'; return; }
    pushRecent(p.id);
    pdState = { id: p.id, color: (p.colors && p.colors[0] ? p.colors[0].name : ''), size: (p.sizes && p.sizes[0] ? p.sizes[0] : ''), qty: 1, imgIndex: 0, ratingInput: 5 };
    app.innerHTML = '<div class="empty-state"><p>লোড হচ্ছে…</p></div>';
    var reviews = [], qna = [];
    try { reviews = (await DB.listReviews(p.id)) || []; } catch (e) {}
    try { qna = (await DB.listQna(p.id)) || []; } catch (e) {}
    if (String(pdState.id) !== String(p.id)) return; // রুট বদলে গেলে থামো
    var approvedReviews = reviews.filter(function (r) { return r.approved === true; });
    if (!approvedReviews.length && reviews.length && reviews.every(function (r) { return r.approved === undefined; })) approvedReviews = reviews;
    var dist = ratingDistribution(reviews, p.reviewCount);
    var featured = approvedReviews.filter(function (r) { return r.verified; })[0] || approvedReviews[0];
    var wished = wishlist.map(String).indexOf(String(p.id)) !== -1;
    var pct = discountPct(p);
    var related = catProducts(p.category).filter(function (x) { return String(x.id) !== String(p.id); }).slice(0, 8);
    if (!related.length) related = products.filter(function (x) { return String(x.id) !== String(p.id); }).slice(0, 4);
    var combo = related[0];
    var images = (p.images && p.images.length) ? p.images : [imgOf(p)];
    var stock = +p.stock || 0;

    app.innerHTML =
      '<div class="pd-header"><button type="button" class="pd-back" data-back aria-label="ফিরুন">←</button>' +
      '<span class="logo">' + esc(settings.shopName || 'আমাদের পণ্য') + '</span>' +
      '<span class="pd-icons"><button type="button" class="icon-btn" data-share aria-label="শেয়ার">🔗</button>' +
      '<button type="button" class="icon-btn' + (wished ? ' active' : '') + '" data-heart="' + esc(p.id) + '" aria-label="উইশলিস্ট">♥</button>' +
      '<button type="button" class="icon-btn" data-open-cart aria-label="কার্ট">🛒<span class="cart-badge"' + (cartQtyTotal() > 0 ? '' : ' hidden') + '>' + bn(cartQtyTotal()) + '</span></button></span></div>' +

      '<div class="pd-gallery"><div class="pd-main-img"><img id="pdMainImg" src="' + esc(images[0]) + '" alt="' + esc(p.name) + '">' +
      '<button type="button" class="video-badge" data-video>▶ ভিডিও 0:15</button></div>' +
      '<div class="pd-thumbs">' + images.map(function (src, i) {
        return '<button type="button" class="pd-thumb' + (i === 0 ? ' active' : '') + '" data-thumb="' + i + '"><img src="' + esc(src) + '" alt=""></button>';
      }).join('') + '</div></div>' +

      '<h1 class="pd-title">' + esc(p.name) + '</h1>' +
      '<div class="pd-rating-line"><span style="font-size:22px;font-weight:800">' + (+p.rating || 0).toFixed(1) + '</span> ' + stars(p.rating) + ' <span>(' + (+p.reviewCount || approvedReviews.length) + ' রিভিউ)</span></div>' +
      '<div class="pd-price-row"><span class="pd-price">' + money(p.price) + '</span>' + (pct > 0 ? '<span class="pc-old">' + money(p.oldPrice) + '</span> <span class="pc-badge" style="position:static">-' + bn(pct) + '%</span>' : '') + '</div>' +

      '<div class="pd-section"><div class="rating-box"><div class="rating-big"><div class="rb-num">' + (+p.rating || 0).toFixed(1) + '</div>' + stars(p.rating) + '<div>(' + (+p.reviewCount || approvedReviews.length) + ' রিভিউ)</div></div>' +
      '<div class="rating-rows">' + [5, 4, 3, 2, 1].map(function (s, i) {
        return '<div class="rating-row"><span>' + bn(s) + '★</span><span class="rating-bar"><span class="rating-fill" style="display:block;width:' + dist[i] + '%"></span></span><span>' + bn(dist[i]) + '%</span></div>';
      }).join('') + '</div></div></div>' +

      (featured ? '<div class="pd-section"><h3>সেরা রিভিউ</h3>' + reviewCardHTML(featured, true) + '</div>' : '') +

      '<div class="qty-row"><span class="qr-label">পরিমাণ</span>' +
      ((p.colors && p.colors.length) ? '<span class="color-dots">' + p.colors.map(function (c, i) {
        return '<button type="button" class="color-dot' + (i === 0 ? ' active' : '') + '" data-color="' + esc(c.name) + '" title="' + esc(c.name) + '" style="background:' + esc(c.hex || '#ccc') + '"></button>';
      }).join('') + '</span><span id="pdColorName">' + esc(pdState.color) + '</span>' : '') +
      '<span class="qty-stepper"><button type="button" data-qty="-1">−</button><span class="qty-val" id="pdQty">' + bn(pdState.qty) + '</span><button type="button" data-qty="1">+</button></span></div>' +

      ((p.sizes && p.sizes.length) ? '<div class="qty-row"><span class="qr-label">সাইজ</span><span class="variant-row">' + p.sizes.map(function (s, i) {
        return '<button type="button" class="variant-btn' + (i === 0 ? ' active' : '') + '" data-size="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('') + '</span><button type="button" class="btn btn-ghost size-guide" data-size-guide>সাইজ গাইড</button></div>' : '') +

      (stock <= 0
        ? '<div class="notify-box stock-out"><p>স্টক শেষ — আবার এলে জানতে চান?</p><form id="notifyForm"><input class="input" name="phone" placeholder="মোবাইল নম্বর (01XXXXXXXXX)" required> <button type="submit" class="btn btn-lime">জানান</button></form></div>'
        : (stock <= 5 ? '<p class="stock-low">⚠️ মাত্র ' + bn(stock) + 'টি বাকি!</p>' : '<p>স্টকে আছে</p>') +
          '<button type="button" class="btn-lime-big" data-add-main>কার্টে যোগ করুন 🛒</button>') +

      '<div class="delivery-box"><p>🚚 ঢাকার ভিতরে ১-২ দিন — ' + money(settings.deliveryInside) + '</p>' +
      '<p>ঢাকার বাইরে ২-৪ দিন — ' + money(settings.deliveryOutside) + '</p>' +
      '<p>✓ ক্যাশ অন ডেলিভারি</p>' +
      (+settings.freeThreshold ? '<p>' + money(settings.freeThreshold) + '+ অর্ডারে ডেলিভারি ফ্রি</p>' : '') + '</div>' +

      '<div class="pd-section"><h3>বিবরণ</h3><p>' + esc(p.description || '').replace(/\n/g, '<br>') + '</p></div>' +

      '<div class="pd-section"><h3>বিশেষত্ব</h3><table class="spec-table">' +
      (p.specs && Object.keys(p.specs).length ? Object.keys(p.specs).map(function (k) { return '<tr><td>' + esc(k) + '</td><td>' + esc(p.specs[k]) + '</td></tr>'; }).join('')
        : '<tr><td>ক্যাটাগরি</td><td>' + esc(catName(p.category)) + '</td></tr><tr><td>স্টক</td><td>' + bn(stock) + 'টি</td></tr>') +
      '</table></div>' +

      (combo ? '<div class="pd-section"><h3>একসঙ্গে কিনুন</h3><div class="combo-row">' +
        '<span>' + esc(p.name) + ' + ' + esc(combo.name) + '</span><b>' + money((+p.price || 0) + (+combo.price || 0)) + '</b>' +
        '<button type="button" class="btn btn-lime" data-combo="' + esc(combo.id) + '">দুটোই যোগ করুন</button></div></div>' : '') +

      '<div class="pd-section"><h3>প্রশ্ন ও উত্তর</h3>' +
      (qna.length ? qna.map(function (q) {
        return '<div class="qna-item"><p><b>প্রশ্ন:</b> ' + esc(q.q) + ' <small>— ' + esc(q.asker || 'ক্রেতা') + '</small></p><p><b>উত্তর:</b> ' + esc(q.a || 'উত্তর শীঘ্রই আসবে') + '</p></div>';
      }).join('') : '<p>এখনো কোনো প্রশ্ন নেই</p>') +
      '<form id="qnaForm"><input class="input" name="asker" placeholder="আপনার নাম" required> <input class="input" name="q" placeholder="আপনার প্রশ্ন লিখুন" required> <button type="submit" class="btn btn-lime">প্রশ্ন করুন</button></form></div>' +

      '<div class="pd-section"><h3>সব রিভিউ (' + bn(approvedReviews.length) + ')</h3>' +
      (approvedReviews.length ? approvedReviews.map(function (r) { return reviewCardHTML(r); }).join('') : '<p>এখনো রিভিউ নেই — প্রথম রিভিউটি দিন!</p>') +
      '<form id="reviewForm"><h4>রিভিউ লিখুন</h4><input class="input" name="name" placeholder="আপনার নাম" required>' +
      '<div id="reviewStars">' + [1, 2, 3, 4, 5].map(function (s) { return '<button type="button" data-rate="' + s + '" style="font-size:24px;color:' + (s <= pdState.ratingInput ? '#f5a623' : '#ccc') + '">★</button>'; }).join('') + '</div>' +
      '<textarea class="input" name="text" placeholder="পণ্যটি কেমন লাগলো?" required></textarea> <button type="submit" class="btn btn-lime">রিভিউ পাঠান</button></form></div>' +

      '<div class="pd-section"><h3>সম্পর্কিত পণ্য</h3><div class="related-row">' + related.map(productCard).join('') + '</div></div>' +

      '<div class="sticky-buy"><span class="sb-price" id="pdStickyPrice">' + money(p.price * pdState.qty) + '</span>' +
      '<button type="button" class="btn-lime-big" data-add-main' + (stock <= 0 ? ' disabled' : '') + '>কার্টে যোগ করুন 🛒</button></div>';
    updateCartBadges();
  }

  /* ---------------- চেকআউট ---------------- */
  function checkoutTotals(district) {
    var subtotal = cartSubtotal();
    var delivery = deliveryCharge(subtotal, district);
    var discount = computeDiscount(subtotal);
    return { subtotal: subtotal, delivery: delivery, discount: discount, total: subtotal + delivery - discount };
  }
  function summaryHTML(district) {
    var t = checkoutTotals(district);
    return '<div class="summary-card"><h3>অর্ডার সারসংক্ষেপ</h3>' +
      cart.map(function (i) { var p = productById(i.productId); return p ? '<div class="total-row"><span>' + esc(p.name) + ' × ' + bn(i.qty) + '</span><span>' + money(p.price * i.qty) + '</span></div>' : ''; }).join('') +
      '<div class="total-row"><span>সাবটোটাল</span><span>' + money(t.subtotal) + '</span></div>' +
      '<div class="total-row"><span>ডেলিভারি</span><span>' + (t.delivery === 0 ? 'ফ্রি' : money(t.delivery)) + '</span></div>' +
      (t.discount > 0 ? '<div class="total-row"><span>ছাড় (' + esc(couponApplied.code) + ')</span><span>−' + money(t.discount) + '</span></div>' : '') +
      '<div class="total-row" style="font-weight:800"><span>মোট</span><span>' + money(t.total) + '</span></div>' +
      '<div style="margin-top:8px"><input class="input" id="coCoupon" placeholder="কুপন কোড"> <button type="button" class="btn btn-ghost" data-apply-co-coupon>প্রয়োগ করুন</button></div></div>';
  }
  function paymentDetailHTML(method) {
    if (method === 'cod' || !method) return '<p>পণ্য হাতে পেয়ে ডেলিভারি ম্যানকে টাকা দিন।</p>';
    var num = settings[method] || '';
    if (/x/i.test(num)) num = ''; // প্লেসহোল্ডার নম্বর (01XXXXXXXXX) ক্রেতাকে দেখানো হবে না
    var label = { bkash: 'বিকাশ', nagad: 'নগদ', rocket: 'রকেট', upay: 'উপায়' }[method] || method;
    return '<p>' + esc(label) + ' নম্বর: <b>' + (num ? bn(num) : 'নম্বর শীঘ্রই') + '</b></p>' +
      '<div class="form-field"><label>TrxID *</label><input class="input" name="trxId" id="trxIdInput" placeholder="ট্রানজ্যাকশন আইডি"></div>';
  }
  function renderCheckout() {
    var app = $('#app'); if (!app) return;
    if (!cart.length) {
      app.innerHTML = '<div class="empty-state"><p style="font-size:40px">🛒</p><p>কার্ট খালি — আগে পণ্য যোগ করুন</p><a class="btn btn-lime" href="#/shop">শপে যান</a></div>';
      return;
    }
    var methods = [['cod', 'ক্যাশ অন ডেলিভারি'], ['bkash', 'বিকাশ'], ['nagad', 'নগদ'], ['rocket', 'রকেট'], ['upay', 'উপায়']];
    app.innerHTML = '<section class="section"><h2>চেকআউট</h2><form id="checkoutForm"><div class="checkout-grid"><div>' +
      '<div class="form-field"><label>নাম *</label><input class="input" name="name" required placeholder="আপনার পুরো নাম"></div>' +
      '<div class="form-field"><label>মোবাইল নম্বর *</label><input class="input" name="phone" id="coPhone" required placeholder="01XXXXXXXXX"></div>' +
      '<div class="form-field"><label>জেলা *</label><select class="select" name="district" id="coDistrict" required><option value="">জেলা বেছে নিন</option>' +
      ALL_DISTRICTS.map(function (d) { return '<option value="' + esc(d) + '">' + esc(d) + '</option>'; }).join('') + '</select></div>' +
      '<div class="form-field"><label>উপজেলা *</label><input class="input" name="upazila" required placeholder="উপজেলা"></div>' +
      '<div class="form-field"><label>ঠিকানা *</label><textarea class="input" name="address" required placeholder="বাসা/হোল্ডিং, রাস্তা, এলাকা"></textarea></div>' +
      '<div class="form-field"><label>পেমেন্ট মাধ্যম</label><div class="pay-options">' +
      methods.map(function (m, i) { return '<label class="pay-option' + (i === 0 ? ' active' : '') + '"><input type="radio" name="payment" value="' + m[0] + '"' + (i === 0 ? ' checked' : '') + '> <span>' + esc(m[1]) + '</span></label>'; }).join('') +
      '</div><div id="payDetail">' + paymentDetailHTML('cod') + '</div></div></div>' +
      '<div><div id="coSummary">' + summaryHTML('') + '</div>' +
      '<button type="submit" class="btn-lime-big" id="placeOrderBtn" style="margin-top:12px">অর্ডার নিশ্চিত করুন</button></div>' +
      '</div></form></section>' + footerHTML();
    var phoneEl = $('#coPhone');
    if (phoneEl) phoneEl.addEventListener('blur', function () {
      var phone = phoneEl.value.trim();
      if (!leadSent && /^01[3-9]\d{8}$/.test(phone)) {
        leadSent = true;
        try { DB.addLead({ type: 'checkout', phone: phone, cartTotal: checkoutTotals($('#coDistrict') ? $('#coDistrict').value : '').total, at: new Date().toISOString() }); } catch (e) {}
      }
    });
  }
  async function placeOrder(form) {
    var fd = new FormData(form);
    var name = String(fd.get('name') || '').trim();
    var phone = String(fd.get('phone') || '').trim();
    var district = String(fd.get('district') || '');
    var upazila = String(fd.get('upazila') || '').trim();
    var address = String(fd.get('address') || '').trim();
    var method = String(fd.get('payment') || 'cod');
    var trxId = String(fd.get('trxId') || '').trim();
    if (!name || !upazila || !address) { toast('সব তথ্য পূরণ করুন'); return; }
    if (!/^01[3-9]\d{8}$/.test(phone)) { toast('সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'); return; }
    if (!district) { toast('জেলা বেছে নিন'); return; }
    if (method !== 'cod' && !trxId) { toast('TrxID দিন'); return; }
    var t = checkoutTotals(district);
    var order = {
      id: 'AP' + Date.now().toString().slice(-8),
      items: cart.map(function (i) { var p = productById(i.productId); return { productId: i.productId, name: p ? p.name : '', price: p ? +p.price : 0, qty: i.qty, color: i.color, size: i.size, image: p ? imgOf(p) : '' }; }),
      subtotal: t.subtotal, delivery: t.delivery, discount: t.discount, total: t.total,
      customer: { name: name, phone: phone, district: district, upazila: upazila, address: address },
      payment: { method: method, trxId: trxId },
      status: 'pending', createdAt: new Date().toISOString()
    };
    var btn = $('#placeOrderBtn'); if (btn) { btn.disabled = true; btn.textContent = 'অর্ডার হচ্ছে…'; }
    try {
      var res = await DB.createOrder(order);
      if (res && typeof res === 'object' && res.id) order.id = res.id;
      else if (typeof res === 'string' && res) order.id = res;
    } catch (e) {
      toast('অর্ডার করা যায়নি — আবার চেষ্টা করুন');
      if (btn) { btn.disabled = false; btn.textContent = 'অর্ডার নিশ্চিত করুন'; }
      return;
    }
    lastOrder = order;
    // "আমার অর্ডার" পেজের জন্য এই ডিভাইসে অর্ডার আইডি + ফোন সেভ
    var myIds = load('ap_my_orders', []);
    if (myIds.indexOf(order.id) === -1) myIds.unshift(order.id);
    save('ap_my_orders', myIds.slice(0, 50));
    save('ap_my_phone', order.customer.phone);
    cart = []; save('ap_cart', cart); couponApplied = null; updateCartBadges(); renderCart();
    renderOrderSuccess(order);
  }
  function waLink(text) {
    var num = String(settings.whatsapp || '').replace(/\D/g, '');
    if (num.length < 11) return '#/policies/contact'; // প্লেসহোল্ডার/খালি নম্বর হলে যোগাযোগ পেজ
    return 'https://wa.me/' + num + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function renderOrderSuccess(order) {
    var app = $('#app'); if (!app) return;
    var summary = 'আসসালামু আলাইকুম! আমি অর্ডার করেছি।\nঅর্ডার নম্বর: ' + order.id + '\n' +
      order.items.map(function (i) { return '• ' + i.name + ' × ' + i.qty + ' = ৳' + (i.price * i.qty); }).join('\n') +
      '\nডেলিভারি: ৳' + order.delivery + (order.discount ? '\nছাড়: −৳' + order.discount : '') + '\nমোট: ৳' + order.total +
      '\nনাম: ' + order.customer.name + '\nমোবাইল: ' + order.customer.phone + '\nঠিকানা: ' + order.customer.address + ', ' + order.customer.upazila + ', ' + order.customer.district;
    app.innerHTML = '<section class="section"><div class="success-box"><div class="sb-icon">✅</div><h2>অর্ডার সফল হয়েছে!</h2>' +
      '<p>অর্ডার নম্বর: <b>' + esc(order.id) + '</b></p><p>অবস্থা: অপেক্ষমাণ (Pending)</p><p>মোট: <b>' + money(order.total) + '</b></p>' +
      '<p>শীঘ্রই ফোনে নিশ্চিত করা হবে।</p>' +
      '<a class="btn btn-lime" href="' + esc(waLink(summary)) + '" target="_blank" rel="noopener">WhatsApp-এ অর্ডার পাঠান</a> ' +
      '<a class="btn btn-ghost" href="#/orders">আমার অর্ডার দেখুন</a> <a class="btn btn-ghost" href="#/shop">আরও কেনাকাটা</a></div></section>' + footerHTML();
  }

  /* ---------------- আমার অর্ডার + ট্র্যাক ---------------- */
  var ORDER_STEPS = [['pending', 'অর্ডার গৃহীত'], ['preparing', 'প্রস্তুত হচ্ছে'], ['courier', 'কুরিয়ারে'], ['delivered', 'ডেলিভারি সম্পন্ন']];
  function orderStepIndex(status) {
    var s = String(status || 'pending').toLowerCase();
    if (s === 'delivered') return 3;
    if (s === 'shipped' || s === 'courier' || s === 'on_the_way') return 2;
    if (s === 'confirmed' || s === 'packed' || s === 'preparing' || s === 'processing') return 1;
    return 0;
  }
  function paymentLabel(method) {
    return { cod: 'ক্যাশ অন ডেলিভারি', bkash: 'বিকাশ', nagad: 'নগদ', rocket: 'রকেট', upay: 'উপায়' }[method] || method || 'ক্যাশ অন ডেলিভারি';
  }
  function statusPill(status) {
    var s = String(status || 'pending').toLowerCase();
    if (s === 'cancelled' || s === 'canceled') return '<span class="status-pill st-cancel">বাতিল</span>';
    if (s === 'returned') return '<span class="status-pill st-cancel">ফেরত</span>';
    if (s === 'delivered') return '<span class="status-pill st-done">ডেলিভারি সম্পন্ন</span>';
    return '<span class="status-pill st-live">' + esc(ORDER_STEPS[orderStepIndex(s)][1]) + '</span>';
  }
  function orderTimelineHTML(status) {
    var s = String(status || 'pending').toLowerCase();
    if (s === 'cancelled' || s === 'canceled' || s === 'returned') {
      return '<div class="order-cancel-note">↩️ এই অর্ডারটি ' + (s === 'returned' ? 'ফেরত এসেছে' : 'বাতিল হয়েছে') + '</div>';
    }
    var idx = orderStepIndex(s);
    return '<div class="order-timeline">' + ORDER_STEPS.map(function (st, i) {
      return '<div class="ot-step' + (i <= idx ? ' done' : '') + (i === idx ? ' current' : '') + '"><span class="ot-dot">' + (i < idx ? '✓' : (i === idx ? '●' : '')) + '</span><span class="ot-label">' + esc(st[1]) + '</span></div>';
    }).join('<span class="ot-bar"></span>') + '</div>';
  }
  function myOrderCardHTML(o) {
    var items = (o.items || []).map(function (it) {
      return '<div class="mo-item">' + (it.image ? '<img src="' + esc(it.image) + '" alt="">' : '<span class="mo-thumb-ph">🛍️</span>') +
        '<span class="mo-item-name">' + esc(it.name) + '</span><span class="mo-item-qty">× ' + bn(it.qty) + '</span>' +
        '<span class="mo-item-price">' + money((+it.price || 0) * (+it.qty || 1)) + '</span></div>';
    }).join('');
    var totals = '';
    if (o.subtotal || o.delivery || o.discount) {
      totals = '<div class="mo-totals">' +
        (o.subtotal ? '<span>সাবটোটাল ' + money(o.subtotal) + '</span>' : '') +
        (o.discount ? '<span>ছাড় −' + money(o.discount) + '</span>' : '') +
        (o.delivery ? '<span>ডেলিভারি ' + money(o.delivery) + '</span>' : '<span>ডেলিভারি ফ্রি</span>') + '</div>';
    }
    return '<article class="my-order-card"><div class="mo-head"><div><b>অর্ডার ' + esc(o.id) + '</b>' +
      '<span class="mo-date">' + esc(fmtDate(o.createdAt)) + '</span></div>' + statusPill(o.status) + '</div>' +
      '<div class="mo-items">' + items + '</div>' + totals +
      '<div class="mo-foot"><span>পেমেন্ট: ' + esc(paymentLabel(o.paymentMethod)) + '</span><span class="mo-total">মোট ' + money(o.total) + '</span></div>' +
      orderTimelineHTML(o.status) + '</article>';
  }
  function myOrdersEmptyHTML(msg) {
    return '<div class="empty-state"><p style="font-size:44px">📦</p><p><b>' + esc(msg || 'এখনো কোনো অর্ডার নেই') + '</b></p>' +
      '<p>অর্ডার করলে এখানেই সব দেখতে পাবেন। অন্য ফোন থেকে অর্ডার করে থাকলে মোবাইল নম্বর দিয়ে খুঁজুন।</p>' +
      '<a class="btn btn-lime" href="#/shop">কেনাকাটা করুন</a></div>';
  }
  async function loadMyOrders() {
    var box = $('#myOrdersList'); if (!box) return;
    var ids = load('ap_my_orders', []);
    var phone = load('ap_my_phone', '');
    var orders = [];
    try { orders = (await DB.getOrdersByIds(ids)) || []; } catch (e) {}
    if (!orders.length && phone) {
      try { orders = (await DB.listMyOrders(phone)) || []; } catch (e) {}
      if (orders.length) save('ap_my_orders', orders.map(function (o) { return o.id; }));
    }
    if (!$('#myOrdersList')) return; // পেজ বদলে গেলে থামুন
    box.innerHTML = orders.length ? orders.map(myOrderCardHTML).join('') : myOrdersEmptyHTML();
  }
  async function lookupMyOrders(form) {
    var phone = String(new FormData(form).get('phone') || '').trim();
    if (!/^01[3-9]\d{8}$/.test(phone)) { toast('সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)'); return; }
    var box = $('#myOrdersList'); if (!box) return;
    box.innerHTML = '<p class="mo-loading">আপনার অর্ডার খোঁজা হচ্ছে…</p>';
    var orders = [];
    try { orders = (await DB.listMyOrders(phone)) || []; } catch (e) {}
    if (!$('#myOrdersList')) return;
    if (orders.length) {
      save('ap_my_phone', phone);
      var ids = load('ap_my_orders', []);
      orders.forEach(function (o) { if (ids.indexOf(o.id) === -1) ids.unshift(o.id); });
      save('ap_my_orders', ids.slice(0, 50));
      box.innerHTML = orders.map(myOrderCardHTML).join('');
    } else {
      box.innerHTML = myOrdersEmptyHTML('এই নম্বরে কোনো অর্ডার পাওয়া যায়নি');
    }
  }
  function renderTrackPage(tab) {
    var app = $('#app'); if (!app) return;
    var active = tab === 'track' ? 'track' : 'orders';
    var savedPhone = load('ap_my_phone', '') || (lastOrder ? lastOrder.customer.phone : '');
    app.innerHTML = '<section class="section"><h2 class="page-title">আমার অর্ডার</h2>' +
      '<div class="orders-tabs" role="tablist">' +
      '<button type="button" class="orders-tab' + (active === 'orders' ? ' active' : '') + '" data-orders-tab="orders">📦 আমার অর্ডার</button>' +
      '<button type="button" class="orders-tab' + (active === 'track' ? ' active' : '') + '" data-orders-tab="track">🚚 অর্ডার ট্র্যাক করুন</button></div>' +
      '<div id="ordersTabPanel"' + (active === 'orders' ? '' : ' hidden') + '>' +
      '<form id="myOrdersForm" class="mo-lookup"><div class="form-field"><label>মোবাইল নম্বর দিয়ে অর্ডার খুঁজুন</label>' +
      '<div class="mo-lookup-row"><input class="input" name="phone" inputmode="tel" value="' + esc(savedPhone) + '" placeholder="01XXXXXXXXX">' +
      '<button type="submit" class="btn btn-lime">খুঁজুন</button></div></div></form>' +
      '<div id="myOrdersList"><p class="mo-loading">লোড হচ্ছে…</p></div></div>' +
      '<div id="trackTabPanel"' + (active === 'track' ? '' : ' hidden') + '>' +
      '<form id="trackForm"><div class="form-field"><label>অর্ডার নম্বর</label><input class="input" name="orderId" required value="' + esc(lastOrder ? lastOrder.id : '') + '" placeholder="যেমন: AP-1001"></div>' +
      '<div class="form-field"><label>মোবাইল নম্বর</label><input class="input" name="phone" required value="' + esc(savedPhone) + '" placeholder="01XXXXXXXXX"></div>' +
      '<button type="submit" class="btn btn-lime">ট্র্যাক করুন</button></form><div id="trackResult"></div></div>' +
      '</section>' + footerHTML();
    $$('[data-orders-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-orders-tab');
        $$('[data-orders-tab]').forEach(function (b) { b.classList.toggle('active', b === btn); });
        var op = $('#ordersTabPanel'), tp = $('#trackTabPanel');
        if (op) op.hidden = t !== 'orders';
        if (tp) tp.hidden = t !== 'track';
        if (t === 'orders') loadMyOrders();
      });
    });
    if (active === 'orders') loadMyOrders();
  }
  function renderTrack() { renderTrackPage('track'); }
  function renderMyOrders() { renderTrackPage('orders'); }
  async function doTrack(form) {
    var fd = new FormData(form);
    var box = $('#trackResult');
    if (box) box.innerHTML = '<p>খোঁজা হচ্ছে…</p>';
    var order = null;
    try {
      var res = await DB.getOrderStatus(String(fd.get('orderId') || '').trim(), String(fd.get('phone') || '').trim());
      order = res && res.order ? res.order : res;
    } catch (e) {}
    if (!order || !(order.status || order.id)) {
      if (box) box.innerHTML = '<div class="empty-state"><p>❌ অর্ডার পাওয়া যায়নি — নম্বর দুটি ঠিক আছে কিনা দেখুন</p></div>';
      return;
    }
    var status = String(order.status || 'pending').toLowerCase();
    if (status === 'cancelled' || status === 'canceled' || status === 'returned') {
      if (box) box.innerHTML = '<div class="empty-state"><p style="font-size:40px">↩️</p><p>অর্ডারটি ' + (status === 'returned' ? 'ফেরত এসেছে' : 'বাতিল হয়েছে') + '</p><p>অর্ডার নম্বর: ' + esc(order.id || '') + '</p></div>';
      return;
    }
    var steps = [['pending', 'অপেক্ষমাণ'], ['confirmed', 'নিশ্চিত'], ['packed', 'প্যাক হয়েছে'], ['shipped', 'পথে আছে (On the way)'], ['delivered', 'ডেলিভারি হয়েছে']];
    var idx = steps.map(function (s) { return s[0]; }).indexOf(status);
    if (idx === -1) idx = 0;
    if (box) box.innerHTML = '<p>অর্ডার নম্বর: <b>' + esc(order.id || '') + '</b>' + (order.total != null ? ' • মোট: ' + money(order.total) : '') + '</p>' +
      '<div class="timeline">' + steps.map(function (s, i) {
        return '<div class="tl-step' + (i <= idx ? ' done' : '') + '"><span class="tl-dot">' + (i <= idx ? '✓' : bn(i + 1)) + '</span><div><b>' + esc(s[1]) + '</b>' + (i === idx ? '<span>বর্তমান অবস্থা</span>' : '') + '</div></div>';
      }).join('') + '</div>';
  }

  /* ---------------- উইশলিস্ট / পলিসি ---------------- */
  function renderWishlist() {
    var app = $('#app'); if (!app) return;
    var list = wishlist.map(productById).filter(Boolean);
    app.innerHTML = '<section class="section">' + sectionHead('আমার উইশলিস্ট') +
      (list.length ? '<div class="wishlist-grid">' + list.map(productCard).join('') + '</div>'
        : '<div class="empty-state"><p style="font-size:40px">🤍</p><p>উইশলিস্ট খালি</p><a class="btn btn-lime" href="#/shop">পণ্য দেখুন</a></div>') +
      '</section>' + footerHTML();
  }
  function renderPolicy(page) {
    var app = $('#app'); if (!app) return;
    var content = {
      shipping: '<h2>ডেলিভারি নীতি</h2><p>ঢাকার ভিতরে ডেলিভারি ১-২ দিন, চার্জ ' + money(settings.deliveryInside) + '। ঢাকার বাইরে ২-৪ দিন, চার্জ ' + money(settings.deliveryOutside) + '। ' + money(settings.freeThreshold) + ' বা তার বেশি অর্ডারে ডেলিভারি সম্পূর্ণ ফ্রি। সারা দেশে ক্যাশ অন ডেলিভারি সুবিধা আছে।</p>',
      return: '<h2>রিটার্ন নীতি</h2><p>৭ দিনের মধ্যে অব্যবহৃত বা ত্রুটিপূর্ণ পণ্য ফেরত দেওয়া যাবে। পণ্য ফেরত দিতে হলে অর্ডার নম্বরসহ আমাদের WhatsApp-এ জানান। পণ্য যাচাইয়ের পর টাকা ফেরত বা পণ্য বদলে দেওয়া হবে। ব্যবহৃত বা ক্ষতিগ্রস্ত পণ্য ফেরত নেওয়া হয় না।</p>',
      faq: '<h2>সাধারণ জিজ্ঞাসা</h2>' + faqHTML(),
      about: '<h2>আমাদের সম্পর্কে</h2><p>' + esc(settings.shopName || 'আমাদের পণ্য') + ' — ঘর সাজানো, ফ্যাশন আর দৈনন্দিন কাজের মানসম্মত পণ্য সেরা দামে পৌঁছে দেওয়াই আমাদের লক্ষ্য। সারা বাংলাদেশে ক্যাশ অন ডেলিভারিতে পণ্য পাঠাই।</p>',
      contact: '<h2>যোগাযোগ</h2><p>WhatsApp: ' + (String(settings.whatsapp || '').replace(/\D/g, '').length >= 11 ? '<a href="' + esc(waLink('')) + '" target="_blank" rel="noopener">' + bn(settings.whatsapp) + '</a>' : 'শীঘ্রই') + '</p><p>Messenger: ' + (settings.messenger && !/x{3,}/i.test(settings.messenger) ? '<a href="' + esc(messengerLink()) + '" target="_blank" rel="noopener">মেসেজ করুন</a>' : 'শীঘ্রই') + '</p><p>প্রতিদিন সকাল ৯টা – রাত ১০টা</p>'
    };
    app.innerHTML = '<section class="section policy-page">' + (content[page] || content.about) + '</section>' + footerHTML();
  }
  function messengerLink() {
    var m = String(settings.messenger || '').trim();
    if (!m || m === 'https://m.me/' || m === 'https://m.me') return '#/policies/contact';
    return m.indexOf('http') === 0 ? m : 'https://m.me/' + m;
  }

  /* ---------------- কুপন ---------------- */
  async function applyCoupon(code, fromCheckout) {
    code = String(code || '').trim().toUpperCase();
    if (!code) { toast('কুপন কোড লিখুন'); return; }
    try { coupons = (await DB.getCoupons()) || coupons; } catch (e) {}
    var c = coupons.filter(function (x) { return String(x.code || '').toUpperCase() === code; })[0];
    if (!c) { toast('কুপনটি সঠিক নয়'); return; }
    if (c.active === false) { toast('কুপনটি এখন সক্রিয় নয়'); return; }
    var expiry = c.expiry || c.expiresAt || c.expireDate;
    if (expiry && new Date(expiry) < new Date()) { toast('কুপনের মেয়াদ শেষ'); return; }
    var subtotal = cartSubtotal();
    var minOrder = +(c.minOrder || c.min || 0);
    if (minOrder && subtotal < minOrder) { toast('এই কুপনের জন্য কমপক্ষে ' + money(minOrder) + ' অর্ডার দরকার'); return; }
    var type = (c.type === 'percent' || c.type === 'percentage' || c.percent) ? 'percent' : 'flat';
    var value = +(c.value != null ? c.value : (c.discount != null ? c.discount : (c.amount != null ? c.amount : (c.percent || 0))));
    couponApplied = { code: code, type: type, value: value, minOrder: minOrder };
    toast('কুপন প্রয়োগ হয়েছে 🎉 ছাড়: ' + money(computeDiscount(subtotal)));
    renderCart();
    if (fromCheckout) { var s = $('#coSummary'); if (s) s.innerHTML = summaryHTML($('#coDistrict') ? $('#coDistrict').value : ''); }
  }

  /* ---------------- সার্চ সাজেশন ---------------- */
  function hideSuggest() { var s = $('#searchSuggest'); if (s) { s.innerHTML = ''; s.hidden = true; } }
  function showSuggest(term) {
    var box = $('#searchSuggest'); if (!box) return;
    if (!term.trim()) { hideSuggest(); return; }
    var matches = searchProducts(term).slice(0, 6);
    box.hidden = false;
    if (!matches.length) {
      var popular = products.slice().sort(function (a, b) { return (+b.soldCount || 0) - (+a.soldCount || 0); }).slice(0, 3);
      box.innerHTML = '<div class="suggest-empty">পাওয়া যায়নি — জনপ্রিয় পণ্য দেখুন:</div>' + popular.map(suggestItemHTML).join('');
      return;
    }
    box.innerHTML = matches.map(suggestItemHTML).join('') +
      '<button type="button" class="suggest-item" data-suggest-all style="width:100%;text-align:left"><span class="sg-name">সব ফলাফল দেখুন →</span></button>';
  }
  function suggestItemHTML(p) {
    return '<button type="button" class="suggest-item" data-suggest-product="' + esc(p.id) + '" style="width:100%;text-align:left">' +
      '<img src="' + esc(imgOf(p)) + '" alt=""><span class="sg-name">' + esc(p.name) + '</span><span class="sg-price" style="margin-left:auto">' + money(p.price) + '</span></button>';
  }
  function submitSearch(term) {
    term = String(term || '').trim();
    var count = term ? searchProducts(term).length : products.length;
    try { DB.recordSearch(term, count); } catch (e) {}
    hideSuggest();
    goShop({ query: term });
  }

  /* ---------------- রাউটার ---------------- */
  function setBottomNav(routeKey) {
    $$('.bn-item').forEach(function (item) {
      var r = item.getAttribute('data-route') || '';
      var active = r === routeKey || r === '#/' + routeKey || r === location.hash || (routeKey === 'home' && (r === '' || r === '#/'));
      item.classList.toggle('active', !!active);
    });
  }
  function router() {
    clearInterval(countdownTimer);
    hideSuggest();
    var hash = location.hash || '#/';
    var path = hash.replace(/^#/, '');
    var parts = path.split('/').filter(Boolean);
    var routeKey = 'home';
    if (!parts.length) { renderHome(); routeKey = 'home'; }
    else if (parts[0] === 'shop') { renderShop(''); routeKey = 'shop'; }
    else if (parts[0] === 'category') { renderShop(decodeURIComponent(parts[1] || '')); routeKey = 'shop'; }
    else if (parts[0] === 'product') { renderProduct(decodeURIComponent(parts[1] || '')); routeKey = 'shop'; }
    else if (parts[0] === 'checkout') { renderCheckout(); routeKey = 'shop'; }
    else if (parts[0] === 'track') { renderTrackPage('orders'); routeKey = 'track'; }
    else if (parts[0] === 'orders') { renderMyOrders(); routeKey = 'track'; }
    else if (parts[0] === 'wishlist') { renderWishlist(); routeKey = 'wishlist'; }
    else if (parts[0] === 'policies') { renderPolicy(parts[1] || 'about'); routeKey = 'home'; }
    else if (parts[0] === 'cart') { if (!$('#app').innerHTML.trim()) renderHome(); openCart(); routeKey = 'cart'; }
    else { renderHome(); routeKey = 'home'; }
    setBottomNav(routeKey);
    if (parts[0] !== 'cart') window.scrollTo(0, 0);
  }

  /* ---------------- ইভেন্ট ---------------- */
  function bindEvents() {
    window.addEventListener('hashchange', router);

    // কার্ট ড্রয়ার
    var closeBtn = $('#cartClose'); if (closeBtn) closeBtn.addEventListener('click', closeCart);
    var overlay = $('#cartOverlay'); if (overlay) overlay.addEventListener('click', closeCart);
    var cont = $('#continueShopping'); if (cont) cont.addEventListener('click', closeCart);
    var coBtn = $('#checkoutBtn'); if (coBtn) coBtn.addEventListener('click', function () { closeCart(); location.hash = '#/checkout'; });
    var couponBtn = $('#couponBtn'); if (couponBtn) couponBtn.addEventListener('click', function () { applyCoupon($('#couponInput') ? $('#couponInput').value : ''); });
    var cartItems = $('#cartItems');
    if (cartItems) cartItems.addEventListener('click', function (e) {
      var inc = e.target.closest('[data-cart-inc]'), dec = e.target.closest('[data-cart-dec]'), rem = e.target.closest('[data-cart-remove]');
      if (inc) { var i1 = +inc.getAttribute('data-cart-inc'); var p1 = productById(cart[i1].productId); cart[i1].qty = Math.min(cart[i1].qty + 1, p1 ? (+p1.stock || 99) : 99); }
      else if (dec) { var i2 = +dec.getAttribute('data-cart-dec'); cart[i2].qty -= 1; if (cart[i2].qty <= 0) cart.splice(i2, 1); }
      else if (rem) { cart.splice(+rem.getAttribute('data-cart-remove'), 1); }
      else return;
      save('ap_cart', cart); renderCart();
    });
    var totals = $('#cartTotals');
    if (totals) totals.addEventListener('click', function (e) {
      if (e.target.closest('[data-remove-coupon]')) { couponApplied = null; renderCart(); toast('কুপন সরানো হয়েছে'); }
    });

    // সার্চ
    var searchInput = $('#searchInput');
    if (searchInput) {
      searchInput.addEventListener('input', debounce(function () { showSuggest(searchInput.value); }, 150));
      searchInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submitSearch(searchInput.value); } });
    }
    var suggest = $('#searchSuggest');
    if (suggest) suggest.addEventListener('click', function (e) {
      var prod = e.target.closest('[data-suggest-product]');
      var all = e.target.closest('[data-suggest-all]');
      if (prod) { hideSuggest(); location.hash = '#/product/' + prod.getAttribute('data-suggest-product'); }
      else if (all) submitSearch(searchInput ? searchInput.value : '');
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#searchInput, #searchSuggest')) hideSuggest();
      if (e.target.classList && e.target.classList.contains('modal')) closeModal();
      var cm = e.target.closest('[data-close-modal-btn]'); if (cm) closeModal();
    });

    // বটম নেভ
    $$('.bn-item').forEach(function (item) {
      item.addEventListener('click', function (e) {
        var r = item.getAttribute('data-route') || '';
        if (r === 'whatsapp') { e.preventDefault(); window.open(waLink('আসসালামু আলাইকুম! পণ্য সম্পর্কে জানতে চাই।'), '_blank'); }
        else if (r === 'cart') { e.preventDefault(); openCart(); }
        else if (r && r.indexOf('#') !== 0 && item.tagName !== 'A') { location.hash = '#/' + r; }
      });
    });

    var app = $('#app');
    if (!app) return;

    // অ্যাপ ক্লিক ডেলিগেশন
    app.addEventListener('click', function (e) {
      var heart = e.target.closest('[data-heart]');
      if (heart) { toggleWishlist(heart.getAttribute('data-heart')); return; }
      var add = e.target.closest('[data-add]');
      if (add) { addToCart(add.getAttribute('data-add')); return; }
      var story = e.target.closest('[data-story]');
      if (story) {
        var a = story.getAttribute('data-story');
        if (a === 'new') goShop({ sort: 'new', onSale: false });
        else if (a === 'popular') goShop({ sort: 'popular', onSale: false });
        else if (a === 'sale') goShop({ onSale: true });
        else if (a.indexOf('cat:') === 0) location.hash = '#/category/' + a.slice(4);
        return;
      }
      var copy = e.target.closest('[data-copy-coupon]');
      if (copy) {
        var code = copy.getAttribute('data-copy-coupon');
        if (navigator.clipboard) navigator.clipboard.writeText(code);
        var ci = $('#couponInput'); if (ci) ci.value = code;
        toast('কুপন কোড কপি হয়েছে: ' + code);
        return;
      }
      var preset = e.target.closest('[data-price-preset]');
      if (preset) {
        var parts = preset.getAttribute('data-price-preset').split('-');
        shopState.min = parts[0] || ''; shopState.max = parts[1] || '';
        var mn = $('#priceMin'), mx = $('#priceMax');
        if (mn) mn.value = shopState.min; if (mx) mx.value = shopState.max;
        updateShopResults(); return;
      }
      if (e.target.closest('[data-open-cart]')) { openCart(); return; }
      if (e.target.closest('[data-back]')) { if (history.length > 1) history.back(); else location.hash = '#/shop'; return; }
      if (e.target.closest('[data-share]')) {
        var p = productById(pdState.id);
        var shareData = { title: p ? p.name : settings.shopName, url: location.href };
        if (navigator.share) navigator.share(shareData).catch(function () {});
        else if (navigator.clipboard) { navigator.clipboard.writeText(location.href); toast('লিংক কপি হয়েছে'); }
        return;
      }
      if (e.target.closest('[data-video]')) {
        var vp = productById(pdState.id);
        openModal('<h3>পণ্যের ভিডিও</h3><img src="' + esc(vp ? imgOf(vp) : '') + '" style="width:100%;border-radius:12px"><p>ডেমোতে ভিডিও নেই</p><button type="button" class="btn btn-lime" data-close-modal-btn>বন্ধ করুন</button>');
        return;
      }
      var thumb = e.target.closest('[data-thumb]');
      if (thumb) {
        pdState.imgIndex = +thumb.getAttribute('data-thumb');
        var pp = productById(pdState.id);
        var main = $('#pdMainImg'); if (main && pp) main.src = pp.images[pdState.imgIndex];
        $$('.pd-thumb').forEach(function (t, i) { t.classList.toggle('active', i === pdState.imgIndex); });
        return;
      }
      var colorBtn = e.target.closest('[data-color]');
      if (colorBtn) {
        pdState.color = colorBtn.getAttribute('data-color');
        $$('[data-color]').forEach(function (b) { b.classList.toggle('active', b === colorBtn); });
        var cn = $('#pdColorName'); if (cn) cn.textContent = pdState.color;
        return;
      }
      var sizeBtn = e.target.closest('[data-size]');
      if (sizeBtn) {
        pdState.size = sizeBtn.getAttribute('data-size');
        $$('[data-size]').forEach(function (b) { b.classList.toggle('active', b === sizeBtn); });
        return;
      }
      var qtyBtn = e.target.closest('[data-qty]');
      if (qtyBtn) {
        var qp = productById(pdState.id);
        pdState.qty = Math.max(1, Math.min(pdState.qty + (+qtyBtn.getAttribute('data-qty')), qp ? (+qp.stock || 99) : 99));
        var qEl = $('#pdQty'); if (qEl) qEl.textContent = bn(pdState.qty);
        var sp = $('#pdStickyPrice'); if (sp && qp) sp.textContent = money(qp.price * pdState.qty);
        return;
      }
      if (e.target.closest('[data-size-guide]')) {
        openModal('<h3>সাইজ গাইড (ইঞ্চি)</h3><table class="spec-table"><tr><th>সাইজ</th><th>বুক</th><th>লম্বা</th></tr>' +
          '<tr><td>S</td><td>' + bn(38) + '</td><td>' + bn(27) + '</td></tr><tr><td>M</td><td>' + bn(40) + '</td><td>' + bn(28) + '</td></tr>' +
          '<tr><td>L</td><td>' + bn(42) + '</td><td>' + bn(29) + '</td></tr><tr><td>XL</td><td>' + bn(44) + '</td><td>' + bn(30) + '</td></tr></table>' +
          '<button type="button" class="btn btn-lime" data-close-modal-btn>বন্ধ করুন</button>');
        return;
      }
      if (e.target.closest('[data-add-main]')) { addToCart(pdState.id, { color: pdState.color, size: pdState.size, qty: pdState.qty }); return; }
      var comboBtn = e.target.closest('[data-combo]');
      if (comboBtn) {
        var ok1 = addToCartSilent(pdState.id, { color: pdState.color, size: pdState.size, qty: pdState.qty });
        var ok2 = addToCartSilent(comboBtn.getAttribute('data-combo'), {});
        if (ok1 || ok2) playHandAnim(function () { openCart(); });
        return;
      }
      var helpful = e.target.closest('[data-helpful]');
      if (helpful) {
        var rid = helpful.getAttribute('data-helpful');
        if (helpfulDone.map(String).indexOf(String(rid)) === -1) {
          helpfulDone.push(rid); save('ap_helpful', helpfulDone);
          var cnt = $('[data-helpful-count="' + rid + '"]');
          if (cnt) cnt.textContent = bn((parseInt(cnt.textContent.replace(/[০-৯]/g, function (d) { return BN_DIGITS.indexOf(d); }), 10) || 0) + 1);
          helpful.disabled = true;
        }
        return;
      }
      var rate = e.target.closest('[data-rate]');
      if (rate) {
        pdState.ratingInput = +rate.getAttribute('data-rate');
        $$('#reviewStars [data-rate]').forEach(function (b) { b.style.color = (+b.getAttribute('data-rate') <= pdState.ratingInput) ? '#f5a623' : '#ccc'; });
        return;
      }
      if (e.target.closest('[data-apply-co-coupon]')) { applyCoupon($('#coCoupon') ? $('#coCoupon').value : '', true); return; }
      var card = e.target.closest('[data-product]');
      if (card) { location.hash = '#/product/' + card.getAttribute('data-product'); }
    });

    // অ্যাপ ইনপুট/চেঞ্জ ডেলিগেশন (শপ ফিল্টার + চেকআউট)
    app.addEventListener('input', debounce(function (e) {
      if (e.target.id === 'shopSearch') { shopState.query = e.target.value; updateShopResults(); }
    }, 150));
    app.addEventListener('change', function (e) {
      var id = e.target.id;
      if (id === 'sortSelect') { shopState.sort = e.target.value; updateShopResults(); }
      else if (id === 'colorFilter') { shopState.color = e.target.value; updateShopResults(); }
      else if (id === 'sizeFilter') { shopState.size = e.target.value; updateShopResults(); }
      else if (id === 'fRating4') { shopState.rating4 = e.target.checked; e.target.closest('.chip').classList.toggle('active', e.target.checked); updateShopResults(); }
      else if (id === 'fInStock') { shopState.inStock = e.target.checked; e.target.closest('.chip').classList.toggle('active', e.target.checked); updateShopResults(); }
      else if (id === 'fOnSale') { shopState.onSale = e.target.checked; e.target.closest('.chip').classList.toggle('active', e.target.checked); updateShopResults(); }
      else if (id === 'priceMin') { shopState.min = e.target.value; updateShopResults(); }
      else if (id === 'priceMax') { shopState.max = e.target.value; updateShopResults(); }
      else if (id === 'coDistrict') { var s = $('#coSummary'); if (s) s.innerHTML = summaryHTML(e.target.value); }
      else if (e.target.name === 'payment') {
        $$('.pay-option').forEach(function (l) { l.classList.toggle('active', l.contains(e.target)); });
        var pd = $('#payDetail'); if (pd) pd.innerHTML = paymentDetailHTML(e.target.value);
      }
    });

    // ফর্ম সাবমিট ডেলিগেশন
    app.addEventListener('submit', function (e) {
      e.preventDefault();
      var form = e.target;
      if (form.id === 'checkoutForm') placeOrder(form);
      else if (form.id === 'trackForm') doTrack(form);
      else if (form.id === 'myOrdersForm') lookupMyOrders(form);
      else if (form.id === 'notifyForm') {
        var phone = String(new FormData(form).get('phone') || '').trim();
        if (!/^01[3-9]\d{8}$/.test(phone)) { toast('সঠিক মোবাইল নম্বর দিন'); return; }
        try { DB.addLead({ type: 'notify', phone: phone, productId: pdState.id, at: new Date().toISOString() }); } catch (err) {}
        toast('ধন্যবাদ! পণ্য এলে জানানো হবে');
        form.reset();
      } else if (form.id === 'qnaForm') {
        var fd = new FormData(form);
        try { DB.addQna({ productId: pdState.id, q: String(fd.get('q') || ''), a: '', asker: String(fd.get('asker') || ''), date: new Date().toISOString() }); } catch (err) {}
        toast('প্রশ্ন পাঠানো হয়েছে');
        form.reset();
      } else if (form.id === 'reviewForm') {
        var fd2 = new FormData(form);
        try { DB.addReview({ productId: pdState.id, name: String(fd2.get('name') || ''), rating: pdState.ratingInput, text: String(fd2.get('text') || ''), verified: false, date: new Date().toISOString(), helpful: 0, approved: false }); } catch (err) {}
        toast('রিভিউ যাচাইয়ের পর দেখানো হবে');
        form.reset();
      }
    });
  }

  /* ---------------- ইনিশিয়ালাইজেশন ---------------- */
  async function init() {
    try { if (window.DB && DB.init) await DB.init(); } catch (e) {}
    try {
      var s = window.DB && DB.getSettings ? await DB.getSettings() : null;
      if (s) Object.keys(settings).forEach(function (k) { if (s[k] !== undefined && s[k] !== null && s[k] !== '') settings[k] = s[k]; });
      if (s) ['deliveryInside', 'deliveryOutside', 'freeThreshold'].forEach(function (k) { if (s[k] != null) settings[k] = +s[k]; });
    } catch (e) {}
    try { products = (await DB.getProducts()) || []; } catch (e) { products = []; }
    try {
      var cats = (await DB.getCategories()) || [];
      categories = cats.map(function (c) { return typeof c === 'string' ? { id: c, name: c } : { id: c.id || c.slug || c.name, name: c.name || c.title || c.id, image: c.image || '' }; });
    } catch (e) { categories = []; }
    try { coupons = (await DB.getCoupons()) || []; } catch (e) { coupons = []; }

    // হেডার বোতাম (প্লেসহোল্ডার নম্বর হলে আসল লিংক বসবে না)
    var waBtn = $('#waOrderBtn');
    if (waBtn) {
      var waHref = waLink('আসসালামু আলাইকুম! অর্ডার করতে চাই।');
      waBtn.href = waHref;
      if (waHref.indexOf('https://') === 0) { waBtn.target = '_blank'; waBtn.rel = 'noopener'; }
    }
    var msBtn = $('#msOrderBtn');
    if (msBtn) {
      var msHref = messengerLink();
      msBtn.href = msHref;
      if (msHref.indexOf('https://') === 0) { msBtn.target = '_blank'; msBtn.rel = 'noopener'; }
    }

    try { if (window.DB && DB.recordVisit) DB.recordVisit(); } catch (e) {}

    bindEvents();
    renderCart();
    router();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
