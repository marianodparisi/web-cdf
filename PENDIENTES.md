# Pendientes del repo

Lista de lo que falta antes y después de salir a producción. Actualizada el 15 de noviembre de 2026.

## 1. Seguridad: auditoría del 15/11/2026

Origen: `cloudflare/security-audit-skill` en perfil *quick*. Fue una revisión sólo de código: no se ejecutó nada, por eso ningún punto quedó "confirmado". Todos están verificados por un segundo revisor como problemas reales del código.

El informe completo (fuera del repo) está en `C:\Users\Streaming\security-audit-skill\web-cdf\run-1\`, en los archivos `REPORT.md` y `NEEDS-VALIDATION.md`.

### Prioridad alta

- [x] **Secretos dentro del build.** Arreglado en código (`src/lib/env.ts`): verificado con un build con secretos de prueba, ya no queda ninguno en `dist`. **Falta en Hostinger:** ver si las variables se pasan al build y, si es así, rotar los secretos.
  - **Dónde:** `readEnv` en `src/lib/admin-auth.ts:39-40` lee `import.meta.env` con una clave calculada (`metaEnv?.[name]`).
  - **Por qué:** con eso, el build copia `AUTH_SECRET`, `ADMIN_PASSWORD` y `MYSQL_*` dentro de `dist/server/chunks/admin-auth_*.mjs`. Ya pasa en el `dist` local.
  - **Consecuencia:** esa copia gana sobre `process.env`, así que rotar un secreto en Hostinger no tiene efecto hasta recompilar.
  - **Arreglo:** leer los secretos sólo con `process.env[name]`.
  - **Después de deployar el arreglo:** recompilar y verificar que no quede `AUTH_SECRET:` en `dist/server`.
  - **Chequear en Hostinger:** si esas variables están cargadas también para el **build**. Si lo están, **rotar `AUTH_SECRET`, la contraseña de admin y la de MySQL** después del arreglo.
  - `src/lib/site.ts` y `src/lib/youtube.ts` usan el mismo patrón. Hoy no exponen nada secreto, pero conviene unificar.
- [x] **XSS por el link de video del devocional.**
  - **Dónde:** `getYouTubeEmbedUrl` en `src/pages/devocional/[slug].astro:19-29` y `src/pages/devocional/index.astro:25-35`. Cuando no encuentra un id de YouTube, devuelve la URL tal cual y termina en `<iframe src>`.
  - **Riesgo:** un editor que sólo tiene devocionales puede guardar `javascript:...` (`src/pages/api/admin/devocionales.ts:57`). Si un admin abre la página, el script corre en el mismo origen que `/admin` y puede crear un admin.
  - **Arreglo:**
    - Aceptar sólo un id de YouTube de 11 caracteres (`[A-Za-z0-9_-]{11}`).
    - Armar siempre `https://www.youtube.com/embed/<id>`.
    - Rechazar cualquier otra cosa al guardar y al renderizar.
- [x] **XSS por el `href` de anuncios y series.**
  - **Dónde:** `src/pages/api/admin/anuncios.ts:26` y `src/pages/api/admin/series.ts:32,96` aceptan cualquier texto. `src/pages/index.astro:208` (flyer) y `:177` (series pasadas) lo usan como `href`.
  - **Arreglo:** al guardar, aceptar sólo rutas que empiecen con `/` o URLs `http(s)://`. Al renderizar, ignorar valores inválidos ya guardados.
  - Revisar los JSON ya cargados en dev y prod por si hay alguno raro.

### Prioridad media

- [x] **La sesión no se revoca.**
  - **Dónde:** la cookie firma sólo `{username, expiresAt}` (`src/lib/admin-auth.ts:78-87`), y `loadAdminSession` busca por username (`:395`).
  - **Consecuencias:**
    - Cerrar sesión, cambiar la contraseña o que un admin la resetee no corta las otras sesiones abiertas (duran hasta 8 h).
    - Si se borra un usuario y se crea otro con el **mismo nombre**, la cookie vieja vuelve a servir con los permisos del nuevo.
  - **Arreglo:**
    - Agregar al payload el `id` del usuario más una `session_version`, guardada en una columna nueva de `admin_users`.
    - Comparar las dos en `loadAdminSession`.
    - Subir la versión al cerrar sesión, al cambiar o resetear la contraseña, al cambiar el rol y al borrar el usuario.
    - Buscar por `id`.
- [x] **Sesión no atada al entorno (dev vs. www).**
  - **Problema:** el token no dice de qué sitio es. Si dev y prod comparten `AUTH_SECRET` y usan bases distintas, una cookie de dev sirve en www.
  - **Arreglo:**
    - Agregar al payload un `aud` con el host de `SITE_URL` y verificarlo.
    - **Usar un `AUTH_SECRET` distinto en cada app de Hostinger.** Se puede comparar si son iguales mirando el hash, sin mostrar los valores.
- [x] **Carrera al reordenar o borrar anuncios.**
  - **Dónde:** `src/pages/api/admin/anuncios.ts:21,57` valida el índice contra una lectura hecha *fuera* de la cola de escritura y lo aplica *dentro* (`:63,:74`).
  - **Riesgo:** con dos pedidos simultáneos (borrar y subir el último) se puede guardar un `null`. Eso rompe el inicio (`index.astro:69`) y **todo el panel** (`AdminLayout.astro:42`) hasta arreglar el JSON a mano.
  - El mismo patrón está en `series.ts:83` ("mover") y en el guardar/borrar posicional de anuncios y series.
  - **Arreglo:** resolver el ítem *dentro* del callback de `update()` (como hace `devocionales.ts` con `findIndex` por slug), o usar ids estables.
  - **Además:** en `store.read()`, descartar los elementos que no sean objetos.

### Endurecimiento (no son vulnerabilidades, pero conviene)

Cabeceras y configuración:
- [x] Agregar una `Content-Security-Policy` en el middleware. No hay ninguna. Mitiga los dos XSS.
- [x] Commitear `package-lock.json` (hoy está en `.gitignore`) y deployar con `npm ci`. Hoy cada deploy instala lo último dentro de los rangos `^`. **Hecho el lock; falta que Hostinger use `npm ci`.**
- [ ] Confirmar que el proxy de Hostinger manda `X-Forwarded-Proto: https`, así la cookie sale con `Secure` y `__Host-`. El HSTS ya se manda cuando el pedido llega como https.

Login y sesión:
- [x] Comparar el HMAC con `crypto.timingSafeEqual` (`admin-auth.ts:99`).
- [x] En el login, correr bcrypt contra un hash de relleno cuando el usuario no existe. Hoy se puede averiguar qué usuarios existen midiendo el tiempo.
- [x] Limitar los intentos de login por IP y por cuenta.
- [x] Unificar los errores del login (`env`, `db-auth`, `db-connection`, `server`) en uno genérico para quien no inició sesión.
- [x] Hacer que `logout` sea sólo POST. Hoy un GET desde otro sitio te desloguea.
- [x] Usar el prefijo `__Host-` en la cookie de sesión.
- [x] En el middleware, rechazar `Origin: null`. Evaluar sacar `localhost` y `127.0.0.1` de `KNOWN_HOSTS` en producción.
- [x] `changeOwnPassword`: buscar al usuario sólo por username, no por "username o email".

Usuarios:
- [x] Validar las secciones de `usuarios.ts` contra el catálogo.
- [x] Contemplar la carrera de "último admin" (dos admins degradándose a la vez). Arreglado (16/12/2026): `updateAdminUser` y `deleteAdminUser` cuentan los admins dentro de una transacción con `SELECT ... FOR UPDATE`; el segundo pedido espera al primero y ve el resultado real.

Imágenes:
- [x] Validar el formato real de la imagen con `sharp(...).metadata()`, no el tipo MIME que manda el cliente. Fijar `limitInputPixels`. Arreglado (16/12/2026): acepta JPG, PNG, WebP, GIF y AVIF (HEIF) según el contenido, no según lo que dice el navegador, con tope de 50 MP.
- [x] En `resolveUploadPath`, agregar `fs.realpath` (el comentario dice que rechaza symlinks y no lo hace). Arreglado (16/12/2026): compara la ruta real del archivo con la del directorio y sólo sirve archivos comunes; lo que se escapa da 404.

Código:
- [x] `ministerios/[slug].astro:166`: usar `instagramHref()` en lugar del `href` crudo.
- [x] Borrar `src/layouts/BaseLayout.astro`. Parece no usarse y carga GSAP desde un CDN.
- [x] `novedades.ts`: armar la lista de novedades dentro del callback de `update()`. Hoy, dos ediciones simultáneas del mismo ministerio pisan una.

Revisar a mano:
- [x] Confirmar que `.env.example` y `.env.hostinger.example` tienen sólo valores de ejemplo, también en el historial de git. Revisado (16/12/2026) en las ramas dev, main y old-dev, historial completo: sólo valores de ejemplo o vacíos (`change-me`, `test`, `admin@example.com`, `root`, `127.0.0.1`). Nunca se commiteó un `.env` real y no aparecen tokens ni claves con forma de secreto en ningún archivo del historial.

### Sin revisar en esta pasada (quedó para una auditoría `standard`)

- [x] Páginas públicas hermanas que muestran datos de ministerios: `ministerios/kids.astro`, `ministerios/index.astro`, `anexos/[slug].astro`, `nosotros.astro`, y las tarjetas y el footer de `NocheLayout`. Revisado (16/12/2026): los links salen de `whatsappHref`/`instagramHref` (sólo http(s) o URL armada por el código), los slugs vienen del código y no se editan, no hay `set:html`. Sin cambios.
- [x] El patrón `readEnv` en `youtube.ts` y `site.ts`. Se miró de pasada y no expone secretos. Revisado (16/12/2026): los dos ya usan `readEnv` de `src/lib/env.ts` (sólo `process.env`).

`npm audit` en 0: las 4 moderadas (css-what y css-select dentro de svgo, que usa Astro) se resolvieron con `overrides` en `package.json`, sin bajar Astro. Sacar el override cuando svgo actualice sus dependencias.

## 2. Producción

- [x] Formularios de Contacto, IETE y Discipulados: mandan un mail a `info@corazondefuego.com` (16/12/2026). Asuntos "Contacto web", "Inscripción IETE" e "Inscripción Discipulados", más el nombre de quien escribe; Reply-To es el correo del visitante. Endpoint `/api/formulario`, definición en `src/lib/forms.ts`, cliente SMTP propio en `src/lib/mailer.ts` (sin dependencias). Campo trampa contra bots y límite de 5 envíos por IP cada 30 minutos. Funciona con y sin JavaScript.
  - [ ] **Hostinger, apps de dev y de prod:** cargar en el entorno de ejecución `SMTP_HOST=smtp.hostinger.com`, `SMTP_PORT=465`, `SMTP_USER=info@corazondefuego.com` y `SMTP_PASSWORD` (la de la casilla info@). `MAIL_TO` es opcional. Sin `SMTP_PASSWORD` el formulario muestra un error y no manda nada.
  - [ ] Probar un envío real desde dev.corazondefuego.com y ver que llegue a info@ (revisar también Spam).
- [ ] Hostinger, app de prod: `SITE_URL=https://www.corazondefuego.com` más MySQL y `YOUTUBE_HANDLE`.
- [ ] Hostinger, app de dev: `SITE_URL=https://dev.corazondefuego.com`.
- [ ] Hostinger: redirección 301 de `corazondefuego.com` a `www.corazondefuego.com`.
- [ ] Pasar `dev` a `main`. Copiar el contenido (JSON) y las fotos subidas del `CDF_DATA_DIR` de dev al de prod.
- [ ] Probar un guardado real en el panel de dev con la protección de origen nueva.

## 3. Contenido que tiene que pasar la iglesia

- [ ] Sedes Villa Palito, Rojas, Santos Vega y Villa Minetti (`src/data/anexos.ts`): ya muestran la localidad real (Villa Palito y Barrio Santos Vega en La Matanza, Rojas en Buenos Aires, Villa Minetti en Santa Fe). Faltan la calle y número, horarios, años, historia y fotos. Santos Vega ya tiene dirección y horarios reales (20/12, por Pablo Ponzio); le faltan años, historia y fotos.
  - Villa Palito ya tiene fotos reales (16/12/2026, en `public/sedes/palito/`): hero de la reunión en desktop, logo de la pared en celular y una tira con el salón, el cartel y el logo. Le faltan calle y número, años e historia. Horarios: en la pared dice jueves 19 hs y domingos 18 hs, reunión general; falta que la iglesia lo confirme para reemplazar los de ejemplo.
- [ ] Ramos Mejía: los horarios dicen "reuniones generales" sin hora, mientras que Contacto dice Vie y Sáb 20 hs, Dom 9:30 y 11 hs. Hay que unificar.
- [ ] Misiones (`src/data/missions.ts`): Mozambique figura como "Próxima" con fecha de octubre de 2025. Hay que actualizarla o pasarla a "Realizada". Las fotos de Mozambique y Salta son de stock.
- [ ] Evangelismo (`src/data/evangelism.ts`): las fotos de Hospitales y Plazas son de stock.
- [ ] Contacto: confirmar que existe `info@corazondefuego.com`.
- [ ] Panel: cargar devocionales reales (los actuales son ejemplos de febrero) y borrar los anuncios vencidos "Campamento ARDE" y "Kids".
- [ ] Series: falta la descripción real de cada serie (`src/data/series.ts` dice "PENDIENTE").
- [ ] Conectar la API de Instagram (hoy hay una maqueta).
- Radio Corazón queda como "Próximamente" a propósito, no es un pendiente.
