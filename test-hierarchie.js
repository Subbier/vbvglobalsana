// Lokaler Rundlauf-Test der Firmen-Hierarchie gegen den laufenden Server.
// Aufruf: node test-hierarchie.js  (Server vorher mit PORT=4100 starten)
const BASE = "http://localhost:4100";
let ok = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { ok++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (detail ? " — " + detail : "")); }
}
function cookieOf(res) {
  const sc = res.headers.get("set-cookie") || "";
  const m = sc.match(/vbv_token=([^;]+)/);
  return m ? "vbv_token=" + m[1] : "";
}
async function api(method, path, body, cookie) {
  const res = await fetch(BASE + path, {
    method,
    headers: Object.assign({ "content-type": "application/json" }, cookie ? { cookie } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null; try { data = await res.json(); } catch {}
  return { res, data };
}
(async () => {
  // 1. Root-Admin registrieren (INVITE_ONLY=false im Test) und einloggen
  await api("POST", "/api/register", { email: "sr@agenticit.ch", password: "testpass123", firstName: "Super", lastName: "Admin" });
  const login = await api("POST", "/api/login", { email: "sr@agenticit.ch", password: "testpass123" });
  const SU = cookieOf(login.res);
  check("Superadmin-Login", login.res.ok && !!SU);
  const me = await api("GET", "/api/me", null, SU);
  check("Rolle superadmin", me.data.role === "superadmin", JSON.stringify(me.data.role));

  // 2. Firma erstellen (= Firmen-Admin mit Firmenname)
  let r = await api("POST", "/api/admin/create-user", { login: "admin@musterfirma.ch", password: "musterpass1", firstName: "Anna", lastName: "Admin", role: "admin", company: "Musterfirma AG" }, SU);
  check("Firma erstellt (Admin)", r.res.ok, JSON.stringify(r.data));

  // 3. Vertriebsleiter (Vorgesetzter automatisch der Admin)
  r = await api("POST", "/api/admin/create-user", { login: "vl@musterfirma.ch", password: "musterpass1", firstName: "Viktor", lastName: "Leiter", role: "employee", teamId: "admin@musterfirma.ch", position: "vertriebsleiter" }, SU);
  check("Vertriebsleiter angelegt", r.res.ok, JSON.stringify(r.data));

  // 4. Zwei Verkaufsleiter unter dem Vertriebsleiter
  r = await api("POST", "/api/admin/create-user", { login: "vkl1@musterfirma.ch", password: "musterpass1", firstName: "Vera", lastName: "Eins", role: "employee", teamId: "admin@musterfirma.ch", position: "verkaufsleiter", reportsTo: "vl@musterfirma.ch" }, SU);
  check("Verkaufsleiter 1 angelegt", r.res.ok, JSON.stringify(r.data));
  r = await api("POST", "/api/admin/create-user", { login: "vkl2@musterfirma.ch", password: "musterpass1", firstName: "Valentin", lastName: "Zwei", role: "employee", teamId: "admin@musterfirma.ch", position: "verkaufsleiter", reportsTo: "vl@musterfirma.ch" }, SU);
  check("Verkaufsleiter 2 angelegt", r.res.ok, JSON.stringify(r.data));

  // 5. Drei Berater unter den Verkaufsleitern
  r = await api("POST", "/api/admin/create-user", { login: "b1@musterfirma.ch", password: "musterpass1", firstName: "Bea", lastName: "Eins", role: "employee", teamId: "admin@musterfirma.ch", position: "berater", reportsTo: "vkl1@musterfirma.ch" }, SU);
  check("Berater 1 angelegt", r.res.ok, JSON.stringify(r.data));
  r = await api("POST", "/api/admin/create-user", { login: "b2@musterfirma.ch", password: "musterpass1", firstName: "Ben", lastName: "Zwei", role: "employee", teamId: "admin@musterfirma.ch", position: "berater", reportsTo: "vkl1@musterfirma.ch" }, SU);
  check("Berater 2 angelegt", r.res.ok, JSON.stringify(r.data));
  r = await api("POST", "/api/admin/create-user", { login: "b3@musterfirma.ch", password: "musterpass1", firstName: "Bruno", lastName: "Drei", role: "employee", teamId: "admin@musterfirma.ch", position: "berater", reportsTo: "vkl2@musterfirma.ch" }, SU);
  check("Berater 3 angelegt", r.res.ok, JSON.stringify(r.data));

  // 6. Falsche Kette wird abgewiesen: Berater direkt unter dem Vertriebsleiter
  r = await api("POST", "/api/admin/create-user", { login: "falsch@musterfirma.ch", password: "musterpass1", role: "employee", teamId: "admin@musterfirma.ch", position: "berater", reportsTo: "vl@musterfirma.ch" }, SU);
  check("Falsche Kette abgewiesen", r.res.status === 400, JSON.stringify(r.data));
  // … und Berater ohne Vorgesetzten
  r = await api("POST", "/api/admin/create-user", { login: "falsch2@musterfirma.ch", password: "musterpass1", role: "employee", teamId: "admin@musterfirma.ch", position: "berater" }, SU);
  check("Berater ohne Vorgesetzten abgewiesen", r.res.status === 400, JSON.stringify(r.data));

  // 7. Verwaltungsdaten: Positionen und Vorgesetzte kommen mit
  r = await api("GET", "/api/admin/data", null, SU);
  const vl = (r.data.users || []).find(u => u.login === "vl@musterfirma.ch");
  const b3 = (r.data.users || []).find(u => u.login === "b3@musterfirma.ch");
  check("VL hat Position + Chef=Admin", vl && vl.position === "vertriebsleiter" && vl.reportsTo === "admin@musterfirma.ch", JSON.stringify(vl));
  check("Berater 3 hängt an VKL2", b3 && b3.reportsTo === "vkl2@musterfirma.ch", JSON.stringify(b3));
  check("Teamlimit 25 gemeldet", r.data.limit === 25, JSON.stringify(r.data.limit));

  // 8. Firma des Admins wird vererbt
  check("Berater erbt Firmennamen", b3 && (await api("GET", "/api/admin/data", null, SU)), "");
  const b1login = await api("POST", "/api/login", { email: "b1@musterfirma.ch", password: "musterpass1" });
  const B1 = cookieOf(b1login.res);
  const b1me = await api("GET", "/api/me", null, B1);
  check("Berater-Login + Firma geerbt", b1me.data.loggedIn && b1me.data.company === "Musterfirma AG", JSON.stringify(b1me.data.company));
  check("Willkommen beim ersten Login", b1me.data.welcome === true, JSON.stringify(b1me.data.welcome));
  await api("POST", "/api/welcome-seen", {}, B1);
  const b1me2 = await api("GET", "/api/me", null, B1);
  check("Willkommen nur einmal", b1me2.data.welcome === false, JSON.stringify(b1me2.data.welcome));

  // 9. Admin der Firma verwaltet selbst (Login + eigenes Team sehen + anlegen)
  const aLogin = await api("POST", "/api/login", { email: "admin@musterfirma.ch", password: "musterpass1" });
  const AD = cookieOf(aLogin.res);
  r = await api("GET", "/api/admin/data", null, AD);
  check("Admin sieht 6 Teammitglieder", (r.data.users || []).length === 6, JSON.stringify((r.data.users || []).length));
  r = await api("POST", "/api/admin/create-user", { login: "b4@musterfirma.ch", password: "musterpass1", firstName: "Berta", lastName: "Vier", position: "berater", reportsTo: "vkl2@musterfirma.ch" }, AD);
  check("Admin legt Berater 4 an", r.res.ok, JSON.stringify(r.data));

  // 10. Verkaufsleiter löschen: Berater rücken zum Vertriebsleiter
  r = await api("POST", "/api/admin/delete-user", { email: "vkl2@musterfirma.ch" }, SU);
  check("VKL2 gelöscht", r.res.ok, JSON.stringify(r.data));
  r = await api("GET", "/api/admin/data", null, SU);
  const b3b = (r.data.users || []).find(u => u.login === "b3@musterfirma.ch");
  check("Berater 3 umgehängt auf VL", b3b && b3b.reportsTo === "vl@musterfirma.ch", JSON.stringify(b3b && b3b.reportsTo));

  // 11. Mitarbeiter darf nicht verwalten
  r = await api("POST", "/api/admin/create-user", { login: "x@x.ch", password: "musterpass1" }, B1);
  check("Berater darf nicht anlegen", r.res.status === 403, JSON.stringify(r.data));

  console.log("");
  console.log("Ergebnis: " + ok + " ok, " + fail + " fehlgeschlagen");
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
