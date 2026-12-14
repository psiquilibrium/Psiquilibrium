# Teléfonos de profesionales

- Profesional: abrir el menú del nombre de usuario → **Mi perfil**.
  Nombre y correo son de lectura. Para quitar el teléfono, vaciar el campo
  y pulsar **Guardar teléfono**.
- Recepción: **Todas → Consultar teléfono**. Buscar por nombre o ID,
  seleccionar a la persona y pulsar **Ver ficha**. **Copiar número**
  vuelve a comprobar el permiso en el servidor antes de copiar.
- Administración: **Todas → Usuarios → Editar → Consultar teléfonos de
  profesionales**. Este permiso es independiente de Caja y horarios
  especiales. Las cuentas nuevas no lo heredan. Tras concederlo, el
  asistente puede volver a entrar para que aparezca el botón.
- **Editar teléfono** se ofrece a administración y a asistentes con ambos
  permisos de teléfonos vigentes. Para quitar un número desde la ficha,
  dejar el campo vacío y guardar. La edición delegada deja en Actividad
  el gestor, el profesional y el tipo de cambio, nunca los números.
  Revocar solo la edición conserva la consulta.

En Usuarios, la columna I queda reservada para `consultaTelefonos`, la J
para `telefono` y la K para `editaTelefonos`. Se inicializan solo cuando se usan. El titular
se identifica por su sesión y el ID existente; la escritura no admite
cambios de identidad, roles, correo ni permisos. El teléfono se guarda
como texto literal, sin separadores visuales, conservando el prefijo.
Los números no se envían en login, agenda, Actividad ni listado administrativo,
y la ficha no los guarda en almacenamiento del navegador. No hay consultas
de contacto en el refresco periódico. Al retirar el acceso, la siguiente
consulta (incluida Copiar) se rechaza y cierra la ficha; no se pueden
retirar números que la persona ya vio o copió.

## Publicación y reversión

Con aprobación, verificar que K existe y está libre en Usuarios y
respaldar la hoja, conservando los datos existentes de I y J. Anotar las versiones vigentes. Actualizar primero
Apps Script en el despliegue existente y luego la interfaz, sin cambiar
`SCRIPT_URL`. Probar con una cuenta profesional y, si se autoriza, otra
de recepción; no importar contactos ni conceder permisos por defecto.
Para revertir, restaurar la interfaz y el backend anteriores. Dejar
las columnas y sus datos privados intactos para no perder información.

Sin publicación ni escritura de teléfonos reales durante esta entrega.

## Alta de cuentas profesionales

Desde **Todas → Nuevo profesional**, administración o recepción con
**Crear cuentas de profesionales** puede dar de alta una cuenta activa
de rol Profesional con teléfono opcional. El nombre, ID, correo y
contraseña se validan con el alta existente. El permiso no da acceso a
consultar o editar teléfonos ni a gestionar usuarios existentes.

La contraseña se envía en el cuerpo de la solicitud de alta y no
aparece en la confirmación ni en Actividad. Actividad muestra gestor,
ID creado y fecha; no incluye el teléfono. La fila guarda en una
sola escritura la cuenta, el teléfono literal y un comprobante sin
credenciales. Tras una respuesta perdida, **Reintentar alta** conserva
el comprobante en el formulario y recupera el resultado sin duplicados.
Si el permiso se retira, incluso ese reintento requiere autorización
vigente. La comprobación de duplicados sigue activa si se cierra el
formulario y se inicia otro alta.

Antes de publicar, respaldar y comprobar que L y M de Usuarios están
libres: L es `creaProfesionales` y M es `operacionAltaProfesional`.
Mantener J (teléfono) y los datos existentes. Verificar primero el alta
y el inicio de sesión en una copia aislada de Apps Script y Sheets.
Publicar servidor e interfaz en ese orden, sin cambiar `SCRIPT_URL`.
No asignar permisos reales ni retirar accesos a Sheets como parte
automática del despliegue. Para revertir, restaurar la interfaz y el
servidor anteriores; conservar las cuentas, teléfonos y auditoría.
