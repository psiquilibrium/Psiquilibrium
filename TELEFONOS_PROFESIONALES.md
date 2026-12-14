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

En Usuarios, la columna I queda reservada para `consultaTelefonos` y la J
para `telefono`. Ambas se inicializan solo cuando se usan. El titular
se identifica por su sesión y el ID existente; la escritura no admite
cambios de identidad, roles, correo ni permisos. El teléfono se guarda
como texto literal, sin separadores visuales, conservando el prefijo.
Los números no se envían en login, agenda, Actividad ni listado administrativo,
y la ficha no los guarda en almacenamiento del navegador. No hay consultas
de contacto en el refresco periódico. Al retirar el acceso, la siguiente
consulta (incluida Copiar) se rechaza y cierra la ficha; no se pueden
retirar números que la persona ya vio o copió.

## Publicación y reversión

Con aprobación, verificar que I y J existen y están libres en Usuarios y
respaldar la hoja. Anotar las versiones vigentes. Actualizar primero
Apps Script en el despliegue existente y luego la interfaz, sin cambiar
`SCRIPT_URL`. Probar con una cuenta profesional y, si se autoriza, otra
de recepción; no importar contactos ni conceder permisos por defecto.
Para revertir, restaurar la interfaz y el backend anteriores. Dejar
las columnas y sus datos privados intactos para no perder información.

Sin publicación ni escritura de teléfonos reales durante esta entrega.
