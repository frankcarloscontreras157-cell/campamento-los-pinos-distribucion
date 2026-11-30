# Campamento Los Pinos · Distribución compartida de cabañas

## Qué incluye
- `index.html`: interfaz original adaptada para iniciar sesión y sincronizar datos.
- `config.js`: configuración pública del proyecto Supabase (debe completarse).
- `shared.js`: autenticación, roles, sincronización en tiempo real, importación/exportación y guardado versionado.
- `supabase-schema.sql`: tablas, políticas de seguridad, auditoría y función segura de guardado.

## Permisos incluidos
- **Administrador:** puede gestionar cabañas, configuración, asignaciones y respaldos.
- **Colaborador:** puede consultar y agregar nuevas asignaciones. No puede cambiar cabañas, ni editar o borrar asignaciones existentes.
- Cada integrante usa su propio correo y contraseña.

## Paso 1. Crear la base de datos
1. Entra en https://supabase.com/ y crea un proyecto nuevo.
2. Guarda de forma segura la contraseña de base de datos. No la compartas.
3. Abre `SQL Editor` en el panel de Supabase.
4. Abre `supabase-schema.sql`, copia todo su contenido y ejecútalo.
5. En `Project Settings > API` copia el **Project URL** y la **Publishable key** (o la anon key heredada).
6. Abre `config.js` y reemplaza los dos valores de ejemplo:
   - `PEGA_AQUI_TU_PROJECT_URL`
   - `PEGA_AQUI_TU_PUBLISHABLE_O_ANON_KEY`
   No coloques nunca una `service_role` key en el HTML ni en `config.js`.

## Paso 2. Crear la cuenta administradora
1. En Supabase, abre `Authentication > Users` y crea/invita la cuenta del administrador.
2. Confirma el correo si el proyecto lo requiere.
3. En `SQL Editor`, ejecuta esta sentencia sustituyendo el correo:

```sql
update public.profiles
set role = 'admin', display_name = 'Administrador'
where email = 'TU_CORREO@EJEMPLO.COM';
```

4. Si no encuentra ninguna fila, confirma primero que el usuario ya aparece en `Authentication > Users`; el perfil se crea automáticamente al registrar la cuenta.

## Paso 3. Crear cuentas de colaboradores
1. Desde `Authentication > Users`, invita o crea cada usuario con su correo individual.
2. El perfil nuevo tendrá automáticamente el rol `collaborator`.
3. Los colaboradores inician sesión desde la misma aplicación. No compartas una cuenta entre integrantes.

## Paso 4. Abrir y publicar la aplicación
- Para una prueba local, coloca juntos `index.html`, `config.js` y `shared.js` y abre `index.html` con Chrome. Se necesita conexión a Internet.
- Para compartir un enlace web, publica esos tres archivos en un hosting estático HTTPS, por ejemplo Netlify, Cloudflare Pages o GitHub Pages. Sube los tres archivos a la misma carpeta raíz.
- En Supabase, configura las URL permitidas de autenticación en `Authentication > URL Configuration` para incluir la URL publicada.

## Paso 5. Migrar los datos actuales del navegador
La copia HTML por sí sola no incluye necesariamente los últimos cambios guardados en el navegador. Antes de cambiar de sistema:
1. En la computadora donde se utiliza actualmente la aplicación, abre el HTML original en Chrome.
2. Presiona `F12` y abre la pestaña `Console`.
3. Pega esta instrucción y presiona Enter:

```js
copy(localStorage.getItem('los-pinos-demo-v1'))
```

4. Abre el Bloc de notas, pega el contenido y guarda el archivo como `respaldo-distribucion.json` (tipo: Todos los archivos; codificación UTF-8).
5. Abre la nueva aplicación, inicia sesión como administrador y pulsa `Importar respaldo`.
6. Selecciona `respaldo-distribucion.json` y confirma. La importación reemplaza la distribución en la nube.
7. Verifica cabañas, personas, parejas que comparten cama y capacidades antes de invitar a todo el equipo.

Si la consola devuelve `null`, no continúes con la importación: significa que ese navegador/origen no tiene datos guardados bajo esa clave. Conserva el archivo original y consulta antes de migrar.

## Notas importantes
- La base de datos empieza vacía; no se han inventado ni precargado camperos/cabañas. Importa el respaldo real para conservar la distribución existente.
- El rol colaborador se limita en la base de datos, no solamente ocultando botones. Las operaciones se validan mediante una función SQL con control de versión.
- El historial de actividad guarda el usuario, la acción y la versión. La consulta del historial queda reservada al administrador en la base de datos.
- Haz una exportación JSON antes de cambios masivos. La aplicación incluye `Exportar respaldo`.
- La `Publishable key`/`anon key` puede estar en el frontend si RLS y las políticas están bien configuradas. Nunca publiques claves secretas ni contraseñas.

## Comprobación después de instalar
1. Entra como administrador en dos navegadores/dispositivos.
2. Agrega una asignación en uno y confirma que aparece en el otro.
3. Entra con una cuenta colaboradora e intenta agregar una persona.
4. Comprueba que el colaborador no puede editar cabañas ni borrar personas existentes.
5. Cierra sesión y vuelve a entrar para verificar que la sesión y los datos persisten.
