const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const backend = fs.readFileSync(path.join(root, "Código.js"), "utf8");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const babel = require(path.join(root, "vendor/babel.min.js"));
const frontend = html.match(/<script type="text\/babel"[^>]*>([\s\S]*?)<\/script>/)[1];
babel.transform(frontend, { presets: ["env", "react"] });
const ui = vm.createContext({ Date, Number, String, Array, Math });
vm.runInContext(frontend.slice(frontend.indexOf("function getWeekDates"), frontend.indexOf("async function api(")), ui);

function fixture() {
  let writes = 0;
  const props = new Map();
  const cache = new Map();
  const sheets = {};
  const formatosTexto = new Set();
  const sheet = (name, values) => sheets[name] = {
    values,
    getLastRow: () => values.length,
    getMaxRows: () => Math.max(1000, values.length),
    getLastColumn: () => Math.max(...values.map(row => row.length), 1),
    getDataRange() { return this.getRange(1, 1, values.length, this.getLastColumn()); },
    getRange(row, col, rows = 1, cols = 1) {
      const claveCelda = (i,j) => `${name}:${row+i}:${col+j}`;
      const literal = (v,i,j) => typeof v==="string" && formatosTexto.has(claveCelda(i,j)) && v.startsWith("'")
        ? v.slice(1) : v;
      return {
        getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => values[row - 1 + i]?.[col - 1 + j] ?? "")),
        getValue: () => values[row - 1]?.[col - 1] ?? "",
        setValue(value) { writes++; values[row - 1] ||= []; values[row - 1][col - 1] = literal(value,0,0); },
        setValues(next) { writes++; next.forEach((r, i) => r.forEach((value, j) => { values[row - 1 + i] ||= []; values[row - 1 + i][col - 1 + j] = literal(value,i,j); })); },
        setNumberFormat(formato) {
          if(formato==="@")for(let i=0;i<rows;i++)for(let j=0;j<cols;j++)formatosTexto.add(claveCelda(i,j));
          return this;
        },
        clearContent() { this.setValue(""); }
      };
    },
    appendRow(row) { writes++; values.push(row.slice()); },
    deleteRow(row) { writes++; values.splice(row - 1, 1); }
  };
  const ss = { getSheetByName: name => sheets[name] || null, insertSheet: name => sheet(name, []) };
  const formatDate = (date, zone, format) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date).map(p => [p.type, p.value]));
    const day = `${parts.year}-${parts.month}-${parts.day}`;
    return format === "yyyy-MM-dd" ? day : `${day} ${parts.hour}:${parts.minute}:${parts.second}`;
  };
  const ctx = vm.createContext({
    Date, console: { log() {} },
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: key => props.get(key) || null, setProperty: (key, value) => props.set(key, value) }) },
    CacheService: { getScriptCache: () => ({ get: key => cache.get(key) || null, put: (key, value) => cache.set(key, value), remove: key => cache.delete(key) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Session: { getScriptTimeZone: () => "America/Bogota" },
    ContentService: { MimeType: {JSON:"json"}, createTextOutput: text => ({text,setMimeType(){return this;}}) },
    Utilities: {
      base64Encode: text => Buffer.from(text).toString("base64"),
      base64Decode: text => Buffer.from(text, "base64"),
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString() }),
      getUuid: crypto.randomUUID,
      computeHmacSha256Signature: (text, key) => [...crypto.createHmac("sha256", key).update(text).digest()],
      computeDigest: (algorithm, text) => [...crypto.createHash("sha256").update(text).digest()],
      DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" }, formatDate
    }
  });
  vm.runInContext(backend, ctx);
  sheet("Usuarios", [["id", "nombre", "rol", "password", "correo", "activo", "gestionaCobros", "gestionaJornadasEspeciales"],
    ["admin", "Administrador", "admin", "prueba", "", true],
    ["valentina", "Nombre cambiado", "asistente", "prueba", "", true, true, true],
    ["otro", "Valentina", "asistente", "prueba", "", true],
    ["p1", "Profesional 1", "profesional", "prueba", "", true],
    ["p2", "Profesional 2", "profesional", "prueba", "", true],
    ["socio", "Socio", "socio", "prueba", "", true]]);
  sheet("Reservas", [["id", "consultorio", "userId", "fecha", "franja", "duracion", "nota", "activa", "tipo", "estado"]]);
  sheet("Bloqueos", [["id", "consultorio", "franja", "fecha", "duracion", "nota", "activo", "repeticion"]]);
  const tokens = Object.fromEntries(["admin", "valentina", "otro", "p1", "p2", "socio"].map(id => [id, ctx.login({ userId: id, password: "prueba" }).token]));
  const reserva = (id, fecha = "2026-11-08", franja = 0, duracion = 60, estado = "confirmada", userId = "p1") => {
    const row = [id, "Consultorio 1", userId, fecha, franja, duracion, "", true, "normal", estado];
    sheets.Reservas.values.push(row); return row;
  };
  const bloqueo = (id, fecha = "2026-11-08", franja = 0, antiguo = false) => {
    const row = antiguo ? [id, "Consultorio 1", fecha, franja, 60, "", true, "ninguna"] : [id, "Consultorio 1", franja, fecha, 60, "", true, "ninguna"];
    sheets.Bloqueos.values.push(row); return row;
  };
  return { ctx, sheets, tokens, reserva, bloqueo, writes: () => writes };
}

let cases = 0;
module.exports={fixture};
function test(name, run) { run(); cases++; console.log(`OK ${name}`); }
const operationId = () => `op_${crypto.randomUUID()}`;

if(require.main===module){
test("aperturas, cierres, descansos e intervalos; paridad frontend/backend", () => {
  const { ctx } = fixture();
  const good = [["2026-11-02", 1, 30], ["2026-11-02", 8, 30], ["2026-11-02", 1, 240], ["2026-11-02", 12, 240], ["2026-11-02", 18, 60], ["2026-11-07", 0, 240], ["2026-11-07", 6, 60], ["2026-11-07", 12, 240], ["2026-11-08", 0, 240], ["2026-11-08", 12, 240]];
  const bad = [["2026-11-02", 0, 30], ["2026-11-02", 8, 60], ["2026-11-02", 9, 30], ["2026-11-02", 12, 30], ["2026-11-02", 13, 60], ["2026-11-02", 18, 90], ["2026-11-07", 1, 60], ["2026-11-07", 6, 120], ["2026-11-08", 8, 60], ["2026-11-08", 0, 30]];
  good.forEach(([d, f, t]) => assert.equal(ctx.validarHorarioAgenda(d, f, t, 0, false).ok, true));
  bad.forEach(([d, f, t]) => assert.equal(ctx.validarHorarioAgenda(d, f, t, 0, false).ok, false));
  for (let day = 2; day <= 8; day++) for (let fi = -2; fi <= 20; fi++) for (const dur of [30, 60, 90, 120, 240]) {
    const date = `2026-11-0${day}`;
    assert.equal(ui.horarioAgendaValido(date, fi, dur), ctx.validarHorarioAgenda(date, fi, dur, 0, false).ok);
  }
  assert.equal(ui.getWeekDates(new Date(2026, 10, 8)).length, 7);
  assert.equal(ui.horaFranja(21), "18:30");
});

test("tokens firmados, manipulado/antiguo rechazado, cuenta real y nombre independiente", () => {
  const f = fixture();
  assert.equal(f.ctx.validarToken(f.tokens.admin), true);
  assert.equal(f.ctx.validarToken(Buffer.from(`admin:admin:${new Date().toDateString()}`).toString("base64")), false);
  const [, signature] = f.tokens.p1.split(".");
  assert.equal(f.ctx.validarToken(Buffer.from(`valentina:admin:${new Date().toDateString()}`).toString("base64") + "." + signature), false);
  assert.equal(f.ctx.actorAgendaVerificado(f.tokens.valentina).especiales, true);
  assert.equal(f.ctx.actorAgendaVerificado(f.tokens.otro).especiales, false);
  f.sheets.Usuarios.values[2][5] = false;
  assert.equal(f.ctx.actorAgendaVerificado(f.tokens.valentina).ok, false);
  f.sheets.Usuarios.values[1][2] = "profesional";
  assert.equal(f.ctx.actorAgendaVerificado(f.tokens.admin).especiales, false);
});

test("profesional, socio y otro asistente: todas las operaciones especiales rechazadas sin escribir", () => {
  for (const user of ["p1", "p2", "otro", "socio"]) {
    const f = fixture(), t = f.tokens[user];
    f.reserva("especial"); f.reserva("cancelada", "2026-11-08", 2, 60, "cancelada"); f.bloqueo("B");
    const requests = [
      () => f.ctx.crearReserva({ consultorio: 1, fecha: "2026-11-07", franja: 12, duracion: 60, targetUserId: "p1", operationId: operationId() }, t),
      () => f.ctx.editarReserva({ id: "especial", duracion: 60, nota: "prueba" }, t),
      () => f.ctx.moverReserva({ id: "especial", consultorio: 1, fecha: "2026-11-09", franja: 2 }, t),
      () => f.ctx.copiarReserva({ id: "especial", consultorio: 1, fecha: "2026-11-09", franja: 2, operationId: operationId() }, t),
      () => f.ctx.cambiarEstado({ id: "especial", estado: "cancelada" }, t),
      () => f.ctx.eliminarReserva({ id: "cancelada" }, t),
      () => f.ctx.crearBloqueo({ consultorio: "todos", fecha: "2026-11-08", franja: 12, duracion: 60, operationId: operationId() }, t),
      () => f.ctx.crearBloqueo({ sourceId: "B", operationKind: "copiar", consultorio: 1, fecha: "2026-11-09", franja: 2, duracion: 60, operationId: operationId() }, t),
      () => f.ctx.moverBloqueo({ id: "B", consultorio: 1, fecha: "2026-11-09", franja: 2 }, t),
      () => f.ctx.eliminarBloqueo({ id: "B" }, t)
    ];
    requests.forEach(request => assert.equal(request().ok, false));
    assert.equal(f.writes(), 0);
  }
});

test("movimientos y copias ordinarios hacia jornada especial rechazados", () => {
  const f = fixture(); f.reserva("ordinaria", "2026-11-09", 2); f.bloqueo("B", "2026-11-09", 4);
  for (const user of ["p1", "otro"]) {
    const token = f.tokens[user];
    assert.equal(f.ctx.moverReserva({ id: "ordinaria", consultorio: 1, fecha: "2026-11-08", franja: 0 }, token).ok, false);
    assert.equal(f.ctx.copiarReserva({ id: "ordinaria", consultorio: 1, fecha: "2026-11-08", franja: 0, operationId: operationId() }, token).ok, false);
  }
  assert.equal(f.ctx.moverBloqueo({ id: "B", consultorio: 1, fecha: "2026-11-08", franja: 0 }, f.tokens.otro).ok, false);
  assert.equal(f.writes(), 0);
});

test("admin y Valentina: CRUD especial, concurrencia, copias e idempotencia con un solo evento", () => {
  for (const user of ["admin", "valentina"]) {
    const f = fixture(), token = f.tokens[user];
    const body = { consultorio: 0, fecha: "2026-11-08", franja: 0, duracion: 60, targetUserId: "p1", operationId: operationId() };
    const created = f.ctx.crearReserva(body, token);
    assert.equal(created.ok, true);
    assert.equal(f.ctx.crearReserva(body, token).id, created.id);
    assert.equal(f.sheets.Reservas.values.length, 2);
    assert.equal(f.sheets.Auditoria.values.length, 2);
    const copy = { id: created.id, consultorio: 1, fecha: "2026-11-08", franja: 2, operationId: operationId() };
    const copied = f.ctx.copiarReserva(copy, token);
    assert.equal(copied.ok, true);
    assert.equal(f.ctx.copiarReserva(copy, token).id, copied.id);
    assert.equal(f.sheets.Auditoria.values.length, 3);
    assert.equal(f.ctx.editarReserva({ id: created.id, duracion: 120, nota: "prueba", expectedVersion: "vieja" }, token).conflict, true);
    assert.equal(f.ctx.editarReserva({ id: created.id, duracion: 120, nota: "prueba" }, token).ok, true);
    assert.equal(f.ctx.moverReserva({ id: created.id, consultorio: 2, fecha: "2026-11-07", franja: 12 }, token).ok, true);
    assert.equal(f.ctx.cambiarEstado({ id: created.id, estado: "cancelada" }, token).ok, true);
    assert.equal(f.ctx.eliminarReserva({ id: created.id }, token).ok, true);
    const n = f.sheets.Auditoria.values.length;
    assert.equal(f.ctx.eliminarReserva({ id: created.id }, token).ok, true);
    assert.equal(f.sheets.Auditoria.values.length, n);
    const b = { consultorio: 0, fecha: "2026-11-08", franja: 12, duracion: 60, operationId: operationId() };
    const block = f.ctx.crearBloqueo(b, token);
    assert.equal(block.ok, true);
    assert.equal(f.ctx.crearBloqueo(b, token).id, block.id);
    const bc = { ...b, consultorio: 1, franja: 14, sourceId: block.id, operationKind: "copiar", operationId: operationId() };
    assert.equal(f.ctx.crearBloqueo(bc, token).ok, true);
    const events = f.sheets.Auditoria.values.length;
    assert.equal(f.ctx.crearBloqueo(bc, token).ok, true);
    assert.equal(f.sheets.Auditoria.values.length, events);
    assert.equal(f.ctx.moverBloqueo({ id: block.id, consultorio: 3, fecha: "2026-11-07", franja: 16 }, token).ok, true);
    assert.equal(f.ctx.eliminarBloqueo({ id: block.id }, token).ok, true);
    const aud = f.ctx.getAuditoria({ limit: 100 }, token);
    assert.equal(aud.eventos.some(e => e.userId === user && e.tipo === "reserva" && e.resumen.includes("Profesional 1")), true);
  }
});

test("permiso habitual de eliminar canceladas ajenas; activas protegidas", () => {
  const f = fixture();
  f.reserva("ajena", "2026-11-09", 2, 60, "cancelada", "p2");
  f.reserva("activa", "2026-11-09", 4, 60, "confirmada", "p2");
  assert.equal(f.ctx.eliminarReserva({ id: "ajena" }, f.tokens.p1).ok, true);
  assert.equal(f.ctx.eliminarReserva({ id: "activa" }, f.tokens.p1).ok, false);
});

test("12:00-12:30 disponible sin bloqueo; bloqueo real conservado", () => {
  const f = fixture();
  const body = { consultorio: 0, fecha: "2026-11-09", franja: 8, duracion: 30, operationId: operationId() };
  assert.equal(f.ctx.crearReserva(body, f.tokens.p1).ok, true);
  f.bloqueo("almuerzo", "2026-11-10", 8);
  assert.equal(f.ctx.crearReserva({ ...body, fecha: "2026-11-10", operationId: operationId() }, f.tokens.p1).ok, false);
});

test("registros antiguos conservados, orden invertido leído y movido sin migrar columnas", () => {
  const f = fixture();
  const r = f.reserva("antigua", "2026-11-09", 17, 60);
  const original = JSON.stringify(r);
  assert.equal(f.ctx.reservaFromRow(r).franja, 17);
  assert.equal(JSON.stringify(r), original);
  assert.equal(f.ctx.editarReserva({ id: "antigua", duracion: 60, nota: "solo nota" }, f.tokens.p1).ok, true);
  assert.equal(f.ctx.editarReserva({ id: "antigua", duracion: 90 }, f.tokens.p1).ok, false);
  const oldBlock = f.bloqueo("antiguo", "2026-11-09", 4, true);
  assert.equal(f.ctx.bloqueoFromRow(oldBlock).fecha, "2026-11-09");
  assert.equal(f.ctx.bloqueoFromRow(oldBlock).franja, 4);
  assert.equal(f.ctx.estaBloquado(0, "2026-11-09", 4, 30), true);
  assert.equal(f.ctx.moverBloqueo({ id: "antiguo", consultorio: 1, fecha: "2026-11-10", franja: 6 }, f.tokens.admin).ok, true);
  assert.equal(oldBlock[2], "2026-11-10");
  assert.equal(oldBlock[3], 6);
});

test("sabado 07:00, 12:00 y 13:00: limites y permisos autenticos en todas las acciones", () => {
  for (const fi of [-2, 8, 10]) {
    const fecha = "2026-11-14";
    const f = fixture();
    assert.equal(f.ctx.validarHorarioAgenda(fecha, fi, 60, 0, false).ok, true);
    assert.equal(f.ctx.validarHorarioAgenda(fecha, fi, 30, 0, false).ok, false);
    assert.equal(f.ctx.validarHorarioAgenda("2026-11-13", fi, 60, 0, false).ok, false);
    assert.equal(f.ctx.esFranjaValida(fi), true);
    assert.equal(f.ctx.franjaToHora(fi), ui.horaFranja(fi));
    const original = f.reserva("especial", fecha, fi);
    f.reserva("cancelada", fecha, fi, 60, "cancelada", "p2");
    f.reserva("ordinaria", "2026-11-13", 2);
    f.bloqueo("B", fecha, fi);
    for (const id of ["p1", "p2", "otro", "socio"]) {
      const token = f.tokens[id];
      const no = [
        () => f.ctx.crearReserva({ consultorio: 1, fecha, franja: fi, duracion: 60, targetUserId: "p1", operationId: operationId() }, token),
        () => f.ctx.editarReserva({ id: "especial", duracion: 60, nota: "prueba" }, token),
        () => f.ctx.cambiarEstado({ id: "especial", estado: "cancelada" }, token),
        () => f.ctx.eliminarReserva({ id: "cancelada" }, token),
        () => f.ctx.moverReserva({ id: "especial", consultorio: 1, fecha: "2026-11-16", franja: 2 }, token),
        () => f.ctx.copiarReserva({ id: "especial", consultorio: 1, fecha: "2026-11-16", franja: 2, operationId: operationId() }, token),
        () => f.ctx.moverReserva({ id: "ordinaria", consultorio: 1, fecha, franja: fi }, token),
        () => f.ctx.copiarReserva({ id: "ordinaria", consultorio: 1, fecha, franja: fi, operationId: operationId() }, token),
        () => f.ctx.crearBloqueo({ consultorio: 1, fecha, franja: fi, duracion: 60, operationId: operationId() }, token),
        () => f.ctx.crearBloqueo({ consultorio: 1, fecha: "2026-11-16", franja: 2, duracion: 60, sourceId: "B", operationKind: "copiar", operationId: operationId() }, token),
        () => f.ctx.moverBloqueo({ id: "B", consultorio: 1, fecha: "2026-11-16", franja: 2 }, token),
        () => f.ctx.eliminarBloqueo({ id: "B" }, token)
      ];
      no.forEach(run => assert.equal(run().ok, false));
    }
    assert.equal(f.writes(), 0);
    assert.equal(f.ctx.reservaFromRow(original).franja, fi);
    assert.equal(f.ctx.getAgenda({ desde: "2026-11-09", hasta: "2026-11-15" }).reservas.some(r => r.id === "especial"), true);
    for (const id of ["admin", "valentina"]) {
      const x = fixture(), token = x.tokens[id];
      const body = { consultorio: 0, fecha, franja: fi, duracion: 60, targetUserId: "p1", operationId: operationId() };
      const created = x.ctx.crearReserva(body, token);
      assert.equal(created.ok, true);
      assert.equal(x.ctx.crearReserva(body, token).id, created.id);
      assert.equal(x.sheets.Reservas.values.length, 2);
      assert.equal(x.sheets.Auditoria.values.length, 2);
      const cp = { id: created.id, consultorio: 1, fecha, franja: fi, operationId: operationId() };
      const copied = x.ctx.copiarReserva(cp, token);
      assert.equal(copied.ok, true);
      assert.equal(x.ctx.copiarReserva(cp, token).id, copied.id);
      assert.equal(x.ctx.editarReserva({ id: created.id, duracion: 60, nota: "prueba" }, token).ok, true);
      assert.equal(x.ctx.moverReserva({ id: created.id, consultorio: 2, fecha: "2026-11-16", franja: 2 }, token).ok, true);
      assert.equal(x.ctx.moverReserva({ id: created.id, consultorio: 2, fecha, franja: fi }, token).ok, true);
      assert.equal(x.ctx.cambiarEstado({ id: created.id, estado: "cancelada" }, token).ok, true);
      assert.equal(x.ctx.eliminarReserva({ id: created.id }, token).ok, true);
      const events = x.sheets.Auditoria.values.length;
      assert.equal(x.ctx.eliminarReserva({ id: created.id }, token).ok, true);
      assert.equal(x.sheets.Auditoria.values.length, events);
      const bb = { consultorio: 3, fecha, franja: fi, duracion: 60, operationId: operationId() };
      const block = x.ctx.crearBloqueo(bb, token);
      assert.equal(block.ok, true);
      assert.equal(x.ctx.crearBloqueo(bb, token).id, block.id);
      assert.equal(x.ctx.crearBloqueo({ ...bb, consultorio: 0, sourceId: block.id, operationKind: "copiar", operationId: operationId() }, token).ok, true);
      assert.equal(x.ctx.moverBloqueo({ id: block.id, consultorio: 1, fecha: "2026-11-16", franja: 4 }, token).ok, true);
      assert.equal(x.ctx.moverBloqueo({ id: block.id, consultorio: 1, fecha, franja: fi }, token).ok, true);
      assert.equal(x.ctx.eliminarBloqueo({ id: block.id }, token).ok, true);
    }
    const blocked = fixture(); blocked.bloqueo("existente", fecha, fi);
    assert.equal(blocked.ctx.crearReserva({ consultorio: 0, fecha, franja: fi, duracion: 60, targetUserId: "p1", operationId: operationId() }, blocked.tokens.valentina).ok, false);
  }
});

console.log(`${cases} grupos de pruebas correctos; 805 comparaciones de horario frontend/backend.`);
}
