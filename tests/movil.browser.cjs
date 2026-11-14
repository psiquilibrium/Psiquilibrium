const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
let playwright;
try { playwright = require(process.env.PLAYWRIGHT_MODULE || "playwright"); }
catch { playwright = require(path.join(os.homedir(), ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright")); }
const baseline = process.argv.includes("--baseline");
const root = path.resolve(__dirname, "..");
const screenshots = process.env.SCREENSHOT_DIR || path.join(os.tmpdir(), "psiq-revision-movil");
const server = http.createServer((req, res) => {
  const file = path.resolve(root, "." + new URL(req.url, "http://localhost").pathname);
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try {
    res.setHeader("Content-Type", file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : file.endsWith(".png") ? "image/png" : "application/json");
    res.end(fs.readFileSync(file));
  } catch { res.writeHead(404).end(); }
});
const users = [
  { id: "valentina", nombre: "Operadora de prueba", rol: "asistente", gestionaJornadasEspeciales: true },
  { id: "p1", nombre: "Profesional de prueba", rol: "profesional", gestionaJornadasEspeciales: false }
];
const modal = 'div[style*="z-index: 100"]';
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fixture(browser, device, options = {}) {
  const context = await browser.newContext({ ...playwright.devices[device], timezoneId: "America/Bogota", serviceWorkers: "block" });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  await page.clock.install();
  const state = { calls: [], errors: [], failData: 0, holdData: false, malformedData: false, holdWrite: false, failLogin: false, holdLogin: false, invalidLogin: false, expired: false, version: "1", operations: new Map(), blocks: [] };
  page.on("pageerror", error => state.errors.push(error.message));
  if (options.storage) await page.addInitScript(mode => {
    const method = mode === "read" ? "getItem" : "setItem";
    Storage.prototype[method] = function () { throw new DOMException("storage unavailable", "SecurityError"); };
  }, options.storage);
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "127.0.0.1") { await route.continue(); return; }
    if (url.hostname !== "script.google.com") { await route.abort(); return; }
    const q = Object.fromEntries(url.searchParams);
    state.calls.push({ action: q.action, operationId: q.operationId, desde: q.desde, hasta: q.hasta });
    if ((q.action === "login" && state.failLogin) || (q.action === "getAgenda" && state.failData-- > 0)) { await route.abort("internetdisconnected"); return; }
    if (q.action === "login" && state.holdLogin) return;
    if (q.action === "getAgenda" && state.holdData) return;
    let result;
    if (q.action === "login") result = state.invalidLogin ? { ok:false,error:"Credenciales incorrectas" } : { ok: true, user: users[0], users, token: "sesion-ficticia" };
    else if (state.expired) result={ok:false,error:"No autorizado"};
    else if (q.action === "getAgendaVersion") result = { ok: true, version: state.version };
    else if (q.action === "getAgenda") {
      result = { ok: true, version: state.version, bloqueos: state.blocks, reservas: [
        { id: "R1", consultorio: 0, userId: "p1", fecha: q.desde, franja: 2, duracion: 60, nota: "", estado: "confirmada" }
      ] };
      if(state.malformedData)result.reservas=null;
    } else if (q.action === "crearBloqueo") {
      if (!state.operations.has(q.operationId)) {
        const id = "B" + (state.operations.size + 1);
        state.operations.set(q.operationId, id);
        state.blocks.push({ id, consultorio: Number(q.consultorio), fecha: q.fecha, franja: Number(q.franja), duracion: Number(q.duracion), nota: "", repeticion: q.repeticion });
      }
      if (state.holdWrite) return;
      result = { ok: true, id: state.operations.get(q.operationId) };
    } else result = { ok: false, error: "Accion no prevista en la prueba" };
    try { await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) }); } catch {}
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  async function login() {
    await page.getByPlaceholder("tu ID").fill("valentina");
    await page.locator("input[type=password]").fill("secreto-sintetico");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
  }
  const ready = async () => {
    await page.getByRole("button", { name: "Mis reservas", exact: true }).waitFor();
    await page.getByRole("button", { name: /^Lun / }).click();
  };
  return { context, page, state, login, ready, close: () => context.close() };
}

async function main() {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await playwright.chromium.launch({ executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
  let cases = 0;
  try {
    for (const device of ["iPhone 13", "Pixel 5"]) {
      {
        const f = await fixture(browser, device, { storage: "read" });
        await wait(200);
        if (baseline) assert.ok(f.state.errors.some(e => e.includes("storage")));
        else { await f.login(); await f.ready(); assert.deepEqual(f.state.errors, []); }
        console.log(`OK ${device}: lectura de almacenamiento ${baseline ? "reproduce fallo de apertura" : "no impide apertura/login"}`); cases++; await f.close();
      }
      {
        const f = await fixture(browser, device, { storage: "write" });
        await f.login();
        if (baseline) { await wait(200); assert.equal(await f.page.getByRole("button", { name: "Mis reservas", exact: true }).count(), 0); }
        else { await f.ready(); assert.deepEqual(f.state.errors, []); }
        console.log(`OK ${device}: guardar sesion ${baseline ? "reproduce login interrumpido" : "usa sesion en memoria"}`); cases++; await f.close();
      }
      {
        const f = await fixture(browser, device); await f.login(); await f.ready();
        f.state.failData = 1;
        await f.page.getByRole("button", { name: /Siguiente/ }).click();
        await f.page.locator(".notice-danger").first().waitFor();
        const before = f.state.calls.filter(c => c.action === "getAgenda").length;
        await f.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        await f.page.clock.fastForward(35000); await wait(200);
        const after = f.state.calls.filter(c => c.action === "getAgenda").length;
        assert.equal(after > before, !baseline);
        if (!baseline) await f.page.locator("td .agenda-name").first().waitFor();
        console.log(`OK ${device}: semana fallida ${baseline ? "reproduce falta de recuperacion" : "se recupera al volver"}`); cases++; await f.close();
      }
      {
        const f = await fixture(browser, device); await f.login(); await f.ready();
        await f.page.getByRole("button", { name: "🔒 Crear bloqueo", exact: true }).click();
        f.state.holdWrite = true;
        await f.page.locator(modal).getByRole("button", { name: "Bloquear", exact: true }).click();
        await f.page.clock.fastForward(35000); await wait(200);
        const retry = f.page.getByRole("button", { name: "Reintentar", exact: true });
        assert.equal(await retry.count() > 0, !baseline);
        assert.equal(f.state.calls.filter(c => c.action === "crearBloqueo").length, 1);
        if (!baseline) {
          f.state.holdWrite = false;
          await retry.click();
          await f.page.waitForFunction(() => ![...document.querySelectorAll("button")].some(b => b.textContent === "Reintentar"));
          const writes = f.state.calls.filter(c => c.action === "crearBloqueo");
          assert.equal(writes.length, 2); assert.equal(writes[0].operationId, writes[1].operationId); assert.equal(f.state.operations.size, 1);
        }
        console.log(`OK ${device}: escritura incierta ${baseline ? "reproduce espera sin limite" : "permite reintento manual idempotente"}`); cases++; await f.close();
      }
      if (!baseline) {
        const f = await fixture(browser, device);
        f.state.holdLogin = true; await f.login();
        await f.page.clock.fastForward(16000);
        await f.page.getByRole("button", { name: "Entrar", exact: true }).waitFor();
        assert.equal(await f.page.getByRole("button", { name: "Entrar", exact: true }).isEnabled(), true);
        f.state.holdLogin = false; await f.login(); await f.ready();
        f.state.failData = 1;
        await f.page.getByRole("button", { name: "Actualizar", exact: true }).click();
        await f.page.locator(".notice-danger").first().waitFor();
        assert.ok(await f.page.locator("td .agenda-name").count() > 0);
        fs.mkdirSync(screenshots,{recursive:true});
        await f.page.screenshot({path:path.join(screenshots,`${device}-error-recuperable.png`)});
        await f.page.evaluate(() => window.dispatchEvent(new Event("online")));
        await wait(150);
        await f.page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
        await wait(150);
        const metrics = await f.page.evaluate(() => window.__psiqMetrics);
        assert.equal(JSON.stringify(metrics).includes("secreto-sintetico"), false);
        assert.equal(f.state.calls.some(c => ["getAuditoria", "getReporteReservas"].includes(c.action)), false);
        assert.deepEqual(f.state.errors, []);
        console.log(`OK ${device}: login lento/reintento, datos conservados, online/pageshow y metricas sin datos sensibles`); cases++; await f.close();
      }
      if (!baseline) {
        const f=await fixture(browser,device);
        await f.context.setOffline(true);
        await f.login();
        await f.page.getByText("No hay conexión a internet. Revisa tu conexión e intenta de nuevo.",{exact:true}).waitFor();
        assert.equal(f.state.calls.filter(c=>c.action==="login").length,0);
        await f.context.setOffline(false); await f.login(); await f.ready();
        assert.deepEqual(f.state.errors,[]);
        console.log(`OK ${device}: perdida de conexion al ingresar y recuperacion manual sin cerrar`); cases++; await f.close();
      }
      if (!baseline) {
        const f=await fixture(browser,device); f.state.holdData=true;
        await f.login();
        await f.page.getByText("Cargando agenda…",{exact:true}).waitFor();
        await f.page.clock.fastForward(21000);
        await f.page.getByRole("button",{name:"Reintentar",exact:true}).waitFor();
        f.state.holdData=false;
        await f.page.getByRole("button",{name:"Reintentar",exact:true}).click();await f.ready();
        f.state.malformedData=true;
        await f.page.getByRole("button",{name:"Actualizar",exact:true}).click();
        await f.page.getByText(/La agenda recibida está incompleta/).waitFor();
        assert.ok(await f.page.locator("td .agenda-name").count()>0);
        f.state.malformedData=false;
        await f.page.getByRole("button",{name:"Reintentar actualización",exact:true}).click();
        await f.page.waitForFunction(()=>![...document.querySelectorAll("button")].some(b=>b.textContent==="Reintentar actualización"));
        assert.deepEqual(f.state.errors,[]);
        console.log(`OK ${device}: carga inicial vencida/reintento y respuesta incompleta conservan la agenda`);cases++;await f.close();
      }
      if (!baseline) {
        const f=await fixture(browser,device);
        await f.page.evaluate(()=>{
          const active=new Set(),set=window.setInterval.bind(window),clear=window.clearInterval.bind(window);
          window.__pollTimers={active:0,peak:0};
          window.setInterval=(callback,ms,...args)=>{
            const id=set(callback,ms,...args);
            if(ms===30000||ms===120000){active.add(id);window.__pollTimers.active=active.size;window.__pollTimers.peak=Math.max(active.size,window.__pollTimers.peak);}
            return id;
          };
          window.clearInterval=id=>{active.delete(id);window.__pollTimers.active=active.size;return clear(id);};
        });
        await f.page.getByPlaceholder("tu ID").fill("valentina");
        await f.page.locator("input[type=password]").fill("secreto-sintetico");
        await f.page.getByRole("button",{name:"Entrar",exact:true}).evaluate(button=>{button.click();button.click();button.click();});
        await f.ready();assert.equal(f.state.calls.filter(c=>c.action==="login").length,1);
        for(let i=0;i<3;i++){
          await f.page.clock.fastForward(31000);await wait(150);
          assert.equal(f.state.calls.filter(c=>c.action==="getAgendaVersion").length,i+1);
        }
        const before=f.state.calls.filter(c=>c.action==="getAgenda").length;
        for(let i=0;i<4;i++)await f.page.getByRole("button",{name:/Siguiente/}).click();
        await wait(200);
        const weeks=f.state.calls.filter(c=>c.action==="getAgenda").slice(before).map(c=>c.desde);
        assert.ok(weeks.length>0);assert.equal(new Set(weeks).size,weeks.length);
        const timers=await f.page.evaluate(()=>window.__pollTimers);
        assert.deepEqual(timers,{active:1,peak:1});
        assert.equal(f.state.calls.some(c=>["getAuditoria","getReporteReservas"].includes(c.action)),false);
        assert.deepEqual(f.state.errors,[]);
        console.log(`OK ${device}: triple pulsacion de login, tres ciclos, navegacion rapida y un solo temporizador`);cases++;await f.close();
      }
      if (!baseline) {
        const f=await fixture(browser,device);f.state.invalidLogin=true;
        await f.login();await f.page.getByText("Credenciales incorrectas",{exact:true}).waitFor();
        assert.equal(await f.page.getByRole("button",{name:"Entrar",exact:true}).isEnabled(),true);
        f.state.invalidLogin=false;await f.login();await f.ready();f.state.expired=true;
        await f.page.getByRole("button",{name:"Actualizar",exact:true}).click();
        await f.page.getByText("Tu sesión venció. Ingresa de nuevo.",{exact:true}).waitFor();
        f.state.expired=false;await f.login();await f.ready();
        assert.deepEqual(f.state.errors,[]);
        console.log(`OK ${device}: credenciales incorrectas y sesion vencida permiten ingresar de nuevo`);cases++;await f.close();
      }
    }
    console.log(`${cases} pruebas moviles ${baseline ? "de diagnostico" : "de recuperacion"} correctas. Motor Chromium con emulacion; no prueba telefonos fisicos ni Safari real.`);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
