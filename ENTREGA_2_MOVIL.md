# Entrega 2: recuperacion de apertura y navegacion movil

Preparada para revision, sin publicar ni modificar datos operativos.
Valentina reporto fallos en iPhone y Android, en navegador, al abrir/ingresar
y al cargar o navegar. No se tuvo acceso a esos dispositivos ni a sus errores.

## Diagnostico

Problemas comprobados en el codigo y reproducidos con fallos simulados:

1. La lectura de sesion estaba fuera de la proteccion de errores. Si el
   navegador rechazaba sessionStorage, React podia dejar de mostrar la app.
2. Un fallo al guardar la sesion interrumpia un login correcto antes de entrar
   a la agenda. La cuenta ya estaba validada, pero la pantalla no avanzaba.
3. Un error en la carga de otra semana terminaba la inicializacion del polling
   antes de instalar su temporizador y la recuperacion al regresar a la pagina.
4. Las escrituras no tenian un limite de espera. Una respuesta perdida podia
   dejar acciones pendientes y suspender indefinidamente la actualizacion.

La version anterior ya tenia limite de login, carga inicial con reintento,
secuencias para descartar lecturas antiguas, acciones optimistas y operaciones
idempotentes. Se conservaron esas protecciones. No se observo mas de un
temporizador activo en la prueba, pero faltaba recuperacion tras el punto 3.

Las librerias criticas estan en vendor/. No hay archivo, registro ni proceso
de actualizacion de service worker en el proyecto: no se agrego ni se limpio
ninguno. El manifiesto por si solo no mantiene una cache offline de la agenda.

Estas reproducciones demuestran riesgos corregibles, no prueban que los
telefonos de Valentina sufrieran exactamente esos fallos. Quedan como hipotesis
la conectividad, latencia de Apps Script, memoria disponible, suspension de
pestanas y cache HTTP del navegador. No se atribuye una causa definitiva sin
observar el fallo real.

## Cambios

Solo cambia el frontend operativo, index.html; no cambia Codigo.js, permisos,
SCRIPT_URL, estructura de Sheets, concurrencia ni deduplicacion del backend.

- Lectura y escritura de sesion tolerantes a almacenamiento no disponible. Un
  login valido puede continuar con la sesion en memoria. En ese caso, recargar
  la pagina puede pedir ingresar de nuevo; no se promete persistencia.
- No se limpia automaticamente el almacenamiento del usuario. Salir elimina
  solamente la sesion de la agenda de manera explicita y tolerante a errores.
- Limites de API independientes de que fetch se pueda cancelar. Se verifican
  tambien al regresar a la pagina, porque el celular puede suspender timers.
- Un solo temporizador, sin ciclos superpuestos, despues de la carga inicial.
  Su instalacion ya no depende del exito al cambiar de semana. Se atienden
  visibilitychange, pageshow y regreso de conexion con lecturas, no escrituras.
- Lecturas de version cancelables y proteccion ante respuestas de una sesion
  anterior. No se inicia otra comprobacion mientras hay una lectura pendiente.
- Actualizaciones fallidas o incompletas conservan los datos recibidos antes.
  Se muestra un aviso con Reintentar actualizacion, sin cerrar la aplicacion.
  Las fechas de cada vista siguen filtrandose: no se muestran citas de una
  semana anterior como si pertenecieran a otra.
- Crear/pegar/soltar exige que se haya cargado la vista elegida. No se interpreta
  una semana que fallo al cargar como disponibilidad libre.
- Escrituras sin respuesta liberan la espera. No se repiten automaticamente;
  el reintento manual de creacion conserva el operationId existente. Las demas
  acciones mantienen rollback y reconciliacion con lecturas del servidor.
- Entrar desactiva campos y evita envios repetidos. Actualizar tiene nombre
  accesible y se desactiva durante la lectura; el aviso se adapta al ancho movil.
- Se mantienen Actividad y Reportes bajo demanda, fuera del polling habitual.

## Tiempos y mediciones

| Paso | Antes | Despues |
| --- | --- | --- |
| Login | 15 s de limite | 15 s, con reintento y almacenamiento tolerante |
| Lectura de datos | 20 s | 20 s, conserva datos y ofrece reintento |
| Version del polling | 10 s | 10 s, cancelable y sin lectura superpuesta |
| Escritura sin respuesta | Sin limite | 30 s, sin repeticion automatica |
| Fallo al navegar de semana | Podia perder la recuperacion automatica | Conserva temporizador y recuperacion |

Los intervalos siguen siendo 30 s en agenda y 120 s en listados completos.
La instrumentacion existente de API, login, carga inicial, polling y primer
render se conserva; se agregan apertura, regreso y actualizacion manual.
window.__psiqMetrics conserva como maximo 100 mediciones en memoria, con nombre
del paso, duracion, resultado y tiempo de servidor cuando esta disponible.
No incluye token, contrasena, usuario, URL, nota ni contenido de reservas.

Las pruebas aceleran el reloj y simulan la red. No son una comparacion de
velocidad real antes/despues ni permiten prometer que Google responda antes.
El beneficio medido es recuperacion y espera acotada, no menor latencia del
servidor. Para comparar rendimiento real hacen falta mediciones en los equipos
afectados con la misma cuenta, vista y conexion.

## Pruebas y limitaciones

```bash
node --check Código.js
node tests/horarios.test.cjs
node tests/movil.browser.cjs
git diff --check
clasp status
```

Antes de los cambios se reprodujeron cuatro fallos en cada perfil movil: ocho
casos de diagnostico. Pasan 18 casos de recuperacion, nueve por perfil movil.
La suite usa datos ficticios e intercepta toda solicitud
a Apps Script, sin tocar Google Sheets. Incluye:

- Almacenamiento bloqueado al leer y al guardar.
- Login lento, credenciales incorrectas, sesion vencida y reintento.
- Sin conexion al ingresar y recuperacion sin cerrar.
- Carga inicial vencida; respuesta incompleta y conservacion de citas visibles.
- Fallo de otra semana y recuperacion con eventos de regreso/conexion.
- Escritura completada cuya respuesta se pierde: una sola creacion ficticia,
  sin reenvio automatico, con el mismo operationId al reintentar manualmente.
- Triple pulsacion de login, tres ciclos de polling, cambios rapidos de semana,
  un solo temporizador y ninguna carga anticipada de Actividad/Reportes.
- Metricas sin contrasenas ni errores de JavaScript; capturas del aviso movil.

Se ejecuta Chrome con emulacion de iPhone 13 y Pixel 5. No equivale a Safari,
Chrome Android ni telefonos fisicos; tampoco valida una PWA instalada. Los
eventos de regreso son simulados, no una suspension real del sistema operativo.
Las pruebas de horarios/backend siguen pasando con el frontend modificado.

No hay conflictos de datos ni columnas nuevas por esta entrega. No se guarda
una cache de reservas o bloqueos. No se resuelve una eventual caida de hosting,
descarga fallida de vendor/ ni un bloqueo del navegador antes de ejecutar JS.

## Publicacion independiente

Archivos: index.html, tests/movil.browser.cjs y este documento. Seleccionar el
commit de esta entrega en main solamente despues de aprobarlo. Se puede aplicar
sin la entrega 1; sus cambios de carga no dependen de los nuevos horarios.
Sustituir el marcador por el hash entregado y no repetir un commit ya aplicado.

```bash
cd /Users/ramirogasca/Desktop/Psiquilibrium/App
git status --short --branch
git switch main
git cherry-pick <hash_entrega_2>
node tests/movil.browser.cjs
git push origin main
```

Esta entrega sola no necesita clasp push ni nuevo deployment de Apps Script.
Esperar que GitHub Pages termine y comprobar en una pestana nueva la apertura.
No borrar almacenamiento ni pedir cerrar todas las aplicaciones como rutina.

## Prueba breve con Valentina

1. En iPhone/Safari y Android/Chrome, ingresar y navegar cuatro semanas, luego
   volver a la actual. Revisar una cita y los controles habituales de su rol.
2. Dejar abierta la agenda durante tres ciclos; abrir otra app y regresar.
3. Con citas ya visibles, quitar temporalmente la conexion y pulsar Actualizar.
   Confirmar aviso, datos conservados y reintento al recuperar la conexion.
4. Probar ingreso sin conexion y luego reintentar sin cerrar el navegador.
5. En un entorno o elemento controlado, comprobar crear/copiar/mover/cancelar
   y Actividad. No repetir una escritura incierta fuera de su reintento seguro.

Si vuelve a fallar, anotar hora, telefono, navegador, paso y texto del aviso,
sin enviar contrasenas ni datos de pacientes. Un error de credenciales debe
ser distinto de falta de conexion o espera del servidor.

## Reversion

git revert <hash_entrega_2>, validar y publicar main. No hay migraciones,
restauraciones ni limpieza de almacenamiento. La reversion de esta entrega no
quita los horarios del sabado de la entrega 1. Si solo se revierte la entrega
1, verificar cualquier conflicto de contexto en index.html y volver a correr
ambas suites antes de publicar.
