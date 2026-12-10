# MiFlota · TRANSJULIO 25
App de despachos, plan de trabajo y administración. Creado por BSE.

- `src/miflota.html` — la app (la misma que corre en Claude).
- `www/` — versión independiente: `shim.js` (usuario, datos en Supabase, sin internet, descargas, fotos, aviso de versión) y `lib/` (librerías locales).
- `supabase/schema.sql` — base de datos y permisos (pegar en SQL Editor).
- `app.config.json` — URL y clave pública de Supabase, repositorio de GitHub.
- `desktop/` — app de Windows (Electron). Android con Capacitor.
- `.github/workflows/build.yml` — al subir una etiqueta `v1.0.1` arma el APK y el instalador .exe y los publica en Releases.

## Publicar una versión nueva
1. Copiar la versión nueva de la app a `src/miflota.html`.
2. Subir `version` en `package.json`.
3. `git tag v1.0.1 && git push --tags`. Los teléfonos y computadoras avisan solos que hay versión nueva.

## Roles
- Administrador: todo, y da acceso a otros usuarios (botón con su nombre arriba).
- Editor: puede cambiar datos.
- Solo lectura: ve todo, no cambia nada.
La primera cuenta que se crea queda como administrador.

## Pasar los datos desde Claude
En MiFlota (Claude) → Reportes → Descargar respaldo. En la app nueva → Reportes → Restaurar respaldo.

## Lectura de comprobantes y documentos
Por defecto la app lee gratis y sin internet (`www/ocr.js` + `lib/ocr`). Opcional, más preciso: Claude.

### Con Claude
Función `supabase/functions/leer`. Necesita internet.
1. Supabase → Edge Functions → nueva función `leer` con el contenido de `index.ts`.
2. Supabase → Edge Functions → Secrets: `ANTHROPIC_API_KEY` = clave de console.anthropic.com.
Solo administradores y editores pueden usarla. La clave nunca va dentro de la app.

## Entrar sin contraseña
La app ofrece "Entrar con un código enviado a mi correo". En Supabase → Authentication → Email Templates → Magic Link,
agregar `{{ .Token }}` al correo para que llegue el código de 6 dígitos.
