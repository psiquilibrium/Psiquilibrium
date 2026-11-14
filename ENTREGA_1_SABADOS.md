# Entrega 1: espacios exclusivos del sabado

Preparada para revision. No se publico ni se modificaron datos operativos.

## Diagnostico y decision

El cambio anterior ya implementaba siete dias, sesiones firmadas y permisos
de admin/cuenta `valentina` comprobados en backend dentro de `withWriteLock`.
El sabado tenia 08:00-12:00 ordinario y 14:00-18:00 restringido. Las vistas
comenzaban a las 08:00 y faltaban 07:00-08:00, 12:00-13:00 y 13:00-14:00.

Se conserva el origen historico de franjas: 0 sigue siendo 08:00. Los valores
-2 y -1 representan 07:00 y 07:30; no se renumeran filas existentes ni se
agregan columnas. 07:30 sirve para representar ocupaciones antiguas, no como
inicio permitido para una nueva reserva de media hora el sabado.

## Cambios

- Sabado 07:00-08:00: una hora, gestion exclusiva de admin y Valentina.
- Sabado 08:00-12:00: horas completas y permisos habituales.
- Sabado 12:00-18:00: horas completas, gestion exclusiva de admin y Valentina;
  incluye los nuevos espacios 12:00-13:00 y 13:00-14:00.
- Dias laborales y domingo conservan sus jornadas anteriores.
- Las cuatro representaciones de la agenda incluyen 07:00 y 07:30 sin cambiar
  el significado de las horas anteriores. Los formularios ofrecen solo inicios
  y finales validos para la cuenta y la jornada seleccionadas.
- Crear, editar, cancelar, eliminar canceladas, mover, copiar y gestionar
  bloqueos aplican la restriccion. Movimientos/copias verifican origen y destino.
- Los profesionales mantienen la consulta de sus reservas y la eliminacion
  habitual de canceladas fuera de los horarios restringidos.
- Se conservan locks, versiones, IDs de operacion y un solo evento de Actividad
  por una accion repetida equivalentemente.

Los espacios consecutivos siguen disponibles dentro de cada jornada. No se
unen automaticamente reservas entre jornadas con permisos diferentes.

## Ocupaciones existentes

Lectura de solo consulta del 13 de noviembre de 2026: 2455 filas de Reservas y
253 filas de Bloqueos. Se excluyeron notas, contrasenas y correos.

No se encontraron reservas futuras desde esa fecha ni bloqueos activos
aplicables que ocupen los nuevos espacios, incluyendo bloqueos semanales.
Se encontro una reserva historica en Reservas, fila 78, Consultorio 1,
25 de abril de 2026, 09:00-13:00, que ocupa 12:00-13:00. Se conserva intacta.
Los numeros de fila son referencias de esa lectura y pueden variar.

Estas conclusiones no reemplazan la comprobacion de disponibilidad al guardar:
otro dispositivo puede reservar despues de la lectura. El backend sigue
validando los conflictos bajo el bloqueo de escritura.

## Pruebas

```bash
node --check Código.js
node tests/horarios.test.cjs
node tests/sabados.browser.cjs
git diff --check
clasp status
```

Nueve grupos de pruebas aisladas pasan, con 805 comparaciones frontend/backend.
Se prueban las tres franjas nuevas, limites, duraciones de una hora, permisos
de admin/Valentina y rechazo de profesional/socio/otro asistente en las acciones
del backend, origen y destino, ocupaciones existentes, notas, estados, copias,
versiones, reintentos y un solo evento en Actividad. No se escribe en Sheets.

Ademas pasan 12 casos de interfaz: escritorio, iPhone 13 y Pixel 5, cada uno con
admin, Valentina, otro asistente y profesional. Se verifican las tres franjas,
formularios, horarios ordinarios, vistas, visibilidad de reservas propias,
acciones restringidas y ausencia de desbordamiento horizontal. Se revisaron
capturas de agenda y modal. Los datos son ficticios y las solicitudes se
interceptan; iPhone/Android son emulaciones sobre Chrome, no telefonos reales.

La prueba en telefonos reales sigue requiriendo revisar con Valentina las horas
de apertura, los controles y una reserva propia de un profesional. No realizar
operaciones de prueba en produccion sin una reserva o bloqueo controlado.

## Publicacion independiente

Archivos de esta entrega: `Código.js`, `index.html`, `tests/horarios.test.cjs`,
`tests/sabados.browser.cjs` y este documento. No cambia `SCRIPT_URL`.

Revisar y aplicar solo el commit de esta entrega a `main`. Si tambien se aprueba
la entrega 2, aplicar su commit despues. `clasp` publica los archivos de la rama
que este seleccionada, por lo que debe comprobarse la rama antes de subir.

```bash
cd /Users/ramirogasca/Desktop/Psiquilibrium/App
git status --short --branch
git switch main
git cherry-pick <hash_entrega_1>
node tests/horarios.test.cjs
clasp status
clasp deployments
clasp push
clasp deploy --deploymentId AKfycbwtbD8VGPkhFg0nMuRW2uvIjLnLlVXclYvqRlyqgYpz_kKNLxSX2FrYCdmwW8mQhudv -d "Amplia espacios exclusivos del sabado"
git push origin main
```

Los comandos de publicacion no se ejecutaron. Confirmar que la ejecucion de
GitHub Pages en Actions termina correctamente y que la web muestra 07:00.
El marcador `<hash_entrega_1>` se sustituye por el commit indicado al entregar;
no repetir el cherry-pick si ya esta aplicado. La rama de preparacion conserva
ambas entregas separadas para revision.

## Reversion

Revertir el commit de esta entrega con `git revert <hash_entrega_1>` en main,
repetir las validaciones y publicar frontend/backend juntos. No borrar ni
renumerar reservas nuevas que ya usen estas franjas: el codigo anterior no
mostraria 07:00 en la rejilla; sus registros siguen presentes en Sheets y deben
consultarse en las listas o por administracion. No restaurar ni migrar hojas
automaticamente. La entrega 2 tiene un commit y una reversion separados.
