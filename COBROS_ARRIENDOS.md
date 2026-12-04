# Cobros y cuadre diario: piloto sin publicar

## Verificacion final para preparar publicacion (3 de diciembre de 2026)

Piloto manual completado por Ramiro en el entorno aislado, sin dinero real.
CSV del 1 de diciembre: efectivo esperado y contado 100000, diferencia 0,
transferencias 90000; conserva conteo revertido, reverso y nuevo conteo.
CSV del 2 de diciembre: apertura 100000, cobros en efectivo 50000,
esperado y contado 150000, diferencia 0, transferencias 250000.
Nueve operaciones con IDs distintos; pago unico de 200000 repartido entre
dos reservas (80000 y 120000), prorroga y cancelacion oportuna sin cargo,
exencion por emergencia sin cargo y paquete de 100000 por transferencia.
Deuda, creditos y devoluciones pendientes al cierre: 0.

Ramiro decide no condicionar la publicacion a telefonos fisicos: Valentina
opera habitualmente en computador. Esa prueba queda pendiente; las pruebas
emuladas no equivalen a Safari/iPhone o Android reales.
Esta preparacion no publica frontend/backend ni abre caja en produccion.
Los archivos y cuentas de .pruebas permanecen excluidos de Git y clasp.

Antes del primer movimiento real, confirmar con Valentina fecha de corte,
efectivo contado y saldos iniciales por profesional. No copiar los movimientos
ficticios ni registrar anticipos historicos como dinero recibido nuevamente.
Respaldar la hoja operativa antes de publicar. Desplegar backend primero y
frontend despues, conservando el deployment actual y SCRIPT_URL.
Guardar la version anterior mostrada por clasp deployments para poder
restaurarla sin borrar CajaArriendos ni Auditoria. Si falla un paso, detener
la publicacion antes del siguiente y revisar el mensaje.

## Ajuste visual posterior al piloto manual

La vista ahora separa Arriendos, Registrar y Movimientos. El resumen conserva
visibles efectivo esperado, transferencias recibidas, pendientes y conteo o
diferencia; el resto permanece en Desglose de caja y medios de pago.
Hay estado de caja, botones contextuales, importes aplicados/pendientes por
reserva y campos progresivos segun operacion y profesional. El historial
identifica como valor reservado el importe de una liquidacion, sin confundirlo
con un ingreso ni con el cargo final de una penalizacion.

Actividad presenta los eventos de caja con autor una sola vez, nombres
legibles y fecha de caja. Interpreta tambien los eventos antiguos sin
reescribir Auditoria. Otros tipos de actividad conservan su presentacion.

Solo frontend, pruebas y documentacion. No cambia Codigo.js, formulas,
permisos, CSV, concurrencia, idempotencia, SCRIPT_URL ni frecuencias de polling.
Las pestanas internas no hacen consultas. Se conserva el formulario al
cambiar entre ellas, y la recuperacion de una operacion pendiente existente.
El boton de confirmacion nombra la accion seleccionada (Registrar abono,
Confirmar liquidacion, Confirmar conteo, Revertir movimiento, etc.). El mensaje
general es Movimiento registrado. Los IDs y payloads internos no cambian.

Pruebas adicionales:

node tests/caja-presentacion.test.cjs
node tests/caja.browser.cjs
node tests/movil.browser.cjs

Cobros se reviso en escritorio, iPhone/Android emulados y 320 px de ancho:
apertura, liquidacion, abono mixto, respuesta perdida/reintento, exportacion,
conteo/reversion, navegacion con teclado, filtros de campos y permisos.
Se corrigio un desbordamiento del ID largo de reversion en 320 px que
interferia con el area de pulsacion del formulario; la prueba incluye ese caso.
Tambien pasan los 18 casos anteriores de recuperacion movil y los nueve
grupos de horarios con 805 comparaciones. Se verificaron capturas.
La copia local .pruebas/index.html ya tiene el ajuste. Se comprobaron login,
cuadre historico y Actividad contra el backend de PRUEBAS en escritorio e
iPhone emulado, solo leyendo; no se modificaron los asientos del piloto.
No equivale a una prueba en Safari real o telefonos fisicos.

Para revisar, recargar esa misma copia de pruebas. Este ajuste visual no
necesita clasp push ni un deployment nuevo. El modulo completo sigue sin
publicarse en produccion y conserva los requisitos de aprobacion descritos
al final de este documento. Para revertir solo el ajuste, revertir su commit
de frontend y regenerar la copia local de pruebas; no restaurar hojas.

## Diagnostico

Se revisaron index.html y Codigo.js: identidad firmada, permisos de la cuenta
valentina, reservas por ID, concurrencia con withWriteLock, versiones y auditoria.
Se examinaron en modo lectura los dos Excel originales de Downloads: Cuadre
Diario tiene 13 hojas con caja, efectivo, transferencias, paquetes, saldos y
entregas; AGENDA CITAS tiene 8 hojas con agenda y campos de pago. No se
copiaron registros ni tarifas, ni se modificaron los originales.

## Modelo y flujo

Nueva hoja CajaArriendos, creada al confirmar el primer movimiento, no al leer.
Columnas: operationId, huella, asientoJSON. Cada fila es una operacion completa:
ID estable, fecha de caja, timestamp UTC, responsable/rol, profesional por ID,
concepto, importes, reparto, referencia de reserva y politica confirmada.
Pago mixto o repartido: una sola fila, sin escrituras parciales por reserva.
Los JSON permiten mantener varias aplicaciones atomicamente en un asiento.
No modificar estas filas a mano: un JSON invalido detiene la consulta.

Abrir Cobros consulta solamente bajo demanda; Fecha de caja determina el
cuadre y Reservas del permite liquidar otra fecha. Se agrupan los arriendos
por profesional. Sin tarifas deducidas: confirmar valor y criterio antes de
recibir/aplicar dinero. El listado de reservas excluye las notas.

Politica v1 conservada en cada liquidacion: anticipo 50%, saldo al finalizar,
cancelacion hasta 14:00 Bogota del dia anterior; prorrogas expresas hasta 15:00;
tardia e inasistencia 50%; liberacion sin cobro y emergencia autorizada.
La hora de aviso verifica oportuna/tardia contra el plazo registrado.
Liberacion y exencion requieren motivo y responsable. No cambian la agenda.
Los recordatorios de 50% son orientativos; Valentina confirma la liquidacion
y el dinero efectivamente recibido. Una reliquidacion exige motivo.

Un exceso ya pagado exige credito o devolucion pendiente. Solo la devolucion
realizada resta dinero. Aplicar credito y registrar deuda no son ingresos.
Anticipo sin asignar genera ingreso y credito; puede aplicarse despues.
La compra de paquete registra dinero y concepto, NO consumo ni inventario.
La deuda sin reserva y el saldo a favor inicial requieren concepto.

La apertura real es obligatoria, separada de la base objetivo editable
(predeterminada 200000). El dia siguiente no hereda efectivo automaticamente:
Valentina confirma el saldo inicial y puede conservar la base previamente fijada.
Las deudas y creditos se arrastran sin considerarse ingresos.
Esperado = inicial + efectivo recibido - gastos - devoluciones en efectivo
- entregas/retiros. Transferencias se muestran aparte.

El conteo con diferencia exige explicacion. Bloquea nuevos asientos hasta
revertirlo. Se puede revertir solamente el ultimo asiento vigente del dia;
no se borra nada. Se opera en fechas no futuras y no anteriores a la ultima
fecha registrada: para pagos antiguos usar la caja actual y aplicar al cargo.
Las consultas historicas siguen disponibles sin recalcular su politica.
Si se necesita corregir un asiento antiguo no ultimo, el piloto requiere
revision administrativa; no hay una correccion general automatica.

## Seguridad y recuperacion

Solo admin y cuenta valentina con rol asistente, verificados en backend.
No se confia en rol ni nombre enviados por el navegador. Caja no participa
en polling de agenda, Actividad o Reportes. Los eventos de caja en Actividad
se ocultan a socio y otros asistentes. La herramienta general de integridad
reconoce el nuevo tipo caja; no valida todavia internamente este nuevo libro.
Respaldo manual incluye CajaArriendos para admin, no para socio.

Cada escritura lleva operationId, huella del autor/datos y version global.
Validacion bajo lock; un versionado obsoleto se rechaza. La misma operacion
ya asentada devuelve exito aunque la version haya cambiado y no duplica
dinero ni auditoria. Un asiento permanece aunque se elimine su reserva.
El registro de operaciones de caja no caduca ni depende de CacheService.
No hay limpieza automatica: revisar crecimiento y respaldos antes de ampliarlo.

La operacion pendiente se guarda en sessionStorage antes de enviar; si ese
almacenamiento falla, NO se envia. El reintento conserva ID y payload incluso
al cambiar de vista o recargar la misma pestana. Una sesion vencida conserva
el comprobante para ingresar con la misma cuenta y verificarlo.
Cerrar la pestana puede perder sessionStorage: antes de repetir un movimiento
incierto, revisar Movimientos/Actividad con administracion. No se reenvia solo.
La escritura y Actividad no son una transaccion entre hojas: ante fallo de
auditoria se pide reintento; la siguiente escritura recupera la auditoria
del ultimo asiento antes de avanzar.

## Pruebas y limites

node --check Codigo.js (usar el nombre real con acento)
node tests/caja.test.cjs
node tests/caja.browser.cjs
node tests/horarios.test.cjs
git diff --check
clasp status

Pruebas sinteticas correctas: permisos, apertura diferente de base, penalidad
con/sin anticipo, pago mixto y repartido, saldo a favor y aplicacion,
devolucion pendiente/real, prorrogas, exenciones, deuda y credito inicial,
gastos, entrega a Ramiro, arrastres, conteo/diferencia, reverso,
versiones obsoletas, lock ocupado, reintentos, auditoria recuperada y reserva
eliminada. Los nueve grupos anteriores y 805 comparaciones siguen pasando.
Navegador: admin/escritorio y Valentina/iPhone emulado completan apertura,
liquidacion, pago mixto con respuesta perdida, cambio de vista, reintento
idempotente y CSV. Socio, profesional y otro asistente no ven Cobros.
Se revisaron capturas. No es prueba de telefonos fisicos ni del despliegue
real/CORS de Apps Script: eso debe validarse en una copia de prueba.

Google Sheets no permite consulta indexada por fecha: se lee la columna de
fechas y los bloques operativos relevantes, sin notas; el libro financiero
se lee una vez para reconstruir saldos acumulados. No se carga durante login
ni polling. A medida que crezca, medir antes de agregar mas funciones.
No incluye recaudos de consultas, pacientes, tarifas, consumo de paquetes,
liberacion automatica, comprobantes fiscales ni importacion de Excel.
Pesos enteros; una penalizacion que exige fracciones de peso se rechaza,
sin redondeo silencioso. Revisar tarifas y criterios excepcionales en piloto.

## Arranque recomendado

1. Respaldar Sheets y probar primero en una copia con Apps Script separado.
2. Valentina confirma fecha de corte, efectivo real, base, deudas y creditos
   por ID de profesional. No copiar historicos como nuevos ingresos.
3. Registrar manualmente cargos/creditos iniciales revisados y los anticipos
   anteriores que correspondan, sin volver a recibir dinero ya contabilizado.
4. Comparar app y Excel durante varios dias: efectivo, transferencias, deudas,
   devoluciones, entregas y diferencias; verificar CSV con Ramiro.
5. Aprobar operacion real solo despues de reconciliar esas diferencias.

## Publicacion y reversion

NO se publico. No ejecutar estos pasos hasta completar el piloto en copia:

git switch main
git merge --ff-only codex/cobros-arriendos
clasp push
clasp deploy --deploymentId AKfycbwtbD8VGPkhFg0nMuRW2uvIjLnLlVXclYvqRlyqgYpz_kKNLxSX2FrYCdmwW8mQhudv -d "Piloto cobros de arriendos"
git push origin main

Si main avanzo, revisar la integracion en vez de forzarla. SCRIPT_URL no cambia.
Revertir el commit y publicar frontend/backend anteriores para retirar el
modulo. Conservar CajaArriendos y Auditoria: nunca borrar la historia ni
restaurar saldos automaticamente. Exportar y respaldar antes de revertir.
