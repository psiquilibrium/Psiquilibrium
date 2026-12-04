# Paquetes de horas de arriendo (sin publicar)

## Diagnostico e integracion

Antes de este cambio, cajaPreparar(liquidacion) establecia un cargo monetario
y paquete solo recibia efectivo/transferencia. No existia saldo en minutos.
CuadreDiario conservaba operaciones pendientes mediante sessionStorage,
operationId y huella; registrarCuadre validaba version bajo withWriteLock.

Se reutiliza ese circuito: Paquetes es una pestana interna de Cobros, no una
vista principal nueva. Revisar reserva incorpora Usar paquete. Comprar otro
paquete o Vincular compra ya pagada conserva profesional, reserva, version
original y reparto. Tras guardar vuelve a la liquidacion: comprar NO consume.
La liquidacion requiere una segunda confirmacion explicita para consumir.
El comprobante pendiente incluye el retorno: una respuesta perdida se puede
verificar tras recargar sin perder el reparto ni volver a cobrar.

## Persistencia y permisos

Sin nuevas hojas ni columnas. CajaArriendos mantiene operationId, huella y
asientoJSON. Los nuevos movimientos agregan propiedades opcionales:

- paquete: ID PK_ + operacion, profesional, minutos iniciales, inicio,
  vencimiento y compra vinculada (o null para saldo inicial revisado).
- usosPaquete: reparto final de minutos de una liquidacion por paquete.
- cambiosPaquete: diferencias contra el reparto anterior; positivo consume,
  negativo restituye. Conserva reserva y fecha de servicio.
- minutosPaquete/minutosDinero: cobertura confirmada por criterio.
- configPaquetes.dias: propuesta para nuevas altas, null sin configuracion.

Los historicos sin esas propiedades conservan su significado. Los pagos de
paquetes antiguos NO se convierten solos: se ofrecen para vincular una vez,
del mismo profesional y sin nuevo ingreso. Los saldos de Excel solo se
registran manualmente con confirmacion de validacion y motivo. No se importa
ninguna hoja, no se deducen horas del importe pagado ni se crean creditos en
pesos por horas pendientes. No se modifica ninguna reserva operativa.

Mismo permiso verificado en backend: admin o cuenta valentina con rol
asistente. Socio, otros asistentes y profesionales no reciben estos datos.
Una lectura de getCuadre no crea hojas ni escribe. Paquetes usa los datos de
Cobros ya cargados; cambiar de pestana/profesional no hace solicitudes.
La respuesta incluye paquetesVersion; la interfaz rechaza operaciones de
horas si el servidor aun es anterior, en vez de cobrar sin dar de alta horas.
No se agregan llamadas al login ni al polling. El libro se lee una vez por
consulta de caja y se reconstruye en memoria. Revisar volumen antes de
ampliar el historial: no hay cache de saldos ni limpieza automatica.

## Reglas confirmadas

- Minutos enteros positivos. Un paquete admite hasta 525600 minutos.
- Vigencia predeterminada opcional de 1 a 3650 dias. Se suma al inicio
  usando calendario UTC, sin conversion de dia local. Inicio y vencimiento
  son fechas inclusivas de servicio en Bogota. Los vencimientos guardados
  no cambian cuando se modifica la configuracion.
- Sin vigencia, vencimiento obligatorio. Se puede indicar una fecha final
  especifica. En una compra desde una reserva se propone como inicio su
  fecha de servicio, visible y editable antes de confirmar.
- Un paquete debe corresponder al profesional y estar vigente en la fecha
  del servicio. Las consultas historicas muestran el saldo a la fecha de
  caja seleccionada. Vencido/agotado se conserva en pantalla e historial.
- Arriendo ordinario: cubrir la duracion completa. Tardia/inasistencia:
  cubrir el 50 % de minutos (30 min -> 15 min). Oportuna, liberada y exenta:
  cero minutos. Liberada con reparto requiere prorroga registrada.
- Cobertura parcial: cargo en pesos confirmado manualmente solo por los
  minutos sin cubrir; no hay tarifa nueva deducida del precio del paquete.
  El cargo no puede superar la proporcion sin cubrir del cargo completo.
  Con cobertura total el cargo monetario debe ser cero. No suma ingresos
  hasta recibir un pago. El reparto nunca puede superar el objetivo.
- La reliquidacion calcula diferencias, no repite el descuento anterior.
  Si habia dinero aplicado excedente, conserva la eleccion existente de
  saldo a favor o devolucion pendiente. No devuelve dinero automaticamente.
- Un pago existente solo puede dar de alta un paquete vigente no revertido.
  Compra con horas guarda pago y alta juntos, en una sola fila idempotente.
- Version global y lock: saldo cambiado por otro dispositivo se rechaza.
  ID repetido con la misma huella devuelve el resultado original y paqueteID;
  no duplica consumo, cobro ni Actividad. No hay reenvios automaticos.
- Reversion conserva la restriccion de caja existente: solo ultimo movimiento
  vigente del dia operativo. Un conteo se revierte primero. No se agrega una
  herramienta para revertir arbitrariamente eventos con dependencias.
- Historial, CSV y Actividad conservan referencias por ID, minutos, gestor,
  fecha y motivo aunque se elimine la reserva. No se guardan notas clinicas.

## Verificacion local

```bash
node --check Código.js
node tests/paquetes.test.cjs
node tests/paquetes.browser.cjs
node tests/caja.test.cjs
node tests/caja-presentacion.test.cjs
node tests/caja.browser.cjs
node tests/horarios.test.cjs
git diff --check
clasp status
```

Paquetes backend: aceptacion A (30 min + deuda por otros 30 sin ingreso), B
(compra de 5 h, 30 min usados, 4 h 30 restantes y un ingreso), version obsoleta,
sobregiro, vigencia configurable/personalizada, 15 min de penalizacion,
reliquidacion/restitucion, vinculo unico de pago, permisos, lectura sin
escrituras e historial sin reserva. Crear y mover reservas se prueban sin
consumo de minutos ni movimientos nuevos de caja. Casos sinteticos, no
operaciones reales.

Navegador: escritorio, iPhone 13, Pixel 5 y 320 px emulados en Chrome; A/B,
compra guardada con respuesta perdida, recarga y verificacion conservando
reparto. Tambien alta inicial, configuracion, pago existente sin otro cobro,
cancelacion tardia de media hora (15 min), reversion y CSV de minutos.
Verificacion de anchos y capturas. No equivale a telefonos fisicos ni a una
prueba contra el despliegue remoto de Apps Script.

## Prueba separada antes de publicar

1. Usar el entorno aislado ya creado; no ejecutar clasp desde la raiz.
2. Regenerar la copia con .pruebas/preparar.cjs (deployment de PRUEBAS de
   PRUEBAS_COBROS.md). Esto no importa saldos ni modifica Sheets.
3. Desde .pruebas, comprobar clasp status y que el scriptId sea el de pruebas,
   subir backend y actualizar SOLAMENTE su deployment. Backend cambia ahora;
   recargar solo el HTML no basta. No borrar los cierres de prueba anteriores.
4. En una caja de prueba abierta, repetir A y revertirla. Repetir B. Comprobar
   saldo, dinero, Actividad y CSV. Probar fecha personalizada, penalizacion de
   15 minutos y reversion. Intentar el mismo consumo desde dos ventanas.
5. Revisar con Valentina saldos reales y vigencias antes de dar altas manuales.

No se ha publicado. SCRIPT_URL y .clasp.json de produccion no cambian.

## Publicacion y reversion posteriores

Con aprobacion y respaldo previo, verificar la version anterior con
clasp deployments. Integrar esta rama sin forzar y publicar backend antes
del frontend usando el mismo deployment, sin cambiar SCRIPT_URL. No mezclar
.pruebas ni output con los archivos del modulo.

Si no se han registrado horas reales, revertir los commits del modulo y
volver a publicar frontend/backend anteriores. Si ya se registraron horas,
pausar el uso de Cobros y conciliar antes de volver al backend anterior:
el backend viejo no interpreta los consumos nuevos. Conservar CajaArriendos
y Auditoria; nunca borrar filas, restaurar saldos ni reaplicar consumos
automaticamente como parte de una reversion de codigo.
