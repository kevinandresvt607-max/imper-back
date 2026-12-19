# Backend local de El Imperio Chino

Backend NestJS/TypeScript que reemplaza el proceso principal Electron para la futura interfaz web. Se conserva el RPC `POST /api/rpc` con cuerpo `{ "channel": "sales:create", "data": {} }` y respuestas `{ "ok": true, "data": ... }` o `{ "ok": false, "error": "..." }`. Sólo se despachan los canales IPC registrados del sistema anterior.

## Requisitos e inicio

- Node.js 22–26 y npm.
- `npm install`, `npm run build`, `npm test`.
- `npm run start:dev` o `npm start`.
- Escucha exclusivamente en `127.0.0.1:3010` por defecto (`PORT` cambia el puerto, no el bind).
- CORS y validación de `Origin` aceptan exactamente `IMPER_FRONT_ORIGIN`, por defecto `http://localhost:3000`.
- La interfaz debe llamar con `credentials: 'include'` y `Content-Type: application/json`.

Ejemplo de RPC: `fetch('http://localhost:3010/api/rpc', { method:'POST', credentials:'include', headers:{'Content-Type':'application/json'}, body:JSON.stringify({channel:'auth:login',data:{email,password}}) })`.

Las sesiones de usuario son por cliente y se almacenan en cookie `imper.sid` `HttpOnly`, `SameSite=Lax`, con expiración de ocho horas y regeneración al iniciar sesión. Las credenciales se validan en Firebase Auth desde el backend; el navegador sólo recibe el perfil local autorizado y la cookie de sesión, no tokens de Firebase. El inicio de sesión exige un correo verificado y vinculado a un usuario activo de SQLite. En HTTP local el atributo `Secure` se selecciona automáticamente según el transporte. Para forzar `Secure`, configura `IMPER_COOKIE_SECURE=true` junto con `IMPER_TLS_KEY_FILE` e `IMPER_TLS_CERT_FILE` (certificado local) y usa un origen `https://localhost:3000`. El almacén de sesiones en memoria es apropiado para un proceso local único, no para escalar instancias.

## Firebase Auth

Activa el proveedor **Correo electrónico/contraseña** en Firebase Authentication. Configura `FIREBASE_API_KEY` en el entorno del proceso Nest con el `apiKey` de la aplicación web de Firebase; el backend usa HTTPS contra Identity Toolkit para iniciar sesión, crear cuentas y solicitar restablecimientos. La clave API identifica el proyecto, no es una clave de servicio; restríngela a las APIs que usa el proyecto y no la escribas en el código fuente. No se requiere una clave privada de cuenta de servicio.

Para vincular el primer administrador de una base existente, crea su cuenta en Firebase, verifica el correo y configura `FIREBASE_BOOTSTRAP_ADMIN_EMAIL` con ese correo antes del primer inicio de sesión. El backend la asocia únicamente si hay exactamente un administrador activo todavía sin correo ni identidad vinculada. Después, desde **Usuarios**, asigna correos a las cuentas locales existentes; al iniciar sesión por primera vez con ese correo verificado, se vincula su identidad Firebase. Los usuarios nuevos se crean desde **Usuarios** y reciben un correo de verificación.

El enlace **¿Olvidaste tu contraseña?** envía el restablecimiento a través de Firebase. La respuesta es genérica para no revelar si un correo está registrado. El usuario administrador puede solicitar el mismo enlace desde la gestión de usuarios. Configura y personaliza las plantillas de verificación y restablecimiento de Firebase Authentication, además de sus dominios autorizados.

Para desarrollo automatizado, `FIREBASE_AUTH_EMULATOR_HOST` puede apuntar a un emulador local en formato `host:puerto`; no lo configures en producción.

## Datos SQLite existentes

El directorio por defecto mantiene compatibilidad con el archivo instalado:

- Windows: `C:\TitosExpressData\titos.db`
- Linux/macOS: `~/TitosExpressData/titos.db`

`IMPER_DATA_DIR` permite usar otro directorio. Se aplican las migraciones 1–7 del esquema Electron en el mismo archivo, sin conversión ni movimiento de datos. En instalaciones nuevas se crea el usuario local inicial `admin`, sin contraseña local; el primer acceso se vincula con el correo Firebase configurado para bootstrap. No se debe ejecutar simultáneamente otra aplicación Electron sobre la misma base.

## Operaciones de navegador

- Respaldos: `backup:create` crea copia local; `backup:list` devuelve nombres opacos y URL de descarga; `backup:restore` recibe `backupId`, no rutas del servidor. `POST /api/backups/upload` acepta `{name,contentBase64}` para cargar respaldo SQLite (máximo 30 MB), valida integridad y sólo lo guarda dentro de `respaldos`. Descargar: `GET /api/backups/:name/download`. Exportación de base de datos queda disponible como copia descargable. Restaurar crea un respaldo previo, valida el archivo y termina la sesión.
- `settings:chooseDataDir` está disponible sólo para administradores y recibe exactamente `{ "path": "ruta absoluta local" }`. Crea un respaldo `pre-move`, comprueba/copía la SQLite y cambia el backend sin borrar el origen; rechaza rutas relativas, de red, raíces de unidad y carpetas padre/hija. Invalida la sesión actual. Si se fija `IMPER_DATA_DIR`, esa variable prevalece al reiniciar.
- Las operaciones de factura retornan HTML seguro para impresión/descarga en navegador; `GET /api/invoices/:id/print` da vista imprimible. No se afirma que se imprimió o se creó un PDF cuando el navegador aún debe realizarlo.
- `orders:openWhatsApp` devuelve un enlace `wa.me` para abrir desde la interfaz.
- Exportaciones CSV/XLSX se devuelven como contenido y tipo MIME, no escriben arbitrariamente en disco.

## WhatsApp Cloud API

El backend integra el webhook y bot legado. Rutas compatibles: `GET /health`, `GET/POST /webhook`, `PUT /api/sync/catalog`, `GET /api/sync/orders` y `POST /api/sync/orders/:id/ack`. Las firmas Meta se verifican sobre los bytes raw del cuerpo (`X-Hub-Signature-256`); las llamadas `/api/sync/*` requieren `Authorization: Bearer ...`.

Configura en el entorno del proceso `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_GRAPH_API_VERSION` (por ejemplo `v23.0`) y `WHATSAPP_SYNC_SECRET` (mínimo 32 caracteres). No se devuelven ni se registran tokens. El almacenamiento persistente del bot usa `%LOCALAPPDATA%\ImperBack\whatsapp\whatsapp.db` en Windows, `~/Library/Application Support/ImperBack/whatsapp/whatsapp.db` en macOS o `$XDG_DATA_HOME/imper-back/whatsapp/whatsapp.db` en Linux; `WHATSAPP_DB_PATH` permite fijar una ruta absoluta local. No apunta a la base principal.

Para un endpoint público de Meta se recomienda mantener el backend en loopback y terminar HTTPS en un reverse proxy correctamente configurado para reenviar **sólo** `/webhook`, `/health` y `/api/sync/*`; debe bloquear `/api/rpc`, sesiones, respaldos y facturas. Configure `IMPER_TRUSTED_PROXY` con la IP literal exacta del proxy y éste debe sobrescribir `X-Forwarded-For` con la IP cliente. Si se expone el backend directamente, requiere opt-in explícito `IMPER_BIND_ADDRESS=<IP no local>`, `IMPER_PUBLIC_WEBHOOK=true`, `IMPER_TLS_KEY_FILE`, `IMPER_TLS_CERT_FILE` y `IMPER_COOKIE_SECURE=true`; además exige todas las variables WhatsApp anteriores y valida la versión Graph y el secreto de sincronización antes de escuchar. No use `0.0.0.0` sin firewall y TLS. RPC, impresión y respaldos siguen limitados a conexiones loopback incluso con bind público. No se debe publicar el puerto HTTP ni usar TLS con certificados inválidos.

Para sincronizar con otro backend, define `IMPER_SECRET_KEY` (mínimo 32 caracteres); el token se cifra con AES-256-GCM y sólo se almacena cifrado en `config.json` bajo `IMPER_DATA_DIR`. Si no hay clave configurada, guardar el secreto falla con un mensaje explícito.

No se expone Node, shell, rutas elegidas por el cliente ni dispatch IPC genérico. Se comprueba cada operación y su payload en el backend; costes, inventario, anulaciones, recetas, usuarios y ajustes conservan las autorizaciones de administrador/cajero. Ventas y sus movimientos de inventario/ingredientes, así como pedidos, se escriben en transacciones SQLite.

Variables: `PORT`, `IMPER_BIND_ADDRESS` (sólo IP literal; loopback por defecto), `IMPER_PUBLIC_WEBHOOK`, `IMPER_TRUSTED_PROXY`, `IMPER_DATA_DIR`, `IMPER_FRONT_ORIGIN`, `IMPER_SESSION_SECRET`, `IMPER_COOKIE_SECURE`, `IMPER_TLS_KEY_FILE`, `IMPER_TLS_CERT_FILE`, `IMPER_SECRET_KEY`, `FIREBASE_API_KEY`, `FIREBASE_BOOTSTRAP_ADMIN_EMAIL`, `FIREBASE_AUTH_EMULATOR_HOST`, `WHATSAPP_DB_PATH` y las seis variables `WHATSAPP_*` indicadas arriba.
