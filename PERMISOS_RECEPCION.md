# Permisos de recepción

## Diagnóstico y funcionamiento

Antes, el servidor comprobaba la cuenta vigente para gestionar jornadas
especiales y Cobros, pero autorizaba únicamente a administradores y a la
asistente con ID `valentina`. Actividad usaba esa misma regla para incluir
movimientos de caja. La interfaz guardaba el estado de la sesión y tenía
su propia excepción por ID para Cobros.

Ahora, en **Todas → Usuarios → Editar**, solo un administrador activo
puede asignar los permisos independientes de Cobros y de horarios
especiales a asistentes. Las nuevas cuentas se crean sin permisos, aun
si una solicitud de alta intenta incluirlos. La hoja Usuarios guarda
los permisos en la fila del ID estable, con encabezados
`gestionaCobros` (G) y `gestionaJornadasEspeciales` (H). Una columna
ausente o un valor vacío equivale a no concedido. La edición no
sobrescribe una columna ocupada con otro significado. Cambiar a un rol
distinto de asistente retira las asignaciones; una cuenta desactivada no
puede usarlas. Cada cambio explícito se registra como evento de usuario
en Actividad.

Si falla la escritura en Actividad, la aplicación avisa: una concesión
sin registro no se conserva, pero una revocación no se deshace. En ese
caso, revisar el estado y la incidencia antes de continuar la publicación.

El servidor verifica cuenta activa, rol y permisos en cada operación
protegida, también antes de recuperar una escritura idempotente. Los
movimientos de caja siguen filtrados en Actividad. Al detectar pérdida
de acceso, la interfaz abandona Cobros, desmonta sus datos y oculta los
eventos de caja; mantiene el otro permiso si no fue retirado. No hay
notificación instantánea hacia pestañas inactivas: se detecta al recibir
la respuesta a una operación afectada. Las nuevas concesiones aparecen
al volver a iniciar sesión. La apertura de una sesión guardada anterior
a este cambio consulta sus permisos una vez; no se agrega nada al polling.

## Publicación por etapas (requiere aprobación)

1. Respaldar la hoja vinculada, confirmar que G y H existen en Usuarios
   y están disponibles, y anotar las versiones de producción del backend
   y de la interfaz. No hace falta editar manualmente reservas o caja.
2. Preparar una **versión puente temporal** del backend a partir de esta
   rama, conservando de forma transitoria la excepción anterior únicamente
   en el cálculo de permisos efectivos de `usuarioPublico`: dentro del
   caso asistente, usar `usuario[clave] === true || usuario.id === "valentina"`.
   No aplicarla a `usuarioAudit` ni a la carga de datos de Usuarios: la
   pantalla de administración debe mostrar las asignaciones almacenadas,
   no la excepción. Probar el puente en una copia aislada antes de publicarlo.
3. Publicar el puente en el despliegue existente de Apps Script y luego la
   interfaz nueva. Ya en esta etapa, **solo con autorización expresa**,
   un administrador editará la cuenta existente de Valentina y marcará
   ambos permisos. Reabrir la edición para confirmar los dos valores
   guardados y revisar los dos eventos de concesión en Actividad.
4. Probar en la copia aislada la versión final sin excepción con las dos
   asignaciones explícitas. Confirmar Cobros/Paquetes y gestión de una
   jornada especial con datos ficticios. En producción, no pasar al
   siguiente paso si falta una asignación o no se registró su concesión.
5. Publicar el backend final de esta rama en el mismo despliegue, sin el
   puente y sin cambiar `SCRIPT_URL`. Confirmar con la cuenta autorizada
   que abre Cobros y que aparecen los controles de horario especial,
   sin guardar reservas o cobros de verificación en producción. Solo
   después de eso, habilitar la cuenta de cobertura según la autorización.

## Reversión

Si falla la retirada de la excepción, restaurar primero la versión puente
en Apps Script: mantiene las asignaciones y el acceso de Valentina.
Si resulta necesario volver a la versión anterior a esta entrega, avisar
que la cuenta de cobertura pierde sus accesos delegados, restaurar la
interfaz anterior y luego el backend anterior al puente. Conservar las
columnas y los eventos de auditoría. No restaurar la hoja completa encima
de datos nuevos, borrar historial ni rehacer operaciones de caja.

## Pruebas locales

- `node tests/recepcion.test.cjs`: cuatro combinaciones, alta sin accesos,
  operaciones directas, dos sesiones, Actividad, cambio de rol,
  desactivación y Valentina con asignaciones explícitas, sin privilegio por ID.
- `node tests/recepcion.browser.cjs`: edición y retirada en escritorio
  y móvil emulado con backend simulado y dos pestañas abiertas.
- Regresión: `tests/horarios.test.cjs`, `tests/caja.test.cjs`,
  `tests/paquetes.test.cjs` y `tests/caja-presentacion.test.cjs`.

No se publicó, no se ejecutó el puente y no se modificaron cuentas reales.
