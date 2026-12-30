# Contraseña de administrador de Nextcloud en Contabo

El Compose de `contabo/nextcloud/` ejecuta Nextcloud All-in-One (AIO). AIO no
consume `NEXTCLOUD_ADMIN_PASSWORD` como variable del contenedor maestro para
crear la cuenta inicial. El secreto de Infisical con ese nombre se aplica con
`occ user:resetpassword` dentro del contenedor de Nextcloud, usando
`--password-from-env`.

El workflow **Set Nextcloud admin password on Contabo** cambia únicamente la
contraseña de la cuenta `admin` del contenedor `nextcloud-aio-nextcloud`. No
reinicia otros contenedores, no modifica Compose, Caddy, DNS, puertos ni reglas
de firewall. Requiere que Nextcloud AIO ya haya terminado su instalación y que
el contenedor de Nextcloud esté en ejecución. Si no está listo, el workflow
falla sin cambiar contenedores.

En Infisical, `NEXTCLOUD_ADMIN_PASSWORD` debe tener al menos 24 caracteres y
ser de una sola línea. El workflow la carga desde el mismo proyecto y entorno
Infisical configurados para los demás workflows de producción de Contabo,
transfiere el secreto como archivo temporal con permisos restringidos y lo
elimina al terminar.
