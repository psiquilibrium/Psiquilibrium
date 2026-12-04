# Paquetes de horas de arriendo (publicacion parcial)

## Publicacion autorizada: 4 de diciembre de 2026

Publicacion parcial por autorizacion expresa de Ramiro. Punto anterior:
main/origin 6c1d7b8, backend de produccion version 38 (Cobros y cuadre diario).
Se descargo el codigo de esa version a
/private/tmp/psiquilibrium-publicacion-paquetes-20261204 antes de subir cambios.
La hoja vinculada al proyecto se verifico mediante projects.get. Su copia
de respaldo completa se creo en Drive, sin modificar la original:
https://docs.google.com/spreadsheets/d/1GxscXizuNdQSh0tlAtoA1mUQW58_pNzLq6qXK6G3brs/edit
Lectura posterior confirma archivo nativo, shared=false y solo propietario.

Verificacion final: sintaxis, paquetes backend, caja backend, horarios,
presentacion, paquetes navegador y caja navegador aprobados. Las pruebas
de navegador usan datos simulados en escritorio, iPhone 13, Pixel 5 y ancho
320/compacto; no equivalen a telefonos fisicos. Se mantiene la limitacion
de conexion descrita abajo. No se importan saldos ni escriben cobros reales.

Backend publicado y listado de nuevo: version 39, descripcion Paquetes de
horas en Cobros - 2026-12-04, mismo deployment y SCRIPT_URL. Interfaz integrada
localmente en main mediante fast-forward; el envio a origin fallo por falta
de credenciales Git HTTPS. La conexion GitHub alternativa declara pull=true
y push=false: no se intento eludir ese permiso. origin/main sigue en
6c1d7b8, por lo que GitHub Pages aun muestra la interfaz anterior. La
publicacion NO esta completa y no se verifico una interfaz de Paquetes
publicada. El backend conserva compatibilidad con la interfaz anterior.

Pendiente: autenticar Git con una cuenta autorizada para escribir en
psiquilibrium/Psiquilibrium, ejecutar git push origin main y verificar que
GitHub Pages sirva el index.html nuevo. No repetir clasp push/deploy para
completar solo ese paso. No se registraron cobros ni horas en produccion.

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

## Piloto remoto completado: 4 de diciembre de 2026

Se ejecutaron las operaciones contra el deployment @2 de PRUEBAS, en la hoja
aislada, con la cuenta ficticia valentina. No se importaron saldos de Excel
ni se escribio en produccion. Se conservaron los cierres anteriores.

- Apertura ficticia 100000 y dos reservas nuevas identificadas como PRUEBA
  AUTOMATICA: una de 60 minutos y otra de 30 para Profesional ficticio 1.
- Saldo inicial ficticio validado: 30 minutos, sin ingreso. Vencimiento
  personalizado 2027-01-31; configurar luego 45 dias no lo modifico.
- Caso A: consumo de 30 minutos, cargo pendiente de 50000 por otros 30,
  sin ingreso. Repeticion identica sin doble descuento. Reversion devuelve
  los minutos y quita ese cargo.
- Caso B: compra de cinco horas por 200000 ficticios en transferencia.
  Repetir la solicitud devuelve el mismo paquete y no repite el ingreso.
  Uso de 30 minutos del saldo inicial y 30 del nuevo: quedan 270 minutos,
  con cero deuda de la reserva.
- Tardia de media hora: consumo de 15 minutos, sin penalidad monetaria.
  Reversion devuelve los 15. Otra solicitud con version anterior se rechaza.
- Un paquete vencido de control no pudo consumirse; su alta fue revertida.
- La configuracion de vigencia se restauro al valor previo (sin configurar).
- Actividad contiene un solo evento por las operaciones comprobadas pese
  a reintentos. Profesional y otro asistente no pueden consultar la caja.
- Cierres de 2026-12-01 y 2026-12-02 releidos: efectivo contado/esperado
  100000 y 150000 respectivamente; transferencias 90000 y 250000, sin
  diferencias ni paquetes aparecidos retrospectivamente.

Resultado de caja del 4 de diciembre: esperado 100000, transferencias 200000,
deuda 0; sin conteo final, para permitir revisar los registros de prueba.
El saldo inicial esta agotado y el paquete comprado tiene 4 h 30 min.
Los registros de prueba y sus reversiones se mantienen; no se borraron filas.

Se observaron tiempos de espera desde las herramientas de automatizacion.
Dos logins medidos respondieron en 2.1-2.9 s (0.43 s dentro de Apps Script)
y dos consultas de caja en 3.3-3.6 s. Una comparacion puntual HTTP/1.1
respondio, mientras HTTP/2 agoto 15 s; tambien hubo esperas posteriores
con HTTP/1.1. No es una causa raiz demostrada ni una correccion de la app.
Se completo usando conexiones separadas y reintentos con la misma solicitud
e operationId persistido antes de escribir. Las consultas son reintentables;
ninguna escritura se repitio sin esa proteccion. No se cambio SCRIPT_URL,
el servidor, permisos ni la configuracion de red del usuario.

Limitacion separada: la comprobacion visual directa contra Google no quedo
aprobada. Chrome automatizado mostro tiempos de espera en login/getAgenda,
antes de abrir Paquetes; se conservaron capturas y se probaron los reintentos.
Los casos funcionales remotos anteriores si terminaron y las pruebas visuales
locales en escritorio/movil siguen aprobadas. No confundir ambos resultados.

Para investigar la intermitencia, clasp logs no pudo consultar registros sin
un proyecto GCP asociado. No se configuro uno. Inicialmente la cuenta abierta
en Chrome no tenia acceso; no se cambio de cuenta sin autorizacion.

Tras la indicacion del usuario de usar Psiquilibrium, se consulto el editor
del proyecto de PRUEBAS desde ese perfil, ya autenticado. No se cambiaron
permisos, contrasenas, cuentas ni configuracion. Se leyo Ejecuciones, version 2:

- 4 dic 2026, 08:04:59: doGet, Error, 0 s.
- 4 dic 2026, 08:04:55: doGet, Completada, 2.471 s.
- 08:02:50, 08:02:15 y 08:01:40: doGet, Error, 0 s.
- 07:55:50: doPost, Error, 0 s; tambien hay doPost completadas en 1-3 s,
  algunas de 4-10 s, y otros fallos de 0 s durante las pruebas.

El menu tiene Registros de Cloud y Errores en Cloud deshabilitados. La
configuracion local ya usa exceptionLogging STACKDRIVER; no se habilitaron
servicios ni se vinculo un proyecto nuevo. El listado permite confirmar
fallos registrados, pero no muestra el mensaje interno de esas entradas.
La duracion 0 s por si sola no demuestra que el codigo nunca se inicio ni
identifica la causa. Tampoco permite atribuir el problema a Paquetes o a
lecturas lentas de Sheets. Una ejecucion Completada no sustituye las
comprobaciones funcionales del libro realizadas anteriormente.

No se publico Paquetes ni se recomienda dar por resuelta esa intermitencia.
## Medicion temporal sin hojas: 4 de diciembre de 2026

Con autorizacion explicita se publico solo en PRUEBAS una version 3 temporal
con pingPruebas: devuelve marca de prueba, nonce publico y tiempo del servidor.
Va antes del login y no accede a hojas, propiedades, cache ni bloqueos.
Se verifico localmente GET/POST con esos servicios prohibidos mediante proxies.
No se modificaron el Codigo.js de produccion, SCRIPT_URL ni permisos.

Resultados entre 11:43 y 11:44 America/Bogota (muestra pequena de diagnostico):

| Peticion | Respuestas | Tiempo total de las respuestas correctas | Tiempo en Apps Script |
| --- | --- | --- | --- |
| Ping, curl HTTP/1.1 | 4 de 6 | 1.4-2.2 s | 0-4 ms |
| Ping, Chrome sin sesion ni interceptacion | 3 de 4 | 1.0-2.1 s | 0-1 ms |
| Login ficticio POST | 1 de 1 | 3.6 s | 1.591 s |
| Agenda de semana, GET/POST | 2 de 3 | 1.5-3.2 s | 105 ms y 1.470 s |

Los fallos de curl vencieron a los 12 s sin recibir cabeceras de la primera
respuesta; el fallo de Chrome vencio tambien a los 12 s. Fallaron tanto
GET como POST de la sonda al combinar ambas pruebas. No se puede atribuir
el problema solamente a HTTP/2: curl estaba forzado a HTTP/1.1.

Conclusion acotada: la intermitencia puede reproducirse en una solicitud
que no lee Sheets ni valida usuarios. No requiere consultar reservas,
paquetes, auditoria o grandes rangos. Esto no identifica la causa exacta
entre cliente, red, entrada de Apps Script o plataforma, ni demuestra una
averia general de Google. Tampoco prueba que todos los usuarios fallen.
No se estima una tasa de fallo real a partir de estas diez sondas.

No se corrigio el problema aumentando timeouts, reescribiendo consultas ni
repitiendo cobros. Se guardaron solo metodo, timestamps, estado HTTP,
tiempos y resultado; no tokens, contrasenas, URLs firmadas ni datos clinicos.
La fuente archivada de la sonda y resultados JSON permanecen en .pruebas,
excluidos de Git/clasp. Una vez medida se restauro el codigo y el despliegue
de PRUEBAS a la version 2. Los datos de pruebas y sus reversiones se conservan.
Produccion no se publico ni se modifico. La conexion nativa intermitente
sigue pendiente; las pruebas funcionales de paquetes no cambian de resultado.

## Chrome habitual: consulta y recuperacion, 4 de diciembre de 2026

Se abrio la copia local de PRUEBAS en el Chrome habitual, sin modificar
reservas, pagos ni horas. Tras recargar, recupero la sesion ficticia y la
agenda: carga inicial 4.694 s (peticion 4.693 s, servidor 2.985 s), segun
las mediciones visibles de la app. No se considera una prueba de login
limpio: se recupero una sesion existente; un intento previo tuvo entrada
automatizada incorrecta y se descarta como evidencia de conexion.

La primera consulta de Cobros fallo por timeout a los 20.004 s. La app
mostro el aviso y mantuvo disponible Actualizar cuadre. Un unico reintento
manual recupero los datos sin cerrar la app. No se midio el tiempo exacto
del segundo intento ni se repitieron escrituras.

En Paquetes, Profesional ficticio 1 muestra el inicial agotado (0 de 30
minutos, vence 2027-01-31), el comprado con 4 h 30 min de 5 h iniciales
(vence 2027-02-15), y el historial con compras, consumos y reversiones.
Cobros conserva efectivo esperado 100.000, transferencias 200.000 y deuda
0, todos ficticios. La vigencia predeterminada continua sin configurar.

Conclusion: se verificaron consulta de paquetes y recuperacion manual en
Chrome habitual; tambien se reprodujo alli la intermitencia. No se ha
verificado otra red, un login limpio, ni dispositivos fisicos moviles.
Los errores de manifest por abrir mediante file:// no se interpretan como
fallos del backend. No se cambio codigo funcional ni se publico produccion.

## Comparacion tras cambio de conexion informado por el usuario

El 4 de diciembre de 2026, el usuario confirmo haber conectado el computador
al internet compartido del celular. Sin cambiar codigo, sesion, backend ni
datos, se repitio Actualizar cuadre en el mismo Chrome y copia de PRUEBAS.
La consola de la app registra dos consultas nuevas getCuadre correctas:
3.466 s y 2.543 s. Se distinguen de los resultados anteriores de esa misma
sesion: timeout de 20.004 s y recuperacion manual de 2.605 s.

En ambas actualizaciones se conservaron los datos visibles. Paquetes muestra
4 h 30 min disponibles, vencimiento 2027-02-15, inicial agotado e historial;
la caja sigue con 100.000 de efectivo esperado, 200.000 de transferencias y
deuda 0 ficticios. No se registraron movimientos ni se publico produccion.

La muestra es de dos consultas, no una prueba de estabilidad prolongada ni
de login limpio. El cambio de red es confirmado por el usuario, no por una
inspeccion de ajustes de red. El resultado es compatible con una diferencia
de conexion, pero no demuestra causalidad: tambien cambiaron el momento y
el estado previo del servicio. La causa de la intermitencia sigue abierta.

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
