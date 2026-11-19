# Aviso temporal de fin de ano 2026-2027

Preparado para revision, sin publicar. Cambio exclusivamente informativo.

## Presentacion y vigencia

- Visible sobre el calendario en Agenda y Semana para todos los roles.
- Las tres fechas aprobadas permanecen visibles; el texto adicional sobre
  vacaciones y gestion del 4 al 10 de enero se despliega sin abrir ventanas.
- El formulario de nueva reserva muestra un recordatorio para fechas entre
  2026-12-23 y 2027-01-10, inclusive, mientras el aviso siga vigente.
- Aviso y recordatorio desaparecen desde 2027-01-11 a las 00:00 en
  America/Bogota, equivalente a 2027-01-11T05:00:00Z. No depende de la zona
  horaria configurada en el equipo.
- Un temporizador local comprueba el retiro aun con la pagina abierta. El
  plazo se limita al maximo soportado por setTimeout para evitar desbordamientos.
  Tambien se comprueba al volver a la pagina con los eventos existentes de
  visibilidad, pageshow y conexion. Los listeners se retiran al desmontar.

Se usa el reloj del dispositivo; no se pide la hora al backend. Si el equipo
tiene una fecha incorrecta, la vigencia puede reflejar esa fecha incorrecta.
Al publicar, una pagina ya abierta necesita recargarse una vez para recibir el
nuevo codigo; despues el retiro no necesita recarga manual.

## Alcance

No bloquea fechas ni operaciones. No cambia reservas, bloqueos, horarios,
permisos, auditoria, idempotencia, drag and drop ni copiar/pegar. No agrega
solicitudes al backend ni modifica la frecuencia del polling.

Archivos: index.html, tests/fin-ano.browser.cjs y este documento.
Codigo.js, SCRIPT_URL, manifest y librerias no cambian.

## Verificaciones locales

```bash
node tests/fin-ano.browser.cjs
node tests/horarios.test.cjs
node tests/movil.browser.cjs
node tests/sabados.browser.cjs
git diff --check
clasp status
```

La suite nueva compila el JSX con Babel local y comprueba limites inclusivos,
medianoche de Bogota, todos los roles, Agenda/Semana, texto aprobado,
desplegable, formulario y creacion sin bloqueo usando datos ficticios.
Simula el 10/11 de enero, zonas de Tokio y Los Angeles, regreso a la pagina,
retiro con formulario abierto y pantallas estrechas de 320x568 y 320x400. El retiro por
temporizador no genera consultas; regresar a la pagina conserva solamente la
actualizacion normal ya existente. Incluye capturas y comprobaciones de ancho.

Las pruebas de navegador utilizan Chrome con emulacion de iPhone/Android;
no sustituyen una revision en telefonos fisicos o Safari real. Ninguna prueba
accede a los datos operativos de Apps Script o Sheets.

Resultado: 24 casos del aviso correctos, mas 18 de recuperacion movil y 12 de
interfaz de sabados. Se mantienen correctos los nueve grupos de horarios con
805 comparaciones frontend/backend, la sintaxis y la compilacion Babel local.

## Publicacion despues de aprobar

El cambio queda en un commit local de la rama codex/aviso-fin-ano. Con el arbol
de trabajo limpio, integrar y publicar solo despues de revisarlo:

```bash
cd /Users/ramirogasca/Desktop/Psiquilibrium/App
git status --short --branch
git switch main
git pull --ff-only origin main
git merge --ff-only codex/aviso-fin-ano
git push origin main
```

Si falla un comando, detenerse antes de continuar. No usar force push.
No necesita clasp push ni redeploy de Apps Script. Esperar la publicacion de
GitHub Pages y recargar la agenda. Revisar las fechas y abrir el formulario de
una reserva de prueba dentro y fuera del periodo, sin guardar datos reales.

Para revertir, aplicar git revert al commit de este aviso y publicar main.
No hay datos, columnas o migraciones que restaurar. La desaparicion programada
del aviso en enero no requiere otro despliegue.
