# Horarios y jornadas especiales

Estado: cambios locales preparados; no publicados y sin escrituras en Sheets.
Diagnostico de datos: lectura realizada el 3 de noviembre de 2026.
Verificacion local retomada el 5 de noviembre de 2026.

Decision confirmada el 6 de noviembre de 2026: el descanso de lunes a viernes
queda de 12:30 a 14:00. Se pueden publicar las nuevas reglas conservando todas
las citas y bloqueos existentes. Sus ajustes operativos se haran manualmente
si son necesarios; no son un requisito previo para esta publicacion.

## Distribucion implementada

| Dias | Jornada | Intervalo | Gestion |
| --- | --- | --- | --- |
| Lunes a viernes | 08:30-12:30 | 30 minutos | Permisos habituales |
| Lunes a viernes | 14:00-18:00 | 60 minutos | Permisos habituales |
| Sabado | 08:00-12:00 | 60 minutos | Permisos habituales |
| Sabado | 14:00-18:00 | 60 minutos | Admin y cuenta autorizada de Valentina |
| Domingo | 08:00-12:00 y 14:00-18:00 | 60 minutos | Admin y cuenta autorizada de Valentina |

El final es hora de cierre. Se permiten varios espacios consecutivos dentro
de una sola jornada. Ninguna reserva nueva puede atravesar el descanso.
La base interna conserva franjas de 30 minutos desde las 08:00; no cambia
el significado de las fechas, franjas o duraciones ya almacenadas.

## Diagnostico del codigo anterior

- La semana tenia seis dias y las celdas ocultaban el sabado desde las 12:00.
- Los formularios ofrecian todas las medias horas entre las 08:00 y las 18:00.
- Crear, copiar y mover no validaban la jornada completa en backend.
- El formulario de edicion permitia cambiar visualmente el inicio, pero el
  backend de edicion solo guardaba duracion y nota. Ahora el inicio se muestra
  fijo; el movimiento sigue utilizando la accion existente.
- Los tokens anteriores eran Base64 de ID, rol y fecha, sin firma. Para que
  una solicitud manipulada no pueda atribuirse el permiso especial, las
  sesiones nuevas llevan firma HMAC. Las sesiones anteriores requieren ingresar
  de nuevo. Las contrasenas y los usuarios existentes se conservan.

## Identidad y permisos

La lectura de Usuarios identifico `valentina`, con rol `asistente`.
El permiso no depende de su nombre visible y no se concede a otros asistentes.
Cada escritura de agenda verifica la firma de sesion, la unicidad del ID, la
cuenta activa y el rol actual leido de Usuarios dentro de `withWriteLock`.
Admin usa el rol vigente; Valentina necesita su ID exacto y rol asistente.

Las comprobaciones de jornada se aplican al origen y al destino de movimientos
y copias. Editar comprueba el horario original y cualquier duracion nueva.
Cancelar y eliminar comprueban el horario original, incluso para canceladas
ajenas. Fuera de jornadas especiales se conserva el permiso de los profesionales
para eliminar reservas canceladas de otros profesionales. Reconfirmar sigue
reservado a admin, igual que antes.

## Incompatibilidades pendientes

La lectura de Reservas reviso 2296 filas de datos. Se identificaron 1536 reservas
activas confirmadas, de las cuales 210 no cumplen la nueva distribucion:
153 por intervalo y 57 por apertura, cierre o cruce del descanso.
Estos conteos son una fotografia del 3 de noviembre y sirven como referencia
para la revision manual posterior. No se leyeron notas de pacientes ni contrasenas.

Seis incompatibilidades estaban fechadas desde el 3 de noviembre:

| Fila en Reservas | Fecha | Consultorio | Horario conservado |
| --- | --- | --- | --- |
| 2113 | 2026-11-06 | 4 | 16:00-17:30 |
| 2167 | 2026-11-04 | 2 | 14:00-16:30 |
| 2279 | 2026-11-14 | 3 | 09:00-11:30 |
| 2292 | 2026-11-28 | 1 | 08:30-09:30 |
| 2293 | 2026-11-28 | 1 | 09:30-10:30 |
| 2295 | 2026-11-04 | 3 | 16:30-17:30 |

Se conservan y se muestran como horarios anteriores. Un cambio posterior de
duracion o destino debe ajustarse a las jornadas vigentes. No se redondean horas.
Las filas son referencias de esa lectura y pueden cambiar si alguien reorganiza
la hoja; confirmar fecha, consultorio y horario antes de cualquier intervencion.

En Bloqueos se encontraron nueve filas activas semanales que ocupan
12:00-12:30 entre semana, todas con alcance `todos`:

| Filas en Bloqueos | Dia | Horario almacenado |
| --- | --- | --- |
| 19, 20, 21, 22 | Martes | 12:00-14:00 |
| 23 | Miercoles | 12:00-14:00 |
| 24, 27 | Jueves | 12:00-14:00 |
| 28 | Viernes | 12:00-14:00 |
| 45 | Lunes | 12:00-13:00 |

Son candidatos a bloqueos de almuerzo. Por decision confirmada se conservan
sin cambios. Mientras sigan activos, el sistema respeta su ocupacion y no libera
12:00-12:30 automaticamente. Si es necesario, administracion revisara su
finalidad y los duplicados y los ajustara manualmente despues de publicar.

Tambien hay diez bloqueos activos antiguos con fecha en C y franja en D, mientras
el codigo actual escribe franja en C y fecha en D: filas 2, 4, 5, 8, 9, 11, 13,
14, 16 y 17. El adaptador reconoce cada fila por sus valores y la lee en memoria.
Un movimiento solicitado conserva el orden original de sus columnas. No hay
migracion ni modificacion de encabezados. Esto puede hacer visibles ocupaciones
antiguas que antes no se representaban bien; su vigencia queda para revision manual.

## Archivos

- `Código.js`: jornadas, sesiones firmadas, actor vigente, validacion de origen
  y destino y compatibilidad de lectura con bloqueos antiguos.
- `index.html`: siete dias, intervalos segun jornada, gestion restringida,
  detalle de reservas anteriores y ajustes moviles.
- `.claspignore`: patron compatible con la normalizacion Unicode de macOS.
  Debe rastrear solamente el backend y `appsscript.json`.
- `tests/horarios.test.cjs`: pruebas aisladas con hojas y usuarios ficticios.

La firma se genera con una clave en Script Properties
(`agendaSessionSigningKey_v1`), creada durante el primer login tras publicar.
No requiere columnas nuevas en ninguna hoja. Conservar esa propiedad entre
despliegues; no incluir su valor en Git ni en informes.

## Pruebas locales

```bash
cd /Users/ramirogasca/Desktop/Psiquilibrium/App
node --check Código.js
node tests/horarios.test.cjs
git diff --check
clasp status
```

La prueba usa el Babel local y compara 735 combinaciones frontend/backend.
Comprueba permisos por rol, cuenta renombrada/desactivada, token manipulado,
origen/destino, CRUD especial, versiones desactualizadas, idempotencia,
un solo evento de Actividad, canceladas ajenas ordinarias, 12:00-12:30 libre
y lectura/movimiento conservador de bloqueos antiguos. No conecta a Sheets.

La prueba visual con Chrome y respuestas de servidor ficticias paso en 12 casos:
admin, Valentina, otro asistente y profesional a 1440x1000, 390x844 y 320x640.
Se comprobo el detalle de la reserva especial, los botones permitidos, el
formulario de horas completas, la consulta propia en Mis reservas, la ausencia
de errores JavaScript y el ancho de pagina. Actividad y Reportes no se cargaron.
La prueba detecto y permitio corregir el desbordamiento del encabezado a 320 px.
Las pruebas de interfaz no enviaron solicitudes al backend real.

## Publicacion

La decision operativa ya esta confirmada: conservar los registros existentes
y publicar las nuevas reglas. Los comandos siguientes no se han ejecutado
y no ajustan los bloqueos de almuerzo ni modifican citas existentes.
Guardar la version desplegada actual con `clasp deployments` para poder volver
a ella. Publicar backend y frontend en la misma ventana, avisando que sera
necesario ingresar de nuevo una vez.

```bash
cd /Users/ramirogasca/Desktop/Psiquilibrium/App
clasp status
clasp deployments
clasp push
clasp deploy --deploymentId AKfycbwtbD8VGPkhFg0nMuRW2uvIjLnLlVXclYvqRlyqgYpz_kKNLxSX2FrYCdmwW8mQhudv -d "Actualiza horarios y protege jornadas especiales"
git add Código.js index.html .claspignore tests/horarios.test.cjs HORARIOS_Y_JORNADAS.md
git commit -m "Actualiza horarios y protege jornadas especiales"
git push origin main
```

## Pruebas manuales tras publicar

1. Volver a ingresar con admin, Valentina y profesional en escritorio y movil.
2. Probar 08:30 y 12:00-12:30 de lunes a viernes, y 17:00-18:00 por la tarde.
3. Confirmar rechazo de reservas que crucen el descanso o el cierre.
4. Admin/Valentina: crear, editar, mover, copiar, cancelar y eliminar canceladas
   de jornadas especiales; comprobar una sola entrada en Actividad.
5. Profesional: consultar su reserva especial y confirmar ausencia de acciones;
   comprobar que puede eliminar una cancelada ajena en horario ordinario.
6. Mover desde y hacia jornadas especiales; probar doble toque y conflicto de
   version desde dos sesiones. Estos ultimos requieren dos sesiones reales.
7. Confirmar visibilidad de las reservas anteriores y vigencia de los bloqueos.
8. Confirmar que Actividad y Reportes se cargan solo al abrir esas vistas.

## Reversion

Si se publica como un unico commit y no hay cambios posteriores, usar
`git revert HEAD`, revisar el resultado, hacer `git push origin main`, `clasp push`
y volver a desplegar el backend. Con commits posteriores, revertir el hash
especifico de este cambio en lugar de `HEAD`. Tambien puede volver a desplegarse
la version de Apps Script registrada antes de publicar mediante
`clasp deploy --deploymentId <ID_ACTUAL> --versionNumber <VERSION_PREVIA>`.
El frontend y el backend deben volver juntos. No restaurar Sheets: esta entrega
no cambia registros ni crea columnas. Tras revertir puede ser necesario ingresar
de nuevo por el cambio de formato de sesion.
