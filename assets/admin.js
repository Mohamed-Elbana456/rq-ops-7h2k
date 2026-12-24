/* ===========================================================
   رشق — لوحة التحكم (موقع منفصل)
   =========================================================== */
(function () {
'use strict';
var CFG = window.RASHQ_CONFIG || {};
var sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});
var S = { user: null, owner: false, section: 'overview', settings: {}, stats: null, alerts: [] };

function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function num(v) { var n = Number(v || 0); return isFinite(n) ? n : 0; }
function money(v) {
  var cur = (S.settings && S.settings.currency) || 'ج.م';
  var n = num(v);
  return (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + cur;
}
function dt(iso) {
  try { return new Date(iso).toLocaleString('ar-EG', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch (e) { return iso || ''; }
}
function toast(msg, kind) {
  var w = $('#toastWrap'); if (!w) return;
  var d = document.createElement('div');
  d.className = 'toast ' + (kind || '');
  d.textContent = msg;
  w.appendChild(d);
  setTimeout(function () { d.style.opacity = '0'; d.style.transition = 'opacity .3s'; }, 3200);
  setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 3600);
}
var ERR = {
  NOT_OWNER: 'الحساب دا مش مالك.',
  PROTECTED_ACCOUNT: 'الحساب دا محمي — مينفعش يتعدل أو يتشال من أي مالك تاني.',
  CANNOT_REMOVE_SELF: 'مينفعش تشيل نفسك.',
  LAST_OWNER: 'لازم يفضل مالك واحد على الأقل.',
  OWNER_NOT_FOUND: 'البريد دا مش في قائمة المالكين.',
  NO_ACCOUNT: 'مفيش حساب بالبريد دا. لازم صاحبه يعمل حساب الأول.',
  INVALID_EMAIL: 'اكتب بريد إلكتروني صحيح.',
  USER_NOT_FOUND: 'المستخدم مش موجود.',
  INVALID_AMOUNT: 'المبلغ غير صحيح.',
  ALREADY_REVIEWED: 'الطلب دا اتراجع قبل كده.',
  DEPOSIT_NOT_FOUND: 'طلب الإيداع مش موجود.',
  ORDER_NOT_FOUND: 'الطلب مش موجود.',
  INVALID_STATUS: 'حالة غير معروفة.',
  INVALID_NUMBER: 'الرقم لازم يكون أرقام بس، من 8 لـ 15 رقم.',
  TOO_MANY_NUMBERS: 'أقصى عدد أرقام إضافية 10.',
  AUTH_REQUIRED: 'لازم تسجّل دخول.',
  RATE_LIMITED: 'محاولات كتير في وقت قصير. استنى شوية.'
};
function errText(err) {
  if (!err) return 'حصل خطأ غير متوقع.';
  var m = String(err.message || err.error_description || err || '');
  for (var k in ERR) { if (m.indexOf(k) !== -1) return ERR[k]; }
  if (m.indexOf('Invalid login credentials') !== -1) return 'البريد أو كلمة السر غلط.';
  if (m.indexOf('Email not confirmed') !== -1) return 'البريد مش متأكد.';
  if (m.indexOf('rate limit') !== -1 || m.indexOf('too many') !== -1) return 'محاولات كتير. استنى شوية.';
  return m || 'حصل خطأ غير متوقع.';
}
function waLink(number, text) {
  var n = String(number || '').replace(/[^0-9]/g, '');
  if (n.indexOf('0') === 0) n = '20' + n.slice(1);
  if (!n) return '';
  return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
}
function copyText(v) {
  if (navigator.clipboard) navigator.clipboard.writeText(v).then(function () { toast('تم النسخ ✅'); }, function () { toast('انسخ يدوي: ' + v); });
  else toast('انسخ يدوي: ' + v);
}

/* ---------------- نوافذ إدخال (بدل prompt/confirm) ---------------- */
function askText(title, placeholder, value) {
  return new Promise(function (resolve) {
    var mask = document.createElement('div');
    mask.className = 'modal-mask open';
    mask.innerHTML = '<div class="modal"><div class="modal-head"><h3>' + esc(title) + '</h3></div>' +
      '<input class="input" id="askInput" placeholder="' + esc(placeholder || '') + '" value="' + esc(value || '') + '">' +
      '<div class="row" style="margin-top:12px;gap:8px"><button class="btn btn-gold btn-sm" id="askOk">تأكيد</button>' +
      '<button class="btn btn-ghost btn-sm" id="askCancel">إلغاء</button></div></div>';
    document.body.appendChild(mask);
    var inp = mask.querySelector('#askInput');
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 50);
    function done(v) { try { mask.remove(); } catch (e) {} resolve(v); }
    mask.querySelector('#askOk').addEventListener('click', function () { done(inp.value); });
    mask.querySelector('#askCancel').addEventListener('click', function () { done(null); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); done(inp.value); }
      if (e.key === 'Escape') { done(null); }
    });
  });
}
function askConfirm(title) {
  return new Promise(function (resolve) {
    var mask = document.createElement('div');
    mask.className = 'modal-mask open';
    mask.innerHTML = '<div class="modal"><div class="modal-head"><h3>' + esc(title) + '</h3></div>' +
      '<div class="row" style="margin-top:6px;gap:8px"><button class="btn btn-danger btn-sm" id="cfYes">أيوه</button>' +
      '<button class="btn btn-ghost btn-sm" id="cfNo">إلغاء</button></div></div>';
    document.body.appendChild(mask);
    function done(v) { try { mask.remove(); } catch (e) {} resolve(v); }
    mask.querySelector('#cfYes').addEventListener('click', function () { done(true); });
    mask.querySelector('#cfNo').addEventListener('click', function () { done(false); });
  });
}

/* ---------------- الدخول ---------------- */
function renderLogin(msg) {
  $('#logoutBtn').classList.add('hidden');
  $('#whoami').textContent = '';
  $('#app').innerHTML = '<div class="login-wrap"><div class="card" style="padding:22px">' +
    '<h2 style="margin:0 0 6px;font-size:22px">دخول لوحة التحكم</h2>' +
    '<p class="small muted" style="margin:0 0 14px">الحساب لازم يكون مالك معتمد من الخادم.</p>' +
    (msg ? '<div class="error-box">' + esc(msg) + '</div>' : '') +
    '<form id="adminLogin">' +
      '<div class="field"><label>البريد</label><input class="input" name="email" type="email" required autocomplete="username"></div>' +
      '<div class="field"><label>كلمة السر</label><input class="input" name="password" type="password" required autocomplete="current-password"></div>' +
      '<button class="btn btn-gold btn-block" type="submit">دخول</button>' +
    '</form></div></div>';
  $('#adminLogin').addEventListener('submit', async function (e) {
    e.preventDefault();
    var f = e.target;
    var b = f.querySelector('button'); b.disabled = true; b.textContent = 'جاري الدخول…';
    var r = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    b.disabled = false; b.textContent = 'دخول';
    if (r.error) { renderLogin(errText(r.error)); return; }
    S.user = r.data.user;
    await gate();
  });
}
function renderDenied() {
  $('#logoutBtn').classList.remove('hidden');
  $('#app').innerHTML = '<div class="login-wrap"><div class="card" style="padding:22px;text-align:center">' +
    '<b style="font-size:18px">مفيش صلاحية</b>' +
    '<div class="small muted" style="margin:8px 0 14px">الحساب دا مش مالك على الموقع، فمفيش حاجة تتعرض هنا.</div>' +
    '<button class="btn btn-ghost btn-block" id="deniedOut">خروج</button></div></div>';
  var b = $('#deniedOut'); if (b) b.addEventListener('click', doLogout);
}
async function doLogout() {
  await sb.auth.signOut();
  S.user = null; S.owner = false;
  location.reload();
}
async function gate() {
  var r = await sb.rpc('admin_stats');
  if (r.error || !r.data) { renderDenied(); return; }
  S.owner = true;
  S.stats = r.data;
  await loadSettings();
  $('#logoutBtn').classList.remove('hidden');
  $('#whoami').textContent = (S.user && S.user.email) || '';
  askNotify();
  subscribeAlerts();
  render();
}
async function loadSettings() {
  var r = await sb.from('site_settings').select('*').limit(1).maybeSingle();
  if (r.data) S.settings = r.data;
}

/* ---------------- تنبيهات الإيداع (Realtime) ---------------- */
function beep() {
  try {
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    var ctx = new C();
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.value = 0.08;
    o.connect(g); g.connect(ctx.destination);
    o.start(); setTimeout(function () { o.stop(); ctx.close(); }, 220);
  } catch (e) {}
}
function askNotify() {
  try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {}
}
function depositSummary(d) {
  var m = d.method === 'vodafone' ? 'فودافون كاش' : d.method === 'instapay' ? 'انستاباي' : 'وسيلة تانية';
  return 'طلب إيداع جديد: ' + d.amount + ' ج.م — ' + m +
    (d.sender_number ? ' — من رقم ' + d.sender_number : '') +
    (d.reference ? ' — رقم العملية ' + d.reference : '') +
    ' — ' + dt(d.created_at);
}
function showAlert(d) {
  var bar = $('#alertBar');
  if (!bar) return;
  var sum = depositSummary(d);
  var wa = d.sender_number ? waLink(d.sender_number, 'أهلًا، بخصوص طلب الإيداع بتاعك في رشق:') : '';
  var el = document.createElement('div');
  el.className = 'alert-card';
  el.innerHTML = '<b>💰 طلب إيداع جديد</b><div class="small">' + esc(sum) + '</div>' +
    '<div class="row"><button class="btn btn-gold btn-sm" data-alertgo="1">راجع الإيداعات</button>' +
    '<button class="btn btn-ghost btn-sm" data-copy="' + esc(sum) + '">نسخ الملخص</button>' +
    (wa ? '<a class="btn btn-green btn-sm" target="_blank" rel="noopener" href="' + esc(wa) + '">واتساب العميل</a>' : '') +
    '<button class="btn btn-ghost btn-sm" data-alertclose="1">إخفاء</button></div>';
  bar.insertBefore(el, bar.firstChild);
}
function subscribeAlerts() {
  try {
    sb.channel('deposit-alerts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deposits' }, function (p) {
        var d = p.new || {};
        showAlert(d);
        beep();
        try {
          if (window.Notification && Notification.permission === 'granted') {
            new Notification('طلب إيداع جديد — رشق', { body: depositSummary(d) });
          }
        } catch (e) {}
        if (S.section === 'deposits' || S.section === 'overview') render();
      })
      .subscribe();
  } catch (e) {}
}

/* ---------------- التنقل ---------------- */
var TABS = [['overview', 'نظرة عامة'], ['deposits', 'الإيداعات'], ['orders', 'الطلبات'],
  ['verify', 'تأكيد الحسابات'], ['services', 'الخدمات'], ['platforms', 'المنصات'],
  ['coupons', 'الكوبونات'], ['games', 'شحن الألعاب'], ['numbers', 'أرقام الموقع'], ['customers', 'العملاء'], ['owners', 'المالكين'],
  ['settings', 'الإعدادات'], ['security', 'سجل الأمان']];

async function render() {
  var nav = '<div class="panel-nav">' + TABS.map(function (t) {
    return '<button data-tab="' + t[0] + '" class="' + (S.section === t[0] ? 'active' : '') + '">' + t[1] + '</button>';
  }).join('') + '</div>';
  $('#app').innerHTML = nav + '<div id="secBody"><div class="loading"><span class="spinner"></span> جاري التحميل…</div></div>';
  var body = '';
  try {
    if (S.section === 'overview') body = await secOverview();
    else if (S.section === 'deposits') body = await secDeposits();
    else if (S.section === 'orders') body = await secOrders();
    else if (S.section === 'verify') body = await secVerify();
    else if (S.section === 'services') body = await secServices();
    else if (S.section === 'platforms') body = await secPlatforms();
    else if (S.section === 'coupons') body = await secCoupons();
    else if (S.section === 'games') body = await secGames();
    else if (S.section === 'numbers') body = await secNumbers();
    else if (S.section === 'customers') body = await secCustomers();
    else if (S.section === 'owners') body = await secOwners();
    else if (S.section === 'settings') body = await secSettings();
    else if (S.section === 'security') body = await secSecurity();
  } catch (e) {
    body = '<div class="error-box">حصل خطأ في تحميل الصفحة: ' + esc(e && e.message || e) + '</div>';
  }
  var box = $('#secBody');
  if (box) box.innerHTML = body;
  if (S.section === 'numbers') wireNumbers();
}

function wireNumbers() {
  var save = document.getElementById('saveNumbersBtn');
  if (save) save.addEventListener('click', function () { saveNumbers(); });
  var add = document.getElementById('addExtraBtn');
  if (add) add.addEventListener('click', function () {
    if (EXTRA === null) EXTRA = [];
    if (EXTRA.length >= 10) { toast('أقصى عدد أرقام إضافية 10', 'err'); return; }
    snapshotNumbers();
    document.querySelectorAll('[data-ex="number"]').forEach(function (inp) {
      var i = parseInt(inp.getAttribute('data-idx'), 10);
      var lab = document.querySelector('[data-ex="label"][data-idx="' + i + '"]');
      if (EXTRA[i]) { EXTRA[i].number = inp.value; EXTRA[i].label = lab ? lab.value : ''; }
    });
    EXTRA.push({ label: '', number: '' });
    render();
  });
  document.querySelectorAll('[data-exdel]').forEach(function (b) {
    b.addEventListener('click', function () {
      snapshotNumbers();
      EXTRA.splice(parseInt(b.getAttribute('data-exdel'), 10), 1);
      render();
    });
  });
}

async function saveNumbers() {
  var gv = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  var vod = gv('nmVodafone'), ins = gv('nmInstapay'), wa = gv('nmWhatsapp'), gw = gv('nmGames');
  var extra = [];
  document.querySelectorAll('[data-ex="number"]').forEach(function (inp) {
    var i = parseInt(inp.getAttribute('data-idx'), 10);
    var lab = document.querySelector('[data-ex="label"][data-idx="' + i + '"]');
    extra.push({ label: lab ? lab.value.trim() : '', number: inp.value.trim() });
  });
  var msgBox = document.getElementById('numMsg');
  if (msgBox) msgBox.textContent = 'جاري الحفظ…';
  var bad = [vod, ins, wa, gw].some(function (v) { return !validNumber(v); }) ||
            extra.some(function (x) { return x.number && !validNumber(x.number); });
  if (bad) {
    if (msgBox) msgBox.innerHTML = '<span style="color:var(--red)">راجع الأرقام: أرقام بس من 8 لـ 15 رقم</span>';
    return;
  }
  var r = await sb.rpc('admin_save_numbers', { p_vodafone: vod, p_instapay: ins, p_whatsapp: wa, p_whatsapp_games: gw, p_extra: extra });
  if (r.error) {
    if (msgBox) msgBox.innerHTML = '<span style="color:var(--red)">' + esc(errText(r.error)) + ' (' + esc(String(r.error.message || r.error.code || '')) + ')</span>';
    return;
  }
  EXTRA = null; DRAFT = null;
  await loadSettings();
  toast('تم حفظ الأرقام ✅', 'ok');
  render();
}

/* ---------------- نظرة عامة ---------------- */
async function secOverview() {
  var r = await sb.rpc('admin_stats');
  if (r.error) return '<div class="error-box">' + esc(errText(r.error)) + '</div>';
  S.stats = r.data || {};
  var s = S.stats;
  var top = s.top_service || null;
  return '<div class="stat-grid" style="margin-top:12px">' +
    '<div class="stat"><span>مبيعات النهاردة</span><b>' + esc(money(s.orders_today)) + '</b></div>' +
    '<div class="stat"><span>مبيعات الشهر</span><b>' + esc(money(s.orders_month)) + '</b></div>' +
    '<div class="stat"><span>إيداعات مقبولة النهاردة</span><b>' + esc(money(s.deposits_today)) + '</b></div>' +
    '<div class="stat"><span>إيداعات مقبولة الشهر</span><b>' + esc(money(s.deposits_month)) + '</b></div>' +
    '<div class="stat"><span>طلبات النهاردة</span><b>' + num(s.orders_count_today) + '</b></div>' +
    '<div class="stat"><span>إيداعات مستنية</span><b>' + num(s.pending_deposits) + '</b></div>' +
    '<div class="stat"><span>قيمة الإيداعات المستنية</span><b>' + esc(money(s.pending_deposits_amount)) + '</b></div>' +
    '<div class="stat"><span>طلبات شغالة</span><b>' + num(s.active_orders) + '</b></div>' +
    '<div class="stat"><span>عملاء</span><b>' + num(s.customers) + '</b></div>' +
    '<div class="stat"><span>حسابات مش متأكدة</span><b>' + num(s.unverified) + '</b></div>' +
    '<div class="stat"><span>أرصدة العملاء</span><b>' + esc(money(s.balance_total)) + '</b></div>' +
    '<div class="stat"><span>أكثر خدمة مبيعًا (الشهر)</span><b style="font-size:14px">' +
      (top ? esc(top.name) + '<br><span class="small muted">' + esc(money(top.value)) + ' · ' + num(top.qty) + ' وحدة</span>' : 'مفيش بيانات') +
    '</b></div>' +
  '</div>' +
  (num(s.pending_deposits) > 0 ? '<div class="card" style="margin-top:12px"><b>عندك ' + num(s.pending_deposits) + ' طلب إيداع مستني</b>' +
    '<div style="margin-top:10px"><button class="btn btn-gold btn-sm" data-tab="deposits">راجع الإيداعات</button></div></div>' : '');
}

/* ---------------- الإيداعات ---------------- */
async function secDeposits() {
  var d = await sb.from('deposits').select('*').order('created_at', { ascending: false }).limit(200);
  var pr = await sb.from('profiles').select('id,email,full_name');
  var pmap = {}; (pr.data || []).forEach(function (p) { pmap[p.id] = p; });
  var list = d.data || [];
  if (!list.length) return '<div class="empty" style="margin-top:14px">مفيش طلبات إيداع.</div>';
  return '<div class="table-wrap" style="margin-top:12px"><table><thead><tr>' +
    '<th>العميل</th><th>المبلغ</th><th>الوسيلة</th><th>من رقم</th><th>مرجع</th><th>التاريخ</th><th>الحالة</th><th>إجراء</th>' +
    '</tr></thead><tbody>' + list.map(function (x) {
      var c = pmap[x.user_id] || {};
      var sum = depositSummary(x);
      var wa = x.sender_number ? waLink(x.sender_number, 'أهلًا، بخصوص طلب الإيداع بتاعك في رشق:') : '';
      var act = x.status === 'pending'
        ? '<button class="btn btn-green btn-sm" data-approve="' + x.id + '">قبول</button> ' +
          '<button class="btn btn-danger btn-sm" data-reject="' + x.id + '">رفض</button> '
        : '<span class="small muted">' + esc(dt(x.reviewed_at)) + '</span> ';
      act += '<button class="btn btn-ghost btn-sm" data-copy="' + esc(sum) + '">نسخ</button>' +
             (wa ? ' <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="' + esc(wa) + '">واتساب</a>' : '');
      return '<tr><td>' + esc(c.email || '') + '</td><td><b>' + esc(money(x.amount)) + '</b></td>' +
        '<td>' + (x.method === 'vodafone' ? 'فودافون' : x.method === 'instapay' ? 'انستاباي' : 'تاني') + '</td>' +
        '<td>' + esc(x.sender_number || '-') + '</td><td>' + esc(x.reference || '-') + '</td>' +
        '<td class="small">' + esc(dt(x.created_at)) + '</td><td>' + statusPill(x.status) + '</td><td>' + act + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ---------------- الطلبات ---------------- */
function statusPill(s) {
  var map = { pending: ['amber', 'قيد الانتظار'], processing: ['blue', 'جاري التنفيذ'], completed: ['green', 'مكتمل'],
    canceled: ['red', 'ملغي'], rejected: ['red', 'مرفوض'], approved: ['green', 'مقبول'] };
  var v = map[s] || ['', s];
  return '<span class="pill ' + v[0] + '">' + esc(v[1]) + '</span>';
}
async function secOrders() {
  var o = await sb.from('orders').select('*').order('created_at', { ascending: false }).limit(200);
  var pr = await sb.from('profiles').select('id,email');
  var pm = {}; (pr.data || []).forEach(function (p) { pm[p.id] = p; });
  var list = o.data || [];
  if (!list.length) return '<div class="empty" style="margin-top:14px">مفيش طلبات.</div>';
  return '<div class="table-wrap" style="margin-top:12px"><table><thead><tr>' +
    '<th>كود التتبع</th><th>العميل</th><th>الخدمة</th><th>الكمية</th><th>الإجمالي</th><th>اللينك</th><th>التاريخ</th><th>الحالة</th>' +
    '</tr></thead><tbody>' + list.map(function (x) {
      var c = pm[x.user_id] || {};
      return '<tr><td class="small" style="letter-spacing:1px">' + esc(x.public_code || '-') + '</td>' +
        '<td>' + esc(c.email || '') + '</td><td>' + esc(x.platform_name || '') + ' — ' + esc(x.service_name || '') + '</td>' +
        '<td>' + num(x.quantity) + '</td><td>' + esc(money(x.total)) + '</td>' +
        '<td class="small" style="max-width:180px;word-break:break-all;white-space:normal">' + esc(x.link) + '</td>' +
        '<td class="small">' + esc(dt(x.created_at)) + '</td>' +
        '<td><select class="input" data-orderstatus="' + x.id + '">' +
          ['pending:قيد الانتظار', 'processing:جاري التنفيذ', 'completed:مكتمل', 'rejected:مرفوض (استرجاع)', 'canceled:ملغي (استرجاع)'].map(function (s) {
            var k = s.split(':')[0];
            return '<option value="' + k + '"' + (x.status === k ? ' selected' : '') + '>' + s.split(':')[1] + '</option>';
          }).join('') + '</select></td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ---------------- تأكيد الحسابات ---------------- */
async function secVerify() {
  var r = await sb.from('profiles').select('*').eq('email_verified', false).order('created_at', { ascending: false }).limit(200);
  var list = r.data || [];
  if (!list.length) return '<div class="empty" style="margin-top:14px">كل الحسابات متأكدة ✅</div>';
  return '<div class="small muted" style="margin-top:10px">العميل بيبعت الكود على واتساب، وانت بتقارنه بالكود اللي هنا وتأكد الحساب.</div>' +
    '<div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>البريد</th><th>الاسم</th><th>الموبايل</th><th>كود التأكيد</th><th>التسجيل</th><th>إجراء</th></tr></thead><tbody>' +
    list.map(function (p) {
      var wa = p.phone ? waLink(p.phone, 'أهلًا، بخصوص تأكيد حسابك في رشق:') : '';
      return '<tr><td>' + esc(p.email || '') + '</td><td>' + esc(p.full_name || '-') + '</td><td>' + esc(p.phone || '-') + '</td>' +
        '<td><b style="letter-spacing:2px">' + esc(p.verify_code || '-') + '</b></td>' +
        '<td class="small">' + esc(dt(p.created_at)) + '</td>' +
        '<td><button class="btn btn-green btn-sm" data-verify="' + p.id + '">تأكيد الحساب</button>' +
        (wa ? ' <a class="btn btn-ghost btn-sm" target="_blank" rel="noopener" href="' + esc(wa) + '">واتساب</a>' : '') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ---------------- الخدمات ---------------- */
async function secServices() {
  var pf = await sb.from('platforms').select('*').order('sort_order');
  var sv = await sb.from('services').select('*').order('sort_order');
  var platforms = pf.data || [], services = sv.data || [];
  var add = '<div class="card" style="margin-top:12px"><b>إضافة خدمة</b><div class="stack" style="margin-top:10px">' +
    '<select class="input" id="newSvcPlatform">' + platforms.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name_ar) + '</option>'; }).join('') + '</select>' +
    '<input class="input" id="newSvcName" placeholder="اسم الخدمة">' +
    '<input class="input" id="newSvcPrice" type="number" step="0.01" placeholder="السعر لكل 1000">' +
    '<div class="row"><input class="input" id="newSvcMin" type="number" placeholder="أقل كمية"><input class="input" id="newSvcMax" type="number" placeholder="أكبر كمية"></div>' +
    '<button class="btn btn-gold" id="addServiceBtn">إضافة</button></div></div>';
  var groups = platforms.map(function (p) {
    var list = services.filter(function (s) { return s.platform_id === p.id; });
    if (!list.length) return '';
    return '<div class="card" style="margin-top:12px"><b>' + esc(p.name_ar) + '</b><div class="table-wrap" style="margin-top:8px"><table><thead><tr>' +
      '<th>الخدمة</th><th>السعر/1000</th><th>أقل</th><th>أكبر</th><th>مفعّلة</th><th></th></tr></thead><tbody>' +
      list.map(function (s) {
        return '<tr><td>' + esc(s.name_ar) + '</td>' +
          '<td><input class="input" style="width:92px" type="number" step="0.01" value="' + num(s.price_per_1000) + '" data-sv="price" data-id="' + s.id + '"></td>' +
          '<td><input class="input" style="width:88px" type="number" value="' + num(s.min_qty) + '" data-sv="min" data-id="' + s.id + '"></td>' +
          '<td><input class="input" style="width:96px" type="number" value="' + num(s.max_qty) + '" data-sv="max" data-id="' + s.id + '"></td>' +
          '<td><input type="checkbox" data-sv="active" data-id="' + s.id + '"' + (s.is_active ? ' checked' : '') + '></td>' +
          '<td><button class="btn btn-ghost btn-sm" data-save-svc="' + s.id + '">حفظ</button></td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }).join('');
  return add + groups;
}

/* ---------------- المنصات ---------------- */
async function secPlatforms() {
  var pf = await sb.from('platforms').select('*').order('sort_order');
  var list = pf.data || [];
  return '<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>المنصة</th><th>الاسم بالعربي</th><th>ترتيب</th><th>مفعّلة</th><th></th></tr></thead><tbody>' +
    list.map(function (p) {
      return '<tr><td>' + esc(p.name_en) + '</td>' +
        '<td><input class="input" style="width:150px" value="' + esc(p.name_ar) + '" data-pl="name" data-id="' + p.id + '"></td>' +
        '<td><input class="input" style="width:70px" type="number" value="' + num(p.sort_order) + '" data-pl="sort" data-id="' + p.id + '"></td>' +
        '<td><input type="checkbox" data-pl="active" data-id="' + p.id + '"' + (p.is_active ? ' checked' : '') + '></td>' +
        '<td><button class="btn btn-ghost btn-sm" data-save-pl="' + p.id + '">حفظ</button></td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ---------------- الكوبونات ---------------- */
async function secCoupons() {
  var c = await sb.from('coupons').select('*').order('created_at', { ascending: false }).limit(200);
  var list = c.data || [];
  var form = '<div class="card" style="margin-top:12px"><b>كوبون جديد</b><div class="stack" style="margin-top:10px">' +
    '<input class="input" id="cpCode" placeholder="الكود (مثال: WELCOME10)">' +
    '<div class="row"><input class="input" id="cpPercent" type="number" min="1" max="100" placeholder="نسبة الخصم %">' +
    '<input class="input" id="cpMax" type="number" placeholder="أقصى استخدامات"></div>' +
    '<div class="row"><input class="input" id="cpMin" type="number" step="1" placeholder="أقل قيمة للطلب">' +
    '<input class="input" id="cpPerUser" type="number" placeholder="أقصى استخدام لكل عميل"></div>' +
    '<input class="input" id="cpDays" type="number" placeholder="ينتهي بعد كام يوم (اختياري)">' +
    '<button class="btn btn-gold" id="addCouponBtn">إضافة كوبون</button></div></div>';
  var table = list.length ? '<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>الكود</th><th>الخصم</th><th>الاستخدامات</th><th>أقل طلب</th><th>لكل عميل</th><th>ينتهي</th><th>الحالة</th><th></th></tr></thead><tbody>' +
    list.map(function (x) {
      return '<tr><td><b>' + esc(x.code) + '</b></td><td>' + num(x.percent) + '%</td>' +
        '<td>' + num(x.uses) + (x.max_uses ? ' / ' + num(x.max_uses) : '') + '</td>' +
        '<td>' + (num(x.min_order) > 0 ? esc(money(x.min_order)) : '-') + '</td>' +
        '<td>' + (x.per_user_limit ? num(x.per_user_limit) : '-') + '</td>' +
        '<td class="small">' + (x.expires_at ? esc(dt(x.expires_at)) : 'مفتوح') + '</td>' +
        '<td>' + (x.is_active ? '<span class="pill green">شغال</span>' : '<span class="pill red">متوقف</span>') + '</td>' +
        '<td><button class="btn btn-ghost btn-sm" data-cptoggle="' + x.id + '" data-to="' + (x.is_active ? '0' : '1') + '">' + (x.is_active ? 'إيقاف' : 'تشغيل') + '</button> ' +
        '<button class="btn btn-danger btn-sm" data-cpdel="' + x.id + '">حذف</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="empty" style="margin-top:12px">مفيش كوبونات.</div>';
  return form + table;
}

/* ---------------- شحن الألعاب ---------------- */
async function secGames() {
  var g = await sb.from('games').select('*').order('sort_order');
  var pr = await sb.from('game_products').select('*').order('sort_order');
  var games = g.data || [], prods = pr.data || [];
  var addGame = '<div class="card" style="margin-top:12px"><b>إضافة لعبة</b><div class="stack" style="margin-top:10px">' +
    '<input class="input" id="ngName" placeholder="اسم اللعبة (مثال: كلاش رويال)">' +
    '<input class="input" id="ngSlug" placeholder="الرابط اللاتيني (مثال: clash-royale)">' +
    '<button class="btn btn-gold" id="addGameBtn">إضافة اللعبة</button></div></div>';
  var blocks = games.map(function (g1) {
    var list = prods.filter(function (x) { return x.game_id === g1.id; });
    return '<div class="card" style="margin-top:12px"><div class="row-between" style="gap:8px;flex-wrap:wrap">' +
      '<div class="row" style="gap:8px;flex-wrap:wrap">' +
        '<input class="input" style="width:170px" value="' + esc(g1.name_ar) + '" data-gm="name" data-id="' + g1.id + '">' +
        '<input class="input" style="width:80px" type="number" value="' + num(g1.sort_order) + '" data-gm="sort" data-id="' + g1.id + '">' +
        '<label class="small" style="display:flex;align-items:center;gap:6px"><input type="checkbox" data-gm="active" data-id="' + g1.id + '"' + (g1.is_active ? ' checked' : '') + '> مفعّلة</label>' +
      '</div>' +
      '<div class="row" style="gap:8px"><button class="btn btn-ghost btn-sm" data-save-game="' + g1.id + '">حفظ</button>' +
      '<button class="btn btn-gold btn-sm" data-addpkg-for="' + g1.id + '">+ باقة</button></div></div>' +
      '<div class="small muted">' + esc(g1.slug) + ' · ' + list.length + ' باقة</div>' +
      (list.length ? '<div class="table-wrap" style="margin-top:8px"><table><thead><tr><th>الباقة</th><th>السعر</th><th>مفعّلة</th><th></th></tr></thead><tbody>' +
        list.map(function (x) {
          return '<tr><td><input class="input" style="width:180px" value="' + esc(x.name) + '" data-pk="name" data-id="' + x.id + '"></td>' +
            '<td><input class="input" style="width:100px" type="number" step="0.01" value="' + num(x.price) + '" data-pk="price" data-id="' + x.id + '"></td>' +
            '<td><input type="checkbox" data-pk="active" data-id="' + x.id + '"' + (x.is_active ? ' checked' : '') + '></td>' +
            '<td><button class="btn btn-ghost btn-sm" data-save-pkg="' + x.id + '">حفظ</button> ' +
            '<button class="btn btn-danger btn-sm" data-del-pkg="' + x.id + '">حذف</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty" style="margin-top:8px">مفيش باقات — الزوار هيشوفوا زر واتساب.</div>') +
      '<div id="pkgForm-' + g1.id + '"></div></div>';
  }).join('');
  return '<div class="small muted" style="margin-top:10px">الباقات والأسعار اللي هنا هي اللي العملاء بيشوفوها في صفحة شحن الألعاب.</div>' + addGame + blocks;
}

/* ---------------- أرقام الموقع ---------------- */
var EXTRA = null;
var DRAFT = null;
function digitsOf(v) { return String(v || '').replace(/[^0-9]/g, ''); }
function validNumber(v) { var d = digitsOf(v); return d.length === 0 || (d.length >= 8 && d.length <= 15); }
function snapshotNumbers() {
  var gv = function (id) { var e = document.getElementById(id); return e ? e.value : null; };
  if (!document.getElementById('nmVodafone')) return;
  DRAFT = { vod: gv('nmVodafone'), ins: gv('nmInstapay'), wa: gv('nmWhatsapp'), gw: gv('nmGames') };
}
async function secNumbers() {
  if (EXTRA === null) {
    var x = (S.settings && S.settings.extra_numbers) || [];
    EXTRA = Array.isArray(x) ? x.slice() : [];
  }
  var st = S.settings || {};
  var cur = DRAFT || { vod: st.vodafone_number || '', ins: st.instapay_number || '', wa: st.whatsapp_support || '', gw: st.whatsapp_games || '' };
  var rows = EXTRA.map(function (x, i) {
    return '<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">' +
      '<input class="input" style="flex:1;min-width:130px" value="' + esc(x.label || '') + '" data-ex="label" data-idx="' + i + '" placeholder="اسم الرقم (مثال: واتساب الدعم)">' +
      '<input class="input" style="width:150px" value="' + esc(x.number || '') + '" data-ex="number" data-idx="' + i + '" inputmode="numeric" placeholder="01xxxxxxxxx">' +
      '<button class="btn btn-danger btn-sm" data-exdel="' + i + '">حذف</button></div>';
  }).join('');
  return '<div class="card" style="margin-top:12px"><b>أرقام الموقع</b>' +
    '<div class="small muted">أي تعديل هنا بيظهر على الموقع للعملاء فورًا، وكل أزرار واتساب بتتبني من الرقم نفسه.</div>' +
    '<div class="field"><label>رقم فودافون كاش (للإيداع)</label><input class="input" id="nmVodafone" inputmode="numeric" value="' + esc(cur.vod) + '" placeholder="01xxxxxxxxx"></div>' +
    '<div class="field"><label>رقم انستاباي (للإيداع)</label><input class="input" id="nmInstapay" inputmode="numeric" value="' + esc(cur.ins) + '" placeholder="01xxxxxxxxx"></div>' +
    '<div class="field"><label>رقم واتساب خدمة العملاء</label><input class="input" id="nmWhatsapp" inputmode="numeric" value="' + esc(cur.wa) + '" placeholder="01xxxxxxxxx"></div>' +
    '<div class="field"><label>رقم واتساب شحن الألعاب</label><input class="input" id="nmGames" inputmode="numeric" value="' + esc(cur.gw) + '" placeholder="01xxxxxxxxx"></div>' +
    '<div class="field"><label>أرقام إضافية</label>' + (rows || '<div class="small muted">مفيش أرقام إضافية.</div>') +
      '<button class="btn btn-ghost btn-sm" id="addExtraBtn" style="margin-top:8px">+ رقم إضافي</button></div>' +
    '<div id="numMsg" class="hint" style="margin-top:8px"></div>' +
    '<button class="btn btn-gold btn-block" id="saveNumbersBtn" style="margin-top:10px">حفظ الأرقام</button></div>';
}

/* ---------------- العملاء ---------------- */
async function secCustomers() {
  var r = await sb.from('profiles').select('*').order('created_at', { ascending: false }).limit(300);
  var list = r.data || [];
  if (!list.length) return '<div class="empty" style="margin-top:14px">مفيش عملاء.</div>';
  return '<div class="table-wrap" style="margin-top:12px"><table><thead><tr>' +
    '<th>البريد</th><th>الاسم</th><th>الرصيد</th><th>مؤكد</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>' +
    list.map(function (c) {
      var prot = c.role === 'owner';
      return '<tr><td>' + esc(c.email || '') + '</td><td>' + esc(c.full_name || '') + '</td>' +
        '<td><b>' + esc(money(c.balance)) + '</b></td>' +
        '<td>' + (c.email_verified ? '<span class="pill green">مؤكد</span>' : '<span class="pill amber">' + esc(c.verify_code || '—') + '</span>') + '</td>' +
        '<td>' + (c.is_blocked ? '<span class="pill red">موقوف</span>' : '<span class="pill green">شغال</span>') +
          (prot ? ' <span class="pill protected">مالك</span>' : '') + '</td>' +
        '<td><button class="btn btn-ghost btn-sm" data-adjust="' + c.id + '">تعديل رصيد</button> ' +
          (c.email_verified ? '<button class="btn btn-ghost btn-sm" data-unverify="' + c.id + '">إلغاء التأكيد</button> '
                            : '<button class="btn btn-green btn-sm" data-verify="' + c.id + '">تأكيد</button> ') +
          '<button class="btn ' + (c.is_blocked ? 'btn-green' : 'btn-danger') + ' btn-sm" data-block="' + c.id + '" data-to="' + (c.is_blocked ? '0' : '1') + '">' +
          (c.is_blocked ? 'تشغيل' : 'إيقاف') + '</button></td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ---------------- المالكين ---------------- */
async function secOwners() {
  var r = await sb.rpc('admin_list_owners');
  var owners = r.data || [];
  var add = '<div class="card" style="margin-top:12px"><b>إضافة مالك</b>' +
    '<div class="small muted">لازم يكون عنده حساب على الموقع الأول. الملكية مربوطة بالحساب نفسه.</div>' +
    '<div class="row" style="margin-top:10px"><input class="input" id="newOwnerEmail" placeholder="بريد حساب موجود" style="flex:1">' +
    '<button class="btn btn-gold btn-sm" id="addOwnerBtn">إضافة</button></div></div>';
  var list = owners.length ? owners.map(function (o) {
    var canRemove = !o.is_me && owners.length > 1 && !o.is_protected;
    return '<div class="card" style="margin-top:10px"><div class="row-between"><div><b>' + esc(o.email || '') + '</b>' +
      (o.is_me ? ' <span class="pill gold">انت</span>' : '') +
      (o.is_protected ? ' <span class="pill protected">محمي</span>' : '') +
      '<div class="small muted">اترقّى ' + esc(dt(o.granted_at)) + (o.granted_by ? ' · بواسطة ' + esc(o.granted_by) : '') + '</div></div>' +
      (canRemove ? '<button class="btn btn-danger btn-sm" data-ownerdel="' + esc(o.user_id) + '">إزالة</button>'
                 : '<span class="pill">' + (o.is_protected ? 'محمي' : o.is_me ? 'محمي' : 'آخر مالك') + '</span>') +
      '</div></div>';
  }).join('') : '<div class="empty">مفيش مالكين.</div>';
  return add + '<div style="margin-top:12px">' + list + '</div>';
}

/* ---------------- الإعدادات ---------------- */
async function secSettings() {
  var s = S.settings || {};
  return '<div class="card" style="margin-top:12px"><form id="settingsForm">' +
    field('site_name', 'اسم الموقع', s.site_name) +
    field('site_tagline', 'الجملة التعريفية', s.site_tagline) +
    field('currency', 'العملة', s.currency) +
    field('whatsapp_games', 'واتساب شحن الألعاب وخدمة العملاء', s.whatsapp_games) +
    field('whatsapp_support', 'رقم خدمة العملاء (لو مختلف)', s.whatsapp_support) +
    field('whatsapp_channel', 'لينك قناة الواتساب', s.whatsapp_channel) +
    field('vodafone_number', 'رقم فودافون كاش', s.vodafone_number) +
    field('instapay_number', 'رقم انستاباي', s.instapay_number) +
    field('min_deposit', 'أقل مبلغ إيداع', s.min_deposit, 'number') +
    field('referral_reward', 'مكافأة الإحالة (لكل طرف)', s.referral_reward, 'number') +
    field('max_orders_per_day', 'أقصى عدد طلبات للحساب في 24 ساعة', s.max_orders_per_day, 'number') +
    '<div class="field"><label>ملاحظة تحت صفحة الإيداع</label><textarea class="input" name="deposit_note">' + esc(s.deposit_note || '') + '</textarea></div>' +
    '<div class="field"><label>شريط تنبيه في الرئيسية</label><textarea class="input" name="notice">' + esc(s.notice || '') + '</textarea></div>' +
    '<button class="btn btn-gold btn-block" type="submit">حفظ الإعدادات</button></form></div>';
}
function field(name, label, val, type) {
  return '<div class="field"><label>' + esc(label) + '</label><input class="input" name="' + name + '" type="' + (type || 'text') + '" value="' + esc(val == null ? '' : val) + '"></div>';
}

/* ---------------- سجل الأمان ---------------- */
async function secSecurity() {
  var r = await sb.rpc('admin_security_log', { p_limit: 100 });
  var list = r.data || [];
  if (!list.length) return '<div class="empty" style="margin-top:14px">مفيش محاولات مسجلة.</div>';
  return '<div class="table-wrap" style="margin-top:12px"><table><thead><tr><th>الوقت</th><th>العملية</th><th>اللي حاول</th><th>الحساب المستهدف</th><th>تفاصيل</th></tr></thead><tbody>' +
    list.map(function (l) {
      return '<tr><td class="small">' + esc(dt(l.at)) + '</td><td>' + esc(l.action) + '</td>' +
        '<td class="small">' + esc(l.actor_email || '-') + '</td><td class="small">' + esc(l.target_email || '-') + '</td>' +
        '<td class="small" style="white-space:normal;max-width:320px">' + esc(l.detail || '') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ---------------- الأحداث ---------------- */
document.addEventListener('click', async function (e) {
  var el = e.target;
  var tab = el.closest && el.closest('[data-tab]');
  if (tab) { S.section = tab.getAttribute('data-tab'); render(); return; }
  if (el.id === 'refreshBtn') { render(); return; }
  if (el.id === 'logoutBtn') { doLogout(); return; }
  if (el.hasAttribute && el.hasAttribute('data-alertgo')) { S.section = 'deposits'; render(); var b = el.closest('.alert-card'); if (b) b.remove(); return; }
  if (el.hasAttribute && el.hasAttribute('data-alertclose')) { var c = el.closest('.alert-card'); if (c) c.remove(); return; }
  if (el.hasAttribute && el.hasAttribute('data-copy')) { copyText(el.getAttribute('data-copy')); return; }

  if (el.hasAttribute && el.hasAttribute('data-approve')) {
    var r1 = await sb.rpc('approve_deposit', { p_deposit_id: el.getAttribute('data-approve'), p_note: null });
    toast(r1.error ? errText(r1.error) : 'تم قبول الإيداع ✅', r1.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-reject')) {
    var note = await askText('سبب الرفض (يظهر للعميل)', 'اختياري');
    if (note === null) return;
    var r2 = await sb.rpc('reject_deposit', { p_deposit_id: el.getAttribute('data-reject'), p_note: note || null });
    toast(r2.error ? errText(r2.error) : 'تم الرفض', r2.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-verify')) {
    var r3 = await sb.rpc('admin_verify_email', { p_user_id: el.getAttribute('data-verify'), p_verified: true });
    if (r3.error) toast(errText(r3.error), 'err');
    else if (r3.data && r3.data.ok === false) toast(ERR[r3.data.error] || 'مرفوض', 'err');
    else toast('تم تأكيد الحساب ✅', 'ok');
    render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-unverify')) {
    var r3b = await sb.rpc('admin_verify_email', { p_user_id: el.getAttribute('data-unverify'), p_verified: false });
    toast(r3b.error ? errText(r3b.error) : 'اتشال التأكيد', r3b.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-adjust')) {
    var v = await askText('تعديل الرصيد', 'مثال: 100 أو -50');
    if (v === null) return;
    var amt = parseFloat(v);
    if (!amt) { toast('مبلغ غير صحيح', 'err'); return; }
    var r4 = await sb.rpc('admin_adjust_balance', { p_user_id: el.getAttribute('data-adjust'), p_amount: amt, p_note: null });
    toast(r4.error ? errText(r4.error) : 'تم تعديل الرصيد ✅', r4.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-block')) {
    var r5 = await sb.rpc('admin_update_customer', { p_user_id: el.getAttribute('data-block'), p_is_blocked: el.getAttribute('data-to') === '1' });
    if (r5.error) toast(errText(r5.error), 'err');
    else if (r5.data && r5.data.ok === false) toast(ERR[r5.data.error] || 'مرفوض', 'err');
    else toast('تم التحديث ✅', 'ok');
    render(); return;
  }
if (el.hasAttribute && el.hasAttribute('data-save-game')) {
    var gid = el.getAttribute('data-save-game');
    var nm = document.querySelector('[data-gm="name"][data-id="' + gid + '"]').value.trim();
    var so = parseInt(document.querySelector('[data-gm="sort"][data-id="' + gid + '"]').value, 10) || 0;
    var ac = document.querySelector('[data-gm="active"][data-id="' + gid + '"]').checked;
    var rg = await sb.from('games').update({ name_ar: nm, sort_order: so, is_active: ac }).eq('id', gid);
    toast(rg.error ? errText(rg.error) : 'تم حفظ اللعبة ✅', rg.error ? 'err' : 'ok'); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-addpkg-for')) {
    var gid2 = el.getAttribute('data-addpkg-for');
    var host = document.getElementById('pkgForm-' + gid2);
    if (host) host.innerHTML = '<div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">' +
      '<input class="input" id="pkName-' + gid2 + '" placeholder="اسم الباقة (مثال: 310 شدة)" style="flex:1;min-width:150px">' +
      '<input class="input" id="pkPrice-' + gid2 + '" type="number" step="0.01" placeholder="السعر" style="width:110px">' +
      '<button class="btn btn-gold btn-sm" data-save-newpkg="' + gid2 + '">إضافة</button></div>';
    return;
  }
  if (el.hasAttribute && el.hasAttribute('data-save-newpkg')) {
    var gid3 = el.getAttribute('data-save-newpkg');
    var pn = document.getElementById('pkName-' + gid3).value.trim();
    var pp = parseFloat(document.getElementById('pkPrice-' + gid3).value);
    if (!pn || !(pp > 0)) { toast('اكتب اسم الباقة والسعر', 'err'); return; }
    var rp = await sb.from('game_products').insert({ game_id: gid3, name: pn, price: pp, sort_order: 99 });
    toast(rp.error ? errText(rp.error) : 'تمت إضافة الباقة ✅', rp.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-save-pkg')) {
    var pid2 = el.getAttribute('data-save-pkg');
    var pn2 = document.querySelector('[data-pk="name"][data-id="' + pid2 + '"]').value.trim();
    var pp2 = parseFloat(document.querySelector('[data-pk="price"][data-id="' + pid2 + '"]').value);
    var pa2 = document.querySelector('[data-pk="active"][data-id="' + pid2 + '"]').checked;
    if (!pn2 || !(pp2 > 0)) { toast('راجع اسم الباقة والسعر', 'err'); return; }
    var rp2 = await sb.from('game_products').update({ name: pn2, price: pp2, is_active: pa2 }).eq('id', pid2);
    toast(rp2.error ? errText(rp2.error) : 'تم حفظ الباقة ✅', rp2.error ? 'err' : 'ok'); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-del-pkg')) {
    if (!(await askConfirm('تحذف الباقة دي؟'))) return;
    var rd = await sb.from('game_products').delete().eq('id', el.getAttribute('data-del-pkg'));
    toast(rd.error ? errText(rd.error) : 'تم الحذف', rd.error ? 'err' : 'ok'); render(); return;
  }
  if (el.id === 'addGameBtn') {
    var gn = ($('#ngName').value || '').trim();
    var gs = ($('#ngSlug').value || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!gn || !gs) { toast('اكتب اسم اللعبة والرابط', 'err'); return; }
    var rg2 = await sb.from('games').insert({ name_ar: gn, name_en: gn, slug: gs, sort_order: 99 });
    toast(rg2.error ? (errText(rg2.error) + ' — ممكن الرابط مستخدم') : 'تمت إضافة اللعبة ✅', rg2.error ? 'err' : 'ok'); render(); return;
  }

  if (el.hasAttribute && el.hasAttribute('data-save-svc')) {
    var id = el.getAttribute('data-save-svc');
    var price = parseFloat(document.querySelector('[data-sv="price"][data-id="' + id + '"]').value);
    var mn = parseInt(document.querySelector('[data-sv="min"][data-id="' + id + '"]').value, 10);
    var mx = parseInt(document.querySelector('[data-sv="max"][data-id="' + id + '"]').value, 10);
    var active = document.querySelector('[data-sv="active"][data-id="' + id + '"]').checked;
    if (!(price > 0) || !(mn > 0) || !(mx >= mn)) { toast('راجع السعر والحدود', 'err'); return; }
    var r6 = await sb.from('services').update({ price_per_1000: price, min_qty: mn, max_qty: mx, is_active: active }).eq('id', id);
    toast(r6.error ? errText(r6.error) : 'تم حفظ الخدمة ✅', r6.error ? 'err' : 'ok'); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-save-pl')) {
    var pid = el.getAttribute('data-save-pl');
    var nm = document.querySelector('[data-pl="name"][data-id="' + pid + '"]').value.trim();
    var so = parseInt(document.querySelector('[data-pl="sort"][data-id="' + pid + '"]').value, 10) || 0;
    var ac = document.querySelector('[data-pl="active"][data-id="' + pid + '"]').checked;
    var r7 = await sb.from('platforms').update({ name_ar: nm, sort_order: so, is_active: ac }).eq('id', pid);
    toast(r7.error ? errText(r7.error) : 'تم حفظ المنصة ✅', r7.error ? 'err' : 'ok'); return;
  }
  if (el.id === 'addServiceBtn') {
    var name = $('#newSvcName').value.trim(), price2 = parseFloat($('#newSvcPrice').value);
    var mn2 = parseInt($('#newSvcMin').value, 10) || 100, mx2 = parseInt($('#newSvcMax').value, 10) || 100000;
    if (!name || !(price2 > 0)) { toast('اكتب اسم الخدمة والسعر', 'err'); return; }
    var r8 = await sb.from('services').insert({ platform_id: $('#newSvcPlatform').value, name_ar: name, name_en: name, kind: 'custom', price_per_1000: price2, min_qty: mn2, max_qty: mx2, step: 100, sort_order: 99 });
    toast(r8.error ? errText(r8.error) : 'تمت إضافة الخدمة ✅', r8.error ? 'err' : 'ok'); render(); return;
  }
  if (el.id === 'addCouponBtn') {
    var code = ($('#cpCode').value || '').trim().toUpperCase();
    var pct = parseInt($('#cpPercent').value, 10);
    var maxU = parseInt($('#cpMax').value, 10);
    var minO = parseFloat($('#cpMin').value);
    var perU = parseInt($('#cpPerUser').value, 10);
    var days = parseInt($('#cpDays').value, 10);
    if (!code || !(pct > 0 && pct <= 100)) { toast('اكتب كود ونسبة من 1 لـ 100', 'err'); return; }
    var row = { code: code, percent: pct };
    if (!isNaN(maxU)) row.max_uses = maxU;
    if (!isNaN(minO)) row.min_order = minO;
    if (!isNaN(perU)) row.per_user_limit = perU;
    if (!isNaN(days) && days > 0) row.expires_at = new Date(Date.now() + days * 86400000).toISOString();
    var r9 = await sb.from('coupons').insert(row);
    toast(r9.error ? (errText(r9.error) + ' — ممكن الكود موجود') : 'تمت إضافة الكوبون ✅', r9.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-cptoggle')) {
    var r10 = await sb.from('coupons').update({ is_active: el.getAttribute('data-to') === '1' }).eq('id', el.getAttribute('data-cptoggle'));
    toast(r10.error ? errText(r10.error) : 'تم التحديث ✅', r10.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-cpdel')) {
    if (!(await askConfirm('متأكد تحذف الكوبون؟'))) return;
    var r11 = await sb.from('coupons').delete().eq('id', el.getAttribute('data-cpdel'));
    toast(r11.error ? errText(r11.error) : 'تم الحذف', r11.error ? 'err' : 'ok'); render(); return;
  }
  if (el.id === 'addOwnerBtn') {
    var em = ($('#newOwnerEmail').value || '').trim().toLowerCase();
    if (!em) { toast('اكتب البريد', 'err'); return; }
    var r12 = await sb.rpc('admin_add_owner', { p_email: em });
    toast(r12.error ? errText(r12.error) : 'تمت الإضافة ✅', r12.error ? 'err' : 'ok'); render(); return;
  }
  if (el.hasAttribute && el.hasAttribute('data-ownerdel')) {
    if (!(await askConfirm('تشيل المالك دا؟'))) return;
    var r13 = await sb.rpc('admin_remove_owner', { p_user_id: el.getAttribute('data-ownerdel') });
    if (r13.error) toast(errText(r13.error), 'err');
    else if (r13.data && r13.data.ok === false) toast(ERR[r13.data.error] || 'مرفوض', 'err');
    else toast('تمت الإزالة', 'ok');
    render(); return;
  }
});

document.addEventListener('change', async function (e) {
  var sel = e.target.closest && e.target.closest('[data-orderstatus]');
  if (!sel) return;
  var status = sel.value;
  var note = null;
  if (status === 'rejected') {
    var v = await askText('سبب الرفض (يوصل للعميل)', 'اكتب السبب');
    if (v === null) { render(); return; }
    note = v || null;
  }
  var r = await sb.rpc('set_order_status', { p_order_id: sel.getAttribute('data-orderstatus'), p_status: status, p_note: note });
  toast(r.error ? errText(r.error) : 'تم تحديث حالة الطلب ✅', r.error ? 'err' : 'ok');
  render();
});

document.addEventListener('submit', async function (e) {
  if (e.target.id !== 'settingsForm') return;
  e.preventDefault();
  var f = e.target;
  var g = function (n) { return f.elements[n] ? f.elements[n].value.trim() : ''; };
  var patch = {
    site_name: g('site_name') || 'رشق', site_tagline: g('site_tagline'), currency: g('currency') || 'ج.م',
    whatsapp_games: g('whatsapp_games'), whatsapp_support: g('whatsapp_support'), whatsapp_channel: g('whatsapp_channel'),
    vodafone_number: g('vodafone_number'), instapay_number: g('instapay_number'),
    min_deposit: num(g('min_deposit')) || 50, deposit_note: g('deposit_note'), notice: g('notice'),
    referral_reward: num(g('referral_reward')), max_orders_per_day: num(g('max_orders_per_day')) || 20,
    updated_at: new Date().toISOString()
  };
  var r = await sb.from('site_settings').update(patch).eq('id', 1);
  if (r.error) { toast(errText(r.error), 'err'); return; }
  await loadSettings();
  toast('تم حفظ الإعدادات ✅', 'ok');
});

/* ---------------- بدء ---------------- */
(async function boot() {
  var sess = await sb.auth.getSession();
  S.user = sess && sess.data && sess.data.session ? sess.data.session.user : null;
  if (!S.user) { renderLogin(); return; }
  await gate();
})();
})();
