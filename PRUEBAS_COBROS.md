# Entorno separado de pruebas de cobros

Creado para el segundo enlace enviado por el usuario. El primer enlace no se
utilizo. No se copio informacion de produccion ni se modifico su despliegue.

- Hoja: https://docs.google.com/spreadsheets/d/1pvY2TMzEcyvCkuH8vOE61NVBcsnY4w4slysvlpk6w6E/edit
- Apps Script: https://script.google.com/d/1D4rRdZTqp8QU4Ufh_Njo7BGZOncVz9BiFPa2l4u_aAMljnNbIScn2GD_/edit
- Deployment de pruebas: AKfycbwEAkOrNNX2uLpvBNwqxE6j8Tzn_Vd29dWvOb_Mu5awmroug2YSgDnrA_PHJwIGjphW

## Estado

Se crearon Usuarios, Reservas, Bloqueos, Auditoria y Operaciones, ademas de
la pestana PRUEBAS. Hay cinco cuentas ficticias, seis reservas de ejemplo
del 29/11 al 01/12/2026 y ninguna apertura o movimiento de caja.
Zona horaria America/Bogota. Encabezados y valores verificados por API;
la presentacion nativa de Sheets no se verifico visualmente.

Se subio y desplego solamente el Apps Script nuevo. Tras la autorizacion del
propietario, se verificaron login y getCuadre: cuatro reservas ficticias del
dia y apertura sin registrar. Tambien se verifico la interfaz local en Chrome
contra este backend real de PRUEBAS, sin registrar movimientos economicos.
El HTTP 403 inicial quedo resuelto. El entorno esta accesible para el piloto.

## Paso del propietario

Abrir el Apps Script de pruebas, seleccionar autorizarPruebas y ejecutar.
Esta funcion solamente lee el nombre de la hoja de pruebas. Revisar y aprobar
los permisos solicitados por este proyecto. No abrir ni desplegar el proyecto
de produccion. Despues, volver a verificar la conexion.

## Copias locales

La carpeta .pruebas/ esta excluida de Git y de clasp en produccion.
Tiene su propio .clasp.json, con parentId e ID de script nuevos y comprobados.
preparar.cjs genera copias de Codigo.js y appsscript.json. El backend de esta
copia sustituye getActiveSpreadsheet por openById con el ID de PRUEBAS.
El index de esta copia apunta exclusivamente al deployment de pruebas y
muestra un aviso permanente para no ingresar dinero real.

Los archivos originales index.html, Codigo.js, appsscript.json y .clasp.json
se mantienen intactos. No se cambio SCRIPT_URL del frontend oficial.
accesos.json contiene contrasenas aleatorias de cuentas ficticias; no subirlo.
No reinstalar ni regenerar usuarios automaticamente sobre el libro poblado.

Cuando el propietario autorice, comprobar sin escrituras:

node .pruebas/verificar.cjs

Interfaz local verificada: .pruebas/index.html. Para abrirla en este Mac:

open /Users/ramirogasca/Desktop/Psiquilibrium/App/.pruebas/index.html

La copia local incorpora ahora la vista reorganizada en Arriendos, Registrar
y Movimientos, con resumen compacto, desglose y Actividad legible. Para verla
basta recargar la pagina ya abierta; no repetir asientos ni autorizaciones.
Se verifico el cierre del 01/12/2026 contra los registros existentes:
efectivo esperado 100000, transferencias recibidas 90000, pendientes 0 y
diferencia 0. La revision fue solo de lectura; no cambio el backend desplegado.

Cuenta operativa ficticia: valentina. Su clave esta en Usuarios!D3 de la hoja
de pruebas y en .pruebas/accesos.json. No usar credenciales de produccion.
Para probar desde otro equipo o telefono se necesitara
publicar UNICAMENTE esta copia en un destino de pruebas separado, no main.
No enviar este backend a produccion ni mezclar configuraciones de clasp.

La creacion dejo una carpeta temporal de inicializacion en /private/tmp;
la configuracion operativa de pruebas esta en .pruebas/, no en esa carpeta.

Retirar el entorno requiere detener el deployment nuevo y conservar o
eliminar expresamente los datos ficticios. No afecta ni revierte produccion.
