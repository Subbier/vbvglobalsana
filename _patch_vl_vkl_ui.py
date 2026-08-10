# -*- coding: utf-8 -*-
"""Patch app.html for VL/VKL user management UI."""
from pathlib import Path

p = Path(r"C:\Users\sr\vbv-dev\protected\app.html")
text = p.read_text(encoding="utf-8", errors="replace")
orig = text

# 1) Nav link with id for show/hide
old_nav = '<a onclick="go(\'admin\')">Benutzerverwaltung</a>'
new_nav = '<a id="navAdminLink" onclick="go(\'admin\')" style="display:none">Benutzerverwaltung</a>'
assert old_nav in text, "nav link not found"
text = text.replace(old_nav, new_nav, 1)

# 2) adminEntryHTML — also for VL/VKL
old_entry = (
    'function adminEntryHTML(){var r=ME&&ME.role;if(r!=="superadmin"&&r!=="admin")return "";'
    'var sub=r==="superadmin"?"Admins einladen, Branchen freischalten, Teams verwalten":"Mitarbeitende einladen und verwalten";'
    'return \'<div onclick="go(\\\'admin\\\')" style="background:var(--card);border:1px solid var(--accent);border-radius:14px;box-shadow:var(--shadow-sm);padding:16px 18px;margin:4px 0 14px;cursor:pointer;display:flex;align-items:center;gap:14px"><div style="font-size:22px">\'+(r==="superadmin"?"🛡️":"👥")+\'</div><div style="flex:1"><b style="color:var(--navy);font-size:16px">\'+(r==="superadmin"?"Superadmin – Verwaltung":"Team verwalten")+\'</b><div style="color:var(--muted);font-size:13px">\'+sub+\'</div></div><span style="color:var(--accent);font-weight:800">→</span></div>\';}'
)
new_entry = (
    'function auCanManageUsers(){var r=ME&&ME.role;if(r==="superadmin"||r==="admin")return true;'
    'var p=(ME&&ME.position)||"";return p==="vertriebsleiter"||p==="verkaufsleiter";}'
    'function adminEntryHTML(){if(!auCanManageUsers())return "";'
    'var r=ME&&ME.role;var pos=(ME&&ME.position)||"";'
    'var sub=r==="superadmin"?"Admins einladen, Branchen freischalten, Teams verwalten"'
    ':(r==="admin"?"Mitarbeitende anlegen und verwalten"'
    ':(pos==="vertriebsleiter"?"Verkaufsleiter in deinem Team anlegen und verwalten":"Berater in deinem Team anlegen und verwalten"));'
    'var title=r==="superadmin"?"Superadmin – Verwaltung":(r==="admin"?"Team verwalten":"Dein Team verwalten");'
    'return \'<div onclick="go(\\\'admin\\\')" style="background:var(--card);border:1px solid var(--accent);border-radius:14px;box-shadow:var(--shadow-sm);padding:16px 18px;margin:4px 0 14px;cursor:pointer;display:flex;align-items:center;gap:14px"><div style="font-size:22px">\'+(r==="superadmin"?"🛡️":"👥")+\'</div><div style="flex:1"><b style="color:var(--navy);font-size:16px">\'+title+\'</b><div style="color:var(--muted);font-size:13px">\'+sub+\'</div></div><span style="color:var(--accent);font-weight:800">→</span></div>\';}'
)
assert old_entry in text, "adminEntryHTML not found"
text = text.replace(old_entry, new_entry, 1)

# 3) Helpers after AU_POS_PARENT
marker = "var AU_POS_PARENT = { verkaufsleiter: 'vertriebsleiter', berater: 'verkaufsleiter' };\n"
helpers = marker + (
    "function auIsLead(d){ return !!(d && d.role==='employee' && (d.managerPosition==='vertriebsleiter' || d.managerPosition==='verkaufsleiter')); }\n"
    "function auCanActOn(u, d){\n"
    "  if(!u||!d) return false;\n"
    "  if(d.rootAdmin && u.login===d.rootAdmin) return false;\n"
    "  if(d.role==='superadmin'||d.role==='admin') return true;\n"
    "  if(!auIsLead(d)) return false;\n"
    "  if(u.login===d.myLogin) return false;\n"
    "  if(u.role!=='employee') return false;\n"
    "  var tPos=u.position||'berater';\n"
    "  if(d.managerPosition==='vertriebsleiter') return tPos==='verkaufsleiter'||tPos==='berater';\n"
    "  if(d.managerPosition==='verkaufsleiter') return tPos==='berater' && (u.reportsTo||'').toLowerCase()===(d.myLogin||'').toLowerCase();\n"
    "  return false;\n"
    "}\n"
)
assert marker in text, "AU_POS_PARENT marker not found"
text = text.replace(marker, helpers, 1)

# 4) auRender subtitle
old_sub = "+ '<p class=\"au-sub\">' + (isSuper ? 'Superadmin – volle Sicht auf alle Konten.' : 'Team verwalten – deine Mitarbeitenden.') + '</p></div>';"
new_sub = (
    "+ '<p class=\"au-sub\">' + (isSuper ? 'Superadmin – volle Sicht auf alle Konten.'\n"
    "    : (auIsLead(d)\n"
    "      ? (d.managerPosition==='vertriebsleiter'\n"
    "        ? 'Als Vertriebsleiter legst du Verkaufsleiter an und verwaltest dein Team.'\n"
    "        : 'Als Verkaufsleiter legst du Berater an und verwaltest deine Linie.')\n"
    "      : 'Team verwalten – deine Mitarbeitenden.')) + '</p></div>';"
)
assert old_sub in text, "auRender subtitle not found"
text = text.replace(old_sub, new_sub, 1)

# 5) Replace auCreateFormHTML entirely for lead short form at start
old_create_start = "function auCreateFormHTML(d) {\n  var isSuper = d.role === 'superadmin';\n  var roleField;"
new_create_start = (
    "function auCreateFormHTML(d) {\n"
    "  var isSuper = d.role === 'superadmin';\n"
    "  if (auIsLead(d)) {\n"
    "    var createLabel = d.managerPosition === 'vertriebsleiter' ? 'Verkaufsleiter' : 'Berater';\n"
    "    return '<div class=\"au-card\">'\n"
    "      + '<h2 class=\"au-card-t\">Neuen ' + createLabel + ' anlegen</h2>'\n"
    "      + '<p class=\"au-muted\" style=\"margin-top:-4px\">Nur Benutzername, Passwort und Name — Position und Vorgesetzte/r werden automatisch gesetzt.</p>'\n"
    "      + '<div class=\"au-grid\">'\n"
    "      + '<div class=\"au-field\"><label class=\"au-label\">Benutzername oder E-Mail</label><input id=\"auLogin\" class=\"au-input\" placeholder=\"z. B. zeus oder name@firma.ch\" autocomplete=\"off\"></div>'\n"
    "      + '<div class=\"au-field\"><label class=\"au-label\">Passwort</label><input id=\"auPassword\" class=\"au-input\" type=\"text\" placeholder=\"mind. 8 Zeichen\" autocomplete=\"new-password\"></div>'\n"
    "      + '<div class=\"au-field\"><label class=\"au-label\">Vorname</label><input id=\"auFirst\" class=\"au-input\"></div>'\n"
    "      + '<div class=\"au-field\"><label class=\"au-label\">Nachname</label><input id=\"auLast\" class=\"au-input\"></div>'\n"
    "      + '</div>'\n"
    "      + '<button type=\"button\" class=\"au-btn au-btn-primary\" id=\"auCreateBtn\" onclick=\"auCreateUser()\">' + createLabel + ' anlegen</button>'\n"
    "      + '<div id=\"auCreateMsg\" class=\"au-msg\"></div>'\n"
    "      + '</div>';\n"
    "  }\n"
    "  var roleField;"
)
assert old_create_start in text, "auCreateFormHTML start not found"
text = text.replace(old_create_start, new_create_start, 1)

# 6) auCreateUser — lead body only needs basic fields
old_create_user = """function auCreateUser() {
  var msg = document.getElementById('auCreateMsg');
  var login = (document.getElementById('auLogin') || {}).value || '';
  var password = (document.getElementById('auPassword') || {}).value || '';
  var firstName = (document.getElementById('auFirst') || {}).value || '';
  var lastName = (document.getElementById('auLast') || {}).value || '';
  var company = (document.getElementById('auCompany') || {}).value || '';
  var roleSel = document.getElementById('auRole');
  var role = roleSel ? roleSel.value : 'employee';
  if (!login.trim() || !password) { msg.className = 'au-msg au-msg-error'; msg.textContent = 'Bitte Benutzername und Passwort angeben.'; return; }
  if (role === 'admin' && !company.trim()) { msg.className = 'au-msg au-msg-error'; msg.textContent = 'Bitte den Firmennamen angeben – er legt die Firma an.'; return; }
  var body = { login: login, password: password, firstName: firstName, lastName: lastName, company: company, role: role };
  if (role === 'admin') body.entitlements = pickChecks('auEntCk');
  if (role === 'employee') {
    var teamSel = document.getElementById('auTeam'); if (teamSel) body.teamId = teamSel.value;
    body.position = (document.getElementById('auPos') || {}).value || 'berater';
    body.reportsTo = (document.getElementById('auBoss') || {}).value || '';
  }
  msg.className = 'au-msg'; msg.textContent = 'Lege an …';
  fetch('/api/admin/create-user', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
    .then(function (o) {
      if (!o.ok) { msg.className = 'au-msg au-msg-error'; msg.textContent = o.d.error || 'Der Benutzer konnte nicht angelegt werden.'; return; }
      msg.className = 'au-msg au-msg-ok';
      msg.textContent = (role === 'admin') ? 'Firma «' + company + '» mit Firmen-Admin «' + login + '» wurde erstellt.' : 'Benutzer «' + login + '» wurde angelegt.';
      setTimeout(adminView, 1100);
    })
    .catch(function () { msg.className = 'au-msg au-msg-error'; msg.textContent = 'Netzwerkfehler. Bitte nochmals versuchen.'; });
}"""

new_create_user = """function auCreateUser() {
  var msg = document.getElementById('auCreateMsg');
  var login = (document.getElementById('auLogin') || {}).value || '';
  var password = (document.getElementById('auPassword') || {}).value || '';
  var firstName = (document.getElementById('auFirst') || {}).value || '';
  var lastName = (document.getElementById('auLast') || {}).value || '';
  var company = (document.getElementById('auCompany') || {}).value || '';
  var roleSel = document.getElementById('auRole');
  var role = roleSel ? roleSel.value : 'employee';
  var lead = auIsLead(AU.data);
  if (!login.trim() || !password) { msg.className = 'au-msg au-msg-error'; msg.textContent = 'Bitte Benutzername und Passwort angeben.'; return; }
  if (!lead && role === 'admin' && !company.trim()) { msg.className = 'au-msg au-msg-error'; msg.textContent = 'Bitte den Firmennamen angeben – er legt die Firma an.'; return; }
  var body = { login: login, password: password, firstName: firstName, lastName: lastName, company: company, role: role };
  if (lead) {
    body.role = 'employee';
  } else {
    if (role === 'admin') body.entitlements = pickChecks('auEntCk');
    if (role === 'employee') {
      var teamSel = document.getElementById('auTeam'); if (teamSel) body.teamId = teamSel.value;
      body.position = (document.getElementById('auPos') || {}).value || 'berater';
      body.reportsTo = (document.getElementById('auBoss') || {}).value || '';
    }
  }
  msg.className = 'au-msg'; msg.textContent = 'Lege an …';
  fetch('/api/admin/create-user', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
    .then(function (o) {
      if (!o.ok) { msg.className = 'au-msg au-msg-error'; msg.textContent = o.d.error || 'Der Benutzer konnte nicht angelegt werden.'; return; }
      msg.className = 'au-msg au-msg-ok';
      var okLabel = lead
        ? ((AU.data.managerPosition === 'vertriebsleiter' ? 'Verkaufsleiter' : 'Berater') + ' «' + login + '» wurde angelegt.')
        : ((role === 'admin') ? 'Firma «' + company + '» mit Firmen-Admin «' + login + '» wurde erstellt.' : 'Benutzer «' + login + '» wurde angelegt.');
      msg.textContent = okLabel;
      setTimeout(adminView, 1100);
    })
    .catch(function () { msg.className = 'au-msg au-msg-error'; msg.textContent = 'Netzwerkfehler. Bitte nochmals versuchen.'; });
}"""
assert old_create_user in text, "auCreateUser not found"
text = text.replace(old_create_user, new_create_user, 1)

# 7) auListHTML — lead tree root = myLogin
old_list = """  if (d.role !== 'superadmin') {
    return '<div class="au-card"><h2 class="au-card-t">Mein Team (' + users.length + ')</h2><div class="au-list">'
      + auTreeHTML(users, (ME && ME.email ? ME.email.toLowerCase() : ''), d) + '</div></div>';
  }"""
new_list = """  if (d.role !== 'superadmin') {
    var rootLogin = auIsLead(d) ? (d.myLogin || '').toLowerCase() : (ME && ME.email ? ME.email.toLowerCase() : '');
    var teamTitle = auIsLead(d)
      ? (d.managerPosition === 'vertriebsleiter' ? 'Dein Team' : 'Deine Berater')
      : 'Mein Team';
    return '<div class="au-card"><h2 class="au-card-t">' + teamTitle + ' (' + users.length + ')</h2><div class="au-list">'
      + (users.length ? auTreeHTML(users, rootLogin, d) : '<p class="au-muted">Noch niemanden angelegt.</p>') + '</div></div>';
  }"""
assert old_list in text, "auListHTML branch not found"
text = text.replace(old_list, new_list, 1)

# 8) auRowHTML — scoped actions
old_row_actions = """    + '<div class="au-row-actions">'
    + '<button type="button" class="au-btn au-btn-tonal" onclick="auOpenPassword(\\'' + auJs(u.login) + '\\')">Passwort setzen</button>'
    + '<button type="button" class="au-btn au-btn-tonal" onclick="auOpenEdit(\\'' + auJs(u.login) + '\\')">Bearbeiten</button>'
    + (isRootRow ? '' : '<button type="button" class="au-btn au-btn-danger" onclick="auDeleteUser(\\'' + auJs(u.login) + '\\',\\'' + auJs(name) + '\\')">Löschen</button>')
    + '</div>'"""
new_row_actions = """    + '<div class="au-row-actions">'
    + (auCanActOn(u, d) ? ('<button type="button" class="au-btn au-btn-tonal" onclick="auOpenPassword(\\'' + auJs(u.login) + '\\')">Passwort setzen</button>'
    + '<button type="button" class="au-btn au-btn-tonal" onclick="auOpenEdit(\\'' + auJs(u.login) + '\\')">Bearbeiten</button>'
    + (isRootRow ? '' : '<button type="button" class="au-btn au-btn-danger" onclick="auDeleteUser(\\'' + auJs(u.login) + '\\',\\'' + auJs(name) + '\\')">Löschen</button>')) : '')
    + '</div>'"""
assert old_row_actions in text, "auRowHTML actions not found"
text = text.replace(old_row_actions, new_row_actions, 1)

# 9) auOpenEdit — lead: name only
old_edit = """function auOpenEdit(login) {
  var panel = auTogglePanel(login); if (!panel) return;
  if (panel.dataset.mode === 'edit') { panel.innerHTML = ''; panel.dataset.mode = ''; return; }
  panel.dataset.mode = 'edit';
  var d = AU.data;
  var u = (d.users || []).find(function (x) { return x.login === login; });
  if (!u) return;
  var idp = auId(login);
  var isSuper = d.role === 'superadmin';
  var roleField = '', teamField = '', entField = '', posField = '', bossField = '';
  if (isSuper) {"""
new_edit = """function auOpenEdit(login) {
  var panel = auTogglePanel(login); if (!panel) return;
  if (panel.dataset.mode === 'edit') { panel.innerHTML = ''; panel.dataset.mode = ''; return; }
  panel.dataset.mode = 'edit';
  var d = AU.data;
  var u = (d.users || []).find(function (x) { return x.login === login; });
  if (!u) return;
  if (!auCanActOn(u, d)) { panel.innerHTML = '<div class="au-msg au-msg-error">Keine Berechtigung.</div>'; return; }
  var idp = auId(login);
  if (auIsLead(d)) {
    panel.innerHTML = '<div class="au-editbox"><div class="au-grid">'
      + '<div class="au-field"><label class="au-label">Vorname</label><input class="au-input" id="auEditFirst-' + idp + '" value="' + auEsc(u.firstName) + '"></div>'
      + '<div class="au-field"><label class="au-label">Nachname</label><input class="au-input" id="auEditLast-' + idp + '" value="' + auEsc(u.lastName) + '"></div>'
      + '</div>'
      + '<button type="button" class="au-btn au-btn-primary" onclick="auSaveEdit(\\'' + auJs(login) + '\\')">Speichern</button>'
      + '<span class="au-msg" id="auEditMsg-' + idp + '"></span>'
      + '</div>';
    return;
  }
  var isSuper = d.role === 'superadmin';
  var roleField = '', teamField = '', entField = '', posField = '', bossField = '';
  if (isSuper) {"""
assert old_edit in text, "auOpenEdit not found"
text = text.replace(old_edit, new_edit, 1)

# 10) auSaveEdit — lead only name
old_save = """function auSaveEdit(login) {
  var idp = auId(login);
  var msg = document.getElementById('auEditMsg-' + idp);
  var body = { login: login };
  body.firstName = (document.getElementById('auEditFirst-' + idp) || {}).value || '';
  body.lastName = (document.getElementById('auEditLast-' + idp) || {}).value || '';
  body.company = (document.getElementById('auEditCompany-' + idp) || {}).value || '';
  var roleSel = document.getElementById('auEditRole-' + idp);
  if (roleSel) {
    body.role = roleSel.value;
    body.entitlements = pickChecks('auEditEnt-' + idp);
    var teamSel = document.getElementById('auEditTeam-' + idp);
    if (teamSel && teamSel.value) body.teamId = teamSel.value;
  }
  var posSel = document.getElementById('auEditPos-' + idp);
  if (posSel && (!roleSel || roleSel.value === 'employee')) {
    body.position = posSel.value;
    var bossSel = document.getElementById('auEditBoss-' + idp);
    body.reportsTo = bossSel ? bossSel.value : '';
  }"""
new_save = """function auSaveEdit(login) {
  var idp = auId(login);
  var msg = document.getElementById('auEditMsg-' + idp);
  var body = { login: login };
  body.firstName = (document.getElementById('auEditFirst-' + idp) || {}).value || '';
  body.lastName = (document.getElementById('auEditLast-' + idp) || {}).value || '';
  if (auIsLead(AU.data)) {
    // nur Name
  } else {
  body.company = (document.getElementById('auEditCompany-' + idp) || {}).value || '';
  var roleSel = document.getElementById('auEditRole-' + idp);
  if (roleSel) {
    body.role = roleSel.value;
    body.entitlements = pickChecks('auEditEnt-' + idp);
    var teamSel = document.getElementById('auEditTeam-' + idp);
    if (teamSel && teamSel.value) body.teamId = teamSel.value;
  }
  var posSel = document.getElementById('auEditPos-' + idp);
  if (posSel && (!roleSel || roleSel.value === 'employee')) {
    body.position = posSel.value;
    var bossSel = document.getElementById('auEditBoss-' + idp);
    body.reportsTo = bossSel ? bossSel.value : '';
  }
  }"""
assert old_save in text, "auSaveEdit not found"
text = text.replace(old_save, new_save, 1)

# 11) home() — include VL/VKL in konto admin section
old_home = """function home(){ AU_TARGET=null;
  var isAdmin = ME&&(ME.role==="admin"||ME.role==="superadmin");
  view.innerHTML=`<h2 class="sec-title">Mein Konto</h2>${kontoBodyHTML()}`
    + kontoSec('kSecCoach','Coach-Einstellungen', coachSettingsHTML(), false)
    + kontoSec('kSecZert','Zertifikat', zertCockpitHTML(), false)
    + (isAdmin ? kontoSec('kSecAdmin','Benutzerverwaltung','<div id="kontoAdmin"></div>', true) : '')
    + kontoSec('kSecDownloads','Downloads &amp; Hilfsmittel','<div id="kontoDownloads"></div>', false)
    + kontoSec('kSecGlossar','Glossar','<div id="kontoGlossar"></div>', false)
    + kontoSec('kSecFaq','Häufige Fragen','<div id="kontoFaq"></div>', false);
  var a=document.getElementById('kontoAdmin'); if(a&&isAdmin) adminView(a);"""
new_home = """function home(){ AU_TARGET=null;
  var canUsers = typeof auCanManageUsers==='function' ? auCanManageUsers() : (ME&&(ME.role==="admin"||ME.role==="superadmin"));
  view.innerHTML=`<h2 class="sec-title">Mein Konto</h2>${kontoBodyHTML()}`
    + kontoSec('kSecCoach','Coach-Einstellungen', coachSettingsHTML(), false)
    + kontoSec('kSecZert','Zertifikat', zertCockpitHTML(), false)
    + (canUsers ? kontoSec('kSecAdmin','Benutzerverwaltung','<div id="kontoAdmin"></div>', true) : '')
    + kontoSec('kSecDownloads','Downloads &amp; Hilfsmittel','<div id="kontoDownloads"></div>', false)
    + kontoSec('kSecGlossar','Glossar','<div id="kontoGlossar"></div>', false)
    + kontoSec('kSecFaq','Häufige Fragen','<div id="kontoFaq"></div>', false);
  var a=document.getElementById('kontoAdmin'); if(a&&canUsers) adminView(a);"""
assert old_home in text, "home() not found"
text = text.replace(old_home, new_home, 1)

# 12) Show nav link after ME loaded — patch navProfilMalen and boot
old_nav_malen = 'function navProfilMalen(){try{var el=document.getElementById("navProfil");if(!el)return;var h=navProfilHTML();el.innerHTML=h;el.style.display=h?"":"none";if(h){var ra=store.get("read",[])||[];var pp=MODULES.length?Math.round(ra.length/MODULES.length*100):0;el.setAttribute("title","Mein Profil \\u00b7 "+pp+"% des Lehrgangs");}var lg=document.getElementById("navLogout");if(lg)lg.style.display=(ME&&ME.email)?"":"none";}catch(e){}}'
new_nav_malen = 'function navProfilMalen(){try{var el=document.getElementById("navProfil");if(!el)return;var h=navProfilHTML();el.innerHTML=h;el.style.display=h?"":"none";if(h){var ra=store.get("read",[])||[];var pp=MODULES.length?Math.round(ra.length/MODULES.length*100):0;el.setAttribute("title","Mein Profil \\u00b7 "+pp+"% des Lehrgangs");}var lg=document.getElementById("navLogout");if(lg)lg.style.display=(ME&&ME.email)?"":"none";var al=document.getElementById("navAdminLink");if(al)al.style.display=(typeof auCanManageUsers==="function"&&auCanManageUsers())?"":"none";}catch(e){}}'
assert old_nav_malen in text, "navProfilMalen not found"
text = text.replace(old_nav_malen, new_nav_malen, 1)

# 13) ckpFetchAdminData — allow VL/VKL (optional, helps if they ever use it)
old_ckp = """function ckpFetchAdminData(){
  var role=ckpRole();
  if(role!=='admin' && role!=='superadmin') return Promise.resolve(null); /* Mitarbeiter: Endpunkt wird gar nicht erst gefragt */
  if(CKP_ADMIN_PROMISE) return CKP_ADMIN_PROMISE;"""
new_ckp = """function ckpFetchAdminData(){
  var role=ckpRole();
  var lead = typeof auCanManageUsers==='function' && auCanManageUsers() && role==='employee';
  if(role!=='admin' && role!=='superadmin' && !lead) return Promise.resolve(null); /* Berater: Endpunkt wird gar nicht erst gefragt */
  if(CKP_ADMIN_PROMISE) return CKP_ADMIN_PROMISE;"""
assert old_ckp in text, "ckpFetchAdminData not found"
text = text.replace(old_ckp, new_ckp, 1)

# also fix early empty list check - currently returns "Noch keine Benutzer" before role branch
# Looking at auListHTML:
#   if (!users.length) return '...Noch keine Benutzer...';
# For lead with 0 users that's fine. For admin too. Keep as is OR update message.
# Lead with empty: the early return says "Noch keine Benutzer" - ok.

if text == orig:
    raise SystemExit("No changes made")
p.write_text(text, encoding="utf-8")
print("OK patched", p)
print("delta chars", len(text) - len(orig))
"""
assert marker in text, "AU_POS_PARENT marker not found"
"""
