// ============================================================
//  PSIQUILIBRIUM — Backend v3 (franjas de 30 min)
// ============================================================

const SHEET_RESERVAS = "Reservas";
const SHEET_USUARIOS = "Usuarios";
const SHEET_BLOQUEOS = "Bloqueos";
const SHEET_AUDITORIA = "Auditoria";
const SHEET_OPERACIONES = "Operaciones";
const NOMBRES_CONSULTORIOS = ["Consultorio 1","Consultorio 2","Consultorio 3","Consultorio 4"];
const ROLES_USUARIO = ["admin", "socio", "asistente", "profesional"];
const SESSION_SIGNING_PROPERTY = "agendaSessionSigningKey_v1";
const USER_HEADERS = ["id", "nombre", "rol", "contraseña", "correo", "activo"];
const PERMISOS_RECEPCION = [
  { clave: "gestionaCobros", titulo: "Gestionar Cobros y Paquetes", columna: 7 },
  { clave: "gestionaJornadasEspeciales", titulo: "Gestionar horarios especiales", columna: 8 },
  { clave: "consultaTelefonos", titulo: "Consultar teléfonos de profesionales", columna: 9 },
  { clave: "editaTelefonos", titulo: "Editar teléfonos de profesionales", columna: 11 },
  { clave: "creaProfesionales", titulo: "Crear cuentas de profesionales", columna: 12 }
];
const COLUMNA_TELEFONO = 10;
const COLUMNA_ALTA_PROFESIONAL = 13;
const ENCABEZADO_ALTA_PROFESIONAL = "operacionAltaProfesional";
const CACHE_AGENDA_PREFIX = "agenda_v1_";
const OPERATION_RETENTION_DAYS = 180;
const INTEGRITY_DETAIL_LIMIT = 300;
const INTEGRITY_RECENT_AUDIT_DAYS = 30;
const PERFORMANCE_METRICS_ENABLED = true; // Temporal: desactivar tras cerrar el diagnóstico.

// Se conserva el origen historico: -2=07:00, -1=07:30, 0=08:00, 20=18:00 (cierre).

function doGet(e) { return handle(e); }
function doPost(e) { return handle(e); }
function doOptions(e) { return ContentService.createTextOutput("").setMimeType(ContentService.MimeType.TEXT); }

function handle(e) {
  const startedAt = Date.now();
  let action = "desconocida";
  let requestOperationId = "";
  try {
    const params = e.parameter || {};
    const body = (e.postData && e.postData.contents) ? JSON.parse(e.postData.contents) : {};
    const merged = { ...params, ...body };
    action = merged.action || "desconocida";
    requestOperationId = String(merged.operationId || "").trim();
    const token = merged.token;

    if (action === "login") return respMedida(login(merged), action, startedAt);
    if (!validarToken(token)) return respMedida({ ok: false, error: "No autorizado" }, action, startedAt);

    switch (action) {
      case "getSesionPermisos":        return resp(actorAgendaVerificado(token));
      case "getMiPerfil":              return resp(e.postData ? getMiPerfil(token) : {ok:false,error:"Usa el formulario de perfil."});
      case "guardarMiTelefono":       return resp(e.postData ? guardarMiTelefono(merged, token) : {ok:false,error:"Usa el formulario de perfil."});
      case "getTelefonoProfesional":  return resp(e.postData ? getTelefonoProfesional(merged, token) : {ok:false,error:"Usa la ficha de contacto."});
      case "guardarTelefonoProfesional": return resp(e.postData ? guardarTelefonoProfesional(merged, token) : {ok:false,error:"Usa la ficha de contacto."});
      case "getAgenda":              return respMedida(getAgenda(merged), action, startedAt);
      case "getAgendaVersion":       return respMedida(getAgendaVersion(merged), action, startedAt);
      case "getReservas":            return respMedida(getReservas(token), action, startedAt);
      case "getReporteReservas":     return respMedida(getReporteReservas(merged, token), action, startedAt);
      case "getCuadre":              return resp(getCuadre(merged, token));
      case "registrarCuadre":        return resp(e.postData ? registrarCuadre(merged, token) : {ok:false,error:"Usa el formulario de caja."});
      case "crearReserva":           return resp(crearReserva(merged, token));
      case "editarReserva":          return resp(editarReserva(merged, token));
      case "eliminarReserva":        return resp(eliminarReserva(merged, token));
      case "cambiarEstado":          return resp(cambiarEstado(merged, token));
      case "moverReserva":           return resp(moverReserva(merged, token));
      case "copiarReserva":          return resp(copiarReserva(merged, token));
      case "crearBloqueo":           return resp(crearBloqueo(merged, token));
      case "moverBloqueo":           return resp(moverBloqueo(merged, token));
      case "eliminarBloqueo":        return resp(eliminarBloqueo(merged, token));
      case "getBloqueos":            return respMedida(getBloqueos(), action, startedAt);
      case "getAuditoria":           return respMedida(getAuditoria(merged, token), action, startedAt);
      case "getUsuariosAdmin":       return respMedida(getUsuariosAdmin(token), action, startedAt);
      case "crearUsuario":           return resp(crearUsuario(merged, token));
      case "crearProfesional":       return resp(e.postData ? crearProfesional(merged, token) : {ok:false,error:"Usa el formulario de alta."});
      case "editarUsuario":          return resp(editarUsuario(merged, token));
      case "crearRespaldoManual":    return resp(crearRespaldoManual(token));
      case "generarPreestablecidas": return resp(generarPreestablecidas(merged, token));
      case "verificarIntegridad":    return respMedida(verificarIntegridad(token), action, startedAt);
      case "diagnosticarDatos":      return resp(diagnosticarDatos(token));
      case "migrarFranjas":          return resp(migrarFranjas(token));
      default: return resp({ ok: false, error: "Acción no reconocida" });
    }
  } catch (err) {
    const mensaje = action === "crearProfesional" ? "No se pudo confirmar el alta. Reintenta desde el mismo formulario." : err.message;
    return respMedida({ ok: false, error: mensaje, retryable: !!requestOperationId }, action, startedAt);
  }
}

function respMedida(data, action, startedAt) {
  const durationMs = Date.now() - startedAt;
  if (PERFORMANCE_METRICS_ENABLED) {
    if (data && typeof data === "object") data.performanceMs = durationMs;
    console.log(`[Psiquilibrium] ${action}: ${durationMs} ms`);
  }
  return resp(data);
}

// ── Autenticación ────────────────────────────────────────────
function login(body) {
  const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
  const requestedId = String(body.userId || "").trim();
  const requestedKey = normalizarUserId(requestedId);
  const coincidencias = registro.porId[requestedKey] || [];
  if (coincidencias.length > 1) {
    return { ok: false, error: `El ID "${requestedId}" está repetido en Usuarios. Solicita al administrador corregirlo antes de ingresar.` };
  }
  const matched = coincidencias.length === 1 && coincidencias[0].id === requestedId &&
    String(coincidencias[0].password).trim() === String(body.password || "").trim() ? coincidencias[0] : null;
  if (matched && !matched.activo) return { ok: false, error: "Esta cuenta está desactivada. Consulta con administración." };
  const matchedUser = matched ? usuarioPublico(matched) : null;
  if (matchedUser) {
    const users = registro.usuarios
      .filter(u => u.activo && (registro.porId[u.idKey] || []).length === 1)
      .map(usuarioPublico);
    const token = emitirTokenAgenda(matchedUser);
    return { ok: true, user: matchedUser, token, users };
  }
  return { ok: false, error: "Credenciales incorrectas" };
}

function validarToken(token) {
  if (!token) return false;
  try {
    const payload = String(token).split(".")[0];
    if (!tokenAgendaFirmadoValido(token)) return false;
    const decoded = Utilities.newBlob(Utilities.base64Decode(payload)).getDataAsString();
    return decoded.split(":")[2] === new Date().toDateString();
  } catch { return false; }
}

function getUserFromToken(token) {
  const decoded = Utilities.newBlob(Utilities.base64Decode(String(token).split(".")[0])).getDataAsString();
  const parts = decoded.split(":");
  return { id: String(parts[0] || "").trim(), rol: String(parts[1] || "").trim().toLowerCase() };
}

function esRolOperativo(user) {
  return user.rol === "admin" || user.rol === "asistente";
}

function puedeGestionarBloqueos(user) {
  return user.rol === "admin" || user.rol === "asistente";
}

function puedeVerAuditoria(user) {
  return user.rol === "admin" || user.rol === "socio" || user.rol === "asistente";
}

function puedeCrearRespaldo(user) {
  return user.rol === "admin" || user.rol === "socio";
}

function puedeVerReportes(user) {
  return user.rol === "admin" || user.rol === "socio";
}

function puedeEliminarReservaCancelada(user) {
  return user.rol === "admin" || user.rol === "asistente" || user.rol === "profesional";
}

function getUserNameById(userId) {
  const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
  const matches = registro.porId[normalizarUserId(userId)] || [];
  if (matches.length === 1) return matches[0].nombre || matches[0].id;
  return String(userId || "");
}

function normalizarUserId(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizarCorreo(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizarNombre(value) {
  return String(value || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
}

function usuarioEstaActivo(value) {
  if (value === "" || value === null || typeof value === "undefined") return true;
  return value !== false && !["false", "inactivo", "no", "0"].includes(String(value).trim().toLowerCase());
}

function usuarioPublico(usuario) {
  const user = { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol };
  for (const { clave } of PERMISOS_RECEPCION) {
    user[clave] = usuario.rol === "admin" || (usuario.rol === "asistente" && usuario[clave] === true);
  }
  return user;
}

function firmaTokenAgenda(payload, key) {
  return Utilities.computeHmacSha256Signature(payload, key).map(byte => (byte & 255).toString(16).padStart(2, "0")).join("");
}

function emitirTokenAgenda(usuario) {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty(SESSION_SIGNING_PROPERTY);
  if (!key) {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(5000)) throw new Error("El servidor está ocupado. Intenta iniciar sesión de nuevo.");
    try {
      key = props.getProperty(SESSION_SIGNING_PROPERTY);
      if (!key) {
        key = Utilities.getUuid() + Utilities.getUuid();
        props.setProperty(SESSION_SIGNING_PROPERTY, key);
      }
    } finally { lock.releaseLock(); }
  }
  const payload = Utilities.base64Encode(`${usuario.id}:${usuario.rol}:${new Date().toDateString()}`);
  return payload + "." + firmaTokenAgenda(payload, key);
}

function tokenAgendaFirmadoValido(token) {
  const parts = String(token || "").split(".");
  const key = PropertiesService.getScriptProperties().getProperty(SESSION_SIGNING_PROPERTY);
  return parts.length === 2 && !!key && firmaTokenAgenda(parts[0], key) === parts[1];
}

function actorAgendaVerificado(token, registroActual) {
  if (!validarToken(token)) return { ok: false, error: "Tu sesión venció. Ingresa de nuevo." };
  const solicitado = getUserFromToken(token);
  const registro = registroActual || leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
  const matches = registro.porId[normalizarUserId(solicitado.id)] || [];
  if (matches.length !== 1 || matches[0].id !== solicitado.id || !matches[0].activo) {
    return { ok: false, error: "La cuenta no está disponible. Ingresa de nuevo o consulta con administración.", gestionaCobros: false, gestionaJornadasEspeciales: false };
  }
  const user = usuarioPublico(matches[0]);
  return { ok: true, user, especiales: user.gestionaJornadasEspeciales };
}

function jornadasAgenda(fecha) {
  const fechaStr = fechaToString(fecha);
  if (!esFechaValida(fechaStr)) return [];
  const dia = parseFechaLocal(fechaStr).getDay();
  if (dia === 6) return [
    { inicio: -2, fin: 0, paso: 2, especial: true },
    { inicio: 0, fin: 8, paso: 2, especial: false },
    { inicio: 8, fin: 20, paso: 2, especial: true }
  ];
  return dia >= 1 && dia <= 5
    ? [{ inicio: 1, fin: 9, paso: 1, especial: false }, { inicio: 12, fin: 20, paso: 2, especial: false }]
    : [{ inicio: 0, fin: 8, paso: 2, especial: dia === 0 }, { inicio: 12, fin: 20, paso: 2, especial: true }];
}

function tocaJornadaEspecial(fecha, franja, duracion) {
  const dia = parseFechaLocal(fechaToString(fecha)).getDay();
  const inicio = Number(franja), fin = inicio + Number(duracion) / 30;
  return dia === 0 || (dia === 6 && (inicio < 0 || fin > 8));
}

function permisoJornadaAgenda(actor, fecha, franja, duracion) {
  if (tocaJornadaEspecial(fecha, franja, duracion) && !actor.especiales) {
    return { ok: false, error: "No tienes permiso para gestionar horarios especiales.", gestionaJornadasEspeciales: false };
  }
  return { ok: true };
}

function validarHorarioAgenda(fecha, franja, duracion, consultorio, esBloqueo) {
  const fi = Number(franja), dur = Number(duracion), fin = fi + dur / 30;
  const cons = normalizarConsultorioIndice(consultorio);
  if (consultorio === "" || consultorio === null || typeof consultorio === "undefined" ||
      (!(esBloqueo && consultorio === "todos") && (!Number.isInteger(cons) || cons < 0 || cons >= NOMBRES_CONSULTORIOS.length))) {
    return { ok: false, error: "Selecciona un consultorio válido." };
  }
  const jornada = jornadasAgenda(fecha).find(j => fi >= j.inicio && fin <= j.fin);
  if (franja === "" || !Number.isInteger(fi) || !Number.isFinite(dur) || dur <= 0 || !jornada ||
      (fi - jornada.inicio) % jornada.paso !== 0 || dur % (jornada.paso * 30) !== 0) {
    return { ok: false, error: "La reserva o bloqueo debe caber en una sola jornada, respetar sus intervalos y no atravesar el descanso." };
  }
  return { ok: true };
}

function validarDestinoAgenda(actor, fecha, franja, duracion, consultorio, esBloqueo) {
  const permiso = permisoJornadaAgenda(actor, fecha, franja, duracion);
  return permiso.ok ? validarHorarioAgenda(fecha, franja, duracion, consultorio, esBloqueo) : permiso;
}

function permisoReservaOriginal(actor, row) {
  return permisoJornadaAgenda(actor, row[3], row[4], row[5]);
}

function permisoBloqueoOriginal(actor, row) {
  const canonica = bloqueoRowCanonica(row);
  return permisoJornadaAgenda(actor, canonica[3], canonica[2], canonica[4]);
}

function leerRegistroUsuarios(ss) {
  const sheet = ss.getSheetByName(SHEET_USUARIOS);
  const result = { sheet, usuarios: [], porId: Object.create(null), porCorreo: Object.create(null), porNombre: Object.create(null) };
  if (!sheet) return result;
  const data = sheet.getDataRange().getValues();
  const headers = (data[0] || []).map(value => String(value || "").trim().toLowerCase());
  const tieneCorreo = ["correo", "email"].includes(headers[4]);
  const tieneActivo = ["activo", "activa"].includes(headers[5]);
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row.some(value => String(value || "").trim())) continue;
    const usuario = {
      fila: i + 1,
      id: String(row[0] || "").trim(),
      nombre: String(row[1] || "").trim(),
      rol: String(row[2] || "").trim().toLowerCase(),
      password: String(row[3] || ""),
      correo: tieneCorreo ? String(row[4] || "").trim() : "",
      activo: tieneActivo ? usuarioEstaActivo(row[5]) : true
    };
    usuario.idKey = normalizarUserId(usuario.id);
    for (const { clave, columna } of PERMISOS_RECEPCION) {
      usuario[clave] = headers[columna - 1] === clave.toLowerCase() &&
        String(row[columna - 1]).trim().toLowerCase() === "true";
    }
    usuario.nombreKey = normalizarNombre(usuario.nombre);
    usuario.correoKey = normalizarCorreo(usuario.correo);
    result.usuarios.push(usuario);
    if (usuario.idKey) {
      if (!result.porId[usuario.idKey]) result.porId[usuario.idKey] = [];
      result.porId[usuario.idKey].push(usuario);
    }
    if (usuario.nombreKey) {
      if (!result.porNombre[usuario.nombreKey]) result.porNombre[usuario.nombreKey] = [];
      result.porNombre[usuario.nombreKey].push(usuario);
    }
    if (usuario.correoKey) {
      if (!result.porCorreo[usuario.correoKey]) result.porCorreo[usuario.correoKey] = [];
      result.porCorreo[usuario.correoKey].push(usuario);
    }
  }
  return result;
}

function resolverUsuarioUnico(ss, userId, opciones) {
  const opts = opciones || {};
  const registro = leerRegistroUsuarios(ss);
  const matches = registro.porId[normalizarUserId(userId)] || [];
  if (!String(userId || "").trim()) return { ok: false, error: "Selecciona un profesional" };
  if (matches.length === 0) return { ok: false, error: `El profesional con ID "${userId}" no existe. Actualiza la agenda y vuelve a intentarlo.` };
  if (matches.length > 1) return { ok: false, error: `El ID "${userId}" está repetido. Corrígelo en Usuarios antes de continuar.` };
  const usuario = matches[0];
  if (opts.activo !== false && !usuario.activo) return { ok: false, error: `${usuario.nombre || usuario.id} está desactivado.` };
  if (opts.rol && usuario.rol !== opts.rol) return { ok: false, error: `${usuario.nombre || usuario.id} no tiene rol profesional.` };
  return { ok: true, usuario, registro };
}

function ensureUsuariosExtendedSchema(sheet) {
  const header = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), 6)).getValues()[0];
  const aliases = [
    ["id", "userid", "usuario"],
    ["nombre"],
    ["rol"],
    ["contraseña", "password", "clave"],
    ["correo", "email"],
    ["activo", "activa"]
  ];
  for (let i = 0; i < USER_HEADERS.length; i++) {
    const actual = String(header[i] || "").trim().toLowerCase();
    if (actual && !aliases[i].includes(actual)) throw new Error(`La columna ${i + 1} de Usuarios contiene "${header[i]}". No se modificó la hoja.`);
    if (!actual) {
      const filas = Math.max(sheet.getLastRow() - 1, 0);
      const contieneDatos = filas > 0 && sheet.getRange(2, i + 1, filas, 1).getValues().some(row => String(row[0] || "").trim());
      if (contieneDatos) throw new Error(`La columna ${i + 1} de Usuarios tiene datos sin encabezado. No se modificó la hoja.`);
      sheet.getRange(1, i + 1).setValue(USER_HEADERS[i]);
    }
  }
}

function usuarioAudit(usuario) {
  return usuario ? { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol, activo: usuario.activo,
    ...Object.fromEntries(PERMISOS_RECEPCION.map(({clave}) => [clave, usuario[clave] === true])) } : null;
}

function getUsuariosAdmin(token) {
  const {user: actor} = actorAgendaVerificado(token);
  if (actor?.rol !== "admin") return { ok: false, error: "Solo admin" };
  const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
  return {
    ok: true,
    usuarios: registro.usuarios.map(u => ({
      ...usuarioAudit(u),
      correo: u.correo || "",
      fila: u.fila,
      idDuplicado: (registro.porId[u.idKey] || []).length > 1,
      nombreRepetido: (registro.porNombre[u.nombreKey] || []).length > 1
    }))
  };
}

function contactoProfesional(registro, id) {
  const matches = registro.porId[normalizarUserId(id)] || [];
  const u = matches.length === 1 && matches[0].id === id ? matches[0] : null;
  return u?.activo && u.rol === "profesional" ? u : null;
}

function columnaTelefono(registro) {
  if (registro.sheet.getLastColumn() < COLUMNA_TELEFONO) return false;
  return String(registro.sheet.getRange(1,COLUMNA_TELEFONO).getValue()).trim().toLowerCase() === "telefono";
}

function leerTelefono(registro, usuario) {
  return columnaTelefono(registro) ? String(registro.sheet.getRange(usuario.fila,COLUMNA_TELEFONO).getValue() || "") : "";
}

function getMiPerfil(token) {
  const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
  const actor = actorAgendaVerificado(token, registro);
  const propio = actor.ok && contactoProfesional(registro, actor.user.id);
  if (!propio) return {ok:false,error:"No puedes consultar este perfil."};
  return {ok:true,nombre:propio.nombre,correo:propio.correo,telefono:leerTelefono(registro,propio)};
}

function getTelefonoProfesional(body, token) {
  const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
  const actor = actorAgendaVerificado(token, registro);
  if (!actor.ok || !actor.user.consultaTelefonos) return {ok:false,error:"No tienes permiso para consultar teléfonos.",consultaTelefonos:false};
  const u = contactoProfesional(registro, String(body.profesionalId || "").trim());
  if (!u) return {ok:false,error:"El profesional no está disponible."};
  return {ok:true,nombre:u.nombre,telefono:leerTelefono(registro,u),puedeEditar:actor.user.editaTelefonos};
}

function guardarMiTelefono(body, token) {
  return withWriteLock(() => {
    const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
    const actor = actorAgendaVerificado(token, registro);
    const propio = actor.ok && contactoProfesional(registro, actor.user.id);
    if (!propio) return {ok:false,error:"No puedes editar este perfil."};
    return guardarTelefonoEnFicha(registro, propio, body.telefono);
  });
}

function guardarTelefonoProfesional(body, token) {
  return withWriteLock(() => {
    const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
    const actor = actorAgendaVerificado(token, registro);
    if (!actor.ok || !actor.user.consultaTelefonos) return {ok:false,error:"No tienes permiso para consultar teléfonos.",consultaTelefonos:false};
    if (!actor.user.editaTelefonos) return {ok:false,error:"No tienes permiso para editar teléfonos.",puedeEditar:false};
    const u = contactoProfesional(registro, String(body.profesionalId || "").trim());
    if (!u) return {ok:false,error:"El profesional no está disponible."};
    return guardarTelefonoEnFicha(registro, u, body.telefono, actor.user);
  });
}

function escribirTelefono(celda, telefono) {
  // Rich text is literal, including a leading + or zero.
  if (telefono) celda.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(telefono).build());
  else celda.clearContent();
}

function validarTelefonoContacto(valor) {
  if (typeof valor !== "string" || valor.length > 40) return {ok:false,error:"Escribe un número de teléfono válido."};
  const entrada = valor.trim();
  const telefono = entrada.replace(/[\s().-]/g,"");
  if (entrada && !/^(?:\+[1-9]\d{6,14}|\d{7,15})$/.test(telefono)) {
    return {ok:false,error:"Escribe entre 7 y 15 dígitos y, si corresponde, el prefijo con +."};
  }
  return {ok:true,telefono};
}

function guardarTelefonoEnFicha(registro, usuario, valor, gestor) {
  const validacion = validarTelefonoContacto(valor);
  if (!validacion.ok) return validacion;
  const {telefono} = validacion;
  const anterior = leerTelefono(registro, usuario);
  if (anterior === telefono) return {ok:true,telefono};
  if (!columnaTelefono(registro)) {
    const celdas = registro.sheet.getRange(1,COLUMNA_TELEFONO,registro.sheet.getLastRow(),1).getValues();
    if (celdas.some(([v])=>v!=="")) return {ok:false,error:"No se pudo guardar el teléfono. Consulta con administración."};
    registro.sheet.getRange(1,COLUMNA_TELEFONO).setValue("telefono");
  }
  const celda = registro.sheet.getRange(usuario.fila,COLUMNA_TELEFONO);
  escribirTelefono(celda, telefono);
  if (gestor) {
    const cambio = !telefono ? "quitó" : anterior ? "actualizó" : "agregó";
    if (!registrarAuditoria(gestor, "editar", "usuario", usuario.id,
      `${cambio} el teléfono de ${usuario.nombre} · ID ${usuario.id}`, null, null)) {
      escribirTelefono(celda, anterior);
      return {ok:false,error:"No se pudo registrar el cambio en Actividad. Se conservó el teléfono anterior."};
    }
  }
  return {ok:true,telefono};
}

function validarDatosUsuario(body, creando) {
  const id = String(body.id || "").trim();
  const nombre = String(body.nombre || "").trim();
  const rol = String(body.rol || "").trim().toLowerCase();
  const correo = String(body.correo || "").trim();
  const password = String(body.password || "");
  if (!id) return { ok: false, error: "El ID es obligatorio." };
  if (!/^[A-Za-z0-9._-]{3,60}$/.test(id)) return { ok: false, error: "El ID debe tener entre 3 y 60 caracteres y usar solo letras, números, punto, guion o guion bajo." };
  if (!nombre) return { ok: false, error: "El nombre es obligatorio." };
  if (!ROLES_USUARIO.includes(rol)) return { ok: false, error: "El rol no es válido." };
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { ok: false, error: "El correo no es válido." };
  if (creando && !password.trim()) return { ok: false, error: "La contraseña es obligatoria para un usuario nuevo." };
  return { ok: true, datos: { id, nombre, rol, correo, password, activo: usuarioEstaActivo(body.activo) } };
}

function crearUsuario(body, token) {
  return withWriteLock(function() {
    const {user: actor} = actorAgendaVerificado(token);
    if (actor?.rol !== "admin") return { ok: false, error: "Solo admin" };
    const validacion = validarDatosUsuario(body, true);
    if (!validacion.ok) return validacion;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const registro = leerRegistroUsuarios(ss);
    if (!registro.sheet) return { ok: false, error: "No existe hoja de usuarios" };
    const datos = validacion.datos;
    const existentes = registro.porId[normalizarUserId(datos.id)] || [];
    if (existentes.length === 1) {
      const existente = existentes[0];
      const mismoUsuario = existente.id === datos.id && existente.nombre === datos.nombre && existente.rol === datos.rol &&
        existente.correo === datos.correo && existente.activo === datos.activo && existente.password === datos.password;
      if (mismoUsuario) return { ok: true, idempotent: true, usuario: usuarioAudit(existente) };
    }
    const duplicado = errorDuplicadoAlta(registro, datos, existentes);
    if (duplicado) return duplicado;
    ensureUsuariosExtendedSchema(registro.sheet);
    registro.sheet.appendRow([datos.id, datos.nombre, datos.rol, datos.password, datos.correo, datos.activo]);
    const despues = usuarioAudit(datos);
    registrarAuditoria(actor, "crear", "usuario", datos.id, `creó usuario ${datos.nombre} · ID ${datos.id} · rol ${datos.rol}`, null, despues);
    return { ok: true, usuario: despues, avisoNombre: (registro.porNombre[normalizarNombre(datos.nombre)] || []).length ? "Ya existe otro usuario con el mismo nombre. Sus IDs los mantienen separados." : "" };
  });
}

function errorDuplicadoAlta(registro, datos, existentes) {
  if (existentes.length) return {ok:false,error:`El ID "${datos.id}" ya existe. Usa un ID diferente.`};
  if (datos.correo && (registro.porCorreo[normalizarCorreo(datos.correo)] || []).length) {
    return {ok:false,error:`El correo "${datos.correo}" ya está registrado.`};
  }
  return null;
}

function crearProfesional(body, token) {
  return withWriteLock(() => {
    const registro = leerRegistroUsuarios(SpreadsheetApp.getActiveSpreadsheet());
    const actor = actorAgendaVerificado(token, registro);
    if (!actor.ok || !actor.user.creaProfesionales) {
      return {ok:false,error:"No tienes permiso para crear cuentas de profesionales.",creaProfesionales:false};
    }
    const campos = ["action","token","operationId","id","nombre","correo","password","telefono","rol","activo"];
    if (Object.keys(body).some(k=>!campos.includes(k)) ||
        (body.rol !== undefined && body.rol !== "profesional") ||
        (body.activo !== undefined && body.activo !== true)) {
      return {ok:false,error:"El alta solo admite cuentas profesionales activas, sin permisos adicionales."};
    }
    const validacion = validarDatosUsuario({...body,rol:"profesional",activo:true}, true);
    if (!validacion.ok) return validacion;
    const t = validarTelefonoContacto(body.telefono ?? "");
    if (!t.ok) return t;
    const op = normalizarOperationId(body.operationId);
    if (!op) return {ok:false,error:"Falta el identificador del alta."};
    const datos = validacion.datos, sheet = registro.sheet;
    const comprobante = "alta_prof_" + hashOperacion(JSON.stringify([actor.user.id,op]));
    const recibos = sheet.getRange(1,COLUMNA_ALTA_PROFESIONAL,sheet.getLastRow(),1).getValues();
    const cabecera = String(recibos[0][0] || "");
    if (cabecera !== ENCABEZADO_ALTA_PROFESIONAL && recibos.some(([v])=>v!=="")) {
      return {ok:false,error:"La columna de control del alta está ocupada. Consulta con administración."};
    }
    const filaConfirmada = recibos.findIndex(([v],i)=>i>0&&v===comprobante)+1;
    if (filaConfirmada) {
      const creado = registro.usuarios.find(u=>u.fila===filaConfirmada);
      if (!creado || creado.id!==datos.id) return {ok:false,error:"Ese identificador ya corresponde a otro alta."};
    } else {
      const duplicado = errorDuplicadoAlta(registro,datos,registro.porId[normalizarUserId(datos.id)] || []);
      if (duplicado) return duplicado;
      if (t.telefono && !columnaTelefono(registro) &&
          sheet.getRange(1,COLUMNA_TELEFONO,sheet.getLastRow(),1).getValues().some(([v])=>v!=="")) {
        return {ok:false,error:"No se pudo guardar el teléfono. Consulta con administración."};
      }
      ensureUsuariosExtendedSchema(sheet);
      if (t.telefono && !columnaTelefono(registro)) sheet.getRange(1,COLUMNA_TELEFONO).setValue("telefono");
      if (!cabecera) sheet.getRange(1,COLUMNA_ALTA_PROFESIONAL).setValue(ENCABEZADO_ALTA_PROFESIONAL);
      const fila = sheet.getLastRow()+1;
      if (fila > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(),1);
      const celdas = Array(COLUMNA_ALTA_PROFESIONAL).fill("");
      celdas.splice(0,6,datos.id,datos.nombre,datos.rol,datos.password,datos.correo,"true");
      celdas[COLUMNA_TELEFONO-1] = t.telefono;
      celdas[COLUMNA_ALTA_PROFESIONAL-1] = comprobante;
      // Account, literal phone and receipt commit in one range write.
      sheet.getRange(fila,1,1,celdas.length).setRichTextValues([
        celdas.map(v=>SpreadsheetApp.newRichTextValue().setText(v).build())
      ]);
    }
    const resumen = `creó cuenta profesional · ID ${datos.id}`;
    if (!registrarAuditoriaUnaVez(actor.user,"crear","usuario",datos.id,resumen,null,null,comprobante)) {
      return {ok:false,retryable:true,error:"La cuenta se guardó. Reintenta para confirmar su registro en Actividad."};
    }
    return {ok:true,id:datos.id,nombre:filaConfirmada
      ? registro.usuarios.find(u=>u.fila===filaConfirmada).nombre : datos.nombre};
  });
}

function editarUsuario(body, token) {
  return withWriteLock(function() {
    const {user: actor} = actorAgendaVerificado(token);
    if (actor?.rol !== "admin") return { ok: false, error: "Solo admin" };
    const validacion = validarDatosUsuario(body, false);
    if (!validacion.ok) return validacion;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const registro = leerRegistroUsuarios(ss);
    const matches = registro.porId[normalizarUserId(validacion.datos.id)] || [];
    if (matches.length !== 1) return { ok: false, error: matches.length ? "El ID está repetido; corrígelo manualmente antes de editar." : "Usuario no encontrado." };
    const actual = matches[0];
    const datos = validacion.datos;
    datos.id = actual.id;
    if (typeof body.activo === "undefined" || body.activo === "") datos.activo = actual.activo;
    if (actual.id === actor.id && (datos.rol !== actual.rol || datos.activo !== actual.activo)) return { ok: false, error: "No puedes cambiar tu propio rol ni desactivar tu cuenta desde la app." };
    const correoMatches = datos.correo ? (registro.porCorreo[normalizarCorreo(datos.correo)] || []).filter(u => u.fila !== actual.fila) : [];
    if (correoMatches.length) return { ok: false, error: `El correo "${datos.correo}" ya está registrado.` };
    const despues = { ...actual, nombre: datos.nombre, rol: datos.rol, correo: datos.correo, activo: datos.activo };
    for (const {clave} of PERMISOS_RECEPCION) {
      despues[clave] = datos.rol === "asistente" &&
        (body[clave] === undefined ? actual[clave] : body[clave] === true || body[clave] === "true");
    }
    const permisosCambiados = PERMISOS_RECEPCION.filter(({clave}) => actual[clave] !== despues[clave]);
    const passwordCambia = datos.password.trim() && actual.password !== datos.password;
    const sinCambios = actual.nombre === despues.nombre && actual.rol === despues.rol && actual.correo === despues.correo && actual.activo === despues.activo && !passwordCambia;
    if (sinCambios && !permisosCambiados.length) return { ok: true, idempotent: true, usuario: usuarioAudit(actual) };
    for (const {clave, columna} of permisosCambiados) {
      const celdas = registro.sheet.getRange(1, columna, registro.sheet.getLastRow(), 1).getValues();
      const encabezado = String(celdas[0][0] || "").trim().toLowerCase();
      if (encabezado !== clave.toLowerCase() &&
          (encabezado || celdas.slice(1).some(([v]) => v !== ""))) {
        return { ok: false, error: `La columna ${columna} de Usuarios está ocupada; no se cambió el usuario.` };
      }
    }
    ensureUsuariosExtendedSchema(registro.sheet);
    registro.sheet.getRange(actual.fila, 2, 1, 2).setValues([[datos.nombre, datos.rol]]);
    if (passwordCambia) registro.sheet.getRange(actual.fila, 4).setValue(datos.password);
    registro.sheet.getRange(actual.fila, 5, 1, 2).setValues([[datos.correo, datos.activo]]);
    const cambios = [];
    if (actual.nombre !== despues.nombre) cambios.push(`nombre: ${actual.nombre} → ${despues.nombre}`);
    if (actual.rol !== despues.rol) cambios.push(`rol: ${actual.rol} → ${despues.rol}`);
    if (actual.activo !== despues.activo) cambios.push(despues.activo ? "activó la cuenta" : "desactivó la cuenta");
    if (actual.correo !== despues.correo) cambios.push("actualizó el correo");
    if (passwordCambia) cambios.push("actualizó la contraseña");
    const accion = actual.activo !== despues.activo ? (despues.activo ? "activar" : "desactivar") : "editar";
    let auditoriaPendiente = false;
    for (const {clave, titulo, columna} of permisosCambiados) {
      registro.sheet.getRange(1, columna).setValue(clave);
      const celda = registro.sheet.getRange(actual.fila, columna);
      celda.setValue(despues[clave]);
      const auditado = registrarAuditoria(actor, "editar", "usuario", actual.id,
        `${despues[clave] ? "concedió" : "retiró"} «${titulo}» · ID ${actual.id}`,
        { [clave]: actual[clave] }, { [clave]: despues[clave] });
      if (!auditado) {
        // Do not leave a grant without a record, or restore revoked access on failure.
        if (despues[clave]) {
          celda.setValue(false);
          despues[clave] = false;
        }
        auditoriaPendiente = true;
      }
    }
    if (!sinCambios) registrarAuditoria(actor, accion, "usuario", actual.id, `actualizó usuario ${despues.nombre} · ID ${actual.id} · ${cambios.join(" · ")}`, usuarioAudit(actual), usuarioAudit(despues));
    if (auditoriaPendiente) return { ok: false, error: "No se pudo registrar un cambio de permisos en Actividad. Actualiza Usuarios y revisa los cambios aplicados." };
    return { ok: true, usuario: usuarioAudit(despues), avisoNombre: (registro.porNombre[normalizarNombre(datos.nombre)] || []).filter(u => u.fila !== actual.fila).length ? "Ya existe otro usuario con el mismo nombre. Sus IDs los mantienen separados." : "" };
  });
}

// ── Migración de franjas horarias (ejecutar UNA sola vez) ────
function migrarFranjas(token) {
  const user = getUserFromToken(token);
  if (user.rol !== "admin") return { ok: false, error: "Solo admin" };

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let migradas = 0;

  // Migrar Reservas
  const sheetR = ss.getSheetByName(SHEET_RESERVAS);
  const dataR = sheetR.getDataRange().getValues();
  for (let i = 1; i < dataR.length; i++) {
    const franja = Number(dataR[i][4]);
    const duracion = Number(dataR[i][5]);
    // Si franja <= 9 y duracion es múltiplo de 60, es formato anterior (horas enteras)
    if (franja <= 9 && duracion % 60 === 0) {
      sheetR.getRange(i + 1, 5).setValue(franja * 2);
      sheetR.getRange(i + 1, 6).setValue(duracion / 60 * 2);  // convertir horas a franjas de 30min
      // Pero guardamos en minutos para consistencia
      sheetR.getRange(i + 1, 6).setValue(duracion); // duracion ya está en minutos, no cambia
      sheetR.getRange(i + 1, 5).setValue(franja * 2); // solo franja ×2
      migradas++;
    }
  }

  // Migrar Bloqueos
  const sheetB = ss.getSheetByName(SHEET_BLOQUEOS);
  if (sheetB) {
    const dataB = sheetB.getDataRange().getValues();
    for (let i = 1; i < dataB.length; i++) {
      const franja = Number(dataB[i][2]);
      const duracion = Number(dataB[i][4]);
      if (franja <= 9 && duracion % 60 === 0) {
        sheetB.getRange(i + 1, 3).setValue(franja * 2);
        migradas++;
      }
    }
  }

  return { ok: true, migradas, mensaje: `Migración completa. ${migradas} filas actualizadas.` };
}

// ── Reservas ─────────────────────────────────────────────────
function getReservas(token) {
  const user = getUserFromToken(token);
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESERVAS);
  const data = sheet.getDataRange().getValues();
  const reservas = [];

  for (let i = 1; i < data.length; i++) {
    const reserva = reservaFromRow(data[i]);
    if (reserva && !puedeVerListadoCompletoReservas(user) && reserva.userId !== user.id) continue;
    if (reserva) reservas.push(reserva);
  }
  return { ok: true, reservas, version: getAgendaCacheVersion() };
}

function puedeVerListadoCompletoReservas(user) {
  return user.rol === "admin" || user.rol === "socio" || user.rol === "asistente";
}

function getReporteReservas(body, token) {
  const user = getUserFromToken(token);
  if (!puedeVerReportes(user)) return { ok: false, error: "Sin permiso" };

  const desde = String(body.desde || "").slice(0, 10);
  const hasta = String(body.hasta || "").slice(0, 10);
  const profesional = String(body.profesional || "todos");
  if (!esFechaValida(desde) || !esFechaValida(hasta) || desde > hasta) return { ok: false, error: "Rango inválido" };

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_RESERVAS);
  if (!sheet) return { ok: false, error: "No existe hoja de reservas" };

  const nombres = getUserNamesMap(ss);
  const data = sheet.getDataRange().getValues();
  const resumen = { confirmadas: 0, canceladas: 0, total: 0 };
  const porProfesional = {};
  const porConsultorio = {};

  for (let i = 1; i < data.length; i++) {
    const reserva = reservaFromRow(data[i]);
    if (!reserva) continue;
    if (reserva.fecha < desde || reserva.fecha > hasta) continue;
    if (profesional !== "todos" && reserva.userId !== profesional) continue;

    const estado = reserva.estado === "cancelada" ? "canceladas" : "confirmadas";
    resumen[estado]++;
    resumen.total++;

    if (!porProfesional[reserva.userId]) {
      porProfesional[reserva.userId] = { id: reserva.userId, nombre: nombres[reserva.userId] || reserva.userId, confirmadas: 0, canceladas: 0, total: 0 };
    }
    porProfesional[reserva.userId][estado]++;
    porProfesional[reserva.userId].total++;

    const consultorioNombre = NOMBRES_CONSULTORIOS[Number(reserva.consultorio)] || String(reserva.consultorio);
    if (!porConsultorio[consultorioNombre]) {
      porConsultorio[consultorioNombre] = { consultorio: consultorioNombre, confirmadas: 0, canceladas: 0, total: 0 };
    }
    porConsultorio[consultorioNombre][estado]++;
    porConsultorio[consultorioNombre].total++;
  }

  return {
    ok: true,
    desde,
    hasta,
    profesional,
    resumen,
    porProfesional: Object.values(porProfesional).sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre)),
    porConsultorio: Object.values(porConsultorio).sort((a, b) => a.consultorio.localeCompare(b.consultorio))
  };
}

function getUserNamesMap(ss) {
  const map = {};
  const registro = leerRegistroUsuarios(ss);
  registro.usuarios.forEach(usuario => {
    if ((registro.porId[usuario.idKey] || []).length === 1) map[usuario.id] = usuario.nombre || usuario.id;
  });
  return map;
}

function getAgenda(body) {
  const desde = String(body.desde || "").slice(0, 10);
  const hasta = String(body.hasta || "").slice(0, 10);
  if (!desde || !hasta) return { ok: false, error: "Rango inválido" };

  const cacheKey = CACHE_AGENDA_PREFIX + getAgendaCacheVersion() + "_" + desde + "_" + hasta;
  const cached = getCacheValue(cacheKey);
  if (cached) return JSON.parse(cached);

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetR = ss.getSheetByName(SHEET_RESERVAS);
  const dataR = sheetR.getDataRange().getValues();
  const reservas = [];
  for (let i = 1; i < dataR.length; i++) {
    const reserva = reservaFromRow(dataR[i]);
    if (reserva && reserva.fecha >= desde && reserva.fecha <= hasta) reservas.push(reserva);
  }

  const sheetB = ensureBloqueosSheet(ss);
  const dataB = sheetB.getDataRange().getValues();
  const bloqueos = [];
  for (let i = 1; i < dataB.length; i++) {
    const bloqueo = bloqueoFromRow(dataB[i]);
    if (!bloqueo) continue;
    if (bloqueo.fecha >= desde && bloqueo.fecha <= hasta) {
      bloqueos.push(bloqueo);
      continue;
    }
    if (bloqueo.repeticion === "semanal" && bloqueoAplicaEnRango(bloqueo.fecha, desde, hasta)) {
      bloqueos.push(bloqueo);
    }
  }

  const result = { ok: true, reservas, bloqueos, desde, hasta, version: getAgendaCacheVersion() };
  putCacheValue(cacheKey, JSON.stringify(result), 20);
  return result;
}

function getAgendaVersion(body) {
  const desde = String(body.desde || "").slice(0, 10);
  const hasta = String(body.hasta || "").slice(0, 10);
  if (!desde || !hasta) return { ok: false, error: "Rango inválido" };
  return { ok: true, desde, hasta, version: getAgendaCacheVersion() };
}

function reservaFromRow(row) {
  const [id, consultorio, userId, fecha, franja, duracion, nota, activa, tipo, estado] = row;
  if (!id) return null;
  if (activa === false || String(activa).toUpperCase() === "FALSE") return null;

  const fechaStr = fechaToString(fecha);
  let consultorioIdx = Number(consultorio);
  if (isNaN(consultorioIdx)) {
    consultorioIdx = NOMBRES_CONSULTORIOS.indexOf(String(consultorio));
    if (consultorioIdx === -1) consultorioIdx = 0;
  }

  return {
    id: String(id), consultorio: consultorioIdx, userId: String(userId),
    fecha: fechaStr, franja: Number(franja), duracion: Number(duracion),
    nota: String(nota || ""), tipo: String(tipo || "normal"),
    estado: String(estado || "confirmada").trim().toLowerCase(),
    version: rowVersion("reserva", row)
  };
}

// ── Idempotencia de operaciones de creación ─────────────────
function normalizarOperationId(value) {
  const operationId = String(value || "").trim();
  if (!operationId) return "";
  if (operationId.length < 16 || operationId.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(operationId)) {
    throw new Error("Identificador de operación inválido. Actualiza la app e intenta de nuevo.");
  }
  return operationId;
}

function hashOperacion(value) {
  const bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(value),
    Utilities.Charset.UTF_8
  );
  return bytes.map(byte => (byte < 0 ? byte + 256 : byte).toString(16).padStart(2, "0")).join("");
}

function ensureOperacionesSheet(ss) {
  const headers = ["operationId", "creadoEn", "userId", "accion", "tipo", "elementoId", "payloadHash", "estado", "actualizadoEn"];
  let sheet = ss.getSheetByName(SHEET_OPERACIONES);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_OPERACIONES);
    sheet.appendRow(headers);
  } else {
    const actual = sheet.getRange(1, 1, 1, headers.length).getValues()[0];
    for (let i = 0; i < headers.length; i++) {
      if (String(actual[i] || "").trim().toLowerCase() !== headers[i].toLowerCase()) {
        throw new Error("La hoja Operaciones ya existe con una estructura diferente. No se modificaron datos.");
      }
    }
  }
  return sheet;
}

function buscarFilaPorId(sheet, id) {
  if (!sheet || !id) return null;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(id)) return { fila: i + 1, row: data[i] };
  }
  return null;
}

function prepararOperacionCreacion(ss, body, user, accion, tipo, payload, prefijo) {
  const operationId = normalizarOperationId(body.operationId);
  if (!operationId) {
    return { ok: false, error: "Esta versión de la app necesita actualizarse antes de crear o copiar. Recarga la aplicación e intenta de nuevo." };
  }

  const payloadHash = hashOperacion(JSON.stringify(payload));
  const elementoId = `${prefijo}_OP_${hashOperacion(operationId).slice(0, 20)}`;
  const sheet = ensureOperacionesSheet(ss);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) !== operationId) continue;
    const mismoContexto = String(data[i][2]) === String(user.id) &&
      String(data[i][3]) === accion && String(data[i][4]) === tipo &&
      String(data[i][5]) === elementoId && String(data[i][6]) === payloadHash;
    if (!mismoContexto) {
      return { ok: false, error: "Ese identificador de operación ya fue usado para una acción diferente. Inicia la acción nuevamente." };
    }
    return { ok: true, legacy: false, operationId, elementoId, payloadHash, existente: true, fila: i + 1, estado: String(data[i][7] || "") };
  }
  return { ok: true, legacy: false, operationId, elementoId, payloadHash, existente: false, sheet };
}

function iniciarOperacionCreacion(ss, operacion, user, accion, tipo) {
  if (operacion.legacy || operacion.existente) return operacion;
  ensureAuditoriaOperationColumn(ensureAuditoriaSheet(ss));
  const sheet = operacion.sheet || ensureOperacionesSheet(ss);
  const now = new Date();
  sheet.appendRow([operacion.operationId, now, user.id, accion, tipo, operacion.elementoId, operacion.payloadHash, "pendiente", now]);
  operacion.existente = true;
  operacion.fila = sheet.getLastRow();
  return operacion;
}

function completarOperacionCreacion(ss, operacion) {
  if (operacion.legacy) return;
  try {
    const sheet = ensureOperacionesSheet(ss);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== operacion.operationId) continue;
      sheet.getRange(i + 1, 8, 1, 2).setValues([["completada", new Date()]]);
      limpiarOperacionesAntiguas(ss);
      return;
    }
  } catch (err) {}
}

function limpiarOperacionesAntiguas(ss) {
  try {
    const props = PropertiesService.getScriptProperties();
    const today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    if (props.getProperty("ultimaLimpiezaOperaciones") === today) return;
    props.setProperty("ultimaLimpiezaOperaciones", today);
    const sheet = ss.getSheetByName(SHEET_OPERACIONES);
    if (!sheet || sheet.getLastRow() < 2) return;
    const cutoff = Date.now() - OPERATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;
    const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues();
    for (let i = data.length - 1; i >= 0; i--) {
      const createdAt = data[i][1] instanceof Date ? data[i][1].getTime() : new Date(data[i][1]).getTime();
      if (String(data[i][7]) === "completada" && Number.isFinite(createdAt) && createdAt < cutoff) sheet.deleteRow(i + 2);
    }
  } catch (err) {}
}

// ── Auditoría ────────────────────────────────────────────────
function ensureAuditoriaSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_AUDITORIA);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_AUDITORIA);
    sheet.appendRow(["timestamp","userId","nombre","rol","accion","tipo","elementoId","resumen","antes","despues","operationId"]);
  }
  return sheet;
}

function ensureAuditoriaOperationColumn(sheet) {
  const header = String(sheet.getRange(1, 11).getValue() || "").trim();
  if (header && header.toLowerCase() !== "operationid") throw new Error("La columna 11 de Auditoria ya está ocupada.");
  if (!header) {
    const filas = Math.max(sheet.getLastRow() - 1, 0);
    const contieneDatos = filas > 0 && sheet.getRange(2, 11, filas, 1).getValues().some(row => String(row[0] || "").trim());
    if (contieneDatos) throw new Error("La columna 11 de Auditoria tiene datos sin encabezado. No se modificó la hoja.");
    sheet.getRange(1, 11).setValue("operationId");
  }
}

function auditoriaOperacionExiste(sheet, operationId) {
  if (!operationId || sheet.getLastRow() < 2) return false;
  ensureAuditoriaOperationColumn(sheet);
  const values = sheet.getRange(2, 11, sheet.getLastRow() - 1, 1).getValues();
  return values.some(row => String(row[0]) === operationId);
}

function registrarAuditoria(user, accion, tipo, elementoId, resumen, antes, despues, operationId) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ensureAuditoriaSheet(ss);
    const opId = String(operationId || "");
    if (opId) ensureAuditoriaOperationColumn(sheet);
    const nombre = getUserNameById(user.id) || user.id;
    const row = [
      new Date(),
      user.id,
      nombre,
      user.rol,
      accion,
      tipo,
      elementoId,
      resumen,
      antes ? JSON.stringify(antes) : "",
      despues ? JSON.stringify(despues) : ""
    ];
    if (opId) row.push(opId);
    sheet.appendRow(row);
    return true;
  } catch (err) {
    return false;
  }
}

function registrarAuditoriaUnaVez(user, accion, tipo, elementoId, resumen, antes, despues, operationId) {
  if (!operationId) return registrarAuditoria(user, accion, tipo, elementoId, resumen, antes, despues);
  try {
    const sheet = ensureAuditoriaSheet(SpreadsheetApp.getActiveSpreadsheet());
    if (auditoriaOperacionExiste(sheet, operationId)) return true;
  } catch (err) {
    return false;
  }
  return registrarAuditoria(user, accion, tipo, elementoId, resumen, antes, despues, operationId);
}

function getAuditoria(body, token) {
  const actor = actorAgendaVerificado(token);
  const verCaja = cajaAutorizada(actor);
  if (!actor.ok || !puedeVerAuditoria(actor.user)) return { ok: false, error: "Sin permiso", gestionaCobros: false };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureAuditoriaSheet(ss);

  const limit = Math.min(Math.max(Number(body.limit || 100), 1), 200);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { ok: true, eventos: [], gestionaCobros: verCaja };
  const startRow = Math.max(2, lastRow - limit + 1);
  const data = sheet.getRange(startRow, 1, lastRow - startRow + 1, 10).getValues();
  const eventos = data.reverse().filter(row=>row[5]!=="caja" || verCaja).map(row => ({
    timestamp: row[0] instanceof Date ? Utilities.formatDate(row[0], Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss") : String(row[0] || ""),
    userId: String(row[1] || ""),
    nombre: String(row[2] || row[1] || ""),
    rol: String(row[3] || ""),
    accion: String(row[4] || ""),
    tipo: String(row[5] || ""),
    elementoId: String(row[6] || ""),
    resumen: String(row[7] || ""),
    antes: String(row[8] || ""),
    despues: String(row[9] || "")
  }));
  return { ok: true, eventos, gestionaCobros: verCaja };
}

function reservaAuditFromRow(row) {
  if (!row) return null;
  const [id, consultorio, userId, fecha, franja, duracion, nota, activa, tipo, estado] = row;
  return {
    id: String(id || ""),
    consultorio: String(consultorio || ""),
    userId: String(userId || ""),
    profesional: getUserNameById(userId),
    fecha: fechaToString(fecha),
    franja: Number(franja),
    hora: franjaToHora(franja),
    duracion: Number(duracion),
    nota: String(nota || ""),
    activa: activa !== false && String(activa).toUpperCase() !== "FALSE",
    tipo: String(tipo || "normal"),
    estado: String(estado || "confirmada")
  };
}

function bloqueoAuditFromRow(row) {
  if (!row) return null;
  const [id, consultorio, franja, fecha, duracion, nota, activo, repeticion] = bloqueoRowCanonica(row);
  return {
    id: String(id || ""),
    consultorio: String(consultorio || ""),
    fecha: fechaToString(fecha),
    franja: Number(franja),
    hora: franjaToHora(franja),
    duracion: Number(duracion),
    nota: String(nota || ""),
    activo: activo !== false && String(activo).toUpperCase() !== "FALSE",
    repeticion: String(repeticion || "ninguna")
  };
}

function franjaToHora(franja) {
  const n = Number(franja);
  if (!Number.isFinite(n)) return String(franja || "");
  const h = 8 + Math.floor(n / 2);
  const m = n % 2 === 0 ? "00" : "30";
  return String(h).padStart(2, "0") + ":" + m;
}

function resumenReservaAudit(r) {
  if (!r) return "";
  return `${r.profesional || r.userId} · ${r.consultorio} · ${r.fecha} · ${r.hora}`;
}

function resumenEliminacionReservaAudit(r) {
  if (!r) return "";
  const paciente = r.nota ? ` · Paciente/nota: ${r.nota}` : "";
  return `eliminó reserva cancelada de ${r.profesional || r.userId}${paciente} · ${r.consultorio} · ${r.fecha} · ${r.hora} · estado previo: cancelada`;
}

function resumenBloqueoAudit(b) {
  if (!b) return "";
  return `${b.consultorio} · ${b.fecha} · ${b.hora}${b.nota ? " · " + b.nota : ""}`;
}

// ── Respaldos manuales ───────────────────────────────────────
function crearRespaldoManual(token) {
  return withWriteLock(function() {
    const user = getUserFromToken(token);
    if (!puedeCrearRespaldo(user)) return { ok: false, error: "Solo admin o socio" };

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmm");
    const hojas = [SHEET_RESERVAS, SHEET_BLOQUEOS, SHEET_USUARIOS, SHEET_AUDITORIA, SHEET_OPERACIONES, ...(user.rol==="admin"?[CAJA_HOJA]:[])];
    const creadas = [];
    const omitidas = [];

    hojas.forEach(nombre => {
      const source = ss.getSheetByName(nombre);
      if (!source) {
        omitidas.push(nombre);
        return;
      }
      const backupName = uniqueSheetName(ss, `Backup_${nombre}_${timestamp}`);
      source.copyTo(ss).setName(backupName);
      creadas.push(backupName);
    });

    const resumen = `creó respaldo manual de ${creadas.length} hojas: ${creadas.join(", ")}`;
    registrarAuditoria(user, "respaldo", "sistema", timestamp, resumen, null, { hojas: creadas, omitidas });
    return { ok: true, timestamp, hojas: creadas, omitidas };
  });
}

function uniqueSheetName(ss, baseName) {
  let name = baseName.slice(0, 99);
  let n = 2;
  while (ss.getSheetByName(name)) {
    const suffix = `_${n}`;
    name = baseName.slice(0, 99 - suffix.length) + suffix;
    n++;
  }
  return name;
}

function crearReserva(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    const { consultorio, fecha, franja, duracion, nota } = body;
    const destino = validarDestinoAgenda(actor, fecha, franja, duracion, consultorio, false);
    if (!destino.ok) return destino;
    if (user.rol === "asistente" && !body.targetUserId) return { ok: false, error: "Selecciona profesional" };
    const requestedUserId = (esRolOperativo(user) && body.targetUserId) ? body.targetUserId : user.id;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const payload = {
      consultorio: String(consultorio), fecha: fechaToString(fecha), franja: Number(franja),
      duracion: Number(duracion), nota: String(nota || ""), targetUserId: String(requestedUserId), tipo: String(body.tipo || "normal")
    };
    const operacion = prepararOperacionCreacion(ss, body, user, "crearReserva", "reserva", payload, "R");
    if (!operacion.ok) return operacion;
    const sheet = ss.getSheetByName(SHEET_RESERVAS);
    const yaCreada = buscarFilaPorId(sheet, operacion.elementoId);
    if (yaCreada) {
      const permiso = permisoReservaOriginal(actor, yaCreada.row);
      if (!permiso.ok) return permiso;
      if (!esRolOperativo(user) && String(yaCreada.row[2]) !== user.id) return { ok: false, error: "Sin permiso" };
      const despuesExistente = reservaAuditFromRow(yaCreada.row);
      registrarAuditoriaUnaVez(user, "crear", "reserva", operacion.elementoId, `creó reserva de ${resumenReservaAudit(despuesExistente)}`, null, despuesExistente, operacion.operationId);
      completarOperacionCreacion(ss, operacion);
      invalidateAgendaCache();
      return { ok: true, id: operacion.elementoId, idempotent: true };
    }

    const identidad = resolverUsuarioUnico(ss, requestedUserId, { rol: "profesional" });
    if (!identidad.ok) return identidad;
    const userId = identidad.usuario.id;

    if (estaBloquado(consultorio, fecha, franja, duracion)) return { ok: false, error: "Franja bloqueada" };
    if (hayConflicto(consultorio, fecha, franja, duracion, null)) return { ok: false, error: "Conflicto de horario" };

    const consultorioNombre = NOMBRES_CONSULTORIOS[Number(consultorio)] || String(consultorio);
    iniciarOperacionCreacion(ss, operacion, user, "crearReserva", "reserva");
    const id = operacion.elementoId;
    const row = [id, consultorioNombre, userId, fecha, franja, duracion, nota || "", true, body.tipo || "normal", "confirmada"];
    sheet.appendRow(row);
    const despues = reservaAuditFromRow(row);
    registrarAuditoriaUnaVez(user, "crear", "reserva", id, `creó reserva de ${resumenReservaAudit(despues)}`, null, despues, operacion.operationId);
    completarOperacionCreacion(ss, operacion);
    invalidateAgendaCache();
    return { ok: true, id };
  });
}

function editarReserva(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESERVAS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== String(body.id)) continue;
      const permiso = permisoReservaOriginal(actor, data[i]);
      if (!permiso.ok) return permiso;
      if (!esRolOperativo(user) && user.id !== String(data[i][2])) return { ok: false, error: "Sin permiso" };
      if (!rowActiva(data[i][7])) return conflictoActualizado("reserva");
      if (Number(data[i][5]) === Number(body.duracion) && String(data[i][6] || "") === String(body.nota || "")) {
        return { ok: true, idempotent: true, version: rowVersion("reserva", data[i]) };
      }
      if (!versionEsperadaCoincide(body, "reserva", data[i])) return conflictoActualizado("reserva");
      if (Number(body.duracion) !== Number(data[i][5])) {
        const destino = validarDestinoAgenda(actor, data[i][3], data[i][4], body.duracion, data[i][1], false);
        if (!destino.ok) return destino;
        if (estaBloquado(data[i][1], data[i][3], data[i][4], body.duracion)) return { ok: false, error: "Franja bloqueada" };
      }
      if (hayConflicto(data[i][1], data[i][3], data[i][4], body.duracion, body.id)) return { ok: false, error: "Conflicto de horario" };
      const antes = reservaAuditFromRow(data[i]);
      sheet.getRange(i + 1, 6).setValue(body.duracion);
      sheet.getRange(i + 1, 7).setValue(body.nota || "");
      const despues = reservaAuditFromRow([data[i][0],data[i][1],data[i][2],data[i][3],data[i][4],body.duracion,body.nota || "",data[i][7],data[i][8],data[i][9]]);
      registrarAuditoria(user, "editar", "reserva", String(body.id), `editó reserva de ${resumenReservaAudit(despues)}`, antes, despues);
      invalidateAgendaCache();
      return { ok: true, version: rowVersion("reserva", [data[i][0],data[i][1],data[i][2],data[i][3],data[i][4],body.duracion,body.nota || "",data[i][7],data[i][8],data[i][9]]) };
    }
    return conflictoActualizado("reserva");
  });
}

function cambiarEstado(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESERVAS);
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== String(body.id)) continue;
      const permiso = permisoReservaOriginal(actor, data[i]);
      if (!permiso.ok) return permiso;
      if (!rowActiva(data[i][7])) return conflictoActualizado("reserva");
      if (!["confirmada", "cancelada"].includes(body.estado)) return { ok: false, error: "Estado de reserva inválido." };
      const propietario = String(data[i][2]);
      // Admin puede cambiar cualquier estado. Asistente puede cancelar cualquiera. El dueño solo puede cancelar la suya.
      if (user.rol === "asistente") {
        if (body.estado !== "cancelada") return { ok: false, error: "Solo admin puede reconfirmar reservas" };
      } else if (user.rol !== "admin") {
        if (user.id !== propietario) return { ok: false, error: "Sin permiso" };
        if (body.estado !== "cancelada") return { ok: false, error: "Solo puedes cancelar tus propias reservas" };
      }
      const estadoActual = String(data[i][9] || "confirmada").trim().toLowerCase();
      const estadoSolicitado = String(body.estado || "").trim().toLowerCase();
      if (estadoActual === estadoSolicitado) {
        return { ok: true, idempotent: true, version: rowVersion("reserva", data[i]) };
      }
      if (!versionEsperadaCoincide(body, "reserva", data[i])) return conflictoActualizado("reserva");
      const antes = reservaAuditFromRow(data[i]);
      sheet.getRange(i + 1, 10).setValue(body.estado);
      const despues = reservaAuditFromRow([data[i][0],data[i][1],data[i][2],data[i][3],data[i][4],data[i][5],data[i][6],data[i][7],data[i][8],body.estado]);
      const accion = body.estado === "cancelada" ? "cancelar" : "reconfirmar";
      registrarAuditoria(user, accion, "reserva", String(body.id), `${accion === "cancelar" ? "canceló" : "reconfirmó"} reserva de ${resumenReservaAudit(despues)}`, antes, despues);
      invalidateAgendaCache();
      return { ok: true, version: rowVersion("reserva", [data[i][0],data[i][1],data[i][2],data[i][3],data[i][4],data[i][5],data[i][6],data[i][7],data[i][8],body.estado]) };
    }
    return conflictoActualizado("reserva");
  });
}

function moverReserva(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESERVAS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== String(body.id)) continue;
      const permiso = permisoReservaOriginal(actor, data[i]);
      if (!permiso.ok) return permiso;
      if (!esRolOperativo(user) && user.id !== String(data[i][2])) return { ok: false, error: "Sin permiso" };
      if (!rowActiva(data[i][7])) return conflictoActualizado("reserva");
      const dur = Number(data[i][5]);
      const destino = validarDestinoAgenda(actor, body.fecha, body.franja, dur, body.consultorio, false);
      if (!destino.ok) return destino;
      const consultorioNombre = NOMBRES_CONSULTORIOS[Number(body.consultorio)] || String(body.consultorio);
      const mismoDestino = normalizarConsultorioIndice(data[i][1]) === normalizarConsultorioIndice(consultorioNombre) &&
        fechaToString(data[i][3]) === fechaToString(body.fecha) && Number(data[i][4]) === Number(body.franja);
      if (mismoDestino) return { ok: true, idempotent: true, version: rowVersion("reserva", data[i]) };
      if (!versionEsperadaCoincide(body, "reserva", data[i])) return conflictoActualizado("reserva");
      if (estaBloquado(body.consultorio, body.fecha, body.franja, dur)) return { ok: false, error: "Franja bloqueada" };
      if (hayConflicto(body.consultorio, body.fecha, body.franja, dur, body.id)) return { ok: false, error: "Conflicto de horario" };
      const antes = reservaAuditFromRow(data[i]);
      sheet.getRange(i + 1, 2).setValue(consultorioNombre);
      sheet.getRange(i + 1, 4).setValue(body.fecha);
      sheet.getRange(i + 1, 5).setValue(body.franja);
      const despues = reservaAuditFromRow([data[i][0],consultorioNombre,data[i][2],body.fecha,body.franja,data[i][5],data[i][6],data[i][7],data[i][8],data[i][9]]);
      registrarAuditoria(user, "mover", "reserva", String(body.id), `movió reserva de ${resumenReservaAudit(antes)} → ${despues.consultorio} · ${despues.fecha} · ${despues.hora}`, antes, despues);
      invalidateAgendaCache();
      return { ok: true, version: rowVersion("reserva", [data[i][0],consultorioNombre,data[i][2],body.fecha,body.franja,data[i][5],data[i][6],data[i][7],data[i][8],data[i][9]]) };
    }
    return conflictoActualizado("reserva");
  });
}

function copiarReserva(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(SHEET_RESERVAS);
    const data = sheet.getDataRange().getValues();
    const original = data.slice(1).find(row => String(row[0]) === String(body.id));
    if (original) {
      const permiso = permisoReservaOriginal(actor, original);
      if (!permiso.ok) return permiso;
      const destino = validarDestinoAgenda(actor, body.fecha, body.franja, original[5], body.consultorio, false);
      if (!destino.ok) return destino;
    }
    const payload = {
      sourceId: String(body.id || ""), consultorio: String(body.consultorio),
      fecha: fechaToString(body.fecha), franja: Number(body.franja)
    };
    const operacion = prepararOperacionCreacion(ss, body, user, "copiarReserva", "reserva", payload, "R");
    if (!operacion.ok) return operacion;
    const yaCreada = buscarFilaPorId(sheet, operacion.elementoId);
    if (yaCreada) {
      const permiso = permisoReservaOriginal(actor, yaCreada.row);
      if (!permiso.ok) return permiso;
      if (!esRolOperativo(user) && String(yaCreada.row[2]) !== user.id) return { ok: false, error: "Sin permiso" };
      const source = data.find(row => String(row[0]) === String(body.id));
      const despuesExistente = reservaAuditFromRow(yaCreada.row);
      registrarAuditoriaUnaVez(user, "crear", "reserva", operacion.elementoId, `copió reserva de ${resumenReservaAudit(despuesExistente)}`, source ? reservaAuditFromRow(source) : null, despuesExistente, operacion.operationId);
      completarOperacionCreacion(ss, operacion);
      invalidateAgendaCache();
      return { ok: true, id: operacion.elementoId, idempotent: true };
    }

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== String(body.id)) continue;
      if (!rowActiva(data[i][7])) return conflictoActualizado("reserva");
      const [, , userId, , , duracion, nota, , tipo] = data[i];
      if (!esRolOperativo(user) && user.id !== String(userId)) return { ok: false, error: "Sin permiso" };
      const identidad = resolverUsuarioUnico(ss, userId, { rol: "profesional" });
      if (!identidad.ok) return { ok: false, error: `No se puede copiar esta reserva: ${identidad.error}` };
      const targetUserId = identidad.usuario.id;
      if (estaBloquado(body.consultorio, body.fecha, body.franja, duracion)) return { ok: false, error: "Franja bloqueada" };
      if (hayConflicto(body.consultorio, body.fecha, body.franja, duracion, null)) return { ok: false, error: "Conflicto de horario" };
      const consultorioNombre = NOMBRES_CONSULTORIOS[Number(body.consultorio)] || String(body.consultorio);
      iniciarOperacionCreacion(ss, operacion, user, "copiarReserva", "reserva");
      const newId = operacion.elementoId;
      const row = [newId, consultorioNombre, targetUserId, body.fecha, body.franja, duracion, nota || "", true, tipo || "normal", "confirmada"];
      sheet.appendRow(row);
      const despues = reservaAuditFromRow(row);
      registrarAuditoriaUnaVez(user, "crear", "reserva", newId, `copió reserva de ${resumenReservaAudit(despues)}`, reservaAuditFromRow(data[i]), despues, operacion.operationId);
      completarOperacionCreacion(ss, operacion);
      invalidateAgendaCache();
      return { ok: true, id: newId };
    }
    return { ok: false, error: "Reserva original no encontrada" };
  });
}

function eliminarReserva(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESERVAS);
    const data = sheet.getDataRange().getValues();

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) !== String(body.id)) continue;
      const permiso = permisoReservaOriginal(actor, data[i]);
      if (!permiso.ok) return permiso;
      const estado = String(data[i][9] || "confirmada").trim().toLowerCase();
      if (estado !== "cancelada") return { ok: false, error: "Solo se pueden eliminar reservas canceladas" };
      if (!puedeEliminarReservaCancelada(user)) return { ok: false, error: "Sin permiso para eliminar reservas canceladas" };
      if (!rowActiva(data[i][7])) return { ok: true, idempotent: true };
      if (!versionEsperadaCoincide(body, "reserva", data[i])) return conflictoActualizado("reserva");
      const antes = reservaAuditFromRow(data[i]);
      sheet.getRange(i + 1, 8).setValue(false);
      const despues = reservaAuditFromRow([data[i][0],data[i][1],data[i][2],data[i][3],data[i][4],data[i][5],data[i][6],false,data[i][8],data[i][9]]);
      registrarAuditoria(user, "eliminar", "reserva", String(body.id), resumenEliminacionReservaAudit(antes), antes, despues);
      invalidateAgendaCache();
      return { ok: true };
    }
    return conflictoActualizado("reserva");
  });
}

// ── Bloqueos ─────────────────────────────────────────────────
function getBloqueos() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ensureBloqueosSheet(ss);
  const data = sheet.getDataRange().getValues();
  const bloqueos = [];
  for (let i = 1; i < data.length; i++) {
    const bloqueo = bloqueoFromRow(data[i]);
    if (bloqueo) bloqueos.push(bloqueo);
  }
  return { ok: true, bloqueos, version: getAgendaCacheVersion() };
}

function ensureBloqueosSheet(ss) {
  let sheet = ss.getSheetByName(SHEET_BLOQUEOS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_BLOQUEOS);
    sheet.appendRow(["id","consultorio","franja","fecha","duracion","nota","activo","repeticion"]);
  }
  return sheet;
}

function bloqueoFromRow(row) {
  row = bloqueoRowCanonica(row);
  const [id, consultorio, franja, fecha, duracion, nota, activo, repeticion] = row;
  if (!id || activo === false || String(activo).toUpperCase() === "FALSE") return null;
  let consultorioIdx = consultorio === "todos" ? "todos" : Number(consultorio);
  if (typeof consultorioIdx === "number" && isNaN(consultorioIdx)) {
    consultorioIdx = NOMBRES_CONSULTORIOS.indexOf(String(consultorio));
  }
  return {
    id: String(id), consultorio: consultorioIdx, franja: Number(franja),
    fecha: fechaToString(fecha), duracion: Number(duracion), nota: String(nota || ""),
    repeticion: String(repeticion || "ninguna"),
    version: rowVersion("bloqueo", row)
  };
}

function bloqueoTieneOrdenAntiguo(row) {
  return esFechaValida(fechaToString(row[2])) && esFranjaValida(row[3]);
}

function bloqueoRowCanonica(row) {
  if (!bloqueoTieneOrdenAntiguo(row)) return row;
  const canonica = row.slice();
  canonica[2] = row[3];
  canonica[3] = row[2];
  return canonica;
}

function rowActiva(value) {
  return value !== false && String(value).toUpperCase() !== "FALSE";
}

function normalizarConsultorioBloqueo(consultorio) {
  return String(consultorio).toLowerCase() === "todos" ? "todos" : normalizarConsultorioIndice(consultorio);
}

function rowVersion(tipo, row) {
  if (tipo === "bloqueo") row = bloqueoRowCanonica(row);
  const values = tipo === "reserva"
    ? [String(row[0] || ""), normalizarConsultorioIndice(row[1]), String(row[2] || ""), fechaToString(row[3]), Number(row[4]), Number(row[5]), String(row[6] || ""), rowActiva(row[7]), String(row[8] || "normal"), String(row[9] || "confirmada").trim().toLowerCase()]
    : [String(row[0] || ""), normalizarConsultorioBloqueo(row[1]), Number(row[2]), fechaToString(row[3]), Number(row[4]), String(row[5] || ""), rowActiva(row[6]), String(row[7] || "ninguna")];
  const text = JSON.stringify(values);
  let hashA = 2166136261;
  let hashB = 5381;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    hashA = Math.imul(hashA ^ code, 16777619);
    hashB = Math.imul(hashB, 33) ^ code;
  }
  return (hashA >>> 0).toString(16).padStart(8, "0") + (hashB >>> 0).toString(16).padStart(8, "0");
}

function versionEsperadaCoincide(body, tipo, row) {
  return !body.expectedVersion || String(body.expectedVersion) === rowVersion(tipo, row);
}

function conflictoActualizado(tipo) {
  const nombre = tipo === "bloqueo" ? "bloqueo" : "reserva";
  return {
    ok: false,
    conflict: true,
    error: `Este ${nombre} fue modificado desde otro dispositivo. La agenda se actualizó.`
  };
}

function crearBloqueo(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    if (!puedeGestionarBloqueos(user)) return { ok: false, error: "Solo admin o asistente" };
    const destino = validarDestinoAgenda(actor, body.fecha, body.franja, body.duracion, body.consultorio, true);
    if (!destino.ok) return destino;

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ensureBloqueosSheet(ss);
    const consultorioVal = body.consultorio === "todos" ? "todos"
      : (NOMBRES_CONSULTORIOS[Number(body.consultorio)] || String(body.consultorio));
    const esCopia = String(body.operationKind || "") === "copiar";
    const original = esCopia ? buscarFilaPorId(sheet, body.sourceId) : null;
    if (original) {
      const permiso = permisoBloqueoOriginal(actor, original.row);
      if (!permiso.ok) return permiso;
    }
    const accionOperacion = esCopia ? "copiarBloqueo" : "crearBloqueo";
    const payload = {
      sourceId: esCopia ? String(body.sourceId || "") : "",
      consultorio: String(consultorioVal), fecha: fechaToString(body.fecha), franja: Number(body.franja),
      duracion: Number(body.duracion), nota: String(body.nota || ""), repeticion: String(body.repeticion || "ninguna")
    };
    const operacion = prepararOperacionCreacion(ss, body, user, accionOperacion, "bloqueo", payload, "B");
    if (!operacion.ok) return operacion;
    const yaCreado = buscarFilaPorId(sheet, operacion.elementoId);
    if (yaCreado) {
      const permiso = permisoBloqueoOriginal(actor, yaCreado.row);
      if (!permiso.ok) return permiso;
      const despuesExistente = bloqueoAuditFromRow(yaCreado.row);
      const resumen = esCopia ? `copió bloqueo · ${resumenBloqueoAudit(despuesExistente)}` : `creó bloqueo · ${resumenBloqueoAudit(despuesExistente)}`;
      registrarAuditoriaUnaVez(user, "crear", "bloqueo", operacion.elementoId, resumen, null, despuesExistente, operacion.operationId);
      completarOperacionCreacion(ss, operacion);
      invalidateAgendaCache();
      return { ok: true, id: operacion.elementoId, idempotent: true };
    }
    if (esCopia && (!original || !rowActiva(original.row[6]))) return { ok: false, error: "El bloqueo original ya no está disponible. Cópialo nuevamente." };

    iniciarOperacionCreacion(ss, operacion, user, accionOperacion, "bloqueo");
    const id = operacion.elementoId;
    const row = [id, consultorioVal, body.franja, body.fecha, body.duracion, body.nota || "", true, body.repeticion || "ninguna"];
    sheet.appendRow(row);
    const despues = bloqueoAuditFromRow(row);
    const resumen = esCopia ? `copió bloqueo · ${resumenBloqueoAudit(despues)}` : `creó bloqueo · ${resumenBloqueoAudit(despues)}`;
    registrarAuditoriaUnaVez(user, "crear", "bloqueo", id, resumen, null, despues, operacion.operationId);
    completarOperacionCreacion(ss, operacion);
    invalidateAgendaCache();
    return { ok: true, id };
  });
}

function eliminarBloqueo(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    if (!puedeGestionarBloqueos(user)) return { ok: false, error: "Solo admin o asistente" };
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_BLOQUEOS);
    if (!sheet) return { ok: false, error: "No existe hoja de bloqueos" };
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(body.id)) {
        const permiso = permisoBloqueoOriginal(actor, data[i]);
        if (!permiso.ok) return permiso;
        if (!rowActiva(data[i][6])) return { ok: true, idempotent: true };
        if (!versionEsperadaCoincide(body, "bloqueo", data[i])) return conflictoActualizado("bloqueo");
        const antes = bloqueoAuditFromRow(data[i]);
        sheet.getRange(i + 1, 7).setValue(false);
        const despues = bloqueoAuditFromRow([data[i][0],data[i][1],data[i][2],data[i][3],data[i][4],data[i][5],false,data[i][7]]);
        registrarAuditoria(user, "eliminar", "bloqueo", String(body.id), `eliminó bloqueo · ${resumenBloqueoAudit(antes)}`, antes, despues);
        invalidateAgendaCache();
        return { ok: true };
      }
    }
    return conflictoActualizado("bloqueo");
  });
}

function moverBloqueo(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    if (!puedeGestionarBloqueos(user)) return { ok: false, error: "Solo admin o asistente" };
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_BLOQUEOS);
    if (!sheet) return { ok: false, error: "No existe hoja de bloqueos" };
    const data = sheet.getDataRange().getValues();
    const consultorioVal = body.consultorio === "todos" ? "todos"
      : (NOMBRES_CONSULTORIOS[Number(body.consultorio)] || String(body.consultorio));

    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0]) === String(body.id)) {
        const permiso = permisoBloqueoOriginal(actor, data[i]);
        if (!permiso.ok) return permiso;
        const anterior = bloqueoRowCanonica(data[i]);
        const destino = validarDestinoAgenda(actor, body.fecha, body.franja, anterior[4], body.consultorio, true);
        if (!destino.ok) return destino;
        if (!rowActiva(data[i][6])) return conflictoActualizado("bloqueo");
        const mismoDestino = normalizarConsultorioBloqueo(data[i][1]) === normalizarConsultorioBloqueo(consultorioVal) &&
          fechaToString(anterior[3]) === fechaToString(body.fecha) && Number(anterior[2]) === Number(body.franja);
        if (mismoDestino) return { ok: true, idempotent: true, id: String(body.id), version: rowVersion("bloqueo", data[i]) };
        if (!versionEsperadaCoincide(body, "bloqueo", data[i])) return conflictoActualizado("bloqueo");
        const antes = bloqueoAuditFromRow(data[i]);
        sheet.getRange(i + 1, 2).setValue(consultorioVal);
        const antiguo = bloqueoTieneOrdenAntiguo(data[i]);
        sheet.getRange(i + 1, antiguo ? 4 : 3).setValue(body.franja);
        sheet.getRange(i + 1, antiguo ? 3 : 4).setValue(body.fecha);
        const despues = bloqueoAuditFromRow([data[i][0],consultorioVal,body.franja,body.fecha,data[i][4],data[i][5],data[i][6],data[i][7]]);
        registrarAuditoria(user, "mover", "bloqueo", String(body.id), `movió bloqueo · ${resumenBloqueoAudit(antes)} → ${despues.consultorio} · ${despues.fecha} · ${despues.hora}`, antes, despues);
        invalidateAgendaCache();
        return { ok: true, id: String(body.id), version: rowVersion("bloqueo", [data[i][0],consultorioVal,body.franja,body.fecha,data[i][4],data[i][5],data[i][6],data[i][7]]) };
      }
    }
    return conflictoActualizado("bloqueo");
  });
}

// ── Verificación preventiva de integridad (solo lectura) ─────
function verificarIntegridad(token) {
  const user = getUserFromToken(token);
  if (user.rol !== "admin") return { ok: false, error: "Solo un administrador puede verificar la integridad de los datos." };

  const cache = CacheService.getScriptCache();
  const guardKey = "verificacion_integridad_en_curso";
  try {
    if (cache.get(guardKey)) {
      return { ok: false, busy: true, error: "Ya hay una verificación en curso. Espera un momento e intenta de nuevo." };
    }
    cache.put(guardKey, "1", 120);
  } catch (err) {}

  try {
    const startedAt = Date.now();
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const hojas = { [SHEET_USUARIOS]: leerHojaIntegridad(ss, SHEET_USUARIOS) };
    const administradores = hojas[SHEET_USUARIOS].filas.filter(item =>
      String(item.values[0] || "").trim() === user.id &&
      String(item.values[2] || "").trim().toLowerCase() === "admin" &&
      usuarioEstaActivo(item.values[5])
    );
    if (administradores.length !== 1) {
      return { ok: false, error: "Tu cuenta no tiene autorización administrativa vigente para ejecutar esta verificación." };
    }
    [SHEET_RESERVAS, SHEET_BLOQUEOS, SHEET_AUDITORIA, SHEET_OPERACIONES].forEach(nombre => {
      hojas[nombre] = leerHojaIntegridad(ss, nombre);
    });

    const informe = crearInformeIntegridad(hojas);
    const usuarios = verificarUsuariosIntegridad(informe, hojas[SHEET_USUARIOS]);
    const reservas = verificarReservasIntegridad(informe, hojas[SHEET_RESERVAS], usuarios);
    const bloqueos = verificarBloqueosIntegridad(informe, hojas[SHEET_BLOQUEOS]);
    const auditoria = verificarAuditoriaIntegridad(informe, hojas[SHEET_AUDITORIA], usuarios, reservas, bloqueos);
    verificarOperacionesIntegridad(informe, hojas[SHEET_OPERACIONES], usuarios, reservas, bloqueos, auditoria);
    verificarCrucesAgendaIntegridad(informe, reservas.validasActivas, bloqueos.validosActivos);

    informe.resumen.total = informe.resumen.critico + informe.resumen.advertencia + informe.resumen.informativo;
    informe.hallazgosOmitidos = Math.max(0, informe.resumen.total - informe.hallazgos.length);
    informe.duracionMs = Date.now() - startedAt;
    return informe;
  } finally {
    try { cache.remove(guardKey); } catch (err) {}
  }
}

function leerHojaIntegridad(ss, nombre) {
  const sheet = ss.getSheetByName(nombre);
  if (!sheet) return { nombre, existe: false, encabezados: [], filas: [] };
  const data = sheet.getDataRange().getValues();
  return {
    nombre,
    existe: true,
    encabezados: data.length ? data[0] : [],
    filas: data.slice(1).map((values, index) => ({ fila: index + 2, values }))
      .filter(item => item.values.some(value => String(value === null || typeof value === "undefined" ? "" : value).trim()))
  };
}

function crearInformeIntegridad(hojas) {
  const revisados = {};
  let totalRegistros = 0;
  Object.keys(hojas).forEach(nombre => {
    revisados[nombre] = hojas[nombre].filas.length;
    totalRegistros += hojas[nombre].filas.length;
  });
  return {
    ok: true,
    generadoEn: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss"),
    totalRegistros,
    revisados,
    resumen: { critico: 0, advertencia: 0, informativo: 0, total: 0 },
    hallazgos: [],
    hallazgosOmitidos: 0
  };
}

function agregarHallazgoIntegridad(informe, severidad, hoja, fila, id, regla, mensaje) {
  informe.resumen[severidad]++;
  if (informe.hallazgos.length >= INTEGRITY_DETAIL_LIMIT) return;
  informe.hallazgos.push({
    severidad,
    hoja,
    fila: fila || null,
    id: String(id || ""),
    regla,
    mensaje
  });
}

function agruparIntegridad(map, key, item) {
  if (!key) return;
  if (!map[key]) map[key] = [];
  map[key].push(item);
}

function registrarGruposIntegridad(informe, map, severidad, hoja, regla, mensaje) {
  Object.keys(map).forEach(key => {
    const items = map[key];
    if (items.length < 2) return;
    agregarHallazgoIntegridad(
      informe,
      severidad,
      hoja,
      items[0].fila,
      items[0].id,
      regla,
      `${mensaje}. Filas: ${items.map(item => item.fila).join(", ")}.`
    );
  });
}

function validarEncabezadosIntegridad(informe, hoja, esperados, opcionalesDesde) {
  if (!hoja.existe) return;
  esperados.forEach((esperado, index) => {
    const actual = normalizarNombre(hoja.encabezados[index]);
    if (!actual && Number.isInteger(opcionalesDesde) && index >= opcionalesDesde) return;
    const aliases = Array.isArray(esperado) ? esperado : [esperado];
    if (!aliases.map(normalizarNombre).includes(actual)) {
      agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, 1, "", "encabezado_inesperado", `La columna ${index + 1} tiene un encabezado inesperado.`);
    }
  });
}

function fechaMsIntegridad(value) {
  if (value instanceof Date) return value.getTime();
  const text = String(value || "").trim();
  if (!text) return NaN;
  return new Date(text.replace(" ", "T")).getTime();
}

function verificarUsuariosIntegridad(informe, hoja) {
  const indice = { porId: {}, porNombre: {}, porCorreo: {}, ids: {} };
  if (!hoja.existe) {
    agregarHallazgoIntegridad(informe, "critico", SHEET_USUARIOS, null, "", "hoja_faltante", "No existe la hoja Usuarios.");
    return indice;
  }
  validarEncabezadosIntegridad(informe, hoja, [["id", "userid", "usuario"], "nombre", "rol", ["contraseña", "password", "clave"], ["correo", "email"], ["activo", "activa"]], 4);

  hoja.filas.forEach(item => {
    const row = item.values;
    const usuario = {
      fila: item.fila,
      id: String(row[0] || "").trim(),
      nombre: String(row[1] || "").trim(),
      rol: String(row[2] || "").trim().toLowerCase(),
      tieneCredencial: !!String(row[3] || "").trim(),
      correoKey: normalizarCorreo(row[4]),
      activo: usuarioEstaActivo(row[5])
    };
    usuario.idKey = normalizarUserId(usuario.id);
    usuario.nombreKey = normalizarNombre(usuario.nombre);
    if (!usuario.id) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, "", "usuario_id_faltante", "Usuario sin identificador.");
    if (!usuario.nombre) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, usuario.id, "usuario_nombre_faltante", "Usuario sin nombre visible.");
    if (!ROLES_USUARIO.includes(usuario.rol)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, usuario.id, "usuario_rol_invalido", "Rol de usuario desconocido.");
    if (!usuario.tieneCredencial) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, usuario.id, "usuario_credencial_faltante", "Credencial de acceso faltante.");
    agruparIntegridad(indice.porId, usuario.idKey, usuario);
    agruparIntegridad(indice.porNombre, usuario.nombreKey, usuario);
    agruparIntegridad(indice.porCorreo, usuario.correoKey, usuario);
    if (usuario.id) indice.ids[usuario.id] = true;
  });

  registrarGruposIntegridad(informe, indice.porId, "critico", hoja.nombre, "usuario_id_duplicado", "Identificador de usuario repetido");
  registrarGruposIntegridad(informe, indice.porCorreo, "critico", hoja.nombre, "usuario_correo_duplicado", "Correo de acceso repetido");
  registrarGruposIntegridad(informe, indice.porNombre, "advertencia", hoja.nombre, "usuario_nombre_repetido", "Nombre visible repetido; puede corresponder a personas diferentes");
  return indice;
}

function verificarReservasIntegridad(informe, hoja, usuarios) {
  const result = { porId: {}, ids: {}, validasActivas: [] };
  if (!hoja.existe) {
    agregarHallazgoIntegridad(informe, "critico", SHEET_RESERVAS, null, "", "hoja_faltante", "No existe la hoja Reservas.");
    return result;
  }
  validarEncabezadosIntegridad(informe, hoja, ["id", "consultorio", ["userid", "usuario", "profesional"], "fecha", "franja", "duracion", "nota", ["activa", "activo"], "tipo", "estado"]);
  const duplicados = {};

  hoja.filas.forEach(item => {
    const row = item.values;
    const consultorioRaw = String(row[1] === null || typeof row[1] === "undefined" ? "" : row[1]).trim();
    const franjaRaw = String(row[4] === null || typeof row[4] === "undefined" ? "" : row[4]).trim();
    const duracionRaw = String(row[5] === null || typeof row[5] === "undefined" ? "" : row[5]).trim();
    const reserva = {
      fila: item.fila,
      id: String(row[0] || "").trim(),
      consultorio: normalizarConsultorioIndice(row[1]),
      userId: String(row[2] || "").trim(),
      fecha: fechaToString(row[3]),
      franja: Number(row[4]),
      duracion: Number(row[5]),
      activa: rowActiva(row[7]),
      tipo: String(row[8] || "normal").trim().toLowerCase(),
      estado: String(row[9] || "confirmada").trim().toLowerCase()
    };
    let valida = true;
    if (!reserva.id) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, "", "reserva_id_faltante", "Reserva sin identificador."); }
    if (!consultorioRaw) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_consultorio_faltante", "Reserva sin consultorio."); }
    else if (reserva.consultorio < 0 || reserva.consultorio >= NOMBRES_CONSULTORIOS.length) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_consultorio_invalido", "Consultorio inexistente."); }
    if (!esFechaValida(reserva.fecha)) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_fecha_invalida", "Fecha inválida."); }
    if (!franjaRaw || !esFranjaValida(reserva.franja)) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_hora_invalida", "Hora inicial faltante o inválida."); }
    if (!duracionRaw || !esDuracionValida(reserva.duracion, reserva.franja)) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_duracion_invalida", "La hora final es inválida o no es posterior a la inicial."); }
    if (!reserva.userId) {
      valida = false;
      agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_profesional_faltante", "Reserva sin identificador de profesional.");
    } else {
      const matches = usuarios.porId[normalizarUserId(reserva.userId)] || [];
      if (!matches.length) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_profesional_inexistente", `Profesional inexistente: ${reserva.userId}.`); }
      else if (matches.length > 1) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_profesional_ambiguo", `El identificador ${reserva.userId} corresponde a varios usuarios.`); }
      else if (matches[0].rol !== "profesional") { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_rol_invalido", `El usuario ${reserva.userId} no tiene rol profesional.`); }
      else if (matches[0].id !== reserva.userId) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, reserva.id, "reserva_id_no_canonico", `El ID ${reserva.userId} difiere en mayúsculas/minúsculas del usuario registrado.`);
    }
    if (!["confirmada", "cancelada"].includes(reserva.estado)) { valida = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, reserva.id, "reserva_estado_invalido", "Estado de reserva desconocido."); }
    if (!["normal", "preestablecida"].includes(reserva.tipo)) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, reserva.id, "reserva_tipo_desconocido", "Tipo de reserva desconocido.");
    if (esFechaValida(reserva.fecha) && esFranjaValida(reserva.franja) && esDuracionValida(reserva.duracion, reserva.franja)) {
      const horario = validarHorarioAgenda(reserva.fecha, reserva.franja, reserva.duracion, reserva.consultorio, false);
      if (!horario.ok) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, reserva.id, "reserva_fuera_horario", "Registro anterior incompatible con las jornadas actuales; conserva su horario original y requiere revisión manual.");
    }
    agruparIntegridad(result.porId, reserva.id, reserva);
    if (reserva.id) result.ids[reserva.id] = true;
    if (valida && reserva.activa && reserva.estado !== "cancelada") {
      result.validasActivas.push(reserva);
      agruparIntegridad(duplicados, [reserva.userId, reserva.consultorio, reserva.fecha, reserva.franja, reserva.duracion].join("|"), reserva);
    }
  });

  registrarGruposIntegridad(informe, result.porId, "critico", hoja.nombre, "reserva_id_duplicado", "Identificador de reserva repetido");
  registrarGruposIntegridad(informe, duplicados, "advertencia", hoja.nombre, "reserva_posible_duplicado", "Posible reserva duplicada con profesional, consultorio y horario iguales");
  verificarSolapamientosReservasIntegridad(informe, result.validasActivas);
  return result;
}

function verificarSolapamientosReservasIntegridad(informe, reservas) {
  const grupos = {};
  reservas.forEach(reserva => agruparIntegridad(grupos, `${reserva.consultorio}|${reserva.fecha}`, reserva));
  Object.keys(grupos).forEach(key => {
    const items = grupos[key].sort((a, b) => a.franja - b.franja);
    for (let i = 0; i < items.length; i++) {
      const finA = items[i].franja * 30 + items[i].duracion;
      for (let j = i + 1; j < items.length && items[j].franja * 30 < finA; j++) {
        const misma = items[i].userId === items[j].userId && items[i].franja === items[j].franja && items[i].duracion === items[j].duracion;
        if (!misma) agregarHallazgoIntegridad(informe, "advertencia", SHEET_RESERVAS, items[i].fila, items[i].id, "reserva_solapada", `Se solapa con la reserva ${items[j].id || "sin ID"} de la fila ${items[j].fila} en el mismo consultorio.`);
      }
    }
  });
}

function verificarBloqueosIntegridad(informe, hoja) {
  const result = { porId: {}, ids: {}, validosActivos: [] };
  if (!hoja.existe) {
    agregarHallazgoIntegridad(informe, "advertencia", SHEET_BLOQUEOS, null, "", "hoja_faltante", "No existe la hoja Bloqueos.");
    return result;
  }
  validarEncabezadosIntegridad(informe, hoja, ["id", "consultorio", "franja", "fecha", "duracion", "nota", ["activo", "activa"], "repeticion"]);
  const duplicados = {};
  hoja.filas.forEach(item => {
    const row = bloqueoRowCanonica(item.values);
    if (bloqueoTieneOrdenAntiguo(item.values)) agregarHallazgoIntegridad(informe, "informativo", hoja.nombre, item.fila, row[0], "bloqueo_orden_antiguo", "Formato antiguo de fecha/franja reconocido sin modificar la fila.");
    const consultorioRaw = String(row[1] === null || typeof row[1] === "undefined" ? "" : row[1]).trim();
    const franjaRaw = String(row[2] === null || typeof row[2] === "undefined" ? "" : row[2]).trim();
    const duracionRaw = String(row[4] === null || typeof row[4] === "undefined" ? "" : row[4]).trim();
    const bloqueo = {
      fila: item.fila,
      id: String(row[0] || "").trim(),
      consultorio: consultorioRaw.toLowerCase() === "todos" ? "todos" : normalizarConsultorioIndice(row[1]),
      fecha: fechaToString(row[3]),
      franja: Number(row[2]),
      duracion: Number(row[4]),
      activo: rowActiva(row[6]),
      repeticion: String(row[7] || "ninguna").trim().toLowerCase()
    };
    let valido = true;
    if (!bloqueo.id) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, "", "bloqueo_id_faltante", "Bloqueo sin identificador."); }
    if (!consultorioRaw) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, bloqueo.id, "bloqueo_consultorio_faltante", "Bloqueo sin consultorio."); }
    else if (bloqueo.consultorio !== "todos" && (bloqueo.consultorio < 0 || bloqueo.consultorio >= NOMBRES_CONSULTORIOS.length)) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, bloqueo.id, "bloqueo_consultorio_invalido", "Consultorio de bloqueo inexistente."); }
    if (!esFechaValida(bloqueo.fecha)) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, bloqueo.id, "bloqueo_fecha_invalida", "Fecha de bloqueo inválida."); }
    if (!franjaRaw || !esFranjaValida(bloqueo.franja)) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, bloqueo.id, "bloqueo_hora_invalida", "Hora inicial de bloqueo faltante o inválida."); }
    if (!duracionRaw || !esDuracionValida(bloqueo.duracion, bloqueo.franja)) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, bloqueo.id, "bloqueo_duracion_invalida", "La hora final del bloqueo es inválida o no es posterior a la inicial."); }
    if (!["ninguna", "semanal"].includes(bloqueo.repeticion)) { valido = false; agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, bloqueo.id, "bloqueo_repeticion_invalida", "Repetición de bloqueo desconocida."); }
    agruparIntegridad(result.porId, bloqueo.id, bloqueo);
    if (bloqueo.id) result.ids[bloqueo.id] = true;
    if (valido && bloqueo.activo) {
      result.validosActivos.push(bloqueo);
      agruparIntegridad(duplicados, [bloqueo.consultorio, bloqueo.fecha, bloqueo.franja, bloqueo.duracion, bloqueo.repeticion].join("|"), bloqueo);
    }
  });
  registrarGruposIntegridad(informe, result.porId, "critico", hoja.nombre, "bloqueo_id_duplicado", "Identificador de bloqueo repetido");
  registrarGruposIntegridad(informe, duplicados, "advertencia", hoja.nombre, "bloqueo_duplicado", "Posible bloqueo duplicado");
  verificarSolapamientosBloqueosIntegridad(informe, result.validosActivos);
  return result;
}

function bloqueosCoincidenEnFechaIntegridad(a, b) {
  if (a.repeticion === "ninguna" && b.repeticion === "ninguna") return a.fecha === b.fecha;
  const diaA = parseFechaLocal(a.fecha).getDay();
  const diaB = parseFechaLocal(b.fecha).getDay();
  if (a.repeticion === "semanal" && b.repeticion === "semanal") return diaA === diaB;
  return diaA === diaB;
}

function verificarSolapamientosBloqueosIntegridad(informe, bloqueos) {
  for (let i = 0; i < bloqueos.length; i++) {
    for (let j = i + 1; j < bloqueos.length; j++) {
      const a = bloqueos[i], b = bloqueos[j];
      const mismoConsultorio = a.consultorio === "todos" || b.consultorio === "todos" || a.consultorio === b.consultorio;
      const solapaHora = a.franja * 30 < b.franja * 30 + b.duracion && a.franja * 30 + a.duracion > b.franja * 30;
      const exacto = a.consultorio === b.consultorio && a.fecha === b.fecha && a.franja === b.franja && a.duracion === b.duracion && a.repeticion === b.repeticion;
      if (mismoConsultorio && solapaHora && bloqueosCoincidenEnFechaIntegridad(a, b) && !exacto) {
        agregarHallazgoIntegridad(informe, "advertencia", SHEET_BLOQUEOS, a.fila, a.id, "bloqueo_solapado", `Se solapa con el bloqueo ${b.id || "sin ID"} de la fila ${b.fila}.`);
      }
    }
  }
}

function verificarAuditoriaIntegridad(informe, hoja, usuarios, reservas, bloqueos) {
  const result = { porOperacion: {} };
  if (!hoja.existe) {
    agregarHallazgoIntegridad(informe, "advertencia", SHEET_AUDITORIA, null, "", "hoja_faltante", "No existe la hoja Auditoria.");
    return result;
  }
  validarEncabezadosIntegridad(informe, hoja, ["timestamp", ["userid", "usuario"], "nombre", "rol", "accion", "tipo", ["elementoid", "id"], "resumen", "antes", "despues", "operationid"], 10);
  const acciones = ["crear", "editar", "mover", "cancelar", "reconfirmar", "eliminar", "respaldo", "activar", "desactivar"];
  const tipos = ["reserva", "bloqueo", "usuario", "sistema", "caja"];
  const duplicadosSinOperacion = {};
  const recienteDesde = Date.now() - INTEGRITY_RECENT_AUDIT_DAYS * 24 * 60 * 60 * 1000;

  hoja.filas.forEach(item => {
    const row = item.values;
    const timestampMs = fechaMsIntegridad(row[0]);
    const userId = String(row[1] || "").trim();
    const rol = String(row[3] || "").trim().toLowerCase();
    const accion = String(row[4] || "").trim().toLowerCase();
    const tipo = String(row[5] || "").trim().toLowerCase();
    const elementoId = String(row[6] || "").trim();
    const operationId = String(row[10] || "").trim();
    const reciente = Number.isFinite(timestampMs) && timestampMs >= recienteDesde;
    const severidadHistorica = reciente ? "critico" : "informativo";
    if (!Number.isFinite(timestampMs)) agregarHallazgoIntegridad(informe, severidadHistorica, hoja.nombre, item.fila, elementoId, "auditoria_timestamp_invalido", "Evento con fecha y hora inválidas.");
    if (!acciones.includes(accion)) agregarHallazgoIntegridad(informe, severidadHistorica, hoja.nombre, item.fila, elementoId, "auditoria_accion_invalida", "Evento con acción desconocida.");
    if (!tipos.includes(tipo)) agregarHallazgoIntegridad(informe, severidadHistorica, hoja.nombre, item.fila, elementoId, "auditoria_tipo_invalido", "Evento con tipo desconocido.");
    if (!elementoId) agregarHallazgoIntegridad(informe, severidadHistorica, hoja.nombre, item.fila, "", "auditoria_elemento_faltante", "Evento sin identificador de elemento.");
    if (rol && !ROLES_USUARIO.includes(rol)) agregarHallazgoIntegridad(informe, reciente ? "advertencia" : "informativo", hoja.nombre, item.fila, elementoId, "auditoria_rol_invalido", "Evento con rol desconocido.");
    if (reciente && userId && !(usuarios.porId[normalizarUserId(userId)] || []).length) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, elementoId, "auditoria_usuario_inexistente", `El autor ${userId} ya no existe en Usuarios.`);

    if (reciente && elementoId && accion !== "eliminar") {
      const existe = tipo === "reserva" ? !!reservas.ids[elementoId]
        : tipo === "bloqueo" ? !!bloqueos.ids[elementoId]
          : tipo === "usuario" ? !!(usuarios.porId[normalizarUserId(elementoId)] || []).length
            : true;
      if (!existe) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, elementoId, "auditoria_elemento_inexistente", "Evento reciente apunta a un elemento que no existe. Las eliminaciones legítimas se excluyen de esta regla.");
    }
    if (operationId) agruparIntegridad(result.porOperacion, operationId, { fila: item.fila, id: elementoId, accion, tipo });
    else agruparIntegridad(duplicadosSinOperacion, [String(row[0]), userId, accion, tipo, elementoId].join("|"), { fila: item.fila, id: elementoId });
  });

  Object.keys(result.porOperacion).forEach(operationId => {
    const items = result.porOperacion[operationId];
    if (items.length > 1) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, items[0].fila, items[0].id, "auditoria_operacion_duplicada", `La operación ${operationId} generó ${items.length} eventos. Filas: ${items.map(item => item.fila).join(", ")}.`);
  });
  registrarGruposIntegridad(informe, duplicadosSinOperacion, "advertencia", hoja.nombre, "auditoria_evento_duplicado", "Posible evento duplicado sin identificador de operación");
  return result;
}

function verificarOperacionesIntegridad(informe, hoja, usuarios, reservas, bloqueos, auditoria) {
  if (!hoja.existe) {
    agregarHallazgoIntegridad(informe, "advertencia", SHEET_OPERACIONES, null, "", "hoja_faltante", "No existe la hoja Operaciones; los registros históricos pueden ser anteriores a la idempotencia.");
    return;
  }
  validarEncabezadosIntegridad(informe, hoja, ["operationid", "creadoen", ["userid", "usuario"], "accion", "tipo", ["elementoid", "id"], "payloadhash", "estado", "actualizadoen"]);
  const porOperacion = {};
  const porElemento = {};
  const acciones = ["crearReserva", "copiarReserva", "crearBloqueo", "copiarBloqueo"];
  hoja.filas.forEach(item => {
    const row = item.values;
    const operationId = String(row[0] || "").trim();
    const creadoMs = fechaMsIntegridad(row[1]);
    const userId = String(row[2] || "").trim();
    const accion = String(row[3] || "").trim();
    const tipo = String(row[4] || "").trim().toLowerCase();
    const elementoId = String(row[5] || "").trim();
    const payloadHash = String(row[6] || "").trim();
    const estado = String(row[7] || "").trim().toLowerCase();
    const actualizadoMs = fechaMsIntegridad(row[8]);
    const op = { fila: item.fila, id: elementoId, operationId, accion, tipo, estado };
    if (!operationId || operationId.length < 16 || operationId.length > 120 || !/^[A-Za-z0-9._:-]+$/.test(operationId)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_id_invalido", "Identificador de operación faltante o inválido.");
    if (!Number.isFinite(creadoMs) || !Number.isFinite(actualizadoMs)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_fecha_invalida", "Operación con fecha de creación o actualización inválida.");
    if (!userId) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_usuario_faltante", "Operación sin usuario.");
    else if (!(usuarios.porId[normalizarUserId(userId)] || []).length) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, elementoId, "operacion_usuario_inexistente", `El usuario ${userId} no existe actualmente.`);
    if (!acciones.includes(accion)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_accion_invalida", "Acción idempotente desconocida.");
    if (!["reserva", "bloqueo"].includes(tipo)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_tipo_invalido", "Tipo de operación desconocido.");
    if ((accion.endsWith("Reserva") && tipo !== "reserva") || (accion.endsWith("Bloqueo") && tipo !== "bloqueo")) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_tipo_inconsistente", "La acción y el tipo de la operación no coinciden.");
    if (!elementoId) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, "", "operacion_elemento_faltante", "Operación sin identificador del elemento creado.");
    if (!/^[a-f0-9]{64}$/i.test(payloadHash)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_hash_invalido", "Huella de operación faltante o inválida.");
    if (!["pendiente", "completada"].includes(estado)) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_estado_invalido", "Estado de operación desconocido.");
    if (estado === "pendiente" && Number.isFinite(creadoMs) && Date.now() - creadoMs > 10 * 60 * 1000) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, elementoId, "operacion_pendiente_antigua", "Operación pendiente desde hace más de 10 minutos.");
    if (estado === "completada") {
      const existe = tipo === "reserva" ? !!reservas.ids[elementoId] : tipo === "bloqueo" ? !!bloqueos.ids[elementoId] : false;
      if (!existe) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, item.fila, elementoId, "operacion_elemento_inexistente", "Operación completada sin el elemento correspondiente.");
      const eventos = auditoria.porOperacion[operationId] || [];
      if (!eventos.length) agregarHallazgoIntegridad(informe, "advertencia", hoja.nombre, item.fila, elementoId, "operacion_sin_auditoria", "Operación completada sin evento de Actividad asociado.");
    }
    agruparIntegridad(porOperacion, operationId, op);
    agruparIntegridad(porElemento, elementoId, op);
  });

  Object.keys(porOperacion).forEach(operationId => {
    const items = porOperacion[operationId];
    if (items.length < 2) return;
    const elementos = [...new Set(items.map(item => item.id))];
    agregarHallazgoIntegridad(informe, "critico", hoja.nombre, items[0].fila, items[0].id, "operacion_id_duplicado", elementos.length > 1
      ? `La operación ${operationId} está asociada a elementos diferentes. Filas: ${items.map(item => item.fila).join(", ")}.`
      : `La operación ${operationId} está registrada más de una vez. Filas: ${items.map(item => item.fila).join(", ")}.`);
  });
  Object.keys(porElemento).forEach(elementoId => {
    const items = porElemento[elementoId];
    const operaciones = [...new Set(items.map(item => item.operationId).filter(Boolean))];
    if (operaciones.length > 1) agregarHallazgoIntegridad(informe, "critico", hoja.nombre, items[0].fila, elementoId, "elemento_operaciones_multiples", "El mismo elemento está asociado a identificadores de operación diferentes.");
  });
}

function verificarCrucesAgendaIntegridad(informe, reservas, bloqueos) {
  reservas.forEach(reserva => {
    bloqueos.forEach(bloqueo => {
      const mismoConsultorio = bloqueo.consultorio === "todos" || bloqueo.consultorio === reserva.consultorio;
      if (!mismoConsultorio) return;
      const mismaFecha = bloqueo.fecha === reserva.fecha;
      const mismoDiaSemanal = bloqueo.repeticion === "semanal" && parseFechaLocal(bloqueo.fecha).getDay() === parseFechaLocal(reserva.fecha).getDay();
      const solapaHora = reserva.franja * 30 < bloqueo.franja * 30 + bloqueo.duracion && reserva.franja * 30 + reserva.duracion > bloqueo.franja * 30;
      if ((mismaFecha || mismoDiaSemanal) && solapaHora) agregarHallazgoIntegridad(informe, "advertencia", SHEET_RESERVAS, reserva.fila, reserva.id, "reserva_sobre_bloqueo", `Reserva activa superpuesta con el bloqueo ${bloqueo.id || "sin ID"} de la fila ${bloqueo.fila}.`);
    });
  });
}

// ── Diagnóstico anterior (se conserva por compatibilidad) ────
function diagnosticarDatos(token) {
  const user = getUserFromToken(token);
  if (user.rol !== "admin") return { ok: false, error: "Solo admin" };

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const usuarios = diagnosticarUsuarios(ss);
  const reservas = diagnosticarReservas(ss);
  const identidadReservas = diagnosticarIdentidadReservas(ss);
  const bloqueos = diagnosticarBloqueos(ss);
  return {
    ok: true,
    generadoEn: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss"),
    resumen: {
      usuariosRegistrados: usuarios.registrados,
      usuariosDuplicados: usuarios.totalDuplicados,
      usuariosInvalidos: usuarios.totalInvalidos,
      nombresRepetidos: usuarios.totalNombresRepetidos,
      nombresSimilares: usuarios.totalNombresSimilares,
      correosDuplicados: usuarios.totalCorreosDuplicados,
      reservasActivas: reservas.activas,
      reservasDuplicadas: reservas.totalDuplicados,
      reservasInvalidas: reservas.totalInvalidos,
      reservasIdentidadAmbigua: identidadReservas.totalProblemas,
      bloqueosActivos: bloqueos.activos,
      bloqueosDuplicados: bloqueos.totalDuplicados,
      bloqueosInvalidos: bloqueos.totalInvalidos
    },
    usuarios,
    reservas,
    identidadReservas,
    bloqueos
  };
}

function diagnosticarUsuarios(ss) {
  const sheet = ss.getSheetByName(SHEET_USUARIOS);
  const result = {
    registrados: 0,
    totalDuplicados: 0,
    totalInvalidos: 0,
    totalNombresRepetidos: 0,
    totalNombresSimilares: 0,
    totalCorreosDuplicados: 0,
    duplicados: [],
    invalidos: [],
    nombresRepetidos: [],
    nombresSimilares: [],
    correosDuplicados: []
  };
  if (!sheet) {
    result.invalidos.push({ fila: null, id: "", problemas: ["No existe hoja de usuarios"] });
    result.totalInvalidos = result.invalidos.length;
    return result;
  }

  const registro = leerRegistroUsuarios(ss);
  const porId = {};
  const porNombre = {};
  const porCorreo = {};
  registro.usuarios.forEach(usuario => {
    const { id: cleanId, nombre, rol: cleanRole, correo, fila } = usuario;
    result.registrados++;
    const problemas = [];
    if (!cleanId) problemas.push("Sin id");
    if (!nombre) problemas.push("Sin nombre");
    if (!ROLES_USUARIO.includes(cleanRole)) problemas.push("Rol inválido");
    if (problemas.length) result.invalidos.push({ fila, id: cleanId, problemas });
    if (cleanId) {
      const key = "id:" + cleanId.toLowerCase();
      if (!porId[key]) porId[key] = [];
      porId[key].push({ fila, id: cleanId, nombre, problemas: [] });
    }
    if (usuario.nombreKey) {
      const key = "nombre:" + usuario.nombreKey;
      if (!porNombre[key]) porNombre[key] = [];
      porNombre[key].push({ fila, id: cleanId, nombre, problemas: [] });
    }
    if (usuario.correoKey) {
      const key = "correo:" + usuario.correoKey;
      if (!porCorreo[key]) porCorreo[key] = [];
      porCorreo[key].push({ fila, id: cleanId, nombre, correo, problemas: [] });
    }
  });

  const duplicados = gruposDuplicados(porId, "ID de usuario repetido");
  const nombresRepetidos = gruposDuplicados(porNombre, "Nombre visible repetido (permitido, revisar IDs)");
  const correosDuplicados = gruposDuplicados(porCorreo, "Correo repetido");
  const similares = detectarNombresSimilares(registro.usuarios);
  result.totalDuplicados = duplicados.length;
  result.totalInvalidos = result.invalidos.length;
  result.totalNombresRepetidos = nombresRepetidos.length;
  result.totalNombresSimilares = similares.length;
  result.totalCorreosDuplicados = correosDuplicados.length;
  result.duplicados = limitarEjemplos(duplicados);
  result.invalidos = limitarEjemplos(result.invalidos);
  result.nombresRepetidos = limitarEjemplos(nombresRepetidos);
  result.nombresSimilares = limitarEjemplos(similares);
  result.correosDuplicados = limitarEjemplos(correosDuplicados);
  return result;
}

function detectarNombresSimilares(usuarios) {
  const ejemplos = [];
  for (let i = 0; i < usuarios.length; i++) {
    for (let j = i + 1; j < usuarios.length; j++) {
      const a = usuarios[i];
      const b = usuarios[j];
      if (!a.nombreKey || !b.nombreKey || a.nombreKey === b.nombreKey) continue;
      const primeroA = a.nombreKey.split(" ")[0];
      const primeroB = b.nombreKey.split(" ")[0];
      if (primeroA.length >= 4 && primeroA === primeroB) {
        ejemplos.push({
          tipo: "Nombres similares (solo aviso)",
          cantidad: 2,
          items: [
            { fila: a.fila, id: a.id, nombre: a.nombre },
            { fila: b.fila, id: b.id, nombre: b.nombre }
          ]
        });
      }
    }
  }
  return ejemplos;
}

function diagnosticarIdentidadReservas(ss) {
  const result = { revisadas: 0, totalProblemas: 0, problemas: [] };
  const sheet = ss.getSheetByName(SHEET_RESERVAS);
  if (!sheet) return result;
  const registro = leerRegistroUsuarios(ss);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[0]) continue;
    result.revisadas++;
    const userId = String(row[2] || "").trim();
    const problemas = [];
    const matches = registro.porId[normalizarUserId(userId)] || [];
    if (!userId) problemas.push("Reserva sin ID de profesional");
    else if (matches.length > 1) problemas.push(`ID de profesional ambiguo: ${userId}`);
    else if (matches.length === 0) {
      const porNombre = registro.porNombre[normalizarNombre(userId)] || [];
      if (porNombre.length) problemas.push(`El valor "${userId}" coincide con un nombre, no con un ID; requiere revisión manual`);
      else problemas.push(`Profesional no encontrado: ${userId}`);
    } else if (matches[0].id !== userId) {
      problemas.push(`El ID "${userId}" difiere en mayúsculas/minúsculas del ID canónico "${matches[0].id}"; requiere revisión manual`);
    } else if (matches[0].rol !== "profesional") {
      problemas.push(`El ID ${userId} pertenece al rol ${matches[0].rol}, no a un profesional`);
    }
    if (problemas.length) {
      result.problemas.push({
        fila: i + 1,
        id: String(row[0] || ""),
        profesionalId: userId,
        fecha: fechaToString(row[3]),
        problemas
      });
    }
  }
  result.totalProblemas = result.problemas.length;
  result.problemas = limitarEjemplos(result.problemas);
  return result;
}

function diagnosticarReservas(ss) {
  const sheet = ss.getSheetByName(SHEET_RESERVAS);
  const result = { activas: 0, totalDuplicados: 0, totalInvalidos: 0, duplicados: [], invalidos: [] };
  if (!sheet) {
    result.invalidos.push({ fila: null, id: "", problemas: ["No existe hoja de reservas"] });
    result.totalInvalidos = result.invalidos.length;
    return result;
  }

  const data = sheet.getDataRange().getValues();
  const porId = {};
  const porSlot = {};
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const [id, consultorio, userId, fecha, franja, duracion, , activa, , estado] = row;
    if (activa === false || String(activa).toUpperCase() === "FALSE") continue;
    if (String(estado || "confirmada").toLowerCase() === "cancelada") continue;
    result.activas++;

    const problemas = [];
    const consIdx = normalizarConsultorioIndice(consultorio);
    const fechaStr = fechaToString(fecha);
    const franjaNum = Number(franja);
    const duracionNum = Number(duracion);

    if (!id) problemas.push("Sin id");
    if (consIdx < 0 || consIdx >= NOMBRES_CONSULTORIOS.length) problemas.push("Consultorio inválido");
    if (!userId) problemas.push("Sin profesional");
    if (!esFechaValida(fechaStr)) problemas.push("Fecha inválida");
    if (!esFranjaValida(franjaNum)) problemas.push("Franja inválida");
    if (!esDuracionValida(duracionNum, franjaNum)) problemas.push("Duración inválida");

    if (problemas.length) {
      result.invalidos.push(ejemploDiagnostico(i + 1, id, consultorio, fechaStr, franja, duracion, problemas));
    }

    const idKey = String(id || "").trim();
    if (idKey) agregarGrupoDiagnostico(porId, "id:" + idKey, i + 1, id, consultorio, fechaStr, franja, duracion);
    if (idKey && consIdx >= 0 && esFechaValida(fechaStr) && esFranjaValida(franjaNum) && esDuracionValida(duracionNum, franjaNum)) {
      const slotKey = ["slot", consIdx, fechaStr, franjaNum, duracionNum, String(userId || "")].join("|");
      agregarGrupoDiagnostico(porSlot, slotKey, i + 1, id, consultorio, fechaStr, franja, duracion);
    }
  }

  const duplicados = gruposDuplicados(porId, "Id repetido").concat(gruposDuplicados(porSlot, "Misma reserva activa"));
  result.totalDuplicados = duplicados.length;
  result.totalInvalidos = result.invalidos.length;
  result.duplicados = duplicados;
  result.invalidos = limitarEjemplos(result.invalidos);
  result.duplicados = limitarEjemplos(result.duplicados);
  return result;
}

function diagnosticarBloqueos(ss) {
  const sheet = ss.getSheetByName(SHEET_BLOQUEOS);
  const result = { activas: 0, totalDuplicados: 0, totalInvalidos: 0, duplicados: [], invalidos: [] };
  if (!sheet) return result;

  const data = sheet.getDataRange().getValues();
  const porId = {};
  const porBloqueo = {};
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const [id, consultorio, franja, fecha, duracion, , activo, repeticion] = row;
    if (activo === false || String(activo).toUpperCase() === "FALSE") continue;
    result.activas++;

    const problemas = [];
    const consIdx = consultorio === "todos" ? "todos" : normalizarConsultorioIndice(consultorio);
    const fechaStr = fechaToString(fecha);
    const franjaNum = Number(franja);
    const duracionNum = Number(duracion);
    const rep = String(repeticion || "ninguna");

    if (!id) problemas.push("Sin id");
    if (consIdx !== "todos" && (consIdx < 0 || consIdx >= NOMBRES_CONSULTORIOS.length)) problemas.push("Consultorio inválido");
    if (!esFechaValida(fechaStr)) problemas.push("Fecha inválida");
    if (!esFranjaValida(franjaNum)) problemas.push("Franja inválida");
    if (!esDuracionValida(duracionNum, franjaNum)) problemas.push("Duración inválida");
    if (rep !== "ninguna" && rep !== "semanal") problemas.push("Repetición inválida");

    if (problemas.length) {
      result.invalidos.push(ejemploDiagnostico(i + 1, id, consultorio, fechaStr, franja, duracion, problemas));
    }

    const idKey = String(id || "").trim();
    if (idKey) agregarGrupoDiagnostico(porId, "id:" + idKey, i + 1, id, consultorio, fechaStr, franja, duracion);
    if (idKey && (consIdx === "todos" || consIdx >= 0) && esFechaValida(fechaStr) && esFranjaValida(franjaNum) && esDuracionValida(duracionNum, franjaNum)) {
      const bloqueoKey = ["bloqueo", consIdx, fechaStr, franjaNum, duracionNum, rep].join("|");
      agregarGrupoDiagnostico(porBloqueo, bloqueoKey, i + 1, id, consultorio, fechaStr, franja, duracion);
    }
  }

  const duplicados = gruposDuplicados(porId, "Id repetido").concat(gruposDuplicados(porBloqueo, "Mismo bloqueo activo"));
  result.totalDuplicados = duplicados.length;
  result.totalInvalidos = result.invalidos.length;
  result.duplicados = duplicados;
  result.invalidos = limitarEjemplos(result.invalidos);
  result.duplicados = limitarEjemplos(result.duplicados);
  return result;
}

function normalizarConsultorioIndice(consultorio) {
  let idx = Number(consultorio);
  if (isNaN(idx)) idx = NOMBRES_CONSULTORIOS.indexOf(String(consultorio));
  return idx;
}

function esFechaValida(fechaStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fechaStr))) return false;
  const d = parseFechaLocal(fechaStr);
  return !isNaN(d.getTime()) && fechaToString(d) === fechaStr;
}

function esFranjaValida(franja) {
  return Number.isInteger(Number(franja)) && Number(franja) >= -2 && Number(franja) < 20;
}

function esDuracionValida(duracion, franja) {
  const dur = Number(duracion);
  const fra = Number(franja);
  return Number.isFinite(dur) && dur > 0 && dur % 30 === 0 && Number.isFinite(fra) && fra * 30 + dur <= 600;
}

function ejemploDiagnostico(fila, id, consultorio, fecha, franja, duracion, problemas) {
  return {
    fila,
    id: String(id || ""),
    consultorio: String(consultorio || ""),
    fecha: String(fecha || ""),
    franja: String(franja || ""),
    duracion: String(duracion || ""),
    problemas
  };
}

function agregarGrupoDiagnostico(map, key, fila, id, consultorio, fecha, franja, duracion) {
  if (!map[key]) map[key] = [];
  map[key].push(ejemploDiagnostico(fila, id, consultorio, fecha, franja, duracion, []));
}

function gruposDuplicados(map, tipo) {
  return Object.keys(map).filter(k => map[k].length > 1).map(k => ({
    tipo,
    cantidad: map[k].length,
    items: map[k]
  }));
}

function limitarEjemplos(items) {
  return items.slice(0, 10);
}

// ── Reservas preestablecidas ──────────────────────────────────
function generarPreestablecidas(body, token) {
  return withWriteLock(function() {
    const actor = actorAgendaVerificado(token);
    if (!actor.ok) return actor;
    const user = actor.user;
    if (user.rol !== "admin") return { ok: false, error: "Solo admin" };

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const daniela = resolverUsuarioUnico(ss, "daniela", { rol: "profesional" });
    const ramiro = resolverUsuarioUnico(ss, "ramiro", { rol: "profesional" });
    if (!daniela.ok) return { ok: false, error: `No se generaron reservas fijas: ${daniela.error}` };
    if (!ramiro.ok) return { ok: false, error: `No se generaron reservas fijas: ${ramiro.error}` };
    const sheet = ss.getSheetByName(SHEET_RESERVAS);
    const hoy = new Date();
    let creadas = 0;

    for (let semana = 0; semana < 4; semana++) {
      for (let dia = 0; dia < 5; dia++) {
        const fecha = new Date(hoy);
        const diffLunes = (dia + (1 - hoy.getDay() + 7) % 7) + semana * 7;
        fecha.setDate(hoy.getDate() + diffLunes);
        if (fecha < hoy) continue;
        const fechaStr = Utilities.formatDate(fecha, Session.getScriptTimeZone(), "yyyy-MM-dd");

        // Daniela: Consultorio 1, 2pm(franja 12) duración 180min
        if (!hayConflicto(0, fechaStr, 12, 180, null)) {
          sheet.appendRow(["PRE_D_"+fechaStr, "Consultorio 1", daniela.usuario.id, fechaStr, 12, 180, "Reserva fija Daniela", true, "preestablecida", "confirmada"]);
          creadas++;
        }
        // Ramiro: Consultorio 3, 10am(franja 4) duración 120min
        if (!hayConflicto(2, fechaStr, 4, 120, null)) {
          sheet.appendRow(["PRE_R1_"+fechaStr, "Consultorio 3", ramiro.usuario.id, fechaStr, 4, 120, "Reserva fija Ramiro mañana", true, "preestablecida", "confirmada"]);
          creadas++;
        }
        // Ramiro: Consultorio 3, 2pm(franja 12) duración 120min
        if (!hayConflicto(2, fechaStr, 12, 120, null)) {
          sheet.appendRow(["PRE_R2_"+fechaStr, "Consultorio 3", ramiro.usuario.id, fechaStr, 12, 120, "Reserva fija Ramiro tarde", true, "preestablecida", "confirmada"]);
          creadas++;
        }
      }
    }
    if (creadas > 0) invalidateAgendaCache();
    return { ok: true, creadas };
  });
}

// ── Validaciones ─────────────────────────────────────────────
function parseFechaLocal(fechaStr) {
  // Evita desfase UTC: parsea yyyy-MM-dd como fecha local
  const [y, m, d] = String(fechaStr).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function fechaToString(fecha) {
  return fecha instanceof Date
    ? Utilities.formatDate(fecha, Session.getScriptTimeZone(), "yyyy-MM-dd")
    : String(fecha).slice(0, 10);
}

function bloqueoAplicaEnRango(fechaBloqueo, desde, hasta) {
  const targetDay = parseFechaLocal(fechaBloqueo).getDay();
  const cursor = parseFechaLocal(desde);
  const end = parseFechaLocal(hasta);
  while (cursor <= end) {
    if (cursor.getDay() === targetDay) return true;
    cursor.setDate(cursor.getDate() + 1);
  }
  return false;
}

// Libro de arriendos: cada fila confirma una operación completa, incluso un pago repartido.
const CAJA_HOJA = "CajaArriendos";
const CAJA_COLUMNAS = ["operationId","huella","asientoJSON"];
const CAJA_POLITICA = "Arriendos v1: anticipo 50% hasta día anterior; saldo al finalizar; cancelación 14:00, prórroga 15:00 Bogotá; tardía o inasistencia 50%.";
function cajaAutorizada(actor){return actor.ok&&actor.user.gestionaCobros;}
function cajaSinPermiso(){return {ok:false,error:"Sin permiso para la caja de arriendos.",gestionaCobros:false};}
function cajaExigir(condicion,mensaje){if(!condicion)throw new Error(mensaje);}
function cajaPesos(v){
  cajaExigir(typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=99999999999,"Indica un importe válido en pesos enteros.");
  return v;
}
function cajaLibro(ss){
  const hoja=ss.getSheetByName(CAJA_HOJA);
  if(!hoja)return {hoja:null,asientos:[]};
  const [cab,...filas]=hoja.getDataRange().getValues();
  cajaExigir(JSON.stringify(cab)===JSON.stringify(CAJA_COLUMNAS),"Revisa los encabezados de CajaArriendos; no se modificó el libro.");
  const asientos=filas.map(([id,huella,json])=>{
    const e=JSON.parse(json);
    cajaExigir(id===e.id&&huella===e.huella,"Hay una fila inconsistente en CajaArriendos.");
    return e;
  });
  return {hoja,asientos};
}
function cajaReservas(ss,fecha){
  const hoja=ss.getSheetByName(SHEET_RESERVAS);
  cajaExigir(hoja,"Falta la hoja de reservas.");
  const n=hoja.getLastRow()-1;
  if(n<=0)return [];
  const fechas=hoja.getRange(2,4,n,1).getValues();
  const indices=[];fechas.forEach(([valor],i)=>{if(fechaToString(valor)===fecha)indices.push(i);});
  if(!indices.length)return [];
  const inicio=indices[0],filas=indices[indices.length-1]-inicio+1;
  const datos=hoja.getRange(inicio+2,1,filas,6).getValues(),estados=hoja.getRange(inicio+2,8,filas,3).getValues();
  // Excluir la columna G (nota); la versión financiera solo depende de los datos operativos.
  return indices.map(i=>reservaFromRow([...datos[i-inicio],"",...estados[i-inicio]])).filter(Boolean).map(r=>({id:r.id,userId:r.userId,fecha:r.fecha,franja:r.franja,
      duracion:r.duracion,consultorio:r.consultorio,estado:r.estado,version:r.version}));
}
function cajaCuenta(mapa,id){
  if(!mapa.has(id))mapa.set(id,{credito:0,devolver:0});
  return mapa.get(id);
}
function cajaMinutos(v){
  cajaExigir(Number.isSafeInteger(v)&&v>0&&v<=525600,"Indica minutos enteros entre 1 y 525600.");return v;
}
function cajaVencimiento(inicio,dias){return new Date(Date.parse(inicio+"T12:00:00Z")+dias*86400000).toISOString().slice(0,10);}
function cajaAltaPaquete(b,e,p,compra){
  const datos=b.paquete;
  cajaExigir(datos&&typeof datos==="object","Indica las horas y el vencimiento del paquete.");
  const inicio=datos.inicio||e.fecha;
  cajaExigir(esFechaValida(inicio),"Indica una fecha de inicio válida.");
  const vencimiento=datos.vencimiento||(p.vigenciaDias?cajaVencimiento(inicio,p.vigenciaDias):"");
  cajaExigir(esFechaValida(vencimiento)&&vencimiento>=inicio,"Indica un vencimiento válido; no hay una vigencia aplicable.");
  e.paquete={id:"PK_"+e.id,userId:e.userId,minutos:cajaMinutos(datos.minutos),inicio,vencimiento,compra:compra||null};
}
function cajaUsoPaquetes(b,e,p,r,f,cargoCompleto){
  const prev=f.usosPaquete||[],solicitud=b.usosPaquete;
  if(solicitud===undefined){cajaExigir(!prev.length,"Revisa el reparto de paquetes de esta reserva antes de liquidar.");return cargoCompleto;}
  cajaExigir(Array.isArray(solicitud)&&solicitud.length<=30,"Revisa el reparto de paquetes.");
  const penal=["tardia","inasistencia"].includes(e.regla);
  const objetivo=e.regla==="ordinaria"?r.duracion:penal?r.duracion/2:0;
  cajaExigir(Number.isSafeInteger(objetivo)&&objetivo>=0,"Revisa la duración de la reserva.");
  if(e.regla==="liberada")cajaExigir(f.prorroga,"La liberación sin cobro requiere una prórroga registrada.");
  const anteriores=new Map(prev.map(x=>[x.paqueteId,x.minutos])),vistos=new Set();
  let cubierto=0;
  e.usosPaquete=solicitud.map(x=>{
    const pk=p.paquetes.get(x.paqueteId),minutos=cajaMinutos(x.minutos);
    cajaExigir(pk&&pk.userId===e.userId&&!vistos.has(pk.id),"Selecciona paquetes distintos del mismo profesional.");
    cajaExigir(pk.inicio<=r.fecha&&pk.vencimiento>=r.fecha,"El paquete no está vigente en la fecha del servicio.");
    cajaExigir(minutos<=pk.saldo+(anteriores.get(pk.id)||0),"El saldo del paquete cambió o es insuficiente. Actualiza y revisa.");
    vistos.add(pk.id);cubierto+=minutos;return {paqueteId:pk.id,minutos};
  });
  cajaExigir(cubierto<=objetivo,"El reparto supera los minutos que corresponde cubrir.");
  e.minutosPaquete=cubierto;e.minutosDinero=objetivo-cubierto;
  const cargo=cubierto?cajaPesos(b.cargoDinero):cargoCompleto;
  if(cubierto)cajaExigir(e.minutosDinero?cargo>0&&cargo<=Math.floor(cargoCompleto*e.minutosDinero/objetivo):cargo===0,
    "Confirma el cargo únicamente por los minutos sin cubrir; no cobres los minutos del paquete.");
  e.cambiosPaquete=[];
  const actuales=new Map(e.usosPaquete.map(x=>[x.paqueteId,x.minutos]));
  for(const paqueteId of new Set([...anteriores.keys(),...actuales.keys()])){
    const minutos=(actuales.get(paqueteId)||0)-(anteriores.get(paqueteId)||0);
    if(minutos)e.cambiosPaquete.push({paqueteId,minutos,reservaId:r.id,fechaServicio:r.fecha});
  }
  return cargo;
}
function cajaProyectar(asientos,fecha){
  const pasados=asientos.filter(e=>e.fecha<=fecha),dia=pasados.filter(e=>e.fecha===fecha);
  const anulados=new Set(pasados.filter(e=>e.tipo==="reverso").map(e=>e.origen));
  const fichas=new Map(),cuentas=new Map(),paquetes=new Map(),comprasPaquete=new Map();
  let vigenciaDias=null;
  const t={base:200000,inicial:null,efectivo:0,transferencia:0,gastos:0,entregas:0,devolucionEfectivo:0,devolucionTransferencia:0,conteo:null,explicacion:"",esperado:null,diferencia:null};
  let ultimo=null;
  for(const e of pasados){
    if(anulados.has(e.id)||e.tipo==="reverso")continue;
    if(e.configPaquetes)vigenciaDias=e.configPaquetes.dias;
    if(e.tipo==="paquete")comprasPaquete.set(e.id,e);
    if(e.paquete)paquetes.set(e.paquete.id,{...e.paquete,saldo:e.paquete.minutos,operacion:e.id});
    for(const uso of e.cambiosPaquete||[]){
      const pk=paquetes.get(uso.paqueteId);
      cajaExigir(pk,"Hay un consumo sin paquete identificable. Requiere revisión administrativa.");
      pk.saldo-=uso.minutos;
      cajaExigir(pk.saldo>=0&&pk.saldo<=pk.minutos,"Saldo de paquete inconsistente. Requiere revisión administrativa.");
    }
    if(e.userId){
      const c=cajaCuenta(cuentas,e.userId);
      c.credito+=e.credito||0;c.devolver+=e.devolver||0;
    }
    for(const l of e.lineas||[]){
      const f=fichas.get(l.ref.id)||{...l.ref,cargo:0,aplicado:0,prorroga:false};
      Object.assign(f,l.ref);f.cargo+=l.cargo||0;f.aplicado+=l.aplicado||0;
      if(e.tipo==="prorroga")f.prorroga=true;
      if(e.regla){f.regla=e.regla;f.valor=e.valor;f.aviso=e.aviso||"";}
      if(e.usosPaquete!==undefined){f.usosPaquete=e.usosPaquete;f.minutosDinero=e.minutosDinero;}
      fichas.set(f.id,f);
    }
    if(e.tipo==="apertura")t.base=e.base;
    if(e.fecha!==fecha)continue;
    ultimo=e.id;
    if(e.tipo==="apertura"){t.base=e.base;t.inicial=e.inicial;}
    if(e.tipo==="conteo"){t.conteo=e.valor;t.explicacion=e.motivo;}
    if(e.tipo==="gasto")t.gastos+=e.valor;
    else if(e.tipo==="entrega")t.entregas+=e.valor;
    else if(e.tipo==="devolucion"){t.devolucionEfectivo+=e.efectivo;t.devolucionTransferencia+=e.transferencia;}
    else {t.efectivo+=e.efectivo||0;t.transferencia+=e.transferencia||0;}
  }
  if(t.inicial!==null)t.esperado=t.inicial+t.efectivo-t.gastos-t.entregas-t.devolucionEfectivo;
  if(t.conteo!==null)t.diferencia=t.conteo-t.esperado;
  t.pendiente=[...fichas.values()].reduce((n,f)=>n+f.cargo-f.aplicado,0);
  return {t,fichas,cuentas,dia,ultimo,anulados,paquetes,comprasPaquete,vigenciaDias};
}
function getCuadre(body,token){
  const actor=actorAgendaVerificado(token);
  if(!cajaAutorizada(actor))return cajaSinPermiso();
  const {fecha,servicio=fecha}=body;
  if(!esFechaValida(fecha)||!esFechaValida(servicio))return {ok:false,error:"Selecciona fechas válidas."};
  const ss=SpreadsheetApp.getActiveSpreadsheet(),{asientos}=cajaLibro(ss);
  const p=cajaProyectar(asientos,fecha),reservas=cajaReservas(ss,servicio);
  const seleccion=new Set(reservas.map(r=>r.id)),last=asientos[asientos.length-1];
  return {ok:true,fecha,servicio,version:last?last.id:"",ultimaFecha:last?last.fecha:null,reservas,
    fichas:[...p.fichas.values()].filter(f=>f.cargo!==f.aplicado||f.fecha===servicio||seleccion.has(f.id)),
    cuentas:[...p.cuentas].map(([userId,c])=>({userId,...c})),totales:p.t,ultimo:p.ultimo,
    paquetesVersion:1,paquetes:[...p.paquetes.values()],vigenciaDias:p.vigenciaDias,
    comprasPaquete:[...p.comprasPaquete.values()].filter(e=>![...p.paquetes.values()].some(pk=>pk.compra===e.id)).map(e=>({id:e.id,userId:e.userId,fecha:e.fecha,valor:e.valor,motivo:e.motivo})),
    historialPaquetes:asientos.filter(e=>e.fecha<=fecha&&(e.paquete||e.cambiosPaquete?.length||e.configPaquetes||e.tipo==="reverso")).map(e=>({...e,huella:undefined,anulado:p.anulados.has(e.id)})),
    movimientos:p.dia.map(e=>({...e,huella:undefined,anulado:p.anulados.has(e.id)}))};
}
function cajaPreparar(b,actor,p,reservas,id){
  const e={id,fecha:b.fecha,tipo:b.tipo,userId:String(b.userId||""),actor:actor.user.id,rol:actor.user.rol,
    hora:new Date().toISOString(),motivo:String(b.motivo||"").trim(),lineas:[]};
  cajaExigir(e.motivo.length<=240,"El concepto admite hasta 240 caracteres.");
  const motivo=()=>cajaExigir(e.motivo,"Escribe el concepto o motivo.");
  if(e.tipo==="reverso"){
    motivo();cajaExigir(p.ultimo&&p.ultimo===b.origen,"Solo se puede revertir el último asiento vigente del día.");
    e.origen=b.origen;return e;
  }
  cajaExigir(p.t.conteo===null,"El día tiene conteo confirmado. Revierte el conteo antes de registrar cambios.");
  if(e.tipo==="paqueteConfig"){
    motivo();cajaExigir(b.dias===null||(Number.isSafeInteger(b.dias)&&b.dias>0&&b.dias<=3650),"Indica una vigencia de 1 a 3650 días, o déjala sin configurar.");
    e.configPaquetes={dias:b.dias};return e;
  }
  if(e.tipo==="apertura"){
    cajaExigir(p.t.inicial===null,"La caja ya tiene apertura.");
    e.base=cajaPesos(b.base);e.inicial=cajaPesos(b.inicial);return e;
  }
  cajaExigir(p.t.inicial!==null,"Registra primero la apertura real.");
  if(e.tipo==="conteo"){
    e.valor=cajaPesos(b.valor);if(e.valor!==p.t.esperado)motivo();return e;
  }
  if(["gasto","entrega"].includes(e.tipo)){
    motivo();e.valor=cajaPesos(b.valor);cajaExigir(e.valor>0&&e.valor<=p.t.esperado,"Verifica el importe y el efectivo disponible.");return e;
  }
  cajaExigir(e.userId,"Selecciona el profesional.");
  const c=cajaCuenta(p.cuentas,e.userId);
  if(e.tipo==="paqueteAlta"){
    motivo();
    if(b.compraId){
      const pago=p.comprasPaquete.get(b.compraId);
      cajaExigir(pago&&pago.userId===e.userId&&![...p.paquetes.values()].some(pk=>pk.compra===b.compraId),"El pago no corresponde al profesional o ya tiene un paquete vinculado.");
    }else cajaExigir(b.saldoInicial===true,"Selecciona un pago existente o confirma el saldo inicial validado.");
    cajaAltaPaquete(b,e,p,b.compraId);e.saldoInicial=!b.compraId;return e;
  }
  const profesionalRef=id=>{
    const f=p.fichas.get(id);
    cajaExigir(f&&f.userId===e.userId,"El cargo no corresponde al profesional.");
    return f;
  };
  if(["liquidacion","prorroga"].includes(e.tipo)){
    const rs=reservas.filter(r=>r.id===b.reservaId),prev=p.fichas.get(b.reservaId);
    cajaExigir(rs.length===1&&rs[0].version===b.reservaVersion&&rs[0].userId===e.userId&&(!prev||prev.userId===e.userId),"La reserva cambió o no está disponible. Actualiza y revisa.");
    const r=rs[0],f=prev||{cargo:0,aplicado:0};
    e.politica=CAJA_POLITICA;
    if(e.tipo==="prorroga"){
      motivo();cajaExigir(!f.prorroga,"Ya existe una prórroga registrada.");e.lineas=[{ref:r}];return e;
    }
    e.regla=b.regla;e.valor=cajaPesos(b.valor);
    cajaExigir(e.valor>0&&["ordinaria","oportuna","tardia","inasistencia","liberada","exenta"].includes(e.regla),"Confirma el valor reservado y el criterio.");
    if(prev?.regla||e.regla!=="ordinaria")motivo();
    if(["oportuna","tardia"].includes(e.regla)){
      const aviso=String(b.aviso||""),limite=Date.parse(r.fecha+"T"+(f.prorroga?"15":"14")+":00:00-05:00")-86400000;
      cajaExigir(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(aviso)&&esFechaValida(aviso.slice(0,10)),"Indica cuándo se recibió la cancelación (Bogotá).");
      const instante=Date.parse(aviso+":00-05:00");
      cajaExigir(Number.isFinite(instante)&&(e.regla==="oportuna"?instante<=limite:instante>limite),"El criterio no coincide con la hora de aviso y el plazo registrado.");
      e.aviso=aviso;
    }
    const penal=["tardia","inasistencia"].includes(e.regla);
    if(penal)cajaExigir(e.valor%2===0,"El 50 % no es un peso entero. Revisa el importe; no se redondea automáticamente.");
    const cargoCompleto=e.regla==="ordinaria"?e.valor:penal?e.valor/2:0;
    const cargo=cajaUsoPaquetes(b,e,p,r,f,cargoCompleto),exceso=Math.max(0,f.aplicado-cargo);
    if(exceso){
      cajaExigir(["credito","devolver"].includes(b.destino),"Elige saldo a favor o devolución pendiente.");
      e[b.destino]=exceso;
    }
    e.lineas=[{ref:r,cargo:cargo-f.cargo,aplicado:-exceso}];return e;
  }
  if(["deuda","creditoInicial"].includes(e.tipo)){
    motivo();e.valor=cajaPesos(b.valor);cajaExigir(e.valor>0,"Indica un valor mayor a cero.");
    if(e.tipo==="deuda")e.lineas=[{ref:{id:"D_"+id,userId:e.userId,fecha:e.fecha,concepto:e.motivo},cargo:e.valor}];
    else e.credito=e.valor;
    return e;
  }
  if(e.tipo==="devolucion"){
    motivo();e.efectivo=cajaPesos(b.efectivo);e.transferencia=cajaPesos(b.transferencia);e.valor=e.efectivo+e.transferencia;
    cajaExigir(e.valor>0&&e.valor<=c.devolver&&e.efectivo<=p.t.esperado,"Verifica la devolución pendiente y el efectivo disponible.");
    e.devolver=-e.valor;return e;
  }
  cajaExigir(["anticipo","abono","pago","aplicar","paquete","otroIngreso","anticipoLibre"].includes(e.tipo),"Movimiento desconocido.");
  if(e.tipo!=="aplicar"){e.efectivo=cajaPesos(b.efectivo);e.transferencia=cajaPesos(b.transferencia);}
  if(["paquete","otroIngreso","anticipoLibre"].includes(e.tipo)){motivo();e.valor=e.efectivo+e.transferencia;cajaExigir(e.valor>0,"Indica el importe recibido.");if(e.tipo==="anticipoLibre")e.credito=e.valor;if(e.tipo==="paquete"&&b.paquete)cajaAltaPaquete(b,e,p,id);return e;}
  cajaExigir(Array.isArray(b.reparto)&&b.reparto.length&&b.reparto.length<=80,"Indica el reparto entre los cargos.");
  const ids=new Set();e.valor=0;
  for(const l of b.reparto){
    const f=profesionalRef(l.id),importe=cajaPesos(l.importe),pendiente=f.cargo-f.aplicado;
    cajaExigir(!ids.has(l.id)&&importe>0&&importe<=pendiente,"Revisa el reparto: hay un cargo repetido o un importe superior a la deuda.");
    if(e.tipo==="pago")cajaExigir(importe===pendiente,"Para un pago parcial selecciona Abono.");
    ids.add(l.id);e.valor+=importe;
    const {id:refId,userId,fecha,franja,duracion,consultorio,concepto}=f;
    e.lineas.push({ref:{id:refId,userId,fecha,franja,duracion,consultorio,concepto},aplicado:importe});
  }
  if(e.tipo==="aplicar"){cajaExigir(e.valor<=c.credito,"Saldo a favor insuficiente.");e.credito=-e.valor;}
  else cajaExigir(e.valor===e.efectivo+e.transferencia,"El reparto debe coincidir con el dinero recibido.");
  return e;
}
function cajaAuditar(e){
  const user={id:e.actor,rol:e.rol};
  const resumen=(e.autorNombre||e.actor)+" registró en caja de arriendos: "+e.tipo+" · "+e.fecha;
  return registrarAuditoriaUnaVez(user,e.tipo==="reverso"?"editar":"crear","caja",e.id,resumen,null,{fecha:e.fecha,tipo:e.tipo,origen:e.origen||null,
    ...(e.paquete?{paquete:e.paquete}:{}),...(e.cambiosPaquete?.length?{consumos:e.cambiosPaquete,profesional:e.userId}:{}),...(e.configPaquetes?{configPaquetes:e.configPaquetes}:{})},e.id);
}
function registrarCuadre(body,token){
  return withWriteLock(()=>{
    const actor=actorAgendaVerificado(token);
    if(!cajaAutorizada(actor))return cajaSinPermiso();
    const ss=SpreadsheetApp.getActiveSpreadsheet(),libro=cajaLibro(ss),a=libro.asientos,last=a[a.length-1];
    const b=body.asiento,op=normalizarOperationId(body.operationId);
    if(!op||!b||!esFechaValida(b.fecha))return {ok:false,error:"Operación o fecha inválida."};
    const id="CAJA_"+op,huella=hashOperacion(JSON.stringify([actor.user.id,b])),existente=a.find(e=>e.id===id);
    let e=existente;
    if(existente&&existente.huella!==huella)return {ok:false,error:"La operación ya fue usada con otros datos."};
    if(!existente){
      if(body.version!==(last?last.id:""))return {ok:false,rechazado:true,error:"La caja cambió. Actualiza y revisa antes de confirmar."};
      if((last&&b.fecha<last.fecha)||b.fecha>Utilities.formatDate(new Date(),"America/Bogota","yyyy-MM-dd"))return {ok:false,rechazado:true,error:"Usa la última fecha operativa o una posterior, no futura. Imputa pagos anteriores desde la caja del día."};
      const p=cajaProyectar(a,b.fecha);
      try{
        if(b.userId){
          const matches=leerRegistroUsuarios(ss).porId[normalizarUserId(b.userId)]||[];
          cajaExigir(matches.length===1&&matches[0].id===b.userId&&(matches[0].rol==="profesional"||[...p.fichas.values()].some(f=>f.userId===b.userId)),"Selecciona un profesional con ID único.");
        }
        const rs=["liquidacion","prorroga"].includes(b.tipo)?cajaReservas(ss,b.servicio):[];
        e=cajaPreparar(b,actor,p,rs,id);e.huella=huella;e.autorNombre=actor.user.nombre;
        cajaExigir(JSON.stringify(e).length<45000,"Divide el movimiento en menos cargos.");
      }catch(err){return {ok:false,rechazado:true,error:err.message};}
      // Si la ejecución anterior terminó entre el asiento y su auditoría, repararla primero.
      if(last&&!cajaAuditar(last))return {ok:false,retryable:true,error:"No se pudo confirmar Actividad. Reintenta la operación."};
      const hoja=libro.hoja||ss.insertSheet(CAJA_HOJA);
      if(!libro.hoja)hoja.appendRow(CAJA_COLUMNAS);
      hoja.appendRow([id,huella,JSON.stringify(e)]);
      SpreadsheetApp.flush();
    }
    if(!cajaAuditar(e)){
      return {ok:false,retryable:true,error:"Asiento registrado; falta confirmar Actividad. Reintenta la misma operación."};
    }
    SpreadsheetApp.flush();
    return {ok:true,id,paqueteId:e.paquete?.id||null};
  });
}

function getAgendaCacheVersion() {
  return PropertiesService.getScriptProperties().getProperty("agendaCacheVersion") || "0";
}

function getCacheValue(key) {
  try {
    return CacheService.getScriptCache().get(key);
  } catch (err) {
    return null;
  }
}

function putCacheValue(key, value, ttlSeconds) {
  try {
    CacheService.getScriptCache().put(key, value, ttlSeconds);
  } catch (err) {}
}

function invalidateAgendaCache() {
  PropertiesService.getScriptProperties().setProperty("agendaCacheVersion", String(Date.now()));
}

function withWriteLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { ok: false, error: "Sistema ocupado, intenta de nuevo" };
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function estaBloquado(consultorio, fecha, franja, duracion) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_BLOQUEOS);
  if (!sheet) return false;
  const data = sheet.getDataRange().getValues();
  const startMin = Number(franja) * 30;
  const endMin = startMin + Number(duracion);
  const fechaStr = fechaToString(fecha);
  const diaSemana = parseFechaLocal(fechaStr).getDay();

  for (let i = 1; i < data.length; i++) {
    const [id, cons, fra, fec, dur, , activo, repeticion] = bloqueoRowCanonica(data[i]);
    if (!activo || activo === false || String(activo).toUpperCase() === "FALSE") continue;

    if (cons !== "todos") {
      let consIdx = Number(cons);
      if (isNaN(consIdx)) consIdx = NOMBRES_CONSULTORIOS.indexOf(String(cons));
      let inputIdx = Number(consultorio);
      if (isNaN(inputIdx)) inputIdx = NOMBRES_CONSULTORIOS.indexOf(String(consultorio));
      if (consIdx !== inputIdx) continue;
    }

    const bloqueoFecha = fechaToString(fec);

    const rep = String(repeticion || "ninguna");
    const mismaFecha = bloqueoFecha === fechaStr;
    const mismoDia = rep === "semanal" && parseFechaLocal(bloqueoFecha).getDay() === diaSemana;
    if (!mismaFecha && !mismoDia) continue;

    const bStart = Number(fra) * 30;
    const bEnd = bStart + Number(dur);
    if (startMin < bEnd && endMin > bStart) return true;
  }
  return false;
}

function hayConflicto(consultorio, fecha, franja, duracion, excludeId) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_RESERVAS);
  const data = sheet.getDataRange().getValues();
  const startMin = Number(franja) * 30;
  const endMin = startMin + Number(duracion);
  const targetFecha = fechaToString(fecha);

  for (let i = 1; i < data.length; i++) {
    const [id, cons, , fec, fra, dur, , activa, , estado] = data[i];
    if (activa === false || String(activa).toUpperCase() === "FALSE") continue;
    if (String(estado).toLowerCase() === "cancelada") continue;
    if (String(id) === String(excludeId)) continue;

    let consIdx = Number(cons);
    if (isNaN(consIdx)) consIdx = NOMBRES_CONSULTORIOS.indexOf(String(cons));
    let inputIdx = Number(consultorio);
    if (isNaN(inputIdx)) inputIdx = NOMBRES_CONSULTORIOS.indexOf(String(consultorio));
    if (consIdx !== inputIdx) continue;

    let fechaStr = fechaToString(fec);
    if (fechaStr !== targetFecha) continue;

    const rStart = Number(fra) * 30;
    const rEnd = rStart + Number(dur);
    if (startMin < rEnd && endMin > rStart) return true;
  }
  return false;
}

function resp(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
