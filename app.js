const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const telHref = p => 'tel:' + String(p || '').replace(/[^+\d]/g, '');
const digits10 = p => String(p || '').replace(/\D/g, '').slice(-10);
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function loadJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v === null || v === undefined ? fallback : v;
  } catch (e) { return fallback; }
}
function saveJson(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
function loadSession(key, fallback) {
  try { const v = sessionStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
  catch (e) { return fallback; }
}
function saveSession(key, val) { try { sessionStorage.setItem(key, JSON.stringify(val)); } catch (e) {} }
function removeSession(key) { try { sessionStorage.removeItem(key); } catch (e) {} }

function entries(v) {
  if (Array.isArray(v)) return v.map((x, i) => [String(i), x]).filter(p => p[1] && typeof p[1] === 'object');
  if (v && typeof v === 'object') return Object.entries(v).filter(p => p[1] && typeof p[1] === 'object');
  return [];
}
function mapsUrl(o) {
  if (o.mapsLink) return o.mapsLink;
  const lat = Number(o.lat), lng = Number(o.lng);
  if (lat && lng) return 'https://maps.google.com/?q=' + lat + ',' + lng;
  if (o.address) return 'https://maps.google.com/?q=' + encodeURIComponent(o.address);
  return '';
}
function inferEmoji(s) {
  s = String(s || '').toLowerCase();
  if (s.includes('burger')) return '🍔';
  if (s.includes('pizza')) return '🍕';
  if (s.includes('biryani')) return '🍛';
  if (s.includes('dosa') || s.includes('tiffin')) return '🫓';
  if (s.includes('coffee')) return '☕';
  if (s.includes('coke') || s.includes('pepsi') || s.includes('drink')) return '🥤';
  if (s.includes('bread')) return '🥖';
  if (s.includes('cake')) return '🍰';
  return '🍽️';
}
function colorFor(s) {
  const c = ['#FF6B00','#A04100','#15803D','#0062A1','#B45309','#7C3AED'];
  let h = 0;
  String(s).split('').forEach(ch => { h += ch.charCodeAt(0); });
  return c[h % c.length];
}
function isImageUrl(u) {
  u = String(u || '').trim();
  return /^(https?:\/\/|data:image\/|\/|\.\/)/i.test(u) || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(u);
}
function isValidUpiId(value) {
  return /^[a-z0-9._-]{2,256}@[a-z0-9]{2,64}$/i.test(String(value || '').trim());
}
function thumbHtml(entity, cls) {
  const e = entity || {};
  const name = e.name || 'Item';
  const inner = isImageUrl(e.image)
    ? '<img src="' + esc(e.image) + '" alt="' + esc(name) + '" loading="lazy">'
    : esc(e.emoji || inferEmoji(name));
  return '<span class="thumb ' + (cls || '') + '" style="background:' + colorFor(name) + '22">' + inner + '</span>';
}
function avatarInner(person) {
  if (person && isImageUrl(person.image)) return '<img src="' + esc(person.image) + '" alt="' + esc(person.name || 'Profile') + '">';
  if (person && person.name) return esc(initials(person.name));
  return '<span class="material-symbols-outlined">person</span>';
}

const defaultSettings = {headline:'', heroDescription:'', heroButton:'', heroImage:'', freeAbove:0, deliveryFee:0, welcomeWalletAmount:100, registrationsPerDevice:0, accepting:true, curfew:false, flash:false, loadBadges:false, groupCart:false, moods:'', upiId:'', upiPayeeName:'TINU', cashOnDeliveryEnabled:true, supportPhone:'', supportEmail:'', supportText:''};
const DEFAULT_HERO_IMAGE = 'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=1400&q=85';
let state = {orders:[], restaurants:[], customers:[], offers:[], settings:Object.assign({}, defaultSettings)};
let currentPage = 'home';
let currentRestaurantId = null;
let currentOrderId = loadJson('tinuLastOrderId', null);
let profile = null;
let profileKey = loadJson('tinuProfileKeyV1', null);
let phoneKey = loadJson('tinuProfilePhoneV1', null);
let publicLoaded = false;
let refreshTimer = null;
let publicListeners = [];
let publicPollTimer = null;
let orderListenerRef = null;
let orderListenerHandler = null;
let profileListenerRef = null;
let profileListenerHandler = null;
let profilePollTimer = null;
let deliveryLocation = null;
let locatingDelivery = false;
let checkoutOrderId = '';
let checkoutFingerprint = '';
let selectedPaymentMethod = '';
let paymentConfirmStartedAt = 0;

function normalizeCart(raw) {
  const c = raw && typeof raw === 'object' ? raw : {};
  return {
    restaurantId: String(c.restaurantId || ''),
    restaurantName: String(c.restaurantName || ''),
    items: Array.isArray(c.items) ? c.items.filter(i => i && i.id && i.name).map(i => ({
      id: String(i.id), name: String(i.name), price: Number(i.price || 0),
      image: String(i.image || ''), emoji: String(i.emoji || inferEmoji(i.name)),
      category: String(i.category || ''), qty: Math.max(1, Number(i.qty || 1))
    })) : [],
    couponCode: String(c.couponCode || ''),
    walletUsed: Number(c.walletUsed || 0)
  };
}
let cart = normalizeCart(loadJson('tinuUserCartV1', {restaurantId:'', restaurantName:'', items:[], couponCode:'', walletUsed:0}));
let favorites = new Set(loadJson('tinuFavV1', []));
let myOrderIds = new Set(loadJson('tinuMyOrderIdsV1', []));
let fbDB = null;
let fbAuth = null;
let currentUser = null;
let guestSkip = loadSession('tinuGuestSkip', false) === true;
let pendingWelcomeBonus = false;
let pendingSignupData = null;
let deferAuthEntry = false;
let redirectAfterLogin = null;
let uiBound = false;
let authBusyFlag = false;
let lastPwToggleAt = 0;
let enteredAuthUid = null;
let authListenerBound = false;
let publicSettingsLoaded = false;
const INSTALLATION_ID_KEY = 'tinuInstallationIdV1';
const ui = {query:'', category:'All', mood:'', restTab:'menu', sort:'popular', openOnly:false, favOnly:false, freeOnly:false, walletOpen:false, showWallet:false, showSupport:false, editingProfile:false, payDetailsOpen:false, notifOpen:false, authMode:'login'};
const firebaseConfig = {apiKey:'AIzaSyC6-Tdfhofm0Nti2tNaA1Q65WHNRHLqbhI', authDomain:'love-4db65.firebaseapp.com', databaseURL:'https://love-4db65-default-rtdb.firebaseio.com', projectId:'love-4db65', storageBucket:'love-4db65.firebasestorage.app', messagingSenderId:'314625864463', appId:'1:314625864463:web:57309a6d182fd3e23c047a', measurementId:'G-SLJBQY7RH2'};
const DB_BASE = String(firebaseConfig.databaseURL || '').replace(/\/+$/, '');

async function getToken() {
  try { return fbAuth && fbAuth.currentUser ? await fbAuth.currentUser.getIdToken() : null; }
  catch (e) { return null; }
}
async function restRequest(method, path, body) {
  const token = await getToken();
  const cleanPath = String(path || '').replace(/^\/+/, '');
  const queryIndex = cleanPath.indexOf('?');
  const resourcePath = queryIndex < 0 ? cleanPath : cleanPath.slice(0, queryIndex);
  const query = queryIndex < 0 ? '' : cleanPath.slice(queryIndex + 1);
  const authQuery = token ? (query ? '&' : '?') + 'auth=' + encodeURIComponent(token) : '';
  const url = DB_BASE + '/' + resourcePath + '.json' + (query ? '?' + query : '') + authQuery;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const opts = {method:method, headers:{'Content-Type':'application/json'}, signal:controller.signal};
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(url, opts);
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error('REST ' + method + ' ' + path + ' failed (' + res.status + ') ' + txt.slice(0, 160));
    }
    if (res.status === 204) return null;
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
  } finally { clearTimeout(timer); }
}
function restGet(path) { return restRequest('GET', path); }
function restGetOrdersForUser(userId) {
  const query = new URLSearchParams({orderBy:'"userId"', equalTo:JSON.stringify(String(userId))});
  return restGet('orders?' + query.toString());
}
function restSet(path, obj) { return restRequest('PUT', path, obj); }
function isRegistrationRuleDenied(error) {
  const message = String(error && (error.code || error.message) || error);
  return /PERMISSION_DENIED|permission denied|failed \(401\)|failed \(403\)/i.test(message);
}

function showToast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3400);
}
function openModal(id) { const m = document.getElementById(id); if (m) m.hidden = false; }
function closeModal(id) { const m = document.getElementById(id); if (m) m.hidden = true; }
function saveCart() { saveJson('tinuUserCartV1', cart); }
function saveFavs() { saveJson('tinuFavV1', Array.from(favorites)); }
function assertDb() { if (!fbAuth || !fbAuth.currentUser) throw new Error('Please sign in first.'); }
function cleanRecord(r) {
  const c = Object.assign({}, r);
  delete c._key;
  Object.keys(c).forEach(k => { if (c[k] === undefined) delete c[k]; });
  if (Array.isArray(c.items) && !c.items.length) delete c.items;
  return c;
}
function keyFor(r) {
  const raw = String((r && r._key) || (r && r.id) || uid('x'));
  return raw.replace(/[.#$[\]\/\s]/g, '_');
}
function getInstallationId() {
  let id;
  try { id = localStorage.getItem(INSTALLATION_ID_KEY); }
  catch (e) { throw new Error('Enable browser storage to apply the registration limit.'); }
  if (id && /^[a-f0-9]{32}$/.test(id)) return id;
  if (!window.crypto || !window.crypto.getRandomValues) throw new Error('Secure browser storage is unavailable; the registration limit cannot be checked.');
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem(INSTALLATION_ID_KEY, id); }
  catch (e) { throw new Error('Enable browser storage to apply the registration limit.'); }
  return id;
}
async function claimRegistrationSlot(user) {
  const limit = Math.max(0, Math.floor(Number(state.settings.registrationsPerDevice || 0)));
  if (!limit) return;
  if (!publicSettingsLoaded) throw new Error('Registration settings have not loaded. Refresh and try again.');
  const basePath = 'registrationClaims/' + getInstallationId();
  for (let slot = 1; slot <= limit; slot++) {
    const path = basePath + '/' + slot;
    const claim = {};
    claim[user.uid] = true;
    try {
      await restSet(path, claim);
      return;
    } catch (restError) {
      if (fbDB) {
        try {
          await fbDB.ref(path).set(claim);
          return;
        } catch (sdkError) {
          if (isRegistrationRuleDenied(sdkError)) continue;
          console.warn('Registration claim failed', sdkError);
          throw new Error('Could not verify the browser registration limit. Publish the updated Firebase rules and save admin settings.');
        }
      }
      if (isRegistrationRuleDenied(restError)) continue;
      console.warn('Registration claim failed', restError);
      throw new Error('Could not verify the browser registration limit. Publish the updated Firebase rules and save admin settings.');
    }
  }
  throw new Error('This browser has reached its account registration limit. If this seems wrong, ask the admin to publish the rules and save settings.');
}
async function removeUnclaimedAccount(user) {
  try { await user.delete(); }
  catch (e) {
    console.error('Could not remove account blocked by registration limit', e);
    try { await fbAuth.signOut(); } catch (signOutError) { console.error('Could not sign out blocked account', signOutError); }
    throw new Error('The registration limit blocked this account, but Firebase could not remove it automatically. Contact support before trying again.');
  }
}
async function saveProfileRecord(rec) {
  assertDb();
  const k = keyFor(rec);
  const p = cleanRecord(rec);
  try {
    await restSet('users/' + k, p);
  } catch (e) {
    if (!fbDB) throw e;
    await fbDB.ref('users/' + k).set(p);
  }
  return k;
}

function stageKey(s) {
  s = String(s || 'new').toLowerCase();
  if (s.includes('cancel')) return 'cancelled';
  if (s.includes('deliver') || s.includes('complete')) return 'delivered';
  if (s.includes('picked') || s.includes('out for') || s.includes('on the way')) return 'picked';
  if (s.includes('ready')) return 'ready';
  if (s.includes('accept') || s.includes('prepar') || s.includes('confirm')) return 'accepted';
  return 'new';
}
function userStatusLabel(stage) {
  if (stage === 'picked') return 'Out for Delivery';
  if (stage === 'delivered') return 'Delivered';
  if (stage === 'cancelled') return 'Cancelled';
  if (stage === 'ready') return 'Ready';
  return 'Preparing';
}
function statusPillClass(stage) {
  return stage === 'delivered' ? 'green' : stage === 'cancelled' ? 'red' : stage === 'picked' ? 'blue' : 'amber';
}

function normItems(items) {
  if (typeof items === 'string') {
    try {
      const p = JSON.parse(items);
      items = Array.isArray(p) ? p : [];
    } catch (e) {
      return items.split(',').map(x => ({name:x.trim(), qty:1, price:0, image:'', emoji:inferEmoji(x)})).filter(x => x.name);
    }
  }
  return entries(items).map(pair => {
    const it = pair[1];
    const qty = Math.max(1, Number(it.qty || it.quantity || 1));
    const unit = Number(it.price || it.unitPrice || 0);
    const line = Number(it.lineTotal !== undefined && it.lineTotal !== null ? it.lineTotal : qty * unit);
    return {
      name: it.name || it.title || 'Item',
      qty: qty,
      price: line,
      image: String(it.image || it.img || it.photo || ''),
      emoji: String(it.emoji || it.icon || inferEmoji(it.name || ''))
    };
  });
}

function normOrder(o, key) {
  const loc = o.location && typeof o.location === 'object' ? o.location : {};
  const items = normItems(o.items || o.orderItems || o.cartItems || []);
  const totalRaw = o.total !== undefined ? o.total : (o.amount !== undefined ? o.amount : o.grandTotal);
  const tpRaw = o.totalPayable !== undefined ? o.totalPayable : (o.payableAmount !== undefined ? o.payableAmount : o.grandTotal);
  const payment = String(o.payment || o.paymentMethod || 'Paid');
  const legacyPaymentStatus = /cash/i.test(payment) ? 'cash_on_delivery' : ((Number(tpRaw) === 0 && Number(o.walletUsed || 0) > 0) ? 'paid' : 'legacy_unknown');
  return {
    _key: key,
    id: String(o.id || o.orderId || key),
    userId: String(o.userId || o.uid || ''),
    restaurantId: String(o.restaurantId || ''),
    restaurant: String(o.restaurant || o.restaurantName || 'Restaurant'),
    customer: String(o.customer || o.customerName || o.name || 'Customer'),
    customerEmail: String(o.customerEmail || o.email || ''),
    phone: String(o.phone || o.mobile || ''),
    address: String(o.address || o.deliveryAddress || ''),
    note: String(o.note || ''),
    lat: Number(o.lat !== undefined ? o.lat : (o.latitude !== undefined ? o.latitude : (loc.lat || 0))),
    lng: Number(o.lng !== undefined ? o.lng : (o.longitude !== undefined ? o.longitude : (loc.lng || 0))),
    mapsLink: String(o.mapsLink || o.mapLink || o.locationUrl || ''),
    total: Number.isFinite(Number(totalRaw)) ? Number(totalRaw) : items.reduce((a, x) => a + x.price, 0),
    totalPayable: (tpRaw === null || tpRaw === undefined || tpRaw === '' || isNaN(Number(tpRaw))) ? null : Number(tpRaw),
    deliveryFee: Number(o.deliveryFee || 0),
    discount: Number(o.discount || 0),
    walletUsed: Number(o.walletUsed || 0),
    couponCode: String(o.couponCode || ''),
    payment: payment,
    paymentMethod: String(o.paymentMethod || payment),
    paymentStatus: String(o.paymentStatus || legacyPaymentStatus).toLowerCase(),
    paymentOrderRef: String(o.paymentOrderRef || o.paymentReference || ''),
    paymentUpiId: String(o.paymentUpiId || ''),
    paymentPayeeName: String(o.paymentPayeeName || ''),
    paymentReviewedAt: String(o.paymentReviewedAt || o.paymentVerifiedAt || ''),
    paymentReviewedBy: String(o.paymentReviewedBy || o.paymentVerifiedBy || ''),
    stage: stageKey(o.stage || o.status),
    pin: String(o.pin || o.otp || ''),
    creditIssued: !!o.creditIssued,
    createdAt: o.createdAt || o.timestamp || o.date || o.created_at || '',
    etaText: String(o.etaText || o.estimatedDelivery || ''),
    items: items
  };
}

function normRestaurant(o, key) {
  const items = entries(o.items || o.menuItems || o.menu).map(pair => {
    const ik = pair[0];
    const it = pair[1];
    return {
      id: String(it.id || ik),
      name: String(it.name || it.title || 'Item'),
      category: String(it.category || it.type || ''),
      price: Number(it.price || 0),
      description: String(it.description || it.desc || ''),
      rating: it.rating !== undefined && it.rating !== null && it.rating !== '' ? Number(it.rating) : null,
      prepTime: String(it.prepTime || it.preparationTime || ''),
      stock: !(it.stock === false || it.inStock === false),
      image: String(it.image || it.img || it.photo || ''),
      emoji: String(it.emoji || it.icon || inferEmoji((it.name || '') + (it.category || '')))
    };
  });
  const reviews = entries(o.reviews).map(pair => {
    const r = pair[1];
    return {
      name: String(r.name || r.user || 'Customer'),
      rating: Number(r.rating || 0),
      text: String(r.text || r.comment || ''),
      date: String(r.date || '')
    };
  });
  const closed = o.open === false || o.isOpen === false || String(o.status || '').toLowerCase().includes('closed');
  return {
    _key: key,
    id: String(o.id || key),
    name: String(o.name || o.title || 'Restaurant'),
    cuisine: String(o.cuisine || o.category || 'Multi-cuisine'),
    area: String(o.area || o.location || ''),
    address: String(o.address || o.fullAddress || ''),
    phone: String(o.phone || o.contactPhone || ''),
    image: String(o.image || o.img || o.photo || ''),
    emoji: String(o.emoji || inferEmoji(o.name || '')),
    open: !closed,
    rating: (o.rating !== undefined && o.rating !== null && o.rating !== '') ? Number(o.rating) : null,
    reviewsCount: Number(o.reviewsCount || o.reviewCount || (typeof o.reviews === 'number' ? o.reviews : 0)),
    deliveryTime: String(o.deliveryTime || o.time || ''),
    loadLabel: String(o.loadLabel || o.load || ''),
    promoText: String(o.promoText || o.offerText || ''),
    bestSeller: !!(o.bestSeller || o.isBestSeller),
    freeDelivery: !!(o.freeDelivery || o.isFreeDelivery),
    description: String(o.description || o.about || ''),
    hours: String(o.hours || o.openingHours || ''),
    reviews: reviews,
    items: items
  };
}

function normCustomer(o, key) {
  return {
    _key: key,
    id: String(o.id || key),
    name: String(o.name || o.customer || o.customerName || 'Customer'),
    phone: String(o.phone || o.mobile || ''),
    email: String(o.email || ''),
    address: String(o.address || o.deliveryAddress || ''),
    image: String(o.image || o.img || o.photo || ''),
    orders: Number(o.orders || o.totalOrders || 0),
    spend: Number(o.spend || o.totalSpend || 0),
    wallet: Number(o.wallet || o.walletBalance || 0),
    role: String(o.role || '').toLowerCase(),
    rawStatus: String(o.status || '').toLowerCase(),
    status: String(o.status || 'Active').toLowerCase().includes('suspend') ? 'Suspended' : 'Active'
  };
}
function normOffer(o, key) {
  return {
    _key: key,
    id: String(o.id || key),
    code: String(o.code || 'OFFER').toUpperCase(),
    title: String(o.title || o.name || 'Offer'),
    desc: String(o.desc || o.description || ''),
    active: !(o.active === false || ['paused','inactive'].includes(String(o.status || '').toLowerCase())),
    redemptions: Number(o.redemptions || 0),
    discountType: String(o.discountType || o.type || '').toLowerCase(),
    discountValue: Number(o.discountValue || o.value || 0),
    maxDiscount: Number(o.maxDiscount || 0),
    minOrder: Number(o.minOrder || o.minimumOrder || 0),
    freeDelivery: !!(o.freeDelivery || o.isFreeDelivery)
  };
}
function normSettings(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    headline: String(s.headline || ''),
    heroDescription: String(s.heroDescription || ''),
    heroButton: String(s.heroButton || ''),
    heroImage: String(s.heroImage || s.heroImg || ''),
    freeAbove: Number(s.freeAbove !== undefined ? s.freeAbove : (s.freeDeliveryThreshold || 0)),
    deliveryFee: Number(s.deliveryFee !== undefined ? s.deliveryFee : (s.standardDeliveryFee || 0)),
    welcomeWalletAmount: Math.max(0, Number(s.welcomeWalletAmount !== undefined ? s.welcomeWalletAmount : 100) || 0),
    registrationsPerDevice: Math.max(0, Math.floor(Number(s.registrationsPerDevice || 0))),
    accepting: s.accepting !== false,
    curfew: !!s.curfew,
    flash: !!s.flash,
    loadBadges: !!s.loadBadges,
    groupCart: !!s.groupCart,
    moods: String(s.moods || ''),
    supportPhone: String(s.supportPhone || s.supportNumber || ''),
    supportEmail: String(s.supportEmail || ''),
    supportText: String(s.supportText || ''),
    upiId: String(s.upiId || ''),
    upiPayeeName: String(s.upiPayeeName || 'TINU'),
    cashOnDeliveryEnabled: s.cashOnDeliveryEnabled !== false
  };
}
function applyState(raw) {
  raw = raw || {};
  state.settings = normSettings(raw.settings || raw.appSettings || {});
  state.orders = entries(raw.orders).map(p => normOrder(p[1], p[0]));
  state.restaurants = entries(raw.restaurants).map(p => normRestaurant(p[1], p[0]));
  state.customers = entries(raw.customers).map(p => normCustomer(p[1], p[0]));
  state.offers = entries(raw.offers).map(p => normOffer(p[1], p[0]));
}
function findStoredProfile() {
  if (currentUser) {
    const byUid = state.customers.find(c => c._key === currentUser.uid || c.id === currentUser.uid);
    if (byUid) return byUid;
  }
  if (profileKey) {
    const byKey = state.customers.find(c => c._key === profileKey || c.id === profileKey);
    if (byKey) return byKey;
  }
  const ph = phoneKey || (profile && profile.phone);
  if (ph) {
    const byPhone = state.customers.find(c => digits10(c.phone) === digits10(ph));
    if (byPhone) return byPhone;
  }
  return null;
}
function upsertProfileState(recNorm) {
  const idx = state.customers.findIndex(c =>
    c._key === recNorm._key || c.id === recNorm.id ||
    (digits10(c.phone) && digits10(c.phone) === digits10(recNorm.phone))
  );
  if (idx >= 0) state.customers[idx] = recNorm; else state.customers.push(recNorm);
}
function walletBalance() { return Number((profile && profile.wallet) || 0); }

async function ensureUserProfile(user) {
  if (!user) return null;
  const fallbackName = user.displayName || (user.email ? user.email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) : 'TINU User');
  try {
    const data = await restGet('users/' + user.uid);
    if (data && typeof data === 'object') {
      const recNorm = normCustomer(Object.assign({}, data, {id:user.uid}), user.uid);
      upsertProfileState(recNorm);
      profile = recNorm;
      profileKey = user.uid;
      phoneKey = recNorm.phone || phoneKey;
      saveJson('tinuProfileKeyV1', profileKey);
      if (phoneKey) saveJson('tinuProfilePhoneV1', phoneKey);
      pendingWelcomeBonus = false;
      pendingSignupData = null;
      return recNorm;
    }
  } catch (e) { console.warn('Profile load failed', e); }

  const extra = pendingSignupData || {};
  const rec = {
    _key: user.uid, id: user.uid,
    name: extra.name || fallbackName,
    email: extra.email || user.email || '',
    phone: extra.phone || '',
    address: '',
    image: extra.image || user.photoURL || '',
    wallet: pendingWelcomeBonus ? state.settings.welcomeWalletAmount : 0,
    role: 'customer', status: 'active',
    createdAt: new Date().toISOString()
  };
  const norm = normCustomer(rec, user.uid);
  upsertProfileState(norm);
  profile = norm;
  profileKey = user.uid;
  if (norm.phone) { phoneKey = norm.phone; saveJson('tinuProfilePhoneV1', phoneKey); }
  saveJson('tinuProfileKeyV1', profileKey);
  try {
    await restSet('users/' + user.uid, cleanRecord(rec));
    if (pendingWelcomeBonus && state.settings.welcomeWalletAmount > 0) showToast('Welcome! ' + money(state.settings.welcomeWalletAmount) + ' wallet bonus added.');
  } catch (e) {
    console.warn('Profile create failed', e);
    setError('Profile could not be saved to Firebase. Check rules/internet.');
  }
  pendingWelcomeBonus = false;
  pendingSignupData = null;
  return norm;
}

function setError(msg) {
  const b = $('#appError'); if (!b) return;
  b.hidden = !msg;
  if (msg) { const t = $('#appErrorText'); if (t) t.textContent = msg; }
}
function setAuthError(msg) { const e = $('#authError'); if (e) e.textContent = msg || ''; }
function setAuthBusy(busy, label) {
  const b = $('#authSubmitBtn'); if (b) b.disabled = busy;
  const l = $('#authSubmitLabel'); if (l) l.textContent = label || (ui.authMode === 'signup' ? 'Create Account' : 'Sign In');
  const g = $('#googleBtn'); if (g) g.disabled = busy;
}
function showLoginView() {
  const l = $('#loginView'); if (l) l.hidden = false;
  const s = $('#appShell'); if (s) s.hidden = true;
  const n = $('#bottomNav'); if (n) n.hidden = true;
  window.scrollTo({top:0});
}
function showAppShell() {
  const l = $('#loginView'); if (l) l.hidden = true;
  const s = $('#appShell'); if (s) s.hidden = false;
}

async function loadPublicData() {
  try {
    const nodes = ['restaurants', 'offers', 'appSettings'];
    let results = await Promise.allSettled(nodes.map(n => restGet(n)));
    let failed = nodes.filter((n, i) => results[i].status === 'rejected');
    if (failed.length === nodes.length && fbDB) {
      const sdkResults = await Promise.allSettled(nodes.map(n => fbDB.ref(n).once('value')));
      sdkResults.forEach((r, i) => { if (r.status === 'fulfilled') results[i] = r; });
      failed = nodes.filter((n, i) => results[i].status === 'rejected');
    }
    const val = n => {
      const i = nodes.indexOf(n);
      const r = results[i];
      if (!r || r.status !== 'fulfilled') return null;
      const v = r.value;
      return v && typeof v === 'object' && typeof v.val === 'function' ? v.val() : v;
    };
    state.restaurants = entries(val('restaurants')).map(p => normRestaurant(p[1], p[0]));
    state.offers = entries(val('offers')).map(p => normOffer(p[1], p[0]));
    state.settings = normSettings(val('appSettings') || {});
    publicSettingsLoaded = results[nodes.indexOf('appSettings')].status === 'fulfilled';
    publicLoaded = true;
    if (failed.length) {
      setError('Could not load: ' + failed.join(', ') + '. Check Firebase rules, then Retry.');
      setAuthError('Live data could not load. Check internet/Firebase rules, or Skip to browse.');
    } else {
      setError(null);
    }
    renderAllUser();
  } catch (e) {
    console.warn(e);
    setError('Could not load live data. Check Firebase rules/internet, then Retry.');
    setAuthError('Live data could not load. Check internet/Firebase rules, or Skip to browse.');
    renderAllUser();
  }
}
function attachPublicRealtime() {
  publicListeners.forEach(x => x.ref.off('value', x.handler));
  publicListeners = [];
  clearInterval(publicPollTimer);
  publicPollTimer = null;
  if (!fbDB) {
    publicPollTimer = setInterval(() => {
      if (!document.hidden) loadPublicData();
    }, 10000);
    return;
  }
  const ready = new Set();
  const fields = {
    restaurants: value => { state.restaurants = entries(value).map(p => normRestaurant(p[1], p[0])); },
    offers: value => { state.offers = entries(value).map(p => normOffer(p[1], p[0])); },
    appSettings: value => { state.settings = normSettings(value || {}); publicSettingsLoaded = true; }
  };
  Object.keys(fields).forEach(node => {
    const ref = fbDB.ref(node);
    const handler = snap => {
      fields[node](snap.val());
      ready.add(node);
      if (ready.size === Object.keys(fields).length) {
        setError(null);
        if (!currentUser) setAuthError('');
      }
      renderPublicUpdates();
    };
    const cancel = err => {
      console.warn('Firebase live listener failed for ' + node, err);
      setError('Live updates failed for ' + node + '. Check Firebase rules, then Retry.');
    };
    ref.on('value', handler, cancel);
    publicListeners.push({ref:ref, handler:handler});
  });
}
async function loadOrdersForUser() {
  if (!currentUser) return;
  try {
    const data = fbDB
      ? (await fbDB.ref('orders').orderByChild('userId').equalTo(currentUser.uid).once('value')).val()
      : await restGetOrdersForUser(currentUser.uid);
    state.orders = entries(data).map(p => normOrder(p[1], p[0]));
  } catch (e) {
    console.warn(e);
    if (fbDB) {
      try {
        const data = await restGetOrdersForUser(currentUser.uid);
        state.orders = entries(data).map(p => normOrder(p[1], p[0]));
        return;
      } catch (e2) { console.warn(e2); }
    }
    setError('Could not load your orders. Check Firebase rules, then Retry.');
  }
}
function detachOrderRealtime() {
  if (orderListenerRef && orderListenerHandler) orderListenerRef.off('value', orderListenerHandler);
  orderListenerRef = null;
  orderListenerHandler = null;
}
function attachOrderRealtime(user) {
  detachOrderRealtime();
  if (!fbDB || !user) return;
  const uid = user.uid;
  orderListenerRef = fbDB.ref('orders').orderByChild('userId').equalTo(uid);
  orderListenerHandler = snap => {
    if (!currentUser || currentUser.uid !== uid) return;
    state.orders = entries(snap.val()).map(p => normOrder(p[1], p[0]));
    if (currentPage === 'orders') renderMyOrders();
    if (currentPage === 'placed') renderPlaced();
    if (currentPage === 'home') { renderHome(); renderNotifications(); }
  };
  orderListenerRef.on('value', orderListenerHandler, err => {
    console.warn('Firebase order listener failed', err);
    setError('Live order updates failed. Check Firebase rules, then Retry.');
  });
}
function applyLiveUserProfile(uid, value) {
  if (!currentUser || currentUser.uid !== uid || !value || typeof value !== 'object') return;
  const updated = normCustomer(Object.assign({}, value, {id:uid}), uid);
  upsertProfileState(updated);
  profile = updated;
  profileKey = uid;
  phoneKey = updated.phone || phoneKey;
  clampWallet();
  renderHomeAvatar();
  renderNotifications();
  renderCart();
  renderPayment();
  if (currentPage === 'payment-detail') renderPaymentDetail();
  if (currentPage === 'placed') renderPlaced();
  if (currentPage === 'orders') renderMyOrders();
  if (!ui.editingProfile) renderProfile();
}
async function refreshUserProfile(uid) {
  if (!currentUser || currentUser.uid !== uid || document.hidden) return;
  try {
    applyLiveUserProfile(uid, await restGet('users/' + uid));
  } catch (e) {
    console.warn('Wallet/profile refresh failed', e);
    setError('Could not refresh your wallet balance. Check your connection and retry.');
  }
}
function detachUserProfileRealtime() {
  if (profileListenerRef && profileListenerHandler) profileListenerRef.off('value', profileListenerHandler);
  profileListenerRef = null;
  profileListenerHandler = null;
  clearInterval(profilePollTimer);
  profilePollTimer = null;
}
function attachUserProfileRealtime(user) {
  detachUserProfileRealtime();
  if (!user) return;
  const uid = user.uid;
  if (!fbDB) {
    profilePollTimer = setInterval(() => refreshUserProfile(uid), 15000);
    return;
  }
  profileListenerRef = fbDB.ref('users/' + uid);
  profileListenerHandler = snap => applyLiveUserProfile(uid, snap.val());
  profileListenerRef.on('value', profileListenerHandler, err => {
    console.warn('Firebase live wallet/profile listener failed', err);
    setError('Live wallet updates failed. Check Firebase rules, then retry.');
  });
}
async function loadAllData() {
  await loadPublicData();
  if (currentUser) {
    await ensureUserProfile(currentUser);
    await loadOrdersForUser();
  }
  renderAllUser();
}
async function refreshOrders() {
  if (fbDB || !currentUser || document.hidden) return;
  try {
    const data = await restGetOrdersForUser(currentUser.uid);
    state.orders = entries(data).map(p => normOrder(p[1], p[0]));
    if (currentPage === 'orders') renderMyOrders();
    if (currentPage === 'placed') renderPlaced();
    if (currentPage === 'home') { renderHome(); renderNotifications(); }
  } catch (e) { console.warn(e); }
}
function authErrorMsg(e) {
  const m = String((e && e.code) || (e && e.message) || e);
  if (m.includes('invalid-credential') || m.includes('invalid-login-credentials') || m.includes('wrong-password') || m.includes('user-not-found') || m.includes('invalid-email')) return 'Invalid email or password. If you are new, tap Create account.';
  if (m.includes('user-disabled')) return 'This account is disabled. Please contact support.';
  if (m.includes('too-many-requests')) return 'Too many attempts. Wait a few minutes and try again.';
  if (m.includes('weak-password')) return 'Password should be at least 6 characters.';
  if (m.includes('email-already-in-use')) return 'An account already exists for this email. Please sign in.';
  if (m.includes('operation-not-allowed')) return 'Enable Email/Password and Google sign-in in Firebase Authentication.';
  if (m.includes('authorized') || m.includes('authDomain') || m.includes('unauthorized-domain')) return 'Add localhost/your domain in Firebase Authentication → Settings → Authorized domains.';
  if (m.includes('popup-closed') || m.includes('popup-blocked') || m.includes('cancelled-popup')) return 'Google sign-in popup was closed or blocked. Please try again.';
  if (m.includes('account-exists-with-different-credential')) return 'An account already exists with this email using a different sign-in method. Please sign in with email/password.';
  if (m.includes('network')) return 'Network error. Check internet and Firebase settings.';
  return m.replace('Firebase: ', '');
}
async function enterAfterLogin(user) {
  if (!user) return;
  if (enteredAuthUid && enteredAuthUid !== user.uid) {
    detachOrderRealtime();
    detachUserProfileRealtime();
    profile = null;
  }
  const alreadyEntered = enteredAuthUid === user.uid;
  enteredAuthUid = user.uid;
  currentUser = user;
  guestSkip = false;
  removeSession('tinuGuestSkip');
  showAppShell();
  const target = redirectAfterLogin || 'home';
  redirectAfterLogin = null;
  showPage(target);
  if (alreadyEntered) return;
  try { await ensureUserProfile(user); } catch (e) { console.warn(e); }
  try { await loadOrdersForUser(); } catch (e) { console.warn(e); }
  attachOrderRealtime(user);
  attachUserProfileRealtime(user);
  try { renderAllUser(); } catch (e) { console.warn(e); }
  try { showPage(currentPage || 'home'); } catch (e) { console.warn(e); }
}
async function handleAuthState(user) {
  currentUser = user || null;
  if (user) {
    if (deferAuthEntry) return;
    enterAfterLogin(user);
    return;
  }
  detachOrderRealtime();
  detachUserProfileRealtime();
  enteredAuthUid = null;
  profile = null;
  state.orders = [];
  if (guestSkip) { showAppShell(); renderAllUser(); showPage('home'); }
  else showLoginView();
}
function initFirebase() {
  try {
    if (typeof firebase === 'undefined') throw new Error('Firebase SDK failed to load');
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
  } catch (e) {
    console.warn(e);
    setAuthError('Firebase could not start. Check internet/CDN, then reload.');
  }
  try {
    fbDB = firebase.database();
  } catch (e) {
    console.warn('Database SDK unavailable; REST mode will be used', e);
    fbDB = null;
  }
  try {
    if (typeof firebase === 'undefined' || !firebase.auth) throw new Error('Firebase Auth not loaded');
    fbAuth = firebase.auth();
    if (!authListenerBound) {
      authListenerBound = true;
      fbAuth.onAuthStateChanged(handleAuthState);
    }
  } catch (e) {
    console.warn(e);
    setAuthError('Firebase Authentication not loaded. Check internet/CDN, or Skip to browse.');
    if (guestSkip) { showAppShell(); showPage('home'); }
  }
  loadPublicData().then(attachPublicRealtime);
}
function renderLoginSettings() {
  const amount = $('#loginWelcomeAmount');
  if (amount) amount.textContent = money(state.settings.welcomeWalletAmount);
  const sub = $('#authSub');
  if (sub && ui.authMode === 'signup') sub.textContent = 'Create your TINU account and get ' + money(state.settings.welcomeWalletAmount) + ' wallet credit';
  const policyNotice = $('#registrationPolicyNotice');
  if (policyNotice) {
    const limit = Math.max(0, Math.floor(Number(state.settings.registrationsPerDevice || 0)));
    policyNotice.hidden = ui.authMode !== 'signup' || !limit;
    policyNotice.textContent = limit ? 'New accounts are limited to ' + limit + ' per browser profile.' : '';
  }
}
function renderLoginHero() {
  const img = document.getElementById('loginHeroImg');
  renderLoginSettings();
  if (!img) return;
  const src = state.settings.heroImage || DEFAULT_HERO_IMAGE;
  if (src && isImageUrl(src)) { img.src = src; img.hidden = false; } else { img.hidden = true; }
}
function showPage(page) {
  currentPage = page;
  $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + page));
  const navPages = ['home', 'orders', 'offers', 'profile'];
  const nav = $('#bottomNav'); if (nav) nav.hidden = !navPages.includes(page);
  const shell = $('#appShell'); if (shell) shell.style.paddingBottom = navPages.includes(page) ? '96px' : '0px';
  $$('.bottom-nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
  if (page !== 'home') { const np = $('#notifPanel'); if (np) np.hidden = true; ui.notifOpen = false; }
  if (page === 'home') renderHome();
  else if (page === 'restaurant') renderRestaurantDetail();
  else if (page === 'cart') renderCart();
  else if (page === 'payment') renderPayment();
  else if (page === 'payment-detail') renderPaymentDetail();
  else if (page === 'placed') renderPlaced();
  else if (page === 'orders') renderMyOrders();
  else if (page === 'offers') renderOffersUser();
  else if (page === 'profile') renderProfile();
  window.scrollTo({top:0, behavior:'smooth'});
}
function pill(text, kind) { return '<span class="pill ' + kind + '">' + esc(text) + '</span>'; }
function setText(sel, val) { const e = $(sel); if (e) e.textContent = val; }
function itemsText(o) { return (o.items || []).map(i => i.qty + 'x ' + i.name).join(', ') || 'No items'; }
function emptyState(icon, title, text, btn) {
  return '<div class="empty"><span class="material-symbols-outlined empty-icon">' + icon + '</span><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' + (btn || '') + '</div>';
}
function renderAllUser() {
  renderLoginHero(); renderHomeAvatar(); renderNotifications(); renderHome(); renderRestaurantDetail();
  renderCart(); renderPayment(); renderPaymentDetail(); renderPlaced(); renderMyOrders(); renderOffersUser(); renderProfile();
}
function renderPublicUpdates() {
  renderLoginHero(); renderHomeAvatar(); renderNotifications();
  renderHome(); renderRestaurantDetail(); renderCart(); renderPayment(); renderOffersUser();
  if (currentPage === 'payment-detail') renderPaymentDetail();
  if (currentPage === 'placed') renderPlaced();
  if (currentPage === 'orders') renderMyOrders();
  if (!ui.editingProfile) renderProfile();
}
function renderHomeAvatar() {
  const b = $('#homeAvatarBtn'); if (b) b.innerHTML = avatarInner(profile);
  const c = $('#closedAvatar'); if (c) c.innerHTML = avatarInner(profile);
}
function isCurfewActive() {
  const hour = new Date().getHours();
  return !!state.settings.curfew && (hour >= 23 || hour < 7);
}
function isOrderingPaused() {
  return state.settings.accepting === false || isCurfewActive();
}
function isClosed() {
  if (!publicLoaded) return false;
  if (state.settings.accepting === false) return true;
  if (isCurfewActive()) return true;
  return state.restaurants.length > 0 && state.restaurants.every(r => !r.open);
}
function updateClosedCountdown() {
  const el = $('#closedCountdown'); if (!el) return;
  const now = new Date();
  const target = new Date(now);
  target.setHours(7, 0, 0, 0);
  if (now >= target) target.setDate(target.getDate() + 1);
  let diff = Math.max(0, Math.floor((target - now) / 1000));
  const h = String(Math.floor(diff / 3600)).padStart(2, '0');
  const m = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
  const s = String(diff % 60).padStart(2, '0');
  el.textContent = h + 'h ' + m + 'm ' + s + 's';
}
function renderNotifications() {
  const box = $('#notifPanel'); if (!box) return;
  const items = [];
  myOrders().filter(o => !['delivered','cancelled'].includes(o.stage)).forEach(o => {
    items.push('<button type="button" class="notif-item" data-action="track-order" data-id="' + esc(o.id) + '"><span class="material-symbols-outlined primary-icon">receipt_long</span><span><strong>' + esc(o.id) + '</strong><br><small class="muted">' + esc(userStatusLabel(o.stage)) + ' • ' + esc(o.restaurant) + '</small></span></button>');
  });
  state.offers.filter(o => o.active).slice(0, 3).forEach(o => {
    items.push('<button type="button" class="notif-item" data-page="offers"><span class="material-symbols-outlined primary-icon">local_offer</span><span><strong>' + esc(o.code) + '</strong><br><small class="muted">' + esc(o.title) + '</small></span></button>');
  });
  box.innerHTML = '<div class="row-between"><strong>Notifications</strong><button type="button" class="icon-btn" data-action="toggle-notif" aria-label="Close notifications"><span class="material-symbols-outlined">close</span></button></div>' + (items.length ? items.join('') : '<p class="muted small">No new notifications.</p>');
}
function firstCategory(r) { return String(r.cuisine || '').split('•')[0].trim() || 'Food'; }
function filteredRestaurants() {
  let list = state.restaurants.slice();
  const q = ui.query.trim().toLowerCase();
  if (ui.category !== 'All') {
    const cat = ui.category.toLowerCase();
    list = list.filter(r => firstCategory(r).toLowerCase() === cat || String(r.cuisine).toLowerCase().includes(cat) || r.items.some(i => String(i.category || '').toLowerCase().includes(cat) || i.name.toLowerCase().includes(cat)));
  }
  if (q) list = list.filter(r => (r.name + ' ' + r.cuisine + ' ' + r.area + ' ' + r.items.map(i => i.name + ' ' + i.category).join(' ')).toLowerCase().includes(q));
  if (ui.mood) {
    const pm = ui.mood.match(/₹\s*(\d+)/);
    if (pm && ui.mood.includes('<')) {
      const lim = Number(pm[1]);
      list = list.filter(r => r.items.some(i => i.stock && Number(i.price || 0) <= lim));
    } else {
      const words = ui.mood.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
      if (words.length) list = list.filter(r => {
        const hay = (r.name + ' ' + r.cuisine + ' ' + r.items.map(i => i.name + ' ' + i.category).join(' ')).toLowerCase();
        return words.some(w => hay.includes(w));
      });
    }
  }
  if (ui.openOnly) list = list.filter(r => r.open);
  if (ui.favOnly) list = list.filter(r => favorites.has(r.id));
  if (ui.freeOnly) list = list.filter(r => r.freeDelivery || /free delivery/i.test(r.promoText || '') || state.settings.freeAbove > 0);
  const deliveryNum = r => { const m = String(r.deliveryTime || '').match(/(\d+)/); return m ? Number(m[1]) : 9999; };
  list.sort((a, b) => {
    if (ui.sort === 'name') return a.name.localeCompare(b.name);
    if (ui.sort === 'rating') return Number(b.rating || 0) - Number(a.rating || 0);
    if (ui.sort === 'delivery') return deliveryNum(a) - deliveryNum(b);
    return Number(b.open) - Number(a.open) || Number(b.rating || 0) - Number(a.rating || 0) || Number(b.ordersToday || 0) - Number(a.ordersToday || 0) || a.name.localeCompare(b.name);
  });
  return list;
}
function renderHome() {
  renderHomeAvatar();
  renderLoginHero();
  const closed = isClosed();
  const openWrap = $('#homeOpenWrap');
  const closedWrap = $('#closedWrap');
  if (openWrap) openWrap.hidden = closed;
  if (closedWrap) closedWrap.hidden = !closed;
  if (closed) {
    const paused = state.settings.accepting === false;
    const curfew = isCurfewActive();
    setText('#closedTitle', paused ? 'Ordering Is Temporarily Paused' : 'All Kitchens Are Resting');
    setText('#closedMessage', paused ? 'Online ordering is paused by the TINU team. Please check back soon.' : (curfew ? 'Our kitchens are resting for the night and reopen at 7:00 AM.' : 'Our partner chefs have wrapped up for the night. Fresh kitchens reopen at 7:00 AM sharp.'));
    renderClosedItems(); updateClosedCountdown(); return;
  }
  const heroTitle = $('#heroTitle');
  if (heroTitle) heroTitle.textContent = state.settings.headline || 'Craving Something Delicious?';
  setText('#heroDescription', state.settings.heroDescription || 'Freshly prepared by kitchens near you.');
  setText('#heroButtonLabel', state.settings.heroButton || 'Order Now');
  const hi = $('#heroImg'), he = $('#heroEmoji');
  if (hi) {
    const heroImage = state.settings.heroImage || DEFAULT_HERO_IMAGE;
    if (isImageUrl(heroImage)) { hi.src = heroImage; hi.hidden = false; if (he) he.hidden = true; }
    else { hi.hidden = true; if (he) he.hidden = false; }
  }
  const catMap = new Map();
  state.restaurants.forEach(r => { const c = firstCategory(r); if (c && !catMap.has(c)) catMap.set(c, r); });
  let catsHtml = '';
  let visibleCategories = 0;
  catMap.forEach((r, label) => {
    if (visibleCategories >= 4) return;
    const inner = isImageUrl(r.image) ? '<img src="' + esc(r.image) + '" alt="' + esc(label) + '">' : esc(r.emoji || inferEmoji(label));
    catsHtml += '<button type="button" class="cat-btn ' + (ui.category === label ? 'active' : '') + '" data-action="set-category" data-cat="' + esc(label) + '"><span class="cat-circle">' + inner + '</span><span>' + esc(label) + '</span></button>';
    visibleCategories++;
  });
  catsHtml += '<button type="button" class="cat-btn ' + (ui.category === 'All' ? 'active' : '') + '" data-action="set-category" data-cat="All"><span class="cat-circle"><span class="material-symbols-outlined">grid_view</span></span><span>More</span></button>';
  const catBox = $('#homeCategories'); if (catBox) catBox.innerHTML = catsHtml;
  const moods = [];
  String(state.settings.moods || '').split(',').map(x => x.trim()).filter(Boolean).forEach(m => moods.push({label:m, type:'mood'}));
  const moodBox = $('#homeMoods');
  if (moodBox) moodBox.innerHTML = moods.map(m => '<button type="button" class="mood-chip ' + (ui.mood === m.label ? 'active' : '') + '" data-action="set-mood" data-mood="' + esc(m.label) + '">' + esc(m.label) + '</button>').join('');
  const list = filteredRestaurants();
  const listBox = $('#homeRestaurants');
  if (!listBox) return;
  listBox.innerHTML = list.length ? list.map(r => {
    const fav = favorites.has(r.id);
    let ratingHtml = '';
    if (r.rating !== null && r.rating !== undefined && !isNaN(Number(r.rating))) {
      const rev = r.reviewsCount ? ' (' + r.reviewsCount + '+)' : '';
      ratingHtml = '<span class="row" style="gap:4px"><span class="material-symbols-outlined star-icon">star</span><strong class="small">' + Number(r.rating).toFixed(1) + '<span class="muted">' + esc(rev) + '</span></strong></span>';
    }
    const loadText = state.settings.loadBadges ? r.loadLabel : '';
    const loadTone = /busy|high|full|slow/i.test(loadText) ? 'amber' : 'green';
    const loadHtml = loadText ? pill(loadText, loadTone) : '';
    const closedHtml = !r.open ? pill('Closed', 'red') : '';
    const promoHtml = r.promoText ? '<span class="pill peach">' + esc(r.promoText) + '</span>' : '';
    const details = [
      r.cuisine ? '<span><span class="material-symbols-outlined" aria-hidden="true">restaurant</span>' + esc(r.cuisine) + '</span>' : '',
      r.deliveryTime ? '<span><span class="material-symbols-outlined" aria-hidden="true">schedule</span>' + esc(r.deliveryTime) + '</span>' : '',
      r.area ? '<span><span class="material-symbols-outlined" aria-hidden="true">location_on</span>' + esc(r.area) + '</span>' : ''
    ].filter(Boolean).join('');
    return '<article class="user-rest-card ' + (r.open ? '' : 'is-closed') + '" data-action="open-restaurant" data-id="' + esc(r.id) + '">' + thumbHtml(r, 'home-thumb') + '<div class="rest-meta"><div class="row gap">' + ratingHtml + loadHtml + closedHtml + '</div><h3>' + esc(r.name) + '</h3><div class="rest-card-details">' + details + '</div>' + (r.description ? '<p class="rest-description">' + esc(r.description) + '</p>' : '') + '</div><div class="rest-side"><button type="button" class="icon-btn fav-btn ' + (fav ? 'active' : '') + '" data-action="toggle-fav" data-id="' + esc(r.id) + '" aria-label="Favorite"><span class="material-symbols-outlined">' + (fav ? 'favorite' : 'favorite_border') + '</span></button>' + promoHtml + '</div></article>';
  }).join('') : emptyState('storefront', 'No restaurants found', 'Restaurants added by the admin in Firebase will appear here.', '<button type="button" class="btn btn-primary btn-sm" data-action="clear-home-filters">Clear Filters</button>');
}
function renderClosedItems() {
  const box = $('#closedItems'); if (!box) return;
  const entriesList = [];
  state.restaurants.forEach(r => r.items.filter(i => i.stock).forEach(i => entriesList.push({r:r, i:i})));
  box.innerHTML = entriesList.length ? entriesList.slice(0, 2).map(entry => {
    const r = entry.r, i = entry.i;
    return '<div class="closed-item">' + thumbHtml(i, 'closed-thumb') + '<div class="closed-item-meta"><h3>' + esc(i.name) + '</h3><p>' + esc(r.name) + ' • ' + money(i.price) + '</p></div><span class="pill peach">From 7:00 AM</span></div>';
  }).join('') : '<p class="muted small">Menu picks will appear here when kitchens have items available.</p>';
  updateClosedCountdown();
}
function cartQtyFor(restId, itemId) {
  if (!cart || cart.restaurantId !== restId) return 0;
  const it = cart.items.find(x => x.id === itemId);
  return it ? it.qty : 0;
}
function openRestaurant(id) { currentRestaurantId = id; ui.restTab = 'menu'; showPage('restaurant'); }
async function shareRestaurant(r) {
  if (!r) return;
  const data = {title:r.name, text:'Check out ' + r.name + ' on TINU', url:location.href};
  try {
    if (navigator.share) { await navigator.share(data); return; }
    if (navigator.clipboard) await navigator.clipboard.writeText(location.href);
    showToast('Link copied.');
  } catch (e) { if (!e || e.name !== 'AbortError') showToast(r.name); }
}
function renderRestaurantDetail() {
  const box = $('#restaurantContent'), sticky = $('#restSticky');
  if (!box || !sticky) return;
  const r = state.restaurants.find(x => x.id === currentRestaurantId);
  if (!r) {
    box.innerHTML = '<div class="page-body">' + emptyState('storefront', 'Restaurant not found', 'This restaurant is not available in Firebase data.', '<button type="button" class="btn btn-primary btn-sm" data-page="home">Go to Home</button>') + '</div>';
    sticky.innerHTML = '';
    return;
  }
  const fav = favorites.has(r.id);
  const hero = r.image && isImageUrl(r.image)
    ? '<img class="rest-hero-img" src="' + esc(r.image) + '" alt="' + esc(r.name) + '">'
    : '<div class="rest-hero-fallback">' + esc(r.emoji || '🍽️') + '</div>';
  const offers = state.offers.filter(o => o.active);
  const chips = [];
  if (offers[0]) {
    const p = parseOffer(offers[0]);
    chips.push({cls:'', strong:p && p.type === 'percent' ? (p.value + '% OFF') : (p && p.type === 'flat' ? ('Flat ₹' + p.value) : offers[0].code), small:offers[0].code});
  }
  if (state.settings.freeAbove > 0 || offers.some(isFreeOffer)) chips.push({cls:'green', strong:'Free', small:'Delivery'});
  if (r.bestSeller || (r.rating !== null && Number(r.rating) >= 4.5)) chips.push({cls:'warning', strong:r.bestSeller ? 'Best' : 'Top Rated', small:r.bestSeller ? 'Seller' : ''});
  const tabs = [['menu','Menu'], ['reviews','Reviews' + (r.reviewsCount ? ' (' + r.reviewsCount + '+)' : '')], ['about','About']];
  let tabHtml = '';
  if (ui.restTab === 'menu') {
    tabHtml = r.items.length ? '<div class="stack-sm">' + r.items.map(i => {
      const q = cartQtyFor(r.id, i.id);
      const meta = [
        i.category ? '<span><span class="material-symbols-outlined" aria-hidden="true">restaurant_menu</span>' + esc(i.category) + '</span>' : '',
        i.prepTime ? '<span><span class="material-symbols-outlined" aria-hidden="true">schedule</span>' + esc(i.prepTime) + '</span>' : '',
        i.rating !== null && !isNaN(Number(i.rating)) ? '<span><span class="material-symbols-outlined star-icon" aria-hidden="true">star</span>' + Number(i.rating).toFixed(1) + '</span>' : ''
      ].filter(Boolean).join('');
      return '<article class="menu-item-card">' + thumbHtml(i, 'menu-thumb') + '<div class="menu-card-copy"><h3>' + esc(i.name) + '</h3>' + (meta ? '<div class="menu-card-meta">' + meta + '</div>' : '') + (i.description ? '<p class="item-description">' + esc(i.description) + '</p>' : '') + '<strong class="menu-card-price">' + money(i.price) + '</strong></div><div class="stepper"><button type="button" data-action="cart-step" data-rest="' + esc(r.id) + '" data-item="' + esc(i.id) + '" data-delta="-1" ' + (q <= 0 ? 'disabled' : '') + ' aria-label="Decrease"><span class="material-symbols-outlined" style="font-size:16px">remove</span></button><span class="qty">' + q + '</span><button type="button" class="plus" data-action="cart-step" data-rest="' + esc(r.id) + '" data-item="' + esc(i.id) + '" data-delta="1" ' + ((!r.open || !i.stock) ? 'disabled' : '') + ' aria-label="Increase"><span class="material-symbols-outlined" style="font-size:16px">add</span></button></div></article>';
    }).join('') + '</div>' : emptyState('restaurant_menu', 'No menu items yet', 'This restaurant has no dishes in Firebase yet.');
  } else if (ui.restTab === 'reviews') {
    tabHtml = r.reviews.length ? '<div class="stack-sm">' + r.reviews.map(rv => {
      const stars = rv.rating ? '★'.repeat(Math.min(5, Math.max(1, Math.round(Number(rv.rating))))) : '';
      return '<div class="card pad-sm"><div class="row-between"><strong>' + esc(rv.name) + '</strong><span class="small primary">' + esc(stars) + '</span></div><p class="muted small mt-small">' + esc(rv.text) + '</p>' + (rv.date ? '<p class="muted small">' + esc(rv.date) + '</p>' : '') + '</div>';
    }).join('') + '</div>' : emptyState('rate_review', 'No reviews yet', 'Reviews from Firebase will appear here.');
  } else {
    const map = mapsUrl(r);
    tabHtml = '<div class="card pad-sm stack-sm"><p>' + esc(r.description || 'No description added by the restaurant yet.') + '</p><div class="bill-row"><span>Cuisine</span><strong>' + esc(r.cuisine) + '</strong></div><div class="bill-row"><span>Area</span><strong>' + esc(r.area || '—') + '</strong></div><div class="bill-row"><span>Address</span><strong>' + esc(r.address || '—') + '</strong></div>' + (map ? '<a class="loc-line" href="' + esc(map) + '" target="_blank" rel="noopener">View location in Maps</a>' : '') + (r.phone ? '<div class="bill-row"><span>Contact</span><a href="' + esc(telHref(r.phone)) + '">' + esc(r.phone) + '</a></div>' : '') + '<div class="bill-row"><span>Status</span><strong>' + (r.open ? 'Open' : 'Closed') + '</strong></div><div class="bill-row"><span>Hours</span><strong>' + esc(r.hours || '—') + '</strong></div><div class="bill-row"><span>Delivery fee</span><strong>' + money(state.settings.deliveryFee || 0) + (state.settings.freeAbove > 0 ? ' • Free above ' + money(state.settings.freeAbove) : '') + '</strong></div></div>';
  }
  const ratingPill = (r.rating !== null && r.rating !== undefined && !isNaN(Number(r.rating)))
    ? '<span class="rating-pill"><span class="material-symbols-outlined star-icon">star</span>' + Number(r.rating).toFixed(1) + (r.reviewsCount ? ' (' + r.reviewsCount + '+ reviews)' : '') + '</span>' : '';
  const chipsHtml = chips.length ? '<div class="promo-chips">' + chips.slice(0, 3).map(c => '<div class="promo-chip ' + c.cls + '"><strong>' + esc(c.strong) + '</strong><span>' + esc(c.small) + '</span></div>').join('') + '</div>' : '';
  box.innerHTML =
    '<div class="rest-hero">' + hero + '<div class="hero-overlay"></div><div class="hero-top"><button type="button" class="circle-btn" data-page="home" aria-label="Back"><span class="material-symbols-outlined">arrow_back</span></button><div class="row gap"><button type="button" class="circle-btn ' + (fav ? 'active' : '') + '" data-action="toggle-fav" data-id="' + esc(r.id) + '" aria-label="Favorite"><span class="material-symbols-outlined">' + (fav ? 'favorite' : 'favorite_border') + '</span></button><button type="button" class="circle-btn" data-action="share-rest" data-id="' + esc(r.id) + '" aria-label="Share"><span class="material-symbols-outlined">share</span></button></div></div>' + ratingPill + '</div>' +
    '<main class="rest-sheet"><div><h1>' + esc(r.name) + '</h1><p class="muted">' + esc(r.cuisine) + (r.deliveryTime ? ' • ' + esc(r.deliveryTime) : '') + '</p>' + (r.area ? '<p class="loc-line"><span class="material-symbols-outlined" style="font-size:16px">location_on</span><span>' + esc(r.area) + '</span></p>' : '') + (!r.open ? '<p class="pill red mt" style="width:fit-content">Closed now</p>' : '') + '</div>' + chipsHtml + '<div class="rest-tabs">' + tabs.map(t => '<button type="button" class="rest-tab ' + (ui.restTab === t[0] ? 'active' : '') + '" data-action="rest-tab" data-tab="' + t[0] + '">' + esc(t[1]) + '</button>').join('') + '</div>' + tabHtml + '</main>';
  const cartTotal = cart.restaurantId === r.id ? cart.items.reduce((a, i) => a + i.price * i.qty, 0) : 0;
  sticky.innerHTML = '<div><h2>' + money(cartTotal) + '</h2><p class="muted small">Total Amount</p></div><button type="button" class="btn btn-primary" data-action="sticky-cart" ' + (cartTotal <= 0 ? 'disabled' : '') + '>' + (cartTotal > 0 ? 'View Cart' : 'Add to Cart') + ' <span class="material-symbols-outlined">arrow_forward</span></button>';
}
function parseOffer(o) {
  if (!o) return null;
  const text = (o.title || '') + ' ' + (o.desc || '') + ' ' + (o.code || '');
  let type = String(o.discountType || '').toLowerCase();
  let value = Number(o.discountValue || 0);
  let max = Number(o.maxDiscount || 0);
  let min = Number(o.minOrder || 0);
  let free = !!o.freeDelivery;
  if (/free\s*delivery/i.test(text) || /freedel/i.test(o.code || '')) { free = true; if (!type) type = 'free_delivery'; }
  if (!type) {
    const pm = text.match(/(\d+)\s*%/i);
    const fm = text.match(/(?:flat\s*₹|₹\s*)(\d+)/i);
    if (pm && /off|discount/i.test(text)) { type = 'percent'; value = Number(pm[1]); }
    else if (fm && /cashback|flat|off|discount/i.test(text)) { type = 'flat'; value = Number(fm[1]); }
  }
  if (!max) {
    const um = text.match(/up\s*to\s*₹\s*(\d+)/i) || text.match(/max(?:imum)?\s*(?:discount\s*)?₹\s*(\d+)/i);
    if (um) max = Number(um[1]);
  }
  if (!min) {
    const mm = text.match(/min(?:imum)?\s*order\s*₹\s*(\d+)/i);
    if (mm) min = Number(mm[1]);
  }
  return {type:type, value:value, max:max, min:min, free:free};
}
function isFreeOffer(o) { const p = parseOffer(o); return !!(p && (p.free || p.type === 'free_delivery')); }
function couponDiscount(offer, subtotal) {
  if (!offer || !offer.active || subtotal <= 0) return 0;
  const p = parseOffer(offer); if (!p) return 0;
  if (p.min && subtotal < p.min) return 0;
  let d = 0;
  if (p.type === 'percent' && p.value) d = Math.round(subtotal * p.value / 100);
  else if (p.type === 'flat' && p.value) d = Number(p.value);
  if (p.max) d = Math.min(d, p.max);
  return Math.min(Math.max(0, d), subtotal);
}
function calcBill() {
  const subtotal = (cart.items || []).reduce((a, i) => a + Number(i.price || 0) * Number(i.qty || 0), 0);
  const offer = state.offers.find(o => o.active && String(o.code).toUpperCase() === String(cart.couponCode || '').toUpperCase()) || null;
  const discount = couponDiscount(offer, subtotal);
  const parsed = parseOffer(offer);
  const freeDel = subtotal > 0 && ((state.settings.freeAbove > 0 && subtotal >= state.settings.freeAbove) || (parsed && parsed.free));
  const delivery = (subtotal <= 0 || freeDel) ? 0 : Number(state.settings.deliveryFee || 0);
  const beforeWallet = Math.max(0, subtotal + delivery - discount);
  const walletUsed = Math.min(Math.max(0, Number(cart.walletUsed || 0)), walletBalance(), beforeWallet);
  const grand = Math.max(0, beforeWallet - walletUsed);
  return {subtotal:subtotal, offer:offer, discount:discount, delivery:delivery, walletUsed:walletUsed, beforeWallet:beforeWallet, grand:grand, freeDel:freeDel};
}
function clampWallet() { cart.walletUsed = calcBill().walletUsed; }
function setCartQty(restaurant, item, delta) {
  if (!restaurant || !item) return;
  if (delta > 0 && isOrderingPaused()) {
    showToast(isCurfewActive() ? 'Ordering is closed overnight. Kitchens reopen at 7:00 AM.' : 'Ordering is temporarily paused. Please try again later.');
    return;
  }
  if (delta > 0 && cart.items.length && cart.restaurantId !== restaurant.id) {
    if (!confirm('Your cart has items from another restaurant. Replace cart with ' + restaurant.name + ' items?')) return;
    cart = {restaurantId:'', restaurantName:'', items:[], couponCode:'', walletUsed:0};
  }
  const ex = cart.items.find(x => x.id === item.id);
  const newQty = (ex ? ex.qty : 0) + delta;
  if (newQty <= 0) cart.items = cart.items.filter(x => x.id !== item.id);
  else if (ex) ex.qty = newQty;
  else cart.items.push({id:String(item.id), name:item.name, price:Number(item.price || 0), image:item.image || '', emoji:item.emoji || inferEmoji(item.name), category:item.category || '', qty:newQty});
  if (cart.items.length) { cart.restaurantId = restaurant.id; cart.restaurantName = restaurant.name; }
  else { cart.restaurantId = ''; cart.restaurantName = ''; cart.couponCode = ''; cart.walletUsed = 0; }
  clampWallet();
  saveCart();
  if (currentPage === 'restaurant') renderRestaurantDetail();
  else if (currentPage === 'cart') renderCart();
  else if (currentPage === 'payment') renderPayment();
}
function cartStep(itemId, delta) {
  const restaurant = state.restaurants.find(r => r.id === cart.restaurantId);
  const snap = cart.items.find(x => x.id === itemId);
  if (!snap) return;
  if (restaurant) {
    const menuItem = restaurant.items.find(i => i.id === itemId) || snap;
    setCartQty(restaurant, menuItem, delta);
  } else {
    const newQty = snap.qty + delta;
    if (newQty <= 0) cart.items = cart.items.filter(x => x.id !== itemId); else snap.qty = newQty;
    if (!cart.items.length) { cart.restaurantId = ''; cart.restaurantName = ''; cart.couponCode = ''; cart.walletUsed = 0; }
    clampWallet(); saveCart(); renderCart();
  }
}
function clearCart(ask) {
  if (ask && cart.items.length && !confirm('Clear your cart?')) return;
  cart = {restaurantId:'', restaurantName:'', items:[], couponCode:'', walletUsed:0};
  deliveryLocation = null;
  locatingDelivery = false;
  saveCart(); renderCart();
  renderDeliveryLocation();
  if (currentPage === 'restaurant') renderRestaurantDetail();
  if (currentPage === 'payment') renderPayment();
  if (ask) showToast('Cart cleared.');
}
function renderCart() {
  const box = $('#cartContent'); if (!box) return;
  const bill = calcBill();
  if (!cart.items.length) {
    box.innerHTML = emptyState('shopping_cart', 'Your cart is empty', 'Add items from a restaurant menu to see them here.', '<button type="button" class="btn btn-primary btn-sm" data-page="home">Browse Restaurants</button>');
    return;
  }
  const freeAbove = Number(state.settings.freeAbove || 0);
  let banner = '';
  if (bill.freeDel) banner = '<div class="free-banner unlocked"><div class="row gap"><span class="material-symbols-outlined">two_wheeler</span><span><strong>Free Delivery Unlocked</strong><br><small>' + (freeAbove > 0 ? 'On orders above ' + money(freeAbove) : 'Coupon applied') + '</small></span></div><span class="material-symbols-outlined">check_circle</span></div>';
  else if (freeAbove > 0) banner = '<div class="free-banner"><div class="row gap"><span class="material-symbols-outlined primary-icon">two_wheeler</span><span><strong>Add ' + money(Math.max(0, freeAbove - bill.subtotal)) + ' more for free delivery</strong><br><small class="muted">Free above ' + money(freeAbove) + '</small></span></div><span class="material-symbols-outlined primary-icon">local_shipping</span></div>';
  else banner = '<div class="free-banner"><div class="row gap"><span class="material-symbols-outlined primary-icon">two_wheeler</span><span><strong>Delivery fee applies</strong><br><small class="muted">Set by restaurant</small></span></div><span class="material-symbols-outlined primary-icon">payments</span></div>';
  const itemsHtml = cart.items.map(i =>
    '<article class="cart-item">' + thumbHtml(i, 'cart-thumb') + '<div class="closed-item-meta"><h3>' + esc(i.name) + '</h3><p>' + esc(i.category || '') + '</p><strong class="small">' + money(i.price) + '</strong></div><div class="stepper cart-stepper"><button type="button" data-action="cart-step" data-item="' + esc(i.id) + '" data-delta="-1" aria-label="Decrease"><span class="material-symbols-outlined" style="font-size:14px">remove</span></button><span class="qty">' + i.qty + '</span><button type="button" class="plus" data-action="cart-step" data-item="' + esc(i.id) + '" data-delta="1" aria-label="Increase"><span class="material-symbols-outlined" style="font-size:14px">add</span></button></div></article>'
  ).join('');
  const couponRow = bill.offer
    ? '<div class="coupon-row"><button type="button" class="coupon-main" data-page="offers"><span class="material-symbols-outlined primary-icon">local_offer</span><span>Coupon ' + esc(bill.offer.code) + ' applied</span></button><button type="button" class="btn btn-outline btn-sm" data-action="remove-coupon">Remove</button></div>'
    : '<button type="button" class="coupon-row" data-page="offers" style="width:100%;text-align:left"><span class="coupon-main"><span class="material-symbols-outlined primary-icon">local_offer</span><span>Apply Coupon</span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button>';
  let walletBox = '';
  if (ui.walletOpen) {
    walletBox = '<div class="wallet-box"><label for="walletAmountInput">How much TINU Wallet money to use? (Max ' + money(bill.beforeWallet) + ')</label><div class="row gap"><div class="wallet-input-wrap"><span>₹</span><input id="walletAmountInput" type="number" min="0" max="' + bill.beforeWallet + '" value="' + (bill.walletUsed || '') + '" placeholder="0"></div><button type="button" class="btn btn-primary btn-sm" data-action="apply-wallet">Apply</button></div><div class="quick-row"><button type="button" class="quick-chip" data-action="wallet-quick" data-amt="100">₹100</button><button type="button" class="quick-chip" data-action="wallet-quick" data-amt="200">₹200</button><button type="button" class="quick-chip primary" data-action="wallet-quick" data-amt="full">Full ' + money(bill.beforeWallet) + '</button></div></div>';
  }
  const walletHtml = '<section class="wallet-card"><div class="row-between"><div class="row gap"><span class="wallet-icon"><span class="material-symbols-outlined">account_balance_wallet</span></span><span><strong>TINU Wallet</strong><br><small class="muted">Available balance: ' + money(walletBalance()) + '</small></span></div><button type="button" class="btn btn-outline btn-sm" data-action="toggle-wallet">' + (ui.walletOpen ? 'Cancel' : 'Use') + '</button></div>' + walletBox + '</section>';
  const walletRow = bill.walletUsed > 0 ? '<div class="bill-row wallet"><span>TINU Wallet Used</span><span>-' + money(bill.walletUsed) + '</span></div>' : '';
  const orderingPaused = isOrderingPaused();
  const pausedLabel = isCurfewActive() ? 'Closed Until 7:00 AM' : 'Ordering Paused';
  box.innerHTML = banner + '<div class="stack-sm">' + itemsHtml + '</div>' + couponRow + walletHtml +
    '<div class="bill-card"><div class="bill-row"><span>Item Total</span><span>' + money(bill.subtotal) + '</span></div><div class="bill-row"><span>Delivery Fee</span><span>' + money(bill.delivery) + '</span></div><div class="bill-row discount"><span>Discount</span><span>-' + money(bill.discount) + '</span></div>' + walletRow + '<div class="bill-row bill-total"><span>Total</span><span>' + money(bill.grand) + '</span></div></div>' +
    '<button type="button" class="btn btn-primary btn-block proceed-btn" data-action="go-payment" ' + (orderingPaused ? 'disabled' : '') + '>' + (orderingPaused ? pausedLabel : (bill.grand === 0 ? 'Place Order with Wallet' : 'Proceed to Payment')) + ' <span class="material-symbols-outlined">arrow_forward</span></button>';
}
function renderDeliveryLocation() {
  const status = $('#deliveryLocationStatus');
  const useBtn = $('#useDeliveryLocationBtn');
  const clearBtn = $('#clearDeliveryLocationBtn');
  if (status) {
    status.textContent = locatingDelivery
      ? 'Getting your location…'
      : deliveryLocation
        ? 'Current location attached to this order (±' + Math.round(deliveryLocation.accuracy) + ' m).'
        : 'Optional: share a one-time location pin to help the restaurant and driver find you.';
  }
  if (useBtn) {
    useBtn.disabled = locatingDelivery;
    useBtn.textContent = locatingDelivery ? 'Getting Location…' : (deliveryLocation ? 'Update Current Location' : 'Use Current Location');
  }
  if (clearBtn) clearBtn.hidden = !deliveryLocation;
}
function requestDeliveryLocation() {
  if (!navigator.geolocation) {
    const status = $('#deliveryLocationStatus');
    if (status) status.textContent = 'Location is not supported in this browser.';
    showToast('This browser does not support location sharing.');
    return;
  }
  locatingDelivery = true;
  renderDeliveryLocation();
  navigator.geolocation.getCurrentPosition(position => {
    deliveryLocation = {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      timestamp: position.timestamp
    };
    locatingDelivery = false;
    renderDeliveryLocation();
    showToast('Current location added to this order.');
  }, error => {
    locatingDelivery = false;
    const message = error.code === error.PERMISSION_DENIED
      ? 'Location permission was denied. Allow it in your browser settings to share a pin.'
      : error.code === error.TIMEOUT
        ? 'Location request timed out. Try again.'
        : 'Could not get your location. Check device location settings and try again.';
    const status = $('#deliveryLocationStatus');
    renderDeliveryLocation();
    if (status) status.textContent = message;
    showToast(message);
  }, {enableHighAccuracy:true, timeout:15000, maximumAge:0});
}
function applyWalletAmount(raw) {
  const bill = calcBill();
  let amt = Number(raw || 0);
  if (isNaN(amt)) amt = 0;
  if (amt > 0 && walletBalance() <= 0) { showToast('No wallet balance yet. New accounts get ' + money(state.settings.welcomeWalletAmount) + ' wallet credit at signup.'); return; }
  amt = Math.max(0, Math.min(bill.beforeWallet, walletBalance(), Math.floor(amt)));
  cart.walletUsed = amt;
  saveCart();
  renderCart();
  showToast(amt > 0 ? ('Wallet ₹' + amt + ' applied.') : 'Wallet amount cleared.');
}
function ensureCheckoutOrderId(bill) {
  const fingerprint = JSON.stringify([cart.restaurantId, cart.items.map(i => [i.id, i.qty, i.price]), bill.grand]);
  if (fingerprint !== checkoutFingerprint || !checkoutOrderId) {
    const suffix = String(Math.floor(1000 + Math.random() * 9000));
    checkoutOrderId = '#TINU' + String(Date.now()).slice(-6) + suffix;
    checkoutFingerprint = fingerprint;
  }
  return checkoutOrderId;
}
function buildUpiUri(app, amount) {
  const orderId = ensureCheckoutOrderId(calcBill());
  const orderRef = orderId.slice(-4);
  const params = new URLSearchParams({
    pa:state.settings.upiId.trim(),
    pn:state.settings.upiPayeeName || 'TINU',
    am:Number(amount).toFixed(2),
    cu:'INR',
    tn:'TINU order ' + orderRef,
    tr:orderId.replace(/[^A-Za-z0-9]/g, '').slice(-20)
  }).toString();
  if (app === 'Google Pay') return 'tez://upi/pay?' + params;
  if (app === 'PhonePe') return 'phonepe://pay?' + params;
  if (app === 'Paytm') return 'paytmmp://pay?' + params;
  return 'upi://pay?' + params;
}
function renderUpiQr(uri) {
  const box = $('#upiQrCode');
  if (!box) return;
  box.innerHTML = '';
  if (typeof QRCode === 'undefined') {
    box.textContent = 'QR rendering is unavailable in this browser. Use a UPI app button or copy the UPI ID.';
    return;
  }
  new QRCode(box, {text:uri, width:220, height:220, colorDark:'#261812', colorLight:'#ffffff', correctLevel:QRCode.CorrectLevel.M});
}
function availablePaymentMethods(bill) {
  const methods = [];
  if (bill.grand > 0 && isValidUpiId(state.settings.upiId)) {
    methods.push(
      {value:'UPI QR', icon:'qr_code_2', title:'Scan UPI QR', description:'Pay the exact order amount'},
      {value:'Google Pay', icon:'account_balance_wallet', title:'Google Pay', description:'Open the app with amount and order reference'},
      {value:'PhonePe', icon:'smartphone', title:'PhonePe', description:'Open the app with amount and order reference'},
      {value:'Paytm', icon:'account_balance_wallet', title:'Paytm', description:'Open the app with amount and order reference'},
      {value:'Any UPI App', icon:'apps', title:'Other UPI app', description:'Choose from UPI apps installed on your phone'}
    );
  }
  if (bill.grand > 0 && state.settings.cashOnDeliveryEnabled) {
    methods.push({value:'Cash on Delivery', icon:'payments', title:'Cash on Delivery', description:'Pay at your doorstep'});
  }
  return methods;
}
function updatePaymentAction() {
  const btn = $('#payNowBtn'), label = $('#payBtnLabel'), hint = $('#paymentActionHint');
  if (!btn || !label) return;
  const bill = calcBill();
  const method = bill.grand === 0 ? 'TINU Wallet' : selectedPaymentMethod;
  const online = bill.grand > 0 && !!method && method !== 'Cash on Delivery' && isValidUpiId(state.settings.upiId);
  const remaining = online ? Math.max(0, Math.ceil((paymentConfirmStartedAt + 5000 - Date.now()) / 1000)) : 0;
  const paused = isOrderingPaused();
  const methodAvailable = bill.grand === 0 || availablePaymentMethods(bill).some(item => item.value === method);
  btn.hidden = online && remaining > 0;
  btn.disabled = paused || !cart.items.length || !methodAvailable || (online && !paymentConfirmStartedAt);
  label.textContent = paused ? (isCurfewActive() ? 'Closed Until 7:00 AM' : 'Ordering Paused')
    : (method === 'Cash on Delivery' ? 'Place Cash on Delivery Order'
      : (bill.grand === 0 ? 'Place Order with Wallet' : (method ? 'I paid - submit for verification' : 'Payment unavailable')));
  if (hint) {
    hint.textContent = paused
      ? (isCurfewActive() ? 'Ordering is closed overnight. Kitchens reopen at 7:00 AM.' : 'Ordering is temporarily paused.')
      : (online
        ? (remaining ? 'Complete payment in the app or by scanning the QR. The confirmation button appears in ' + remaining + ' seconds.' : 'Only continue after paying. This submits an order pending manual Admin verification; it does not confirm that money arrived.')
        : (method === 'Cash on Delivery' ? 'Pay cash at the door. No online payment is collected.' : (bill.grand === 0 ? 'Your wallet covers the payable amount.' : 'No payment method is available. Contact support.')));
  }
}
function renderPayment() {
  const bill = calcBill();
  renderDeliveryLocation();
  const card = $('#paymentAmountCard');
  if (!card) return;
  const details = $('#paymentDetails');
  const options = $('#paymentMethodOptions');
  const continueBtn = $('#continuePaymentBtn');
  const continueLabel = $('#continuePaymentLabel');
  if (!cart.items.length) {
    checkoutOrderId = '';
    checkoutFingerprint = '';
    selectedPaymentMethod = '';
    paymentConfirmStartedAt = 0;
    card.innerHTML = '<div class="card pad-sm row-between"><span><strong>Order Amount</strong><br><small class="muted">Your cart is empty</small></span><strong>₹0</strong></div>';
    if (details) { details.hidden = true; details.innerHTML = ''; }
    if (options) options.innerHTML = '';
    if (continueBtn) continueBtn.hidden = true;
    return;
  }
  ensureCheckoutOrderId(bill);
  const methods = availablePaymentMethods(bill);
  const currentMethod = document.querySelector('input[name="payMethod"]:checked');
  const selectedMethod = currentMethod && methods.some(m => m.value === currentMethod.value)
    ? currentMethod.value
    : (methods.some(m => m.value === selectedPaymentMethod) ? selectedPaymentMethod : (methods.length ? methods[0].value : ''));
  selectedPaymentMethod = bill.grand === 0 ? 'TINU Wallet' : selectedMethod;
  if (options) {
    options.innerHTML = bill.grand === 0
      ? '<div class="pay-option"><span class="material-symbols-outlined primary-icon">account_balance_wallet</span><span><strong>Wallet balance</strong><br><small class="muted">Covers the full payable amount</small></span></div>'
      : methods.map(m => '<label class="pay-option ' + (m.value === selectedMethod ? 'selected' : '') + '"><span class="row gap"><input type="radio" name="payMethod" value="' + esc(m.value) + '" ' + (m.value === selectedMethod ? 'checked' : '') + '><span><strong>' + esc(m.title) + '</strong><br><small class="muted">' + esc(m.description) + '</small></span></span><span class="material-symbols-outlined primary-icon">' + m.icon + '</span></label>').join('')
        || '<p class="secure-note">Online UPI is not configured and Cash on Delivery is disabled. Contact support to place an order.</p>';
  }
  card.innerHTML = '<div class="card pad-sm row-between"><div class="row gap">' + thumbHtml(cart.items[0], 'pay-thumb') + '<div><p class="muted small">Final amount due</p><button type="button" class="link-btn" data-action="toggle-pay-details" style="padding:0">' + (ui.payDetailsOpen ? 'Hide Details' : 'View Details') + '</button></div></div><h2>' + money(bill.grand) + '</h2></div>';
  if (details) {
    details.hidden = !ui.payDetailsOpen;
    let html = cart.items.map(i => '<div class="details-row"><span>' + i.qty + 'x ' + esc(i.name) + '</span><span>' + money(i.price * i.qty) + '</span></div>').join('');
    html += '<div class="details-row"><span>Delivery Fee</span><span>' + money(bill.delivery) + '</span></div>';
    html += '<div class="details-row"><span>Discount</span><span>- ' + money(bill.discount) + '</span></div>';
    if (bill.walletUsed > 0) html += '<div class="details-row"><span>TINU Wallet</span><span>- ' + money(bill.walletUsed) + '</span></div>';
    html += '<div class="details-row" style="font-weight:800;color:var(--on-surface)"><span>To Pay</span><span>' + money(bill.grand) + '</span></div>';
    details.innerHTML = html;
  }
  if (continueBtn) {
    continueBtn.hidden = bill.grand > 0 && !methods.length;
    continueBtn.disabled = isOrderingPaused() || (!methods.length && bill.grand > 0);
    if (continueLabel) {
      const selected = methods.find(m => m.value === selectedMethod);
      continueLabel.textContent = bill.grand === 0 ? 'Review wallet payment' : (selected ? 'Continue with ' + selected.title : 'Continue to payment');
    }
  }
}
function renderPaymentDetail() {
  const content = $('#paymentDetailContent');
  if (!content) return;
  const bill = calcBill();
  const method = bill.grand === 0 ? 'TINU Wallet' : selectedPaymentMethod;
  if (!cart.items.length || (!method && bill.grand > 0)) {
    content.innerHTML = '<div class="card pad-sm"><p class="muted">Select an available payment method to continue.</p></div>';
    updatePaymentAction();
    return;
  }
  const orderId = ensureCheckoutOrderId(bill);
  if (method === 'Cash on Delivery') {
    content.innerHTML = '<section class="upi-payment-panel"><div class="upi-panel-heading"><span class="material-symbols-outlined">payments</span><div><h3>Cash on delivery</h3><p class="muted small">Pay ' + money(bill.grand) + ' in cash when your order arrives.</p></div></div><div class="details-row"><span>Order reference</span><strong class="mono">' + esc(orderId.slice(-4)) + '</strong></div></section>';
  } else if (method === 'TINU Wallet') {
    content.innerHTML = '<section class="upi-payment-panel"><div class="upi-panel-heading"><span class="material-symbols-outlined">account_balance_wallet</span><div><h3>Paid from TINU Wallet</h3><p class="muted small">Your wallet covers the full payable amount of ' + money(bill.grand) + '.</p></div></div></section>';
  } else {
    if (!isValidUpiId(state.settings.upiId)) {
      content.innerHTML = '<div class="card pad-sm"><p class="muted">UPI payment is no longer available. Return to payment methods and choose another option.</p></div>';
      updatePaymentAction();
      return;
    }
    const uri = buildUpiUri(method, bill.grand);
    const appButtons = ['Google Pay','PhonePe','Paytm','Any UPI App'].map(app => '<button type="button" class="btn btn-outline btn-sm" data-action="open-upi-app" data-app="' + esc(app) + '"><span class="material-symbols-outlined">' + (app === 'Any UPI App' ? 'apps' : 'open_in_new') + '</span>' + esc(app === method ? 'Reopen ' + app : 'Open ' + app) + '</button>').join('');
    content.innerHTML = '<section class="upi-payment-panel"><div class="upi-panel-heading"><span class="material-symbols-outlined">qr_code_2</span><div><h3>Pay ' + money(bill.grand) + ' to ' + esc(state.settings.upiPayeeName || 'TINU') + '</h3><p class="muted small">UPI ID: ' + esc(state.settings.upiId) + '</p></div></div><div class="upi-payment-content"><div id="upiQrCode" class="upi-qr" role="img" aria-label="UPI payment QR code"></div><div class="upi-payment-info"><p>Order reference <strong class="mono">' + esc(orderId.slice(-4)) + '</strong></p><p><strong>' + esc(method === 'UPI QR' ? 'Scan this QR with a UPI app.' : method + ' was selected.') + '</strong></p><p class="muted small">The amount and order reference are prefilled. Confirm the recipient and amount in your UPI app. If the selected app did not open, use the QR or another app button.</p><div class="upi-app-buttons">' + appButtons + '</div><button type="button" class="link-btn" data-action="copy-upi-id"><span class="material-symbols-outlined">content_copy</span>Copy UPI ID</button></div></div></section>';
    renderUpiQr(uri);
  }
  updatePaymentAction();
}
function beginPaymentMethod(method, launchApp) {
  const bill = calcBill();
  if (!cart.items.length) { showToast('Your cart is empty.'); return; }
  if (isOrderingPaused()) { showToast(isCurfewActive() ? 'Ordering is closed overnight. Kitchens reopen at 7:00 AM.' : 'Ordering is temporarily paused.'); return; }
  if (bill.grand === 0) method = 'TINU Wallet';
  else if (!availablePaymentMethods(bill).some(item => item.value === method)) {
    showToast('That payment method is no longer available.');
    renderPayment();
    return;
  }
  selectedPaymentMethod = method;
  paymentConfirmStartedAt = Date.now();
  ensureCheckoutOrderId(bill);
  showPage('payment-detail');
  if (launchApp && method !== 'UPI QR' && method !== 'Cash on Delivery' && method !== 'TINU Wallet') {
    window.location.href = buildUpiUri(method, bill.grand);
  }
}
function findStoredProfile() {
  if (currentUser) {
    const byUid = state.customers.find(c => c._key === currentUser.uid || c.id === currentUser.uid);
    if (byUid) return byUid;
  }
  if (profileKey) {
    const byKey = state.customers.find(c => c._key === profileKey || c.id === profileKey);
    if (byKey) return byKey;
  }
  if (profile && profile.phone) {
    const byPhone = state.customers.find(c => digits10(c.phone) === digits10(profile.phone));
    if (byPhone) return byPhone;
  }
  return null;
}
async function placeOrder() {
  const bill = calcBill();
  if (!cart.items.length) { showToast('Your cart is empty.'); return; }
  if (isOrderingPaused()) { showToast(isCurfewActive() ? 'Ordering is closed overnight. Kitchens reopen at 7:00 AM.' : 'Ordering is temporarily paused. Please try again later.'); return; }
  if (!currentUser) {
    redirectAfterLogin = 'payment';
    showLoginView();
    showToast('Please sign in to place your order.');
    return;
  }
  if (!profile || !profile.name || digits10(profile.phone).length < 10 || !profile.address) {
    showToast('Please add your name, phone and delivery address in Profile.');
    ui.editingProfile = true;
    showPage('profile');
    return;
  }
  if (profile.status === 'Suspended') { showToast('This account is suspended. Please contact support.'); return; }
  const btn = $('#payNowBtn'), labelEl = $('#payBtnLabel');
  const oldLabel = labelEl ? labelEl.textContent : '';
  if (btn) btn.disabled = true;
  if (labelEl) labelEl.textContent = 'Placing order…';
  try {
    assertDb();
    const checked = document.querySelector('input[name=payMethod]:checked');
    const method = bill.grand === 0 ? 'TINU Wallet' : (checked ? checked.value : '');
    if (bill.grand > 0 && !method) { showToast('Choose an available payment method.'); return; }
    if (method === 'Cash on Delivery' && !state.settings.cashOnDeliveryEnabled) { showToast('Cash on Delivery is not currently available.'); return; }
    const isOnlinePayment = bill.grand > 0 && method !== 'Cash on Delivery';
    if (isOnlinePayment && !isValidUpiId(state.settings.upiId)) { showToast('UPI payment is not configured. Choose Cash on Delivery or contact support.'); return; }
    if (isOnlinePayment && Date.now() < paymentConfirmStartedAt + 5000) { showToast('Please wait for the payment confirmation button.'); return; }
    const restaurant = state.restaurants.find(r => r.id === cart.restaurantId);
    const displayId = ensureCheckoutOrderId(bill);
    const paymentStatus = method === 'Cash on Delivery' ? 'cash_on_delivery' : (isOnlinePayment ? 'pending' : 'wallet_paid');
    const paymentLabel = method === 'Cash on Delivery' ? method : (isOnlinePayment ? 'UPI - ' + method : 'TINU Wallet');
    const payload = {
      id: displayId,
      userId: currentUser.uid,
      restaurantId: cart.restaurantId || '',
      restaurant: cart.restaurantName || (restaurant ? restaurant.name : 'Restaurant'),
      customer: profile.name,
      customerEmail: profile.email || '',
      phone: profile.phone,
      address: profile.address,
      lat: deliveryLocation ? deliveryLocation.lat : null,
      lng: deliveryLocation ? deliveryLocation.lng : null,
      locationAccuracy: deliveryLocation ? deliveryLocation.accuracy : null,
      locationCapturedAt: deliveryLocation ? new Date(deliveryLocation.timestamp).toISOString() : '',
      note: '',
      items: cart.items.map(i => ({name:i.name, qty:i.qty, price:Number(i.price || 0), image:i.image || '', emoji:i.emoji || '', category:i.category || ''})),
      itemTotal: bill.subtotal,
      deliveryFee: bill.delivery,
      discount: bill.discount,
      couponCode: cart.couponCode || '',
      walletUsed: bill.walletUsed,
      totalPayable: bill.grand,
      total: bill.beforeWallet,
      payment: paymentLabel,
      paymentMethod: method,
      paymentStatus: paymentStatus,
      paymentOrderRef: isOnlinePayment ? displayId.slice(-4) : '',
      paymentUpiId: isOnlinePayment ? state.settings.upiId : '',
      paymentPayeeName: isOnlinePayment ? (state.settings.upiPayeeName || 'TINU') : '',
      paymentReviewedAt: '',
      paymentReviewedBy: '',
      stage: 'new',
      status: 'New Received',
      etaText: (restaurant && restaurant.deliveryTime) || '30–40 mins',
      createdAt: new Date().toISOString(),
      timestamp: Date.now()
    };
    const orderKey = fbDB ? fbDB.ref('orders').push().key : uid('order');
    try {
      await restSet('orders/' + orderKey, payload);
    } catch (e) {
      if (!fbDB) throw e;
      await fbDB.ref('orders/' + orderKey).set(payload);
    }
    state.orders.unshift(normOrder(payload, orderKey));
    if (bill.walletUsed > 0) {
      const stored = findStoredProfile();
      if (stored) {
        stored.wallet = Math.max(0, Number(stored.wallet || 0) - bill.walletUsed);
        await saveProfileRecord(stored).catch(e => console.warn('Wallet deduction failed', e));
        profile = Object.assign({}, stored);
      }
    }
    myOrderIds.add(displayId);
    saveJson('tinuMyOrderIdsV1', Array.from(myOrderIds));
    currentOrderId = displayId;
    saveJson('tinuLastOrderId', displayId);
    cart = {restaurantId:'', restaurantName:'', items:[], couponCode:'', walletUsed:0};
    saveCart();
    checkoutOrderId = '';
    checkoutFingerprint = '';
    paymentConfirmStartedAt = 0;
    selectedPaymentMethod = '';
    deliveryLocation = null;
    renderDeliveryLocation();
    showPage('placed');
    showToast(paymentStatus === 'pending' ? 'Order submitted. Payment is awaiting Admin verification.' : 'Order placed successfully.');
  } catch (e) {
    console.error(e);
    showToast('Could not place order. Check Firebase rules/internet.');
  } finally {
    if (btn) btn.disabled = false;
    if (labelEl) labelEl.textContent = oldLabel;
    renderPayment();
  }
}
function orderDate(o) {
  let v = o.createdAt;
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') v = v < 10000000000 ? v * 1000 : v;
  const d = new Date(v);
  return isNaN(d) ? null : d;
}
function myOrders() {
  if (!currentUser) return [];
  const ph = digits10(profile && profile.phone);
  const list = state.orders.filter(o => o.userId === currentUser.uid || myOrderIds.has(String(o.id)) || myOrderIds.has(String(o._key)) || (ph && digits10(o.phone) === ph));
  return list.slice().sort((a, b) => {
    const da = orderDate(a), db = orderDate(b);
    return (da && db) ? (db - da) : 0;
  });
}
function renderPlaced() {
  const box = $('#placedContent'); if (!box) return;
  if (!currentUser) {
    box.innerHTML = '<div class="placed-wrap">' + emptyState('receipt_long', 'Sign in required', 'Sign in to track your orders.', '<button type="button" class="btn btn-primary btn-sm" data-action="go-login" data-target="home">Sign In</button>') + '</div>';
    return;
  }
  const order = state.orders.find(o => o.id === currentOrderId) || myOrders()[0];
  if (!order) {
    box.innerHTML = '<div class="placed-wrap">' + emptyState('receipt_long', 'No order placed yet', 'After checkout, your order tracking will appear here.', '<button type="button" class="btn btn-primary btn-sm" data-page="home">Go to Home</button>') + '</div>';
    return;
  }
  const rest = state.restaurants.find(r => r.id === order.restaurantId || r.name === String(order.restaurant).split('•')[0].trim());
  const eta = order.etaText || (rest && rest.deliveryTime) || '30–40 mins';
  const stageIdx = order.stage === 'delivered' ? 2 : order.stage === 'picked' ? 1 : 0;
  const paymentPending = order.paymentStatus === 'pending';
  const paymentMissing = order.paymentStatus === 'not_received';
  const paymentConfirmed = order.paymentStatus === 'received' || order.paymentStatus === 'paid' || order.paymentStatus === 'wallet_paid';
  const placedTitle = paymentPending ? 'Order Submitted' : (paymentMissing ? 'Payment Not Received' : 'Order Placed!');
  const placedMessage = paymentPending
    ? 'Your order is waiting for Admin payment verification. It is not confirmed as paid yet.'
    : (paymentMissing ? 'Admin could not confirm the payment. Please contact support before placing another order.' : (order.stage === 'new' && paymentConfirmed ? 'Payment confirmed. Waiting for the restaurant to accept your order.' : (order.paymentStatus === 'cash_on_delivery' ? 'Your order is submitted. Pay cash when it arrives.' : 'Your delicious food is on the way.')));
  const steps = [{icon:'restaurant', label:'Preparing'}, {icon:'two_wheeler', label:'Out for Delivery'}, {icon:'home', label:'Delivered'}];
  const offer = state.offers.find(o => o.active);
  const imgInner = rest && isImageUrl(rest.image) ? '<img src="' + esc(rest.image) + '" alt="' + esc(rest.name) + '">' : esc(rest ? (rest.emoji || inferEmoji(rest.name)) : '🍽️');
  const promoHtml = offer ? '<div class="card pad-sm promo-card row-between"><div><strong>' + esc(offer.title) + '</strong><p class="muted small">' + esc(offer.desc || offer.code) + '</p></div><button type="button" class="btn btn-primary btn-sm" data-action="order-again" data-id="' + esc(order.id) + '">Order Again</button></div>' : '';
  box.innerHTML = '<div class="placed-wrap">' +
    '<div class="placed-imgwrap"><div class="placed-img">' + imgInner + '</div><span class="check-badge"><span class="material-symbols-outlined">check</span></span></div>' +
    '<div><h1>' + esc(placedTitle) + '</h1><p class="muted mt-small">' + esc(placedMessage) + '</p></div>' +
    '<div class="card pad-sm summary-card"><div class="row-between"><span class="muted">Order ID</span><strong class="mono">' + esc(order.id) + '</strong></div><div class="row-between mt-small"><span class="muted">Estimated Delivery</span><strong class="primary">' + esc(eta) + '</strong></div><div class="row-between mt-small"><span class="muted">Status</span>' + orderStatusUserView(order) + '</div><div class="row-between mt-small"><span class="muted">Payment</span>' + paymentStatusUserView(order) + '</div></div>' +
    orderHelpHtml() +
    '<div class="tracker">' + steps.map((s, i) => '<div class="tracker-step ' + (i <= stageIdx && order.stage !== 'cancelled' ? 'done' : '') + (order.stage === 'cancelled' ? ' cancelled' : '') + '"><span class="material-symbols-outlined tracker-icon">' + s.icon + '</span><span>' + s.label + '</span></div>').join('') + '</div>' +
    promoHtml +
    '<button type="button" class="btn btn-outline btn-block" data-page="home"><span class="material-symbols-outlined">home</span>Go to Home</button></div>';
}
function reorderOrder(order, goCartAfter) {
  const rest = state.restaurants.find(r => r.id === order.restaurantId || r.name === String(order.restaurant).split('•')[0].trim());
  if (!rest) { showToast('This restaurant is not available in Firebase right now.'); return; }
  if (cart.items.length && !confirm('Replace your current cart with items from this order?')) return;
  cart = {
    restaurantId: rest.id,
    restaurantName: rest.name,
    couponCode: '',
    walletUsed: 0,
    items: order.items.map((oi, idx) => {
      const match = rest.items.find(i => i.name.toLowerCase() === String(oi.name).toLowerCase());
      const unit = match ? Number(match.price || 0) : (oi.qty ? Math.round(Number(oi.price || 0) / oi.qty) : Number(oi.price || 0));
      return {
        id: match ? match.id : ('ord' + idx),
        name: oi.name,
        price: unit,
        image: match ? (match.image || '') : (oi.image || ''),
        emoji: match ? match.emoji : (oi.emoji || inferEmoji(oi.name)),
        category: match ? match.category : (oi.category || ''),
        qty: oi.qty || 1
      };
    })
  };
  saveCart();
  showToast('Items added to cart from your previous order.');
  if (goCartAfter) showPage('cart');
  else { currentRestaurantId = rest.id; ui.restTab = 'menu'; showPage('restaurant'); }
}
function renderMyOrders() {
  const box = $('#myOrdersList'); if (!box) return;
  if (!currentUser) {
    setText('#ordersActiveCount', '0 Active');
    box.innerHTML = emptyState('receipt_long', 'Sign in to see your orders', 'Your orders are linked to your account after sign in.', '<button type="button" class="btn btn-primary btn-sm" data-action="go-login" data-target="orders">Sign In</button>');
    return;
  }
  const list = myOrders();
  const active = list.filter(o => !['delivered','cancelled'].includes(o.stage)).length;
  setText('#ordersActiveCount', active + ' Active');
  box.innerHTML = list.length ? list.map(o => {
    const rest = state.restaurants.find(r => r.id === o.restaurantId || r.name === String(o.restaurant).split('•')[0].trim());
    const isActive = !['delivered','cancelled'].includes(o.stage);
    const amount = (o.totalPayable !== null && o.totalPayable !== undefined) ? o.totalPayable : o.total;
    const thumb = rest ? thumbHtml(rest) : thumbHtml({name:o.restaurant, emoji:inferEmoji(o.restaurant)});
    const btn = isActive
      ? '<button type="button" class="btn btn-primary btn-sm" data-action="track-order" data-id="' + esc(o.id) + '">Track Order</button>'
      : '<button type="button" class="btn btn-outline btn-sm" data-action="reorder-order" data-id="' + esc(o.id) + '">Reorder</button>';
    return '<article class="order-user-card ' + (isActive ? 'active-card' : '') + '"><div class="row-between"><div class="row gap">' + thumb + '<div><strong>' + esc(rest ? rest.name : String(o.restaurant).split('•')[0].trim()) + '</strong><br><span class="mono muted small">' + esc(o.id) + '</span></div></div>' + orderStatusUserView(o) + '</div><p class="muted small">' + esc(itemsText(o)) + '</p><div class="row-between"><span class="muted small">Payment</span>' + paymentStatusUserView(o) + '</div><div class="row-between order-user-foot"><strong>' + money(amount) + '</strong>' + btn + '</div>' + orderHelpHtml() + '</article>';
  }).join('') : emptyState('receipt_long', 'No orders yet', 'Orders you place will appear here.', '<button type="button" class="btn btn-primary btn-sm" data-page="home">Browse Restaurants</button>');
}
function renderOffersUser() {
  const box = $('#offersListUser'); if (!box) return;
  const list = state.offers.filter(o => o.active);
  setText('#offersActiveCount', list.length + ' Active');
  box.innerHTML = list.length ? list.map((o, idx) => {
    const free = isFreeOffer(o);
    const actionHtml = free
      ? '<span class="green-text" style="font-weight:700;font-size:12px">Auto Applied</span>'
      : '<button type="button" class="btn btn-primary btn-sm" data-action="apply-offer" data-code="' + esc(o.code) + '">Apply</button>';
    return '<article class="offer-card ' + (idx === 0 ? 'offer-highlight' : '') + '"><div class="row-between"><span class="code ' + (free ? 'code-green' : '') + '">' + esc(o.code) + '</span>' + actionHtml + '</div><h3 class="offer-title">' + esc(o.title) + '</h3><p class="muted small">' + esc(o.desc || '') + '</p></article>';
  }).join('') : emptyState('local_offer', 'No offers available', 'Active offers published by the admin will appear here.');
}
function supportPanelHtml() {
  let links = '';
  if (state.settings.supportPhone) links += '<a class="btn btn-primary btn-sm" href="tel:' + esc(state.settings.supportPhone.replace(/[^+\d]/g, '')) + '"><span class="material-symbols-outlined">call</span>Call Support</a>';
  if (state.settings.supportEmail) links += '<a class="btn btn-outline btn-sm" href="mailto:' + esc(state.settings.supportEmail) + '"><span class="material-symbols-outlined">mail</span>Email Support</a>';
  return '<section class="panel-card"><strong>Help &amp; Support</strong><p class="muted small mt-small">' + esc(state.settings.supportText || 'For help with a live order, please contact the restaurant or TINU support.') + '</p>' + (links ? '<div class="row gap mt wrap">' + links + '</div>' : '') + '</section>';
}
function paymentStatusUserView(order) {
  const status = String(order.paymentStatus || 'legacy_unknown').toLowerCase();
  if (status === 'cash_on_delivery') return pill('Cash due on delivery', 'amber');
  if (status === 'received' || status === 'paid') return pill('Payment received', 'green');
  if (status === 'wallet_paid') return pill('Paid from TINU Wallet', 'green');
  if (status === 'not_received') return pill('Payment not received', 'red');
  if (status === 'pending') return pill('Awaiting payment verification', 'amber');
  return pill('Payment status unavailable', 'amber');
}
function orderStatusUserView(order) {
  if (order.paymentStatus === 'pending') return pill('Payment review', 'amber');
  if (order.paymentStatus === 'not_received') return pill('Payment issue', 'red');
  return pill(userStatusLabel(order.stage), statusPillClass(order.stage));
}
function orderHelpHtml() {
  const phone = String(state.settings.supportPhone || '').trim();
  const email = String(state.settings.supportEmail || '').trim();
  const links = (phone ? '<a class="btn btn-primary btn-sm" href="' + esc(telHref(phone)) + '"><span class="material-symbols-outlined">call</span>Call Support</a>' : '')
    + (email ? '<a class="btn btn-outline btn-sm" href="mailto:' + esc(email) + '"><span class="material-symbols-outlined">mail</span>Email Support</a>' : '');
  return '<details class="order-help"><summary><span class="material-symbols-outlined" aria-hidden="true">help</span>Need help with this order?</summary><div><p class="muted small">' + esc(state.settings.supportText || 'Contact TINU support for help with this order.') + '</p>' + (links ? '<div class="row gap wrap mt-small">' + links + '</div>' : '<p class="muted small mt-small">Support contact details are not configured yet.</p>') + '</div></details>';
}
function renderProfile() {
  const card = $('#profileCard'), menu = $('#profileMenu'), panels = $('#profilePanels'), formWrap = $('#profileFormWrap');
  if (!card || !menu || !panels || !formWrap) return;
  const editBtn = $('#profileEditBtn');
  if (editBtn) editBtn.textContent = !currentUser ? 'Sign In' : (ui.editingProfile ? 'Cancel' : 'Edit');

  if (!currentUser) {
    card.innerHTML = '<section class="profile-card"><span class="avatar-lg"><span class="material-symbols-outlined">person</span></span><div style="min-width:0"><h2>Welcome to TINU</h2><p class="muted">Sign in to see addresses, wallet and orders.</p></div></section>';
    menu.innerHTML = '<div class="profile-menu-card">' +
      '<button type="button" class="menu-row-btn" data-action="go-login" data-target="profile"><span class="row gap"><span class="material-symbols-outlined primary-icon">location_on</span><span><strong>Saved Addresses</strong><br><small class="muted">Sign in to manage addresses</small></span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button>' +
      '<button type="button" class="menu-row-btn" data-action="toggle-wallet-panel"><span class="row gap"><span class="material-symbols-outlined primary-icon">account_balance_wallet</span><span><strong>TINU Wallet</strong><br><small class="muted">Sign in to view balance</small></span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button>' +
      '<button type="button" class="menu-row-btn" data-action="toggle-support-panel"><span class="row gap"><span class="material-symbols-outlined primary-icon">support_agent</span><span><strong>Help &amp; Support</strong><br><small class="muted">' + esc(state.settings.supportText || '24/7 live order assistance') + '</small></span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button></div>';
    let panelsHtml = '';
    if (ui.showWallet) panelsHtml += '<section class="panel-card"><strong>TINU Wallet</strong><p class="muted small mt-small">Sign in to view your wallet balance.</p><button type="button" class="btn btn-primary btn-sm mt" data-action="go-login" data-target="profile">Sign In</button></section>';
    if (ui.showSupport) panelsHtml += supportPanelHtml();
    panels.innerHTML = panelsHtml;
    formWrap.innerHTML = '';
    return;
  }

  const p = profile || {};
  card.innerHTML = '<section class="profile-card"><span class="avatar-lg">' + avatarInner(p.name || p.image ? p : null) + '</span><div style="min-width:0"><h2>' + esc(p.name || 'Add your name') + '</h2><p class="muted">' + esc(p.phone || 'Add your phone number') + '</p><p class="muted small">' + esc(p.email || 'Add your email') + '</p></div></section>';
  menu.innerHTML = '<div class="profile-menu-card">' +
    '<button type="button" class="menu-row-btn" data-action="profile-address"><span class="row gap"><span class="material-symbols-outlined primary-icon">location_on</span><span><strong>Saved Addresses</strong><br><small class="muted">' + esc(p.address || 'No address saved') + '</small></span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button>' +
    '<button type="button" class="menu-row-btn" data-action="toggle-wallet-panel"><span class="row gap"><span class="material-symbols-outlined primary-icon">account_balance_wallet</span><span><strong>TINU Wallet</strong><br><small class="green-text">' + money(p.wallet || 0) + ' available</small></span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button>' +
    '<button type="button" class="menu-row-btn" data-action="toggle-support-panel"><span class="row gap"><span class="material-symbols-outlined primary-icon">support_agent</span><span><strong>Help &amp; Support</strong><br><small class="muted">' + esc(state.settings.supportText || '24/7 live order assistance') + '</small></span></span><span class="material-symbols-outlined muted-icon">chevron_right</span></button></div>' +
    '<button type="button" class="btn btn-outline btn-block mt" data-action="logout"><span class="material-symbols-outlined">logout</span>Logout</button>';

  let panelsHtml = '';
  if (ui.showWallet) panelsHtml += '<section class="panel-card"><div class="row-between"><strong>TINU Wallet</strong><span class="material-symbols-outlined primary-icon">account_balance_wallet</span></div><h2 class="mt">' + money(p.wallet || 0) + '</h2><p class="muted small mt-small">Wallet credits issued by the admin for refunds or delays will appear here and can be used in Cart.</p></section>';
  if (ui.showSupport) panelsHtml += supportPanelHtml();
  panels.innerHTML = panelsHtml;

  formWrap.innerHTML = ui.editingProfile
    ? '<form id="profileForm" class="card pad-sm form-stack"><h3>Your Details</h3>' +
      '<label>Name<input id="profileName" value="' + esc(p.name || '') + '" placeholder="Your full name" required></label>' +
      '<label>Phone<input id="profilePhone" value="' + esc(p.phone || '') + '" placeholder="+91 ..." required></label>' +
      '<label>Email<input id="profileEmail" type="email" value="' + esc(p.email || '') + '" placeholder="you@example.com"></label>' +
      '<label>Delivery Address<textarea id="profileAddress" rows="3" placeholder="Flat / House, Street, Area, City, PIN">' + esc(p.address || '') + '</textarea></label>' +
      '<label>Profile Image URL (optional)<input id="profileImage" type="url" value="' + esc(p.image || '') + '" placeholder="https://..."></label>' +
      '<button type="submit" class="btn btn-primary btn-block">Save Profile</button></form>'
    : '';
}
async function saveProfileFromForm() {
  if (!currentUser) { goLogin('profile'); return; }
  const nameEl = $('#profileName'), phoneEl = $('#profilePhone'), emailEl = $('#profileEmail'), addrEl = $('#profileAddress'), imgEl = $('#profileImage');
  const name = nameEl ? nameEl.value.trim() : '';
  const phone = phoneEl ? phoneEl.value.trim() : '';
  const email = emailEl ? emailEl.value.trim() : '';
  const address = addrEl ? addrEl.value.trim() : '';
  const image = imgEl ? imgEl.value.trim() : '';
  if (!name) { showToast('Please enter your name.'); return; }
  if (digits10(phone).length < 10) { showToast('Please enter a valid 10-digit phone number.'); return; }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { showToast('Please enter a valid email or leave it blank.'); return; }
  const existing = findStoredProfile();
  const isAdmin = existing && (existing.role === 'admin' || existing.rawStatus === 'admin');
  const rec = {
    _key: currentUser.uid, id: currentUser.uid,
    name: name, phone: phone, email: email, address: address, image: image,
    wallet: existing ? Number(existing.wallet || 0) : Number((profile && profile.wallet) || 0),
    role: isAdmin ? 'admin' : 'customer',
    status: isAdmin ? 'admin' : ((existing && existing.status) || 'Active')
  };
  try { await saveProfileRecord(rec); }
  catch (e) { console.error(e); showToast('Could not save profile. Check Firebase rules/internet.'); return; }
  const norm = normCustomer(rec, currentUser.uid);
  upsertProfileState(norm);
  profile = norm;
  profileKey = currentUser.uid;
  phoneKey = phone;
  saveJson('tinuProfileKeyV1', profileKey);
  saveJson('tinuProfilePhoneV1', phone);
  ui.editingProfile = false;
  clampWallet();
  saveCart();
  renderProfile(); renderHomeAvatar(); renderCart();
  showToast('Profile saved.');
}
function toggleFav(id) {
  if (favorites.has(id)) { favorites.delete(id); showToast('Removed from favorites.'); }
  else { favorites.add(id); showToast('Added to favorites.'); }
  saveFavs();
  if (currentPage === 'home') renderHome();
  if (currentPage === 'restaurant') renderRestaurantDetail();
}
function setAuthBusy(busy, label) {
  const b = $('#authSubmitBtn'); if (b) b.disabled = busy;
  const l = $('#authSubmitLabel'); if (l) l.textContent = label || (ui.authMode === 'signup' ? 'Create Account' : 'Sign In');
  const g = $('#googleBtn'); if (g) g.disabled = busy;
}
function renderAuthMode() {
  const signup = ui.authMode === 'signup';
  ['signupNameWrap','signupPhoneWrap'].forEach(id => {
    const e = document.getElementById(id);
    if (e) e.hidden = !signup;
  });
  const title = $('#authTitle'); if (title) title.textContent = signup ? 'Create your account' : 'Sign in to your account';
  const sub = $('#authSub'); if (sub) sub.textContent = signup ? 'Create your TINU account and get ' + money(state.settings.welcomeWalletAmount) + ' wallet credit' : 'Use your email and password or continue with Google';
  const label = $('#authSubmitLabel'); if (label) label.textContent = signup ? 'Create Account' : 'Sign In';
  const modeText = $('#authModeText');
  if (modeText) modeText.innerHTML = signup
    ? 'Already have an account? <button type="button" class="link-btn" data-action="toggle-auth-mode">Sign in</button>'
    : 'New to TINU? <button type="button" class="link-btn" data-action="toggle-auth-mode">Create account</button>';
  renderLoginSettings();
  setAuthError('');
}
function togglePasswordVisibility() {
  const input = $('#authPassword'), eye = $('#pwEye');
  if (!input) return;
  const now = Date.now();
  if (now - lastPwToggleAt < 300) return;
  lastPwToggleAt = now;
  const isPw = input.type === 'password';
  input.type = isPw ? 'text' : 'password';
  if (eye) eye.textContent = isPw ? 'visibility_off' : 'visibility';
}
async function handleAuthSubmit() {
  if (authBusyFlag) return;
  const emailEl = $('#authEmail'), passEl = $('#authPassword');
  const email = emailEl ? emailEl.value.trim() : '';
  const pass = passEl ? passEl.value : '';
  setAuthError('');
  if (!fbAuth) { setAuthError('Firebase Authentication not loaded. Check internet/CDN, or Skip to browse.'); return; }
  if (ui.authMode === 'signup') {
    const nameEl = $('#authName'), phoneEl = $('#authPhone');
    const name = nameEl ? nameEl.value.trim() : '';
    const phone = phoneEl ? phoneEl.value.trim() : '';
    if (phone && digits10(phone).length < 10) { setAuthError('Please enter a valid phone number or leave it blank.'); return; }
    if (pass.length < 6) { setAuthError('Password should be at least 6 characters.'); return; }
    pendingSignupData = {name:name, phone:phone, email:email};
    pendingWelcomeBonus = true;
    authBusyFlag = true;
    setAuthBusy(true, 'Creating account…');
    let newlyCreatedUser = null;
    try {
      if (!publicSettingsLoaded) await loadPublicData();
      if (!publicSettingsLoaded) {
        throw new Error('Registration settings could not be loaded. Refresh and try again.');
      }
      deferAuthEntry = true;
      const credential = await fbAuth.createUserWithEmailAndPassword(email, pass);
      newlyCreatedUser = credential.user;
      await claimRegistrationSlot(newlyCreatedUser);
      if (newlyCreatedUser) await newlyCreatedUser.updateProfile({displayName:name}).catch(() => {});
      deferAuthEntry = false;
      if (newlyCreatedUser) await enterAfterLogin(newlyCreatedUser);
    } catch (e) {
      if (newlyCreatedUser) {
        try { await removeUnclaimedAccount(newlyCreatedUser); }
        catch (removeError) { e = removeError; }
      }
      deferAuthEntry = false;
      pendingWelcomeBonus = false;
      pendingSignupData = null;
      const msg = e.message && e.message.startsWith('Could not verify the browser') ? e.message : authErrorMsg(e);
      setAuthError(msg);
      showToast(msg);
    } finally {
      deferAuthEntry = false;
      authBusyFlag = false;
      setAuthBusy(false);
    }
  } else {
    pendingWelcomeBonus = false;
    pendingSignupData = null;
    authBusyFlag = true;
    setAuthBusy(true, 'Signing in…');
    try {
      await fbAuth.signInWithEmailAndPassword(email, pass);
      if (fbAuth.currentUser) enterAfterLogin(fbAuth.currentUser);
    } catch (e) {
      const msg = authErrorMsg(e);
      setAuthError(msg);
      showToast(msg);
    } finally {
      authBusyFlag = false;
      setAuthBusy(false);
    }
  }
}
async function googleLogin() {
  if (authBusyFlag) return;
  if (!fbAuth) { setAuthError('Firebase Authentication not loaded. Check internet/CDN, or Skip to browse.'); return; }
  setAuthError('');
  pendingWelcomeBonus = false;
  pendingSignupData = null;
  authBusyFlag = true;
  setAuthBusy(true, 'Connecting Google…');
  let newlyCreatedUser = null;
  try {
    if (!publicSettingsLoaded) await loadPublicData();
    deferAuthEntry = true;
    const provider = new firebase.auth.GoogleAuthProvider();
    const credential = await fbAuth.signInWithPopup(provider);
    const isNewUser = !!(credential.additionalUserInfo && credential.additionalUserInfo.isNewUser);
    newlyCreatedUser = isNewUser ? credential.user : null;
    pendingWelcomeBonus = isNewUser;
    if (isNewUser) {
      if (!publicSettingsLoaded) throw new Error('Registration settings could not be loaded. Refresh and try again.');
      pendingSignupData = {name:credential.user.displayName || '', email:credential.user.email || '', phone:''};
      await claimRegistrationSlot(credential.user);
    }
    deferAuthEntry = false;
    if (credential.user) await enterAfterLogin(credential.user);
  } catch (e) {
    if (newlyCreatedUser) {
      try { await removeUnclaimedAccount(newlyCreatedUser); }
      catch (removeError) { e = removeError; }
    }
    deferAuthEntry = false;
    pendingWelcomeBonus = false;
    pendingSignupData = null;
    const msg = e.message && e.message.startsWith('Could not verify the browser') ? e.message : authErrorMsg(e);
    setAuthError(msg);
    showToast(msg);
  } finally {
    deferAuthEntry = false;
    authBusyFlag = false;
    setAuthBusy(false);
  }
}
async function forgotPassword() {
  if (authBusyFlag) return;
  const emailEl = $('#authEmail');
  const email = emailEl ? emailEl.value.trim() : '';
  if (!email) { setAuthError('Enter your email above, then tap Forgot password.'); return; }
  if (!fbAuth) { setAuthError('Firebase Authentication not loaded.'); return; }
  authBusyFlag = true;
  try {
    await fbAuth.sendPasswordResetEmail(email);
    setAuthError('');
    showToast('Password reset email sent.');
  } catch (e) {
    const msg = authErrorMsg(e);
    setAuthError(msg);
    showToast(msg);
  } finally { authBusyFlag = false; }
}
function skipLogin() {
  const wasGuest = guestSkip;
  guestSkip = true;
  saveSession('tinuGuestSkip', true);
  showAppShell();
  renderAllUser();
  showPage('home');
  if (!wasGuest) showToast('Browsing as guest. Sign in to checkout or view your orders.');
}
function goLogin(target) {
  redirectAfterLogin = target || redirectAfterLogin || 'home';
  guestSkip = false;
  removeSession('tinuGuestSkip');
  showLoginView();
}
async function logout() {
  detachUserProfileRealtime();
  try { if (fbAuth) await fbAuth.signOut(); } catch (e) {}
  guestSkip = false;
  removeSession('tinuGuestSkip');
  currentUser = null;
  enteredAuthUid = null;
  profile = null;
  state.orders = [];
  showLoginView();
  const f = $('#authForm'); if (f) f.reset();
  renderAuthMode();
}
function clearFilters() {
  ui.sort = 'popular'; ui.openOnly = false; ui.favOnly = false; ui.freeOnly = false;
  const s = $('#filterSort'), o = $('#filterOpenOnly'), f = $('#filterFavOnly'), fr = $('#filterFreeOnly');
  if (s) s.value = 'popular';
  if (o) o.checked = false;
  if (f) f.checked = false;
  if (fr) fr.checked = false;
  renderHome();
  showToast('Filters cleared.');
}
function handleClick(e) {
  const open = e.target.closest('[data-open-modal]');
  if (open) { openModal(open.dataset.openModal); return; }
  const close = e.target.closest('[data-close-modal]');
  if (close) { closeModal(close.dataset.closeModal); return; }
  if (e.target.classList && e.target.classList.contains('modal')) { e.target.hidden = true; return; }
  const nav = e.target.closest('[data-page]');
  if (nav) { showPage(nav.dataset.page); return; }
  if (e.target.closest('a')) return;
  const act = e.target.closest('[data-action]');
  if (!act) return;
  const action = act.dataset.action, id = act.dataset.id;
  if (action === 'skip-login') skipLogin();
  else if (action === 'google-login') googleLogin();
  else if (action === 'forgot-password') forgotPassword();
  else if (action === 'toggle-password') togglePasswordVisibility();
  else if (action === 'toggle-notif') {
    ui.notifOpen = !ui.notifOpen;
    const p = $('#notifPanel'); if (p) p.hidden = !ui.notifOpen;
    if (ui.notifOpen) renderNotifications();
  }
  else if (action === 'toggle-fav') toggleFav(id);
  else if (action === 'open-restaurant') openRestaurant(id);
  else if (action === 'hero-order') {
    const list = filteredRestaurants().filter(r => r.open);
    const r = list[0] || state.restaurants.find(x => x.open);
    if (r) openRestaurant(r.id); else showToast('No open restaurants available right now.');
  }
  else if (action === 'set-category') { ui.category = act.dataset.cat; renderHome(); }
  else if (action === 'set-mood') { const m = act.dataset.mood; ui.mood = (ui.mood === m ? '' : m); renderHome(); }
  else if (action === 'clear-home-filters') {
    ui.query = ''; ui.category = 'All'; ui.mood = '';
    ui.openOnly = false; ui.favOnly = false; ui.freeOnly = false;
    const s = $('#homeSearch'); if (s) s.value = '';
    renderHome();
  }
  else if (action === 'open-filter') openModal('filterModal');
  else if (action === 'share-rest') { const r = state.restaurants.find(x => x.id === id); shareRestaurant(r); }
  else if (action === 'rest-tab') { ui.restTab = act.dataset.tab; renderRestaurantDetail(); }
  else if (action === 'cart-step') {
    if (act.dataset.rest) {
      const restaurant = state.restaurants.find(r => r.id === act.dataset.rest);
      const item = restaurant && restaurant.items.find(i => i.id === act.dataset.item);
      if (restaurant && item) setCartQty(restaurant, item, Number(act.dataset.delta || 0));
    } else {
      cartStep(act.dataset.item, Number(act.dataset.delta || 0));
    }
  }
  else if (action === 'sticky-cart') { if (cart.items.length) showPage('cart'); }
  else if (action === 'cart-back') {
    if (cart.restaurantId && state.restaurants.some(r => r.id === cart.restaurantId)) { currentRestaurantId = cart.restaurantId; showPage('restaurant'); }
    else showPage('home');
  }
  else if (action === 'clear-cart') clearCart(true);
  else if (action === 'remove-coupon') { cart.couponCode = ''; clampWallet(); saveCart(); renderCart(); showToast('Coupon removed.'); }
  else if (action === 'toggle-wallet') { ui.walletOpen = !ui.walletOpen; renderCart(); }
  else if (action === 'apply-wallet') { const inp = $('#walletAmountInput'); applyWalletAmount(inp ? inp.value : 0); }
  else if (action === 'wallet-quick') { const amt = act.dataset.amt === 'full' ? calcBill().beforeWallet : Number(act.dataset.amt || 0); applyWalletAmount(amt); }
  else if (action === 'go-payment') {
    if (!cart.items.length) { showToast('Your cart is empty.'); return; }
    if (isOrderingPaused()) { showToast(isCurfewActive() ? 'Ordering is closed overnight. Kitchens reopen at 7:00 AM.' : 'Ordering is temporarily paused. Please try again later.'); return; }
    if (!currentUser) { redirectAfterLogin = 'payment'; showLoginView(); showToast('Please sign in to checkout.'); return; }
    showPage('payment');
  }
  else if (action === 'toggle-pay-details') { ui.payDetailsOpen = !ui.payDetailsOpen; renderPayment(); }
  else if (action === 'continue-payment') {
    const checked = document.querySelector('input[name="payMethod"]:checked');
    beginPaymentMethod(calcBill().grand === 0 ? 'TINU Wallet' : (checked ? checked.value : ''), true);
  }
  else if (action === 'open-upi-app') {
    const app = act.dataset.app || 'Any UPI App';
    if (!isValidUpiId(state.settings.upiId)) { showToast('UPI payment is not configured.'); return; }
    const radio = Array.from(document.querySelectorAll('input[name="payMethod"]')).find(input => input.value === app);
    if (radio) radio.checked = true;
    selectedPaymentMethod = app;
    renderPayment();
    renderPaymentDetail();
    window.location.href = buildUpiUri(app, calcBill().grand);
  }
  else if (action === 'copy-upi-id') {
    if (!navigator.clipboard || !navigator.clipboard.writeText) { showToast('Copy is unavailable in this browser. UPI ID: ' + state.settings.upiId); return; }
    navigator.clipboard.writeText(state.settings.upiId).then(() => showToast('UPI ID copied.')).catch(() => showToast('Could not copy the UPI ID. Please copy it manually.'));
  }
  else if (action === 'use-delivery-location') requestDeliveryLocation();
  else if (action === 'clear-delivery-location') {
    deliveryLocation = null;
    renderDeliveryLocation();
    showToast('Location removed from this order.');
  }
  else if (action === 'pay-now') { placeOrder(); }
  else if (action === 'track-order') { currentOrderId = id; saveJson('tinuLastOrderId', id); showPage('placed'); }
  else if (action === 'reorder-order') { const o = state.orders.find(x => x.id === id); if (o) reorderOrder(o, false); }
  else if (action === 'order-again') { const o = state.orders.find(x => x.id === currentOrderId) || myOrders()[0]; if (o) reorderOrder(o, false); else showPage('home'); }
  else if (action === 'apply-offer') { cart.couponCode = act.dataset.code || ''; clampWallet(); saveCart(); showToast('Coupon ' + cart.couponCode + ' applied.'); showPage('cart'); }
  else if (action === 'toggle-profile-edit') {
    if (!currentUser) { goLogin('profile'); return; }
    ui.editingProfile = !ui.editingProfile; renderProfile();
  }
  else if (action === 'profile-address') {
    if (!currentUser) { goLogin('profile'); return; }
    ui.editingProfile = true; renderProfile();
    setTimeout(() => { const f = $('#profileFormWrap'); if (f) f.scrollIntoView({behavior:'smooth', block:'start'}); }, 50);
  }
  else if (action === 'toggle-wallet-panel') { ui.showWallet = !ui.showWallet; renderProfile(); }
  else if (action === 'toggle-support-panel') { ui.showSupport = !ui.showSupport; renderProfile(); }
  else if (action === 'toggle-auth-mode') { ui.authMode = ui.authMode === 'signup' ? 'login' : 'signup'; renderAuthMode(); }
  else if (action === 'go-login') goLogin(act.dataset.target || 'home');
  else if (action === 'logout') logout();
}
function handleSubmit(e) {
  if (e.target.id === 'profileForm') { e.preventDefault(); saveProfileFromForm(); }
  if (e.target.id === 'filterForm') {
    e.preventDefault();
    const sortEl = $('#filterSort'), openEl = $('#filterOpenOnly'), favEl = $('#filterFavOnly'), freeEl = $('#filterFreeOnly');
    ui.sort = sortEl ? sortEl.value : 'popular';
    ui.openOnly = openEl ? openEl.checked : false;
    ui.favOnly = favEl ? favEl.checked : false;
    ui.freeOnly = freeEl ? freeEl.checked : false;
    closeModal('filterModal');
    renderHome();
    showToast('Filters applied.');
  }
}
function bindUI() {
  if (uiBound) return;
  uiBound = true;
  const skipBtn = document.getElementById('skipBtn');
  if (skipBtn) skipBtn.addEventListener('click', skipLogin);
  const googleBtn = document.getElementById('googleBtn');
  if (googleBtn) googleBtn.addEventListener('click', () => { googleLogin(); });
  const forgotBtn = document.getElementById('forgotPasswordBtn');
  if (forgotBtn) forgotBtn.addEventListener('click', () => { forgotPassword(); });
  const pwBtn = document.getElementById('pwToggleBtn');
  if (pwBtn) pwBtn.addEventListener('click', togglePasswordVisibility);
  const authForm = document.getElementById('authForm');
  if (authForm) authForm.addEventListener('submit', e => { e.preventDefault(); handleAuthSubmit(); });
  const searchEl = document.getElementById('homeSearch');
  if (searchEl) searchEl.addEventListener('input', e => { ui.query = e.target.value; renderHome(); });
  const retryBtn = document.getElementById('retryBtn');
  if (retryBtn) retryBtn.addEventListener('click', () => loadAllData());
  const fc = document.getElementById('filterClearBtn');
  if (fc) fc.addEventListener('click', clearFilters);
  document.addEventListener('click', handleClick);
  document.addEventListener('change', e => {
    if (e.target && e.target.name === 'payMethod') renderPayment();
  });
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal('filterModal'); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && currentPage === 'payment-detail') updatePaymentAction();
  });
  window.addEventListener('focus', () => {
    if (currentPage === 'payment-detail') updatePaymentAction();
  });
}

applyState({});
bindUI();
renderAllUser();
renderAuthMode();
if (guestSkip) { showAppShell(); showPage('home'); } else { showLoginView(); }
initFirebase();
setInterval(updateClosedCountdown, 1000);
setInterval(() => {
  if (currentPage === 'payment-detail') updatePaymentAction();
}, 1000);
setInterval(() => {
  if (!state.settings.curfew) return;
  if (currentPage === 'home') renderHome();
  else if (currentPage === 'cart') renderCart();
  else if (currentPage === 'payment') renderPayment();
  else if (currentPage === 'payment-detail') renderPaymentDetail();
}, 60000);
if (!refreshTimer) refreshTimer = setInterval(refreshOrders, 15000);
