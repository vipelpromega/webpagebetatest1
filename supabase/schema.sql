-- =====================================================================
--  webpagebetatest1 · Cuentas, códigos de registro y panel de administración
--
--  Cómo usarlo: Supabase -> SQL Editor -> New query -> pega TODO este
--  archivo -> Run. Se puede ejecutar más de una vez sin problema.
--  Para empezar de cero (borra cuentas y claves): ejecuta antes reiniciar.sql.
--
--  Diseño:
--   * Las tablas NO son accesibles desde ninguna página (sin permisos para
--     anon/authenticated y con RLS activado). Solo se entra por las
--     funciones de abajo, que validan todo en el servidor.
--   * Web pública (clave "anon"): verificar código, registrarse, entrar...
--   * Panel de administración (rol "authenticated" = inicio de sesión con
--     GitHub): solo funciona si el usuario está en la tabla `admins` Y ha
--     verificado el segundo paso (TOTP, nivel aal2). Se comprueba aquí,
--     en el servidor; esconder la página no es la seguridad.
--   * Contraseñas con bcrypt. Las claves de registro se guardan CIFRADAS (AES-256) y
--     con una huella HMAC-SHA256 para buscarlas; los secretos del servidor viven en
--     privado.secretos, que ninguna página puede leer. Sesiones: huella SHA-256.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Esquema privado: funciones auxiliares que nadie puede llamar desde fuera
create schema if not exists privado;

-- Secretos del servidor (se generan solos la primera vez; nadie puede leerlos desde fuera)
create table if not exists privado.secretos (
  nombre text primary key,
  valor  text not null
);
insert into privado.secretos (nombre, valor) values
  ('cifrado', encode(extensions.gen_random_bytes(32), 'hex')),   -- AES-256: cifra las claves
  ('hmac',    encode(extensions.gen_random_bytes(32), 'hex'))    -- HMAC-SHA256: huella de búsqueda
on conflict (nombre) do nothing;
revoke all on schema privado from public, anon, authenticated;
revoke all on table privado.secretos from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Tablas
-- ---------------------------------------------------------------------
create table if not exists public.usuarios (
  id      uuid primary key default gen_random_uuid(),
  usuario text not null unique check (usuario ~ '^[a-z0-9._-]{3,20}$'),
  nombre  text not null check (char_length(nombre) between 1 and 30),
  rol     text not null default 'miembro' check (rol in ('miembro', 'admin')),
  clave   text not null,
  creado  timestamptz not null default now()
);

-- Foto de perfil (opcional): imagen pequeña ya reducida por la página, guardada como texto
alter table public.usuarios add column if not exists avatar text;

-- Cuenta suspendida por un administrador (no puede entrar; se conservan sus datos)
alter table public.usuarios add column if not exists suspendida    boolean not null default false;

-- Preferencias que viajan con la cuenta (tema, acento, idioma, fondo)
alter table public.usuarios add column if not exists preferencias jsonb not null default '{}'::jsonb;
alter table public.usuarios add column if not exists suspendida_en timestamptz;

create table if not exists public.codigos (
  hash              text primary key,           -- HMAC-SHA256 de la clave (para buscarla)
  cifrada           bytea not null,             -- la clave cifrada con AES-256 (la ve el panel con el ojo)
  id                uuid not null unique default gen_random_uuid(),
  etiqueta          text not null,              -- nombre de identificación
  vista             text not null,              -- clave enmascarada (nunca la parte aleatoria)
  rol               text not null default 'miembro' check (rol in ('miembro', 'admin')),
  creado            timestamptz not null default now(),
  creado_por_admin  uuid,
  creado_por_email  text,
  usado_en          timestamptz,
  usado_por         uuid references public.usuarios (id) on delete set null
);

create table if not exists public.sesiones (
  token      text primary key,
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  creada     timestamptz not null default now(),
  expira     timestamptz not null
);

-- Datos del dispositivo de cada sesión (para la lista de "Sesiones activas")
alter table public.sesiones add column if not exists id          uuid not null default gen_random_uuid();
alter table public.sesiones add column if not exists dispositivo text;
alter table public.sesiones add column if not exists ip          text;
alter table public.sesiones add column if not exists ultima      timestamptz not null default now();
create unique index if not exists sesiones_id_idx on public.sesiones (id);

-- Historial de inicios de sesión de cada cuenta
create table if not exists public.historial (
  id          bigint generated always as identity primary key,
  usuario_id  uuid not null references public.usuarios (id) on delete cascade,
  fecha       timestamptz not null default now(),
  evento      text not null check (evento in ('ingreso', 'registro', 'fallo', 'suspendida')),
  dispositivo text,
  ip          text
);
alter table public.historial add column if not exists pais text;
alter table public.historial drop constraint if exists historial_evento_check;
alter table public.historial add constraint historial_evento_check check (evento in
  ('ingreso', 'registro', 'fallo', 'suspendida', 'cambio_nombre', 'cambio_foto', 'cambio_clave',
   'clave_restablecida', 'cierre_sesion', 'cierre_otras'));
create index if not exists historial_usuario_idx on public.historial (usuario_id, fecha desc);

create table if not exists public.intentos (
  clave       text primary key,
  n           int not null default 0,
  hasta       timestamptz,
  actualizado timestamptz not null default now()
);

-- Administradores autorizados: se identifican por el ID de su cuenta de Supabase
-- (no por el correo, que se podría suplantar si hubiera otro método de acceso).
create table if not exists public.admins (
  user_id uuid primary key,
  email   text,
  creado  timestamptz not null default now()
);

-- Historial de acciones de administración
create table if not exists public.auditoria (
  id          bigint generated always as identity primary key,
  cuando      timestamptz not null default now(),
  actor       uuid,
  actor_email text,
  accion      text not null,
  detalle     jsonb
);

alter table public.usuarios  enable row level security;
alter table public.codigos   enable row level security;
alter table public.sesiones  enable row level security;
alter table public.intentos  enable row level security;
alter table public.historial enable row level security;
alter table public.admins    enable row level security;
alter table public.auditoria enable row level security;

revoke all on table public.usuarios  from public, anon, authenticated;
revoke all on table public.codigos   from public, anon, authenticated;
revoke all on table public.sesiones  from public, anon, authenticated;
revoke all on table public.intentos  from public, anon, authenticated;
revoke all on table public.historial from public, anon, authenticated;
revoke all on table public.admins    from public, anon, authenticated;
revoke all on table public.auditoria from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Funciones auxiliares (esquema privado)
-- ---------------------------------------------------------------------
create or replace function privado.hash_texto(t text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(t, 'UTF8')), 'hex')
$$;

create or replace function privado.secreto(p_nombre text)
returns text language sql stable security definer set search_path = '' as $$
  select valor from privado.secretos where nombre = p_nombre
$$;

-- Huella de una clave de registro: HMAC-SHA256 con un secreto del servidor.
-- Aunque alguien copiara la tabla, sin ese secreto no podría probar claves contra ella.
create or replace function privado.hash_clave(p_clave text)
returns text language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(convert_to(upper(btrim(coalesce(p_clave, ''))), 'UTF8'),
                                convert_to(privado.secreto('hmac'), 'UTF8'), 'sha256'), 'hex')
$$;

create or replace function privado.cifrar(p_texto text)
returns bytea language sql volatile security definer set search_path = '' as $$
  select extensions.pgp_sym_encrypt(p_texto, privado.secreto('cifrado'), 'cipher-algo=aes256, compress-algo=0')
$$;

create or replace function privado.descifrar(p_datos bytea)
returns text language sql stable security definer set search_path = '' as $$
  select extensions.pgp_sym_decrypt(p_datos, privado.secreto('cifrado'))
$$;

-- Evento de la web pública o del sistema (sin administrador)
create or replace function privado.evento(p_accion text, p_detalle jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (accion, detalle) values (p_accion, p_detalle)
$$;

-- ¿Es una imagen permitida? Solo PNG/JPEG/WebP en base64 y de tamaño pequeño (nunca SVG).
create or replace function privado.avatar_valido(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is null
      or (char_length(p) <= 40000
          and p ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')
$$;

-- Comprueba la contraseña maestra (con límite de intentos).
-- Devuelve NULL si es correcta, o el error (jsonb) listo para responder.
create or replace function privado.verificar_maestra(p_admin uuid, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ka   text := 'maestra:' || p_admin::text;
  v_seg  int  := privado.segundos_bloqueado('maestra:' || p_admin::text);
  v_hash text;
begin
  if v_seg > 0 then
    return jsonb_build_object('ok', false, 'error', 'espera', 'segundos', v_seg);
  end if;
  select valor into v_hash from privado.secretos where nombre = 'maestra';
  if v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'maestra_no_definida');
  end if;
  if v_hash is distinct from extensions.crypt(coalesce(p_maestra, ''), v_hash) then
    perform privado.registrar_fallo(v_ka, 5, 300);
    perform privado.auditar(p_admin, 'maestra_fallida', null);
    return jsonb_build_object('ok', false, 'error', 'maestra_incorrecta');
  end if;
  delete from public.intentos where clave = v_ka;
  return null;
end $$;

-- IP del visitante (la pone el servidor de Supabase en las cabeceras)
create or replace function privado.ip()
returns text language sql stable set search_path = '' as $$
  select coalesce(
    nullif(btrim(split_part(coalesce(
      nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'desconocida')
$$;

create or replace function privado.segundos_bloqueado(p_clave text)
returns int language plpgsql security definer set search_path = '' as $$
declare r int;
begin
  select greatest(ceil(extract(epoch from (hasta - now())))::int, 0)
    into r
    from public.intentos
   where clave = p_clave and hasta is not null;
  return coalesce(r, 0);
end $$;

create or replace function privado.registrar_fallo(p_clave text, p_max int, p_bloqueo_seg int)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.intentos%rowtype;
begin
  insert into public.intentos (clave, n, actualizado)
  values (p_clave, 0, now())
  on conflict (clave) do nothing;

  select * into v from public.intentos where clave = p_clave for update;
  if v.actualizado < now() - interval '15 minutes' then v.n := 0; end if;
  v.n := v.n + 1;

  if v.n >= p_max then
    update public.intentos
       set n = 0, hasta = now() + make_interval(secs => p_bloqueo_seg), actualizado = now()
     where clave = p_clave;
  else
    update public.intentos set n = v.n, actualizado = now() where clave = p_clave;
  end if;
end $$;

-- Anota un evento en el historial de la cuenta (y borra lo de más de 180 días)
create or replace function privado.anotar(p_uid uuid, p_evento text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.historial where usuario_id = p_uid and fecha < now() - interval '180 days';
  insert into public.historial (usuario_id, evento, dispositivo, ip, pais)
  values (p_uid, p_evento,
          left(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', ''), 200),
          privado.ip(),
          -- país según la cabecera de Cloudflare (si el servidor la envía); si no, queda vacío
          (select upper(x) from (select nullif(current_setting('request.headers', true), '')::json ->> 'cf-ipcountry' as x) t
            where x ~* '^[a-z0-9]{2}$'));
end $$;

-- Dispositivos conocidos de cada cuenta. El primero se registra en silencio; uno distinto genera un aviso en las notificaciones.
create table if not exists public.dispositivos (
  usuario_id uuid not null references public.usuarios (id) on delete cascade,
  huella     text not null,
  primera    timestamptz not null default now(),
  ultima     timestamptz not null default now(),
  primary key (usuario_id, huella)
);
create table if not exists public.avisos_dispositivo (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references public.usuarios (id) on delete cascade,
  descripcion text not null,
  ip          text,
  pais        text,
  creado      timestamptz not null default now(),
  visto       boolean not null default false
);
create index if not exists avisos_dispositivo_idx on public.avisos_dispositivo (usuario_id, creado desc);
alter table public.dispositivos enable row level security;
alter table public.avisos_dispositivo enable row level security;
revoke all on table public.dispositivos, public.avisos_dispositivo from public, anon, authenticated;

create or replace function privado.registrar_dispositivo(p_uid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ua      text := left(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', ''), 200);
  v_huella  text := md5(regexp_replace(lower(v_ua), '[0-9._]+', '', 'g'));   -- sin números de versión: actualizar el navegador no cuenta
  v_tenia   boolean;
  v_so      text;
  v_nav     text;
begin
  select exists (select 1 from public.dispositivos where usuario_id = p_uid) into v_tenia;
  if exists (select 1 from public.dispositivos where usuario_id = p_uid and huella = v_huella) then
    update public.dispositivos set ultima = now() where usuario_id = p_uid and huella = v_huella;
    return;
  end if;
  insert into public.dispositivos (usuario_id, huella) values (p_uid, v_huella);
  if not v_tenia then
    return;                                                                  -- primer dispositivo: no se avisa
  end if;
  v_so  := case when v_ua ~* 'android' then 'Android' when v_ua ~* 'iphone|ipad' then 'iOS' when v_ua ~* 'windows' then 'Windows'
                when v_ua ~* 'mac os' then 'macOS' when v_ua ~* 'linux' then 'Linux' else 'un dispositivo desconocido' end;
  v_nav := case when v_ua ~* 'edg/' then 'Edge' when v_ua ~* 'opr/|opera' then 'Opera' when v_ua ~* 'firefox' then 'Firefox'
                when v_ua ~* 'chrome|crios' then 'Chrome' when v_ua ~* 'safari' then 'Safari' else 'un navegador' end;
  delete from public.avisos_dispositivo where usuario_id = p_uid and creado < now() - interval '60 days';
  insert into public.avisos_dispositivo (usuario_id, descripcion, ip, pais)
  values (p_uid, v_nav || ' en ' || v_so, privado.ip(),
          (select upper(x) from (select nullif(current_setting('request.headers', true), '')::json ->> 'cf-ipcountry' as x) t where x ~* '^[a-z0-9]{2}$'));
end $$;

create or replace function privado.nueva_sesion(p_uid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_exp   timestamptz;
begin
  delete from public.sesiones where expira < now();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_exp   := now() + interval '30 days';
  perform privado.registrar_dispositivo(p_uid);
  insert into public.sesiones (token, usuario_id, expira, dispositivo, ip)
  values (privado.hash_texto(v_token), p_uid, v_exp,
          left(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'user-agent', ''), 200),
          privado.ip());
  return jsonb_build_object('token', v_token, 'expira', v_exp);
end $$;

create or replace function privado.usuario_de_token(p_token text)
returns public.usuarios language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  if p_token is null or p_token = '' then
    return null;
  end if;
  select u.* into v
    from public.sesiones s
    join public.usuarios u on u.id = s.usuario_id
   where s.token = privado.hash_texto(p_token) and s.expira > now() and not u.suspendida;
  if v.id is not null then
    update public.sesiones set ultima = now()
     where token = privado.hash_texto(p_token) and ultima < now() - interval '1 minute';
  end if;
  return v;
end $$;

-- ID del administrador que hace la llamada, o NULL si no está autorizado.
-- Exige: sesión de usuario real (no la clave anon), estar en `admins` y haber
-- verificado el segundo paso (aal2).
create or replace function privado.admin_id()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  c    jsonb := auth.jwt();
  v_id uuid;
begin
  if c is null or coalesce(c ->> 'role', '') <> 'authenticated' then
    return null;
  end if;
  begin
    v_id := (c ->> 'sub')::uuid;
  exception when others then
    return null;
  end;
  if v_id is null or not exists (select 1 from public.admins where user_id = v_id) then
    return null;
  end if;
  if coalesce(c ->> 'aal', '') <> 'aal2' then
    return null;
  end if;
  return v_id;
end $$;

create or replace function privado.correo_admin()
returns text language sql stable set search_path = '' as $$
  select nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
$$;

create or replace function privado.auditar(p_actor uuid, p_accion text, p_detalle jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.auditoria (actor, actor_email, accion, detalle)
  values (p_actor, privado.correo_admin(), p_accion, p_detalle)
$$;

-- Construye una clave a partir del nombre de identificación:
--   1) Iniciales de las primeras 6 palabras -> UTF-8 (= ASCII en letras normales)
--      -> binario -> hexadecimal (se escriben en grupos de 4).
--   2) Nombre completo en MAYÚSCULAS -> bytes -> hexadecimal -> SHA-256 -> 4 primeros
--      caracteres ("huella" del nombre).
--   3) 32 caracteres hexadecimales ALEATORIOS (128 bits): esta parte es la que da la
--      seguridad. Las dos primeras partes solo identifican; no son secretas.
create or replace function privado.generar_clave(p_nombre text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_norm       text := upper(regexp_replace(btrim(coalesce(p_nombre, '')), '\s+', ' ', 'g'));
  v_ini        text;
  v_ini_hex    text;
  v_nombre_hex text;
  v_huella     text;
  v_rand       text;
  v_prefijo    text;
begin
  select coalesce(string_agg(left(w, 1), '' order by n), '')
    into v_ini
    from unnest((string_to_array(v_norm, ' '))[1:6]) with ordinality as t(w, n);

  v_ini_hex    := upper(encode(convert_to(v_ini, 'UTF8'), 'hex'));
  v_nombre_hex := upper(encode(convert_to(v_norm, 'UTF8'), 'hex'));
  v_huella     := upper(substr(encode(sha256(convert_to(v_nombre_hex, 'UTF8')), 'hex'), 1, 4));
  v_rand       := upper(encode(extensions.gen_random_bytes(16), 'hex'));
  v_prefijo    := regexp_replace(v_ini_hex, '(.{4})(?=.)', '\1-', 'g') || '-' || v_huella;

  return jsonb_build_object(
    'codigo', v_prefijo || '-' || regexp_replace(v_rand, '(.{4})(?=.)', '\1-', 'g'),
    'vista', v_prefijo || '-••••-••••-••••-••••-••••-••••-••••-••••',
    'iniciales', v_ini,
    'iniciales_hex', v_ini_hex,
    'huella', v_huella);
end $$;

-- ---------------------------------------------------------------------
--  Web pública (se llaman con la clave pública "anon")
-- ---------------------------------------------------------------------

-- 1) Comprueba un código SIN gastarlo
create or replace function public.verificar_codigo(p_codigo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_clave text := 'cod:' || privado.ip();
  v_seg   int;
  v_etq   text;
begin
  v_seg := privado.segundos_bloqueado(v_clave);
  if v_seg > 0 then
    return jsonb_build_object('ok', false, 'error', 'espera', 'segundos', v_seg);
  end if;

  select etiqueta into v_etq from public.codigos
   where hash = privado.hash_clave(p_codigo)
     and usado_en is null;
  if found then
    return jsonb_build_object('ok', true, 'etiqueta', v_etq);
  end if;

  perform privado.registrar_fallo(v_clave, 8, 60);
  return jsonb_build_object('ok', false, 'error', 'codigo_invalido');
end $$;

-- 2) Crea la cuenta gastando el código (un solo uso) e inicia sesión
drop function if exists public.registrar(text, text, text, text);
create or replace function public.registrar(p_codigo text, p_nombre text, p_usuario text, p_clave text, p_avatar text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_clave   text := 'cod:' || privado.ip();
  v_hash    text := privado.hash_clave(p_codigo);
  v_nombre  text := btrim(coalesce(p_nombre, ''));
  v_usuario text := lower(btrim(coalesce(p_usuario, '')));
  v_rol     text;
  v_id      uuid;
  v_seg     int;
  v_sesion  jsonb;
begin
  v_seg := privado.segundos_bloqueado(v_clave);
  if v_seg > 0 then
    return jsonb_build_object('ok', false, 'error', 'espera', 'segundos', v_seg);
  end if;

  if not privado.avatar_valido(nullif(p_avatar, '')) then
    return jsonb_build_object('ok', false, 'error', 'avatar_formato');
  end if;

  -- Primero el código: así quien no tiene uno no puede averiguar qué usuarios existen
  if not exists (select 1 from public.codigos
                  where hash = v_hash and usado_en is null) then
    perform privado.registrar_fallo(v_clave, 8, 60);
    return jsonb_build_object('ok', false, 'error', 'codigo_invalido');
  end if;

  if char_length(v_nombre) not between 1 and 30 then
    return jsonb_build_object('ok', false, 'error', 'nombre_formato');
  end if;
  if v_usuario !~ '^[a-z0-9._-]{3,20}$' then
    return jsonb_build_object('ok', false, 'error', 'usuario_formato');
  end if;
  if octet_length(coalesce(p_clave, '')) < 8 or octet_length(p_clave) > 72 then
    return jsonb_build_object('ok', false, 'error', 'clave_formato');
  end if;
  if exists (select 1 from public.usuarios where usuario = v_usuario) then
    return jsonb_build_object('ok', false, 'error', 'usuario_en_uso');
  end if;

  -- Gasta el código de forma atómica
  update public.codigos set usado_en = now()
   where hash = v_hash and usado_en is null
  returning rol into v_rol;
  if not found then
    perform privado.registrar_fallo(v_clave, 8, 60);
    return jsonb_build_object('ok', false, 'error', 'codigo_invalido');
  end if;

  begin
    insert into public.usuarios (usuario, nombre, rol, clave, avatar)
    values (v_usuario, v_nombre, v_rol,
            extensions.crypt(p_clave, extensions.gen_salt('bf', 10)),
            nullif(p_avatar, ''))
    returning id into v_id;
  exception when unique_violation then
    update public.codigos set usado_en = null where hash = v_hash;
    return jsonb_build_object('ok', false, 'error', 'usuario_en_uso');
  end;

  update public.codigos set usado_por = v_id where hash = v_hash;
  perform privado.evento('cuenta_creada', jsonb_build_object('usuario', v_usuario));
  v_sesion := privado.nueva_sesion(v_id);
  perform privado.anotar(v_id, 'registro');

  return jsonb_build_object(
    'ok', true,
    'token', v_sesion ->> 'token',
    'expira', v_sesion ->> 'expira',
    'perfil', jsonb_build_object('id', v_id, 'usuario', v_usuario, 'nombre', v_nombre, 'rol', v_rol, 'avatar', nullif(p_avatar, ''), 'panel', privado.puede_panel(v_id)));
end $$;

-- 3) Iniciar sesión
create or replace function public.entrar(p_usuario text, p_clave text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_u      text := lower(btrim(coalesce(p_usuario, '')));
  v_ku     text := 'login:' || lower(btrim(coalesce(p_usuario, '')));
  v_ki     text := 'ip:' || privado.ip();
  v_seg    int;
  v_user   public.usuarios;
  v_ok     boolean;
  v_sesion jsonb;
begin
  v_seg := greatest(privado.segundos_bloqueado(v_ku), privado.segundos_bloqueado(v_ki));
  if v_seg > 0 then
    return jsonb_build_object('ok', false, 'error', 'espera', 'segundos', v_seg);
  end if;

  select * into v_user from public.usuarios where usuario = v_u;

  if v_user.id is null then
    -- cálculo ficticio para que tarde parecido y no delate si el usuario existe
    perform extensions.crypt(coalesce(p_clave, ''), extensions.gen_salt('bf', 10));
    v_ok := false;
  elsif octet_length(coalesce(p_clave, '')) > 72 then
    v_ok := false;
  else
    v_ok := v_user.clave = extensions.crypt(coalesce(p_clave, ''), v_user.clave);
  end if;

  if not v_ok then
    perform privado.registrar_fallo(v_ku, 5, 30);
    perform privado.registrar_fallo(v_ki, 20, 60);
    if v_user.id is not null then perform privado.anotar(v_user.id, 'fallo'); end if;
    return jsonb_build_object('ok', false, 'error', 'credenciales');
  end if;

  if v_user.suspendida then
    perform privado.anotar(v_user.id, 'suspendida');
    return jsonb_build_object('ok', false, 'error', 'suspendida');
  end if;

  delete from public.intentos where clave = v_ku;
  perform privado.anotar(v_user.id, 'ingreso');
  v_sesion := privado.nueva_sesion(v_user.id);

  return jsonb_build_object(
    'ok', true,
    'token', v_sesion ->> 'token',
    'expira', v_sesion ->> 'expira',
    'perfil', jsonb_build_object('id', v_user.id, 'usuario', v_user.usuario, 'nombre', v_user.nombre, 'rol', v_user.rol, 'avatar', v_user.avatar, 'panel', privado.puede_panel(v_user.id)));
end $$;

-- 4) Datos de la sesión actual
create or replace function public.yo(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true,
    'perfil', jsonb_build_object('id', v.id, 'usuario', v.usuario, 'nombre', v.nombre, 'rol', v.rol, 'avatar', v.avatar, 'panel', privado.puede_panel(v.id)));
end $$;

-- 5) Cambiar el nombre de visualización
create or replace function public.cambiar_nombre(p_token text, p_nombre text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v        public.usuarios;
  v_nombre text := btrim(coalesce(p_nombre, ''));
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if char_length(v_nombre) not between 1 and 30 then
    return jsonb_build_object('ok', false, 'error', 'nombre_formato');
  end if;
  update public.usuarios set nombre = v_nombre where id = v.id;
  perform privado.anotar(v.id, 'cambio_nombre');
  return jsonb_build_object('ok', true, 'nombre', v_nombre);
end $$;

-- 5b) Cambiar o quitar la foto de perfil (null o vacío = volver a la letra)
create or replace function public.cambiar_avatar(p_token text, p_avatar text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  a text := nullif(p_avatar, '');
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if not privado.avatar_valido(a) then
    return jsonb_build_object('ok', false, 'error', 'avatar_formato');
  end if;
  update public.usuarios set avatar = a where id = v.id;
  perform privado.anotar(v.id, 'cambio_foto');
  return jsonb_build_object('ok', true, 'avatar', a);
end $$;

-- 5c) Cambiar la contraseña (pide la actual; cierra las demás sesiones de la cuenta)
create or replace function public.cambiar_clave(p_token text, p_actual text, p_nueva text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v     public.usuarios;
  v_ku  text;
  v_seg int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  v_ku := 'pw:' || v.id::text;
  v_seg := privado.segundos_bloqueado(v_ku);
  if v_seg > 0 then
    return jsonb_build_object('ok', false, 'error', 'espera', 'segundos', v_seg);
  end if;
  if octet_length(coalesce(p_nueva, '')) < 8 or octet_length(p_nueva) > 72 then
    return jsonb_build_object('ok', false, 'error', 'clave_formato');
  end if;
  if v.clave is distinct from extensions.crypt(coalesce(p_actual, ''), v.clave) then
    perform privado.registrar_fallo(v_ku, 5, 60);
    return jsonb_build_object('ok', false, 'error', 'clave_actual');
  end if;
  delete from public.intentos where clave = v_ku;
  update public.usuarios set clave = extensions.crypt(p_nueva, extensions.gen_salt('bf', 10)) where id = v.id;
  delete from public.sesiones where usuario_id = v.id and token <> privado.hash_texto(p_token);
  perform privado.anotar(v.id, 'cambio_clave');
  perform privado.evento('clave_cambiada', jsonb_build_object('usuario', v.usuario));
  return jsonb_build_object('ok', true);
end $$;

-- 6) Cerrar sesión
create or replace function public.salir(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid;
begin
  select usuario_id into v_uid from public.sesiones where token = privado.hash_texto(coalesce(p_token, ''));
  delete from public.sesiones where token = privado.hash_texto(coalesce(p_token, ''));
  if v_uid is not null then
    perform privado.anotar(v_uid, 'cierre_sesion');
    if not exists (select 1 from public.sesiones where usuario_id = v_uid) then
      update public.usuarios set visto = null where id = v_uid;
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 6a) Historial de inicios de sesión
-- El historial de inicios de sesión ya no se ve desde la página: solo en el panel de administración
drop function if exists public.mi_historial(text);

-- 6c) Preferencias que viajan con la cuenta
create or replace function public.mis_preferencias(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'preferencias', v.preferencias);
end $$;

create or replace function public.guardar_preferencias(p_token text, p_prefs jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  r jsonb := '{}'::jsonb;
  a jsonb;
  m jsonb;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_prefs is null or jsonb_typeof(p_prefs) <> 'object' or length(p_prefs::text) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'preferencias');
  end if;
  -- Solo se guardan claves y valores conocidos
  if p_prefs ->> 'tema' in ('auto', 'light', 'dark', 'oled') then r := r || jsonb_build_object('tema', p_prefs ->> 'tema'); end if;
  if p_prefs ->> 'idioma' in ('es', 'en') then r := r || jsonb_build_object('idioma', p_prefs ->> 'idioma'); end if;
  if p_prefs ->> 'fondo' in ('ninguno', 'aurora', 'atardecer', 'oceano', 'bosque', 'noche') then
    r := r || jsonb_build_object('fondo', p_prefs ->> 'fondo');
  end if;
  if jsonb_typeof(p_prefs -> 'blur') = 'boolean' then r := r || jsonb_build_object('blur', p_prefs -> 'blur'); end if;
  if p_prefs ? 'acento' then
    a := p_prefs -> 'acento';
    if jsonb_typeof(a) = 'null' then
      r := r || jsonb_build_object('acento', null);
    elsif jsonb_typeof(a) = 'object'
      and a ->> 'tipo' in ('solido', 'degradado')
      and a ->> 'c1' ~ '^#[0-9a-fA-F]{6}$'
      and (a ->> 'tipo' = 'solido' or a ->> 'c2' ~ '^#[0-9a-fA-F]{6}$') then
      r := r || jsonb_build_object('acento', jsonb_build_object(
        'tipo', a ->> 'tipo', 'c1', lower(a ->> 'c1'),
        'c2', lower(coalesce(a ->> 'c2', a ->> 'c1')),
        'ang', case when (a ->> 'ang') in ('45', '90', '135', '180') then (a ->> 'ang')::int else 135 end));
    end if;
  end if;
  m := v.preferencias || (r - 'acento');
  if r ? 'acento' then
    if r -> 'acento' = 'null'::jsonb then m := m - 'acento';
    else m := m || jsonb_build_object('acento', r -> 'acento');
    end if;
  end if;
  update public.usuarios set preferencias = m where id = v.id;
  return jsonb_build_object('ok', true, 'preferencias', m);
end $$;


-- 6a2) Presencia (online/offline) y visibilidad del estado
-- Quién puede ver el estado: varias opciones a la vez (todos, amigos, mejores_amigos, seguidos, seguidores) o solo «nadie»
alter table public.usuarios add column if not exists visibilidades text[] not null default array['todos'];
do $$
begin
  -- Versión anterior: una sola opción en `visibilidad`; se pasa a la lista y se elimina la columna
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'usuarios' and column_name = 'visibilidad') then
    update public.usuarios set visibilidades = array[visibilidad] where true;
    alter table public.usuarios drop constraint if exists usuarios_visibilidad_check;
    alter table public.usuarios drop column visibilidad;
  end if;
end $$;
alter table public.usuarios drop constraint if exists usuarios_visibilidades_check;
alter table public.usuarios add constraint usuarios_visibilidades_check
  check (cardinality(visibilidades) between 1 and 6
         and visibilidades <@ array['todos', 'amigos', 'mejores_amigos', 'seguidos', 'seguidores', 'nadie']);
alter table public.usuarios add column if not exists visible_invitados boolean not null default false;
-- Quién puede ver la lista de seguidores / seguidos (mismas opciones que el estado, sin invitados)
alter table public.usuarios add column if not exists visibilidades_seguim text[] not null default array['todos'];
alter table public.usuarios drop constraint if exists usuarios_visibilidades_seguim_check;
alter table public.usuarios add constraint usuarios_visibilidades_seguim_check
  check (cardinality(visibilidades_seguim) between 1 and 6
         and visibilidades_seguim <@ array['todos', 'amigos', 'mejores_amigos', 'seguidos', 'seguidores', 'nadie']);
alter table public.usuarios add column if not exists visto timestamptz;
-- Estado elegido por la persona: en_linea, no_molestar (aún no hace nada) o desconectado (se muestra desconectada aunque esté usando la página)
-- «Saliendo»: instante en que se cerró la última página abierta. Si es posterior al último latido, se muestra desconectado al momento.
alter table public.usuarios add column if not exists saliendo timestamptz;
alter table public.usuarios add column if not exists estado_manual text not null default 'en_linea';
alter table public.usuarios drop constraint if exists usuarios_estado_manual_check;
alter table public.usuarios add constraint usuarios_estado_manual_check check (estado_manual in ('en_linea', 'no_molestar', 'desconectado'));


-- ¿Se considera en línea? Latido reciente, sin salida posterior y sin haber elegido «Desconectado»
create or replace function privado.en_linea(p_visto timestamptz, p_saliendo timestamptz, p_estado text)
returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_visto > now() - interval '120 seconds' and (p_saliendo is null or p_visto > p_saliendo) and p_estado <> 'desconectado', false)
$$;

-- Latido: la página lo envía cada 20 s mientras está abierta y visible. Online = latido en los últimos 45 s.
create or replace function public.latido(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  update public.usuarios set visto = now() where id = v.id and (visto is null or visto < now() - interval '15 seconds' or (saliendo is not null and saliendo >= visto));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.mi_visibilidad(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'visibilidades', to_jsonb(v.visibilidades), 'invitados', v.visible_invitados, 'estado', v.estado_manual,
                            'seguim', to_jsonb(v.visibilidades_seguim), 'mensajes', to_jsonb(v.visibilidades_mensajes));
end $$;

drop function if exists public.guardar_visibilidad(text, text, boolean);
create or replace function public.guardar_visibilidad(p_token text, p_modos text[], p_invitados boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  m text[];
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_modos is null or cardinality(p_modos) > 6
     or not (p_modos <@ array['todos', 'amigos', 'mejores_amigos', 'seguidos', 'seguidores', 'nadie']) then
    return jsonb_build_object('ok', false, 'error', 'visibilidad');
  end if;
  select coalesce(array_agg(x order by x), '{}') into m from (select distinct unnest(p_modos) x) t;
  -- «Nadie» es excluyente; sin ninguna opción equivale a «Nadie»
  if 'nadie' = any (m) or cardinality(m) = 0 then m := array['nadie']; end if;
  update public.usuarios
     set visibilidades = m,
         visible_invitados = ('todos' = any (m)) and coalesce(p_invitados, false)
   where id = v.id;
  return jsonb_build_object('ok', true, 'visibilidades', to_jsonb(m), 'invitados', ('todos' = any (m)) and coalesce(p_invitados, false));
end $$;


create or replace function public.guardar_visibilidad_seguim(p_token text, p_modos text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  m text[];
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_modos is null or cardinality(p_modos) > 6
     or not (p_modos <@ array['todos', 'amigos', 'mejores_amigos', 'seguidos', 'seguidores', 'nadie']) then
    return jsonb_build_object('ok', false, 'error', 'visibilidad');
  end if;
  select coalesce(array_agg(x order by x), '{}') into m from (select distinct unnest(p_modos) x) t;
  if 'nadie' = any (m) or cardinality(m) = 0 then m := array['nadie']; end if;
  update public.usuarios set visibilidades_seguim = m where id = v.id;
  return jsonb_build_object('ok', true, 'seguim', to_jsonb(m));
end $$;

create or replace function public.guardar_estado(p_token text, p_estado text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_estado is null or p_estado not in ('en_linea', 'no_molestar', 'desconectado') then
    return jsonb_build_object('ok', false, 'error', 'estado');
  end if;
  update public.usuarios set estado_manual = p_estado where id = v.id;
  return jsonb_build_object('ok', true, 'estado', p_estado);
end $$;


-- Seguimientos: «seguidor» sigue a «seguido». Solo se tocan desde las funciones (seguir, perfil_usuario...).
create table if not exists public.seguimientos (
  seguidor uuid not null references public.usuarios(id) on delete cascade,
  seguido  uuid not null references public.usuarios(id) on delete cascade,
  creado   timestamptz not null default now(),
  primary key (seguidor, seguido),
  check (seguidor <> seguido)
);
-- «aviso»: el nuevo seguidor aún no ha sido descartado en las notificaciones de «seguido» (los seguimientos que ya existían no avisan)
alter table public.seguimientos add column if not exists aviso boolean not null default false;
create index if not exists seguimientos_seguido_idx on public.seguimientos (seguido);
alter table public.seguimientos enable row level security;
revoke all on table public.seguimientos from public, anon, authenticated;

-- Administradores de la página principal: lo asigna el panel de administración y todos ven su insignia junto al nombre
alter table public.usuarios add column if not exists es_admin_web boolean not null default false;
-- Fundador: un único usuario (el índice único lo garantiza). Se asigna a @yauyo; si esa cuenta se borra, solo se puede
-- volver a asignar desde la consola del panel de administración (comando «fundador») mientras @yauyo no exista.
alter table public.usuarios add column if not exists es_fundador boolean not null default false;
create unique index if not exists usuarios_un_fundador on public.usuarios (es_fundador) where es_fundador;
-- Descripción que cada usuario escribe en su perfil
alter table public.usuarios add column if not exists descripcion text check (descripcion is null or char_length(descripcion) <= 300);
do $$
begin
  if not exists (select 1 from public.usuarios where es_fundador) then
    update public.usuarios set es_fundador = true where usuario = 'yauyo';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Roles editables desde el panel de administración.
-- «fundador» y «admin» son roles del sistema (su asignación sigue en usuarios.es_fundador / es_admin_web);
-- los demás se asignan en usuario_roles. El aspecto (forma, símbolo, colores) son valores de una lista fija.
-- ---------------------------------------------------------------------------
create table if not exists public.roles (
  id          text primary key check (id ~ '^[a-z0-9_-]{2,24}$'),
  nombre      text not null check (char_length(btrim(nombre)) between 1 and 30),
  descripcion text not null default '' check (char_length(descripcion) <= 200),
  prioridad   int  not null default 100 check (prioridad between 1 and 999),
  forma       text not null default 'dentado' check (forma in ('ninguna','dentado','circulo','cuadrado','triangulo','rombo','hexagono','escudo','estrella')),
  simbolo     text not null default 'palomita' check (simbolo in ('ninguno','palomita','estrella','corazon','rayo','corona','llama','cruz','punto')),
  color1      text not null default '#1d8cf8' check (color1 ~ '^#[0-9a-fA-F]{6}$'),
  color2      text check (color2 is null or color2 ~ '^#[0-9a-fA-F]{6}$'),
  sistema     boolean not null default false,
  creado      timestamptz not null default now()
);
alter table public.roles add column if not exists color_simbolo text check (color_simbolo is null or color_simbolo ~ '^#[0-9a-fA-F]{6}$');
alter table public.roles add column if not exists dias_antiguedad int check (dias_antiguedad is null or dias_antiguedad > 0);
create unique index if not exists roles_nombre_un on public.roles (lower(btrim(nombre)));
create table if not exists public.usuario_roles (
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  rol_id     text not null references public.roles(id) on delete cascade,
  creado     timestamptz not null default now(),
  primary key (usuario_id, rol_id)
);
alter table public.roles         enable row level security;
alter table public.usuario_roles enable row level security;
revoke all on table public.roles, public.usuario_roles from public, anon, authenticated;
insert into public.roles (id, nombre, descripcion, prioridad, forma, simbolo, color1, color2, sistema) values
  ('fundador', 'Fundador', 'Creó la página y es su fundador.', 1, 'dentado', 'palomita', '#6fd0ff', '#1a5df0', true),
  ('admin', 'Administrador', 'Administra la página principal.', 2, 'dentado', 'estrella', '#d7a0ff', '#6c2fe6', true)
on conflict (id) do nothing;
-- Insignias automáticas por antigüedad: cada cuenta recibe solo la más alta que cumple (al cumplir el siguiente plazo «mejora»)
-- y se ven en la lista de roles (no junto al nombre). No se asignan a mano.
insert into public.roles (id, nombre, descripcion, prioridad, forma, simbolo, color1, color2, color_simbolo, sistema, dias_antiguedad) values
  ('ant-1d', '1 día', 'Lleva 1 día en la página.', 906, 'circulo', 'punto', '#c99a62', '#7a5a2c', '#ffffff', true, 1),
  ('ant-1m', '1 mes', 'Lleva 1 mes en la página.', 905, 'circulo', 'palomita', '#cfd6df', '#7d8794', '#ffffff', true, 30),
  ('ant-3m', '3 meses', 'Lleva 3 meses en la página.', 904, 'cuadrado', 'palomita', '#6fd0ff', '#1d8cf8', '#ffffff', true, 90),
  ('ant-6m', '6 meses', 'Lleva 6 meses en la página.', 903, 'hexagono', 'palomita', '#4ade80', '#059669', '#ffffff', true, 180),
  ('ant-1a', '1 año', 'Lleva 1 año en la página.', 902, 'escudo', 'estrella', '#f8e08e', '#d4a017', '#ffffff', true, 365),
  ('ant-3a', '3 años', 'Lleva 3 años en la página.', 901, 'rombo', 'estrella', '#ff9ad5', '#c026d3', '#ffffff', true, 1095),
  ('ant-5a', '5 años o más', 'Lleva 5 años o más en la página.', 900, 'dentado', 'corona', '#ff9a6b', '#e11d48', '#ffffff', true, 1825)
on conflict (id) do nothing;

-- Roles de una cuenta (ordenados por prioridad: el primero es el que se ve junto al nombre)
create or replace function privado.roles_de(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre, 'descripcion', r.descripcion,
           'prioridad', r.prioridad, 'forma', r.forma, 'simbolo', r.simbolo, 'c1', r.color1, 'c2', r.color2, 'cs', r.color_simbolo, 'insignia', r.dias_antiguedad is not null,
           'dias', case when r.dias_antiguedad is not null then (select floor(extract(epoch from (now() - u3.creado)) / 86400)::int from public.usuarios u3 where u3.id = p_uid) end)
           order by r.prioridad, r.id), '[]'::jsonb)
    from public.roles r
   where p_uid is not null and (
         (r.id = 'fundador' and exists (select 1 from public.usuarios u where u.id = p_uid and u.es_fundador))
      or (r.id = 'admin'    and exists (select 1 from public.usuarios u where u.id = p_uid and u.es_admin_web))
      or exists (select 1 from public.usuario_roles ur where ur.usuario_id = p_uid and ur.rol_id = r.id)
      -- insignia de antigüedad: solo la más alta que ya cumple
      or (r.dias_antiguedad is not null and r.dias_antiguedad = (
            select max(r2.dias_antiguedad) from public.roles r2, public.usuarios u2
             where u2.id = p_uid and r2.dias_antiguedad is not null
               and r2.dias_antiguedad <= floor(extract(epoch from (now() - u2.creado)) / 86400))));
$$;
revoke all on function privado.roles_de(uuid) from public, anon, authenticated;

-- Lista pública de roles (para la página «Roles»)
create or replace function public.lista_roles()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'roles', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre,
           'descripcion', r.descripcion, 'prioridad', r.prioridad, 'forma', r.forma, 'simbolo', r.simbolo, 'c1', r.color1, 'c2', r.color2, 'cs', r.color_simbolo, 'insignia', r.dias_antiguedad is not null)
           order by r.prioridad, r.id) from public.roles r), '[]'::jsonb));
$$;

-- Perfil ampliado: estado personalizado, cumpleaños, enlaces y banner
alter table public.usuarios add column if not exists estado_texto text check (estado_texto is null or char_length(estado_texto) <= 60);
alter table public.usuarios add column if not exists cumple date;
alter table public.usuarios add column if not exists link_youtube text;
alter table public.usuarios add column if not exists link_spotify text;
alter table public.usuarios add column if not exists link_roblox  text;
alter table public.usuarios add column if not exists banner text;
alter table public.usuarios add column if not exists banner_pos text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'usuarios_banner_pos_check') then
    alter table public.usuarios add constraint usuarios_banner_pos_check check (banner_pos is null or banner_pos ~ '^(100|[0-9]{1,2}) (100|[0-9]{1,2})$');
  end if;
end $$;

-- Banner: misma regla que la foto (PNG/JPEG/WebP en base64, nunca SVG) pero más grande
create or replace function privado.banner_valido(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is null
      or (char_length(p) <= 160000
          and p ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')
      -- o un color sólido / degradado: «solido:#rrggbb» o «degradado:#rrggbb:#rrggbb:ángulo»
      or p ~ '^(solido:#[0-9a-fA-F]{6}|degradado:#[0-9a-fA-F]{6}:#[0-9a-fA-F]{6}:(0|45|90|135|180|225|270|315))$'
$$;

-- Imágenes adjuntas a una solicitud: lista JSON de hasta p_max imágenes (PNG/JPEG/WebP en base64, nunca SVG)
create or replace function privado.imagenes_validas(p jsonb, p_max int)
returns boolean language sql immutable set search_path = '' as $$
  select p is null or (
    jsonb_typeof(p) = 'array'
    and jsonb_array_length(p) <= p_max
    and not exists (
      select 1 from jsonb_array_elements(p) e
       where jsonb_typeof(e) <> 'string'
          or char_length(e #>> '{}') > 260000
          or (e #>> '{}') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'))
$$;

-- Enlace permitido: solo https y solo el sitio que corresponde ('youtube', 'spotify' o 'roblox'); sin espacios ni comillas
create or replace function privado.enlace_valido(p text, p_sitio text)
returns boolean language sql immutable set search_path = '' as $$
  select p is null or (
    char_length(p) <= 200
    and p ~ '^https://[^\s<>"''\\]+$'
    and p ~* case p_sitio
          when 'youtube' then '^https://([a-z0-9-]+\.)?(youtube\.com|youtu\.be)(/|$)'
          when 'spotify' then '^https://([a-z0-9-]+\.)?spotify\.com(/|$)'
          when 'roblox'  then '^https://([a-z0-9-]+\.)?roblox\.com(/|$)'
          else '^$' end)
$$;

-- Usuarios bloqueados: «de» bloqueó a «a». Bloquear quita seguimientos, amistad y solicitudes en los dos sentidos,
-- y deja de mostrarse el uno al otro (listas y perfil).
create table if not exists public.bloqueos (
  de     uuid not null references public.usuarios (id) on delete cascade,
  a      uuid not null references public.usuarios (id) on delete cascade,
  creado timestamptz not null default now(),
  primary key (de, a),
  check (de <> a)
);
create index if not exists bloqueos_a_idx on public.bloqueos (a);
alter table public.bloqueos enable row level security;
revoke all on table public.bloqueos from public, anon, authenticated;

create or replace function privado.bloqueado_entre(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_a is not null and p_b is not null and exists (
    select 1 from public.bloqueos b where (b.de = p_a and b.a = p_b) or (b.de = p_b and b.a = p_a))
$$;
revoke all on function privado.bloqueado_entre(uuid, uuid) from public, anon, authenticated;

-- Amistades: son de dos sentidos. Cuando alguien acepta una solicitud se guardan las dos filas
-- (usuario→amigo y amigo→usuario), así «los amigos de X» sigue siendo «las filas donde usuario = X».
-- «mejor»: ambos son mejores amigos (también de dos sentidos; se activa en las dos filas al aceptar).
create table if not exists public.amistades (
  usuario uuid not null references public.usuarios(id) on delete cascade,
  amigo   uuid not null references public.usuarios(id) on delete cascade,
  mejor   boolean not null default false,
  creado  timestamptz not null default now(),
  primary key (usuario, amigo),
  check (usuario <> amigo)
);
create index if not exists amistades_amigo_idx on public.amistades (amigo);
alter table public.amistades enable row level security;
revoke all on table public.amistades from public, anon, authenticated;

-- Solicitudes pendientes: «de» le pide a «para» ser su amigo ('amigo') o su mejor amigo ('mejor', solo entre amigos).
-- Son las notificaciones de la barra: cada fila pendiente es una notificación para «para».
create table if not exists public.solicitudes_amistad (
  de     uuid not null references public.usuarios(id) on delete cascade,
  para   uuid not null references public.usuarios(id) on delete cascade,
  tipo   text not null check (tipo in ('amigo', 'mejor')),
  creado timestamptz not null default now(),
  primary key (de, para, tipo),
  check (de <> para)
);
create index if not exists solicitudes_amistad_para_idx on public.solicitudes_amistad (para, creado desc);
alter table public.solicitudes_amistad enable row level security;
revoke all on table public.solicitudes_amistad from public, anon, authenticated;

-- Registro de solicitudes enviadas, para frenar el reenvío insistente: tras 3 solicitudes del mismo tipo a la misma persona
-- en 30 minutos, el siguiente intento queda bloqueado (fila con «bloqueo») durante 30 minutos desde ese intento.
create table if not exists public.solicitudes_intentos (
  de     uuid not null references public.usuarios(id) on delete cascade,
  para   uuid not null references public.usuarios(id) on delete cascade,
  tipo   text not null check (tipo in ('amigo', 'mejor')),
  creado timestamptz not null default now()
);
alter table public.solicitudes_intentos add column if not exists bloqueo boolean not null default false;
create index if not exists solicitudes_intentos_idx on public.solicitudes_intentos (de, para, tipo, creado desc);
alter table public.solicitudes_intentos enable row level security;
revoke all on table public.solicitudes_intentos from public, anon, authenticated;

-- Segundos que faltan para que «de» pueda volver a enviarle a «para» una solicitud de ese tipo (0 = puede ya)
create or replace function privado.espera_solicitud(p_de uuid, p_para uuid, p_tipo text)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((
    select greatest(0, ceil(extract(epoch from (max(creado) + interval '30 minutes' - now()))))::integer
      from public.solicitudes_intentos
     where de = p_de and para = p_para and tipo = p_tipo and bloqueo and creado > now() - interval '30 minutes'), 0)
$$;

-- ¿Ya envió 3 solicitudes de ese tipo en los últimos 30 minutos (desde el último bloqueo)?
create or replace function privado.excede_solicitudes(p_de uuid, p_para uuid, p_tipo text)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.solicitudes_intentos i
           where i.de = p_de and i.para = p_para and i.tipo = p_tipo and not i.bloqueo
             and i.creado > now() - interval '30 minutes'
             and i.creado > coalesce((select max(b.creado) from public.solicitudes_intentos b
                                       where b.de = p_de and b.para = p_para and b.tipo = p_tipo and b.bloqueo), '-infinity')) >= 3
$$;

-- Migración desde las amistades de un solo sentido (versión anterior, sin aceptación): cada amistad que no
-- tiene su pareja pasa a ser una solicitud pendiente para la otra persona. Las ya recíprocas se quedan igual.
-- No hace nada cuando todas las filas ya son de dos sentidos (así se puede volver a ejecutar sin riesgo).
do $$
begin
  insert into public.solicitudes_amistad (de, para, tipo)
  select a.usuario, a.amigo, 'amigo'
    from public.amistades a
   where not exists (select 1 from public.amistades r where r.usuario = a.amigo and r.amigo = a.usuario)
  on conflict do nothing;
  delete from public.amistades a
   where not exists (select 1 from public.amistades r where r.usuario = a.amigo and r.amigo = a.usuario);
  -- «mejor» solo existe si lo son los dos
  update public.amistades a set mejor = false
   where a.mejor and not exists (select 1 from public.amistades r where r.usuario = a.amigo and r.amigo = a.usuario and r.mejor);
end $$;

-- ¿Puede quien mira (v_id, o un invitado) ver el estado real de «u»?
--  · El propio estado siempre.
--  · «Todos»: cualquier usuario con sesión (un invitado, solo si «visible para invitados»).
--  · «Personas que sigo»: los usuarios a los que «u» sigue.
--  · «Seguidores»: los usuarios que siguen a «u».
--  · «Amigos» / «Mejores amigos»: los usuarios que «u» tiene en su lista de amigos / de mejores amigos.
create or replace function privado.ve_estado(p_u uuid, p_vis text[], p_invitados boolean, p_v uuid, p_miembro boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_miembro then
      p_u = p_v
      or 'todos' = any (p_vis)
      or ('seguidos' = any (p_vis) and exists (select 1 from public.seguimientos s where s.seguidor = p_u and s.seguido = p_v))
      or ('seguidores' = any (p_vis) and exists (select 1 from public.seguimientos s where s.seguidor = p_v and s.seguido = p_u))
      or ('amigos' = any (p_vis) and exists (select 1 from public.amistades a where a.usuario = p_u and a.amigo = p_v))
      or ('mejores_amigos' = any (p_vis) and exists (select 1 from public.amistades a where a.usuario = p_u and a.amigo = p_v and a.mejor))
    else 'todos' = any (p_vis) and p_invitados
  end
$$;

-- Seguir / dejar de seguir a un usuario
create or replace function public.seguir(p_token text, p_id uuid, p_seguir boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_id is null or p_id = v.id then
    return jsonb_build_object('ok', false, 'error', 'propio');
  end if;
  if not exists (select 1 from public.usuarios where id = p_id and not suspendida) then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if coalesce(p_seguir, true) and privado.bloqueado_entre(v.id, p_id) then
    return jsonb_build_object('ok', false, 'error', 'bloqueado');
  end if;
  if coalesce(p_seguir, true) then
    insert into public.seguimientos (seguidor, seguido, aviso) values (v.id, p_id, true) on conflict do nothing;
  else
    delete from public.seguimientos where seguidor = v.id and seguido = p_id;
  end if;
  return jsonb_build_object('ok', true, 'sigo', coalesce(p_seguir, true),
    'seguidores', (select count(*) from public.seguimientos s join public.usuarios x on x.id = s.seguidor where s.seguido = p_id and not x.suspendida));
end $$;

-- Descripción del perfil (máx. 300 caracteres; vacía = quitarla)
create or replace function public.guardar_descripcion(p_token text, p_texto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  t text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  t := btrim(regexp_replace(coalesce(p_texto, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'));
  if char_length(t) > 300 then
    return jsonb_build_object('ok', false, 'error', 'larga');
  end if;
  update public.usuarios set descripcion = nullif(t, '') where id = v.id;
  return jsonb_build_object('ok', true, 'descripcion', nullif(t, ''));
end $$;

-- Estado de la relación de amistad entre «v» (quien mira) y «p_id», para devolverlo al cliente
create or replace function privado.estado_amistad(p_v uuid, p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'amigo', exists (select 1 from public.amistades a where a.usuario = p_v and a.amigo = p_id),
    'mejor', exists (select 1 from public.amistades a where a.usuario = p_v and a.amigo = p_id and a.mejor),
    'amigo_enviada',   exists (select 1 from public.solicitudes_amistad s where s.de = p_v and s.para = p_id and s.tipo = 'amigo'),
    'amigo_recibida',  exists (select 1 from public.solicitudes_amistad s where s.de = p_id and s.para = p_v and s.tipo = 'amigo'),
    'mejor_enviada',   exists (select 1 from public.solicitudes_amistad s where s.de = p_v and s.para = p_id and s.tipo = 'mejor'),
    'mejor_recibida',  exists (select 1 from public.solicitudes_amistad s where s.de = p_id and s.para = p_v and s.tipo = 'mejor'),
    'amigo_espera', privado.espera_solicitud(p_v, p_id, 'amigo'),
    'mejor_espera', privado.espera_solicitud(p_v, p_id, 'mejor'),
    'amigos', (select count(*) from public.amistades am join public.usuarios x on x.id = am.amigo where am.usuario = p_id and not x.suspendida))
$$;

-- Amistades con aceptación. Acciones:
--  'agregar'          envía una solicitud de amistad (si la otra persona ya te había enviado una, se acepta sola)
--  'cancelar'         retira la solicitud de amistad que enviaste
--  'aceptar'          acepta la solicitud de amistad que te enviaron
--  'rechazar'         rechaza la solicitud de amistad que te enviaron
--  'quitar'           deja de ser amigo (de los dos lados; también deja de ser mejor amigo)
--  'mejor'            envía una solicitud de mejor amigo (solo si ya son amigos; si te la habían enviado, se acepta sola)
--  'cancelar_mejor'   retira la solicitud de mejor amigo que enviaste
--  'aceptar_mejor'    acepta la solicitud de mejor amigo que te enviaron
--  'rechazar_mejor'   rechaza la solicitud de mejor amigo que te enviaron
--  'no_mejor'         deja de ser mejor amigo (de los dos lados; siguen siendo amigos)
create or replace function public.amistad(p_token text, p_id uuid, p_accion text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  v_amigos boolean;
  v_espera integer;
begin
  delete from public.solicitudes_intentos where creado < now() - interval '1 day';
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_id is null or p_id = v.id then
    return jsonb_build_object('ok', false, 'error', 'propio');
  end if;
  if p_accion is null or p_accion not in ('agregar', 'cancelar', 'aceptar', 'rechazar', 'quitar',
                                          'mejor', 'cancelar_mejor', 'aceptar_mejor', 'rechazar_mejor', 'no_mejor') then
    return jsonb_build_object('ok', false, 'error', 'accion');
  end if;
  if not exists (select 1 from public.usuarios where id = p_id and not suspendida) then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if p_accion in ('agregar', 'mejor', 'aceptar', 'aceptar_mejor') and privado.bloqueado_entre(v.id, p_id) then
    return jsonb_build_object('ok', false, 'error', 'bloqueado');
  end if;
  v_amigos := exists (select 1 from public.amistades where usuario = v.id and amigo = p_id);

  if p_accion = 'agregar' then
    if not v_amigos then
      if exists (select 1 from public.solicitudes_amistad where de = p_id and para = v.id and tipo = 'amigo') then
        p_accion := 'aceptar';                          -- las dos personas quieren: queda aceptada
      else
        v_espera := privado.espera_solicitud(v.id, p_id, 'amigo');
        if v_espera = 0 and privado.excede_solicitudes(v.id, p_id, 'amigo') then
          insert into public.solicitudes_intentos (de, para, tipo, bloqueo) values (v.id, p_id, 'amigo', true);
          v_espera := 1800;
        end if;
        if v_espera > 0 then
          return jsonb_build_object('ok', false, 'error', 'demasiadas', 'espera', v_espera);
        end if;
        insert into public.solicitudes_amistad (de, para, tipo) values (v.id, p_id, 'amigo') on conflict do nothing;
        if found then insert into public.solicitudes_intentos (de, para, tipo) values (v.id, p_id, 'amigo'); end if;
      end if;
    end if;
  end if;

  if p_accion = 'aceptar' then
    if not exists (select 1 from public.solicitudes_amistad where de = p_id and para = v.id and tipo = 'amigo') and not v_amigos then
      return jsonb_build_object('ok', false, 'error', 'sin_solicitud');
    end if;
    insert into public.amistades (usuario, amigo) values (v.id, p_id), (p_id, v.id) on conflict do nothing;
    delete from public.solicitudes_amistad where tipo = 'amigo' and ((de = p_id and para = v.id) or (de = v.id and para = p_id));
  elsif p_accion = 'cancelar' then
    delete from public.solicitudes_amistad where de = v.id and para = p_id and tipo = 'amigo';
  elsif p_accion = 'rechazar' then
    delete from public.solicitudes_amistad where de = p_id and para = v.id and tipo = 'amigo';
  elsif p_accion = 'quitar' then
    delete from public.amistades where (usuario = v.id and amigo = p_id) or (usuario = p_id and amigo = v.id);
    delete from public.solicitudes_amistad where (de = v.id and para = p_id) or (de = p_id and para = v.id);
  elsif p_accion = 'mejor' then
    if not v_amigos then
      return jsonb_build_object('ok', false, 'error', 'no_amigo');       -- solo entre amigos
    end if;
    if exists (select 1 from public.solicitudes_amistad where de = p_id and para = v.id and tipo = 'mejor') then
      p_accion := 'aceptar_mejor';
    else
      v_espera := privado.espera_solicitud(v.id, p_id, 'mejor');
      if v_espera = 0 and privado.excede_solicitudes(v.id, p_id, 'mejor') then
        insert into public.solicitudes_intentos (de, para, tipo, bloqueo) values (v.id, p_id, 'mejor', true);
        v_espera := 1800;
      end if;
      if v_espera > 0 then
        return jsonb_build_object('ok', false, 'error', 'demasiadas', 'espera', v_espera);
      end if;
      insert into public.solicitudes_amistad (de, para, tipo) values (v.id, p_id, 'mejor') on conflict do nothing;
      if found then insert into public.solicitudes_intentos (de, para, tipo) values (v.id, p_id, 'mejor'); end if;
    end if;
  end if;

  if p_accion = 'aceptar_mejor' then
    if not v_amigos then
      return jsonb_build_object('ok', false, 'error', 'no_amigo');
    end if;
    if not exists (select 1 from public.solicitudes_amistad where de = p_id and para = v.id and tipo = 'mejor') then
      return jsonb_build_object('ok', false, 'error', 'sin_solicitud');
    end if;
    update public.amistades set mejor = true where (usuario = v.id and amigo = p_id) or (usuario = p_id and amigo = v.id);
    delete from public.solicitudes_amistad where tipo = 'mejor' and ((de = p_id and para = v.id) or (de = v.id and para = p_id));
  elsif p_accion = 'cancelar_mejor' then
    delete from public.solicitudes_amistad where de = v.id and para = p_id and tipo = 'mejor';
  elsif p_accion = 'rechazar_mejor' then
    delete from public.solicitudes_amistad where de = p_id and para = v.id and tipo = 'mejor';
  elsif p_accion = 'no_mejor' then
    update public.amistades set mejor = false where (usuario = v.id and amigo = p_id) or (usuario = p_id and amigo = v.id);
    delete from public.solicitudes_amistad where tipo = 'mejor' and ((de = v.id and para = p_id) or (de = p_id and para = v.id));
  end if;

  return jsonb_build_object('ok', true) || privado.estado_amistad(v.id, p_id);
end $$;

-- Notificaciones de la barra: por ahora, las solicitudes de amistad / de mejor amigo que te enviaron y siguen pendientes.
-- Solo el número (ligero; se consulta a menudo) y la lista completa (al abrir el panel)
create or replace function public.notificaciones_cantidad(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  v_total integer;
  v_firma text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  -- «firma»: cambia cuando llega, se resuelve o se descarta cualquier notificación (aunque el total se quede igual)
  select count(*), md5(coalesce(string_agg(n.clave, ',' order by n.clave), ''))
    into v_total, v_firma
    from (select 'a' || s.de::text || s.tipo || s.creado::text as clave
            from public.solicitudes_amistad s join public.usuarios x on x.id = s.de
           where s.para = v.id and not x.suspendida
          union all
          select 's' || g.seguidor::text || g.creado::text
            from public.seguimientos g join public.usuarios x on x.id = g.seguidor
           where g.seguido = v.id and g.aviso and not x.suspendida
          union all
          select 'd' || d.id::text
            from public.avisos_dispositivo d
           where d.usuario_id = v.id and not d.visto) n;
  return jsonb_build_object('ok', true, 'total', v_total, 'firma', v_firma);
end $$;

-- Lista completa: solicitudes de amistad / mejor amigo ('amigo', 'mejor') y nuevos seguidores ('seguidor')
create or replace function public.notificaciones(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  v_cant jsonb;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  v_cant := public.notificaciones_cantidad(p_token);
  return jsonb_build_object('ok', true, 'total', v_cant -> 'total', 'firma', v_cant -> 'firma',
    'avisos', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'descripcion', d.descripcion, 'ip', d.ip, 'pais', d.pais, 'creado', d.creado)
                                         order by d.creado desc)
                          from public.avisos_dispositivo d where d.usuario_id = v.id and not d.visto), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'avatar', x.avatar, 'usuario', x.usuario,
                                          'tipo', n.tipo, 'creado', n.creado, 'admin', x.es_admin_web, 'fundador', x.es_fundador, 'roles', privado.roles_de(x.id)) order by n.creado desc, x.id)
        from (select * from (
                select s.de as quien, s.tipo, s.creado from public.solicitudes_amistad s where s.para = v.id
                union all
                select g.seguidor, 'seguidor', g.creado from public.seguimientos g where g.seguido = v.id and g.aviso) u
               order by creado desc limit 30) n
        join public.usuarios x on x.id = n.quien
       where not x.suspendida), '[]'::jsonb));
end $$;

-- Descarta (marca como leída) la notificación de un nuevo seguidor
create or replace function public.descartar_notificacion(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  update public.seguimientos set aviso = false where seguido = v.id and seguidor = p_id and aviso;
  update public.avisos_dispositivo set visto = true where usuario_id = v.id and id = p_id and not visto;
  return jsonb_build_object('ok', true);
end $$;

-- ¿Puede quien mira (p_v) ver las listas de seguidores / seguidos / amigos de «p_u»? Solo usuarios con sesión; misma lógica que el estado.
create or replace function privado.ve_seguim(p_u uuid, p_vis text[], p_v uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_v is not null and (
    p_u = p_v
    or 'todos' = any (p_vis)
    or ('seguidos' = any (p_vis) and exists (select 1 from public.seguimientos s where s.seguidor = p_u and s.seguido = p_v))
    or ('seguidores' = any (p_vis) and exists (select 1 from public.seguimientos s where s.seguidor = p_v and s.seguido = p_u))
    or ('amigos' = any (p_vis) and exists (select 1 from public.amistades a where a.usuario = p_u and a.amigo = p_v))
    or ('mejores_amigos' = any (p_vis) and exists (select 1 from public.amistades a where a.usuario = p_u and a.amigo = p_v and a.mejor)))
$$;

-- Lista de seguidores ('seguidores') o de personas que sigue ('siguiendo') de un usuario
create or replace function public.lista_seguimiento(p_token text, p_id uuid, p_tipo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  u public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_tipo is null or p_tipo not in ('seguidores', 'siguiendo', 'amigos') then
    return jsonb_build_object('ok', false, 'error', 'tipo');
  end if;
  select * into u from public.usuarios where id = p_id and not suspendida;
  if u.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if not privado.ve_seguim(u.id, u.visibilidades_seguim, v.id) then
    return jsonb_build_object('ok', false, 'error', 'privado');
  end if;
  if p_tipo = 'amigos' then
    return jsonb_build_object('ok', true, 'tipo', p_tipo, 'usuarios', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'avatar', x.avatar, 'usuario', x.usuario,
                       'admin', x.es_admin_web, 'fundador', x.es_fundador, 'roles', privado.roles_de(x.id), 'mejor', exists (select 1 from public.amistades m where m.usuario = v.id and m.amigo = x.id and m.mejor))
                       order by a.creado desc, x.id)
        from public.amistades a join public.usuarios x on x.id = a.amigo
       where a.usuario = u.id and not x.suspendida and not privado.bloqueado_entre(v.id, x.id)), '[]'::jsonb));
  end if;
  return jsonb_build_object('ok', true, 'tipo', p_tipo, 'usuarios', coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'avatar', x.avatar, 'usuario', x.usuario,
                     'admin', x.es_admin_web, 'fundador', x.es_fundador, 'roles', privado.roles_de(x.id), 'mejor', exists (select 1 from public.amistades m where m.usuario = v.id and m.amigo = x.id and m.mejor))
                     order by s.creado desc, x.id)
      from public.seguimientos s
      join public.usuarios x on x.id = case when p_tipo = 'seguidores' then s.seguidor else s.seguido end
     where not x.suspendida and not privado.bloqueado_entre(v.id, x.id)
       and case when p_tipo = 'seguidores' then s.seguido else s.seguidor end = u.id), '[]'::jsonb));
end $$;

-- Aviso de que se cierra la página: se muestra desconectado de inmediato (si abre otra página, su latido lo vuelve a poner en línea)
create or replace function public.desconectando(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  update public.usuarios set saliendo = now() where id = v.id;
  return jsonb_build_object('ok', true);
end $$;

-- Perfil de un usuario (para la página de cuenta). Mismas reglas de visibilidad que la lista.
create or replace function public.perfil_usuario(p_token text default null, p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  u public.usuarios;
  v_miembro boolean;
  v_ver boolean;
begin
  v := privado.usuario_de_token(p_token);
  v_miembro := v.id is not null;
  if not v_miembro and p_token is not null and p_token <> '' then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_id is null then
    if not v_miembro then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
    p_id := v.id;
  end if;
  select * into u from public.usuarios where id = p_id and not suspendida;
  if u.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if v_miembro and exists (select 1 from public.bloqueos b where b.de = u.id and b.a = v.id) then
    return jsonb_build_object('ok', false, 'error', 'no_existe');      -- si alguien te bloqueó, su perfil no existe para ti
  end if;
  v_ver := privado.ve_estado(u.id, u.visibilidades, u.visible_invitados, v.id, v_miembro);
  return jsonb_build_object('ok', true, 'miembro', v_miembro,
    'perfil', jsonb_build_object(
      'id', u.id, 'nombre', u.nombre, 'avatar', u.avatar,
      'usuario', case when v_miembro then u.usuario end,
      'desde', case when v_miembro then u.creado end,
      'yo', v_miembro and u.id = v.id,
      'seguidores', (select count(*) from public.seguimientos s join public.usuarios x on x.id = s.seguidor where s.seguido = u.id and not x.suspendida),
      'siguiendo',  (select count(*) from public.seguimientos s join public.usuarios x on x.id = s.seguido where s.seguidor = u.id and not x.suspendida),
      'amigos', (select count(*) from public.amistades a join public.usuarios x on x.id = a.amigo where a.usuario = u.id and not x.suspendida),
      'admin', u.es_admin_web,
      'fundador', u.es_fundador,
      'roles', privado.roles_de(u.id),
      'descripcion', u.descripcion,
      'estado_texto', case when v_miembro then u.estado_texto end,
      'cumple_dia',  case when v_miembro and u.cumple is not null then extract(day from u.cumple)::int end,
      'cumple_mes',  case when v_miembro and u.cumple is not null then extract(month from u.cumple)::int end,
      'cumple',      case when v_miembro and u.id = v.id then to_char(u.cumple, 'YYYY-MM-DD') end,
      'link_youtube', case when v_miembro then u.link_youtube end,
      'link_spotify', case when v_miembro then u.link_spotify end,
      'link_roblox',  case when v_miembro then u.link_roblox end,
      'banner',       case when v_miembro then u.banner end,
      'banner_pos',   case when v_miembro then u.banner_pos end,
      'bloqueado', v_miembro and exists (select 1 from public.bloqueos b where b.de = v.id and b.a = u.id),
      'ver_seguim', privado.ve_seguim(u.id, u.visibilidades_seguim, v.id),
      'puede_mensaje', v_miembro and privado.puede_escribir(u.id, v.id),
      'amigo', v_miembro and exists (select 1 from public.amistades a where a.usuario = v.id and a.amigo = u.id),
      'mejor', v_miembro and exists (select 1 from public.amistades a where a.usuario = v.id and a.amigo = u.id and a.mejor),
      'amigo_enviada',  v_miembro and exists (select 1 from public.solicitudes_amistad x where x.de = v.id and x.para = u.id and x.tipo = 'amigo'),
      'amigo_recibida', v_miembro and exists (select 1 from public.solicitudes_amistad x where x.de = u.id and x.para = v.id and x.tipo = 'amigo'),
      'mejor_enviada',  v_miembro and exists (select 1 from public.solicitudes_amistad x where x.de = v.id and x.para = u.id and x.tipo = 'mejor'),
      'mejor_recibida', v_miembro and exists (select 1 from public.solicitudes_amistad x where x.de = u.id and x.para = v.id and x.tipo = 'mejor'),
      'amigo_espera', case when v_miembro then privado.espera_solicitud(v.id, u.id, 'amigo') else 0 end,
      'mejor_espera', case when v_miembro then privado.espera_solicitud(v.id, u.id, 'mejor') else 0 end,
      'sigo', v_miembro and exists (select 1 from public.seguimientos s where s.seguidor = v.id and s.seguido = u.id),
      'estado', case when v_ver and privado.en_linea(u.visto, u.saliendo, u.estado_manual) then 'online' else 'offline' end));
end $$;

-- Usuarios registrados con foto, nombre y estado ('online' / 'offline').
-- Quien no puede ver el estado de alguien lo ve siempre «offline» (no se revela nada):
--  · Con sesión: el estado real de quien eligió «Todos», o «Personas que sigo»/«Seguidores» si corresponde (y el propio siempre).
--  · Invitado (sin token): el estado real solo de quien eligió «Todos» + «visible para invitados».
-- «Personas que sigo» y «Seguidores» muestran el estado a quien corresponda (ver privado.ve_estado); «Amigos» y «Mejores amigos» muestran el estado a las amistades ya aceptadas.
create or replace function public.lista_usuarios(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  v_miembro boolean;
begin
  v := privado.usuario_de_token(p_token);
  v_miembro := v.id is not null;
  if not v_miembro and p_token is not null and p_token <> '' then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'miembro', v_miembro, 'usuarios', coalesce((
    select jsonb_agg(x) from (
      select u.id, u.nombre, u.avatar,
             case when v_miembro then u.usuario end as usuario,
             case
               when privado.en_linea(u.visto, u.saliendo, u.estado_manual)
                and privado.ve_estado(u.id, u.visibilidades, u.visible_invitados, v.id, v_miembro)
                 then 'online' else 'offline'
             end as estado,
             (v_miembro and u.id = v.id) as yo,
             u.es_admin_web as admin,
             u.es_fundador as fundador,
             privado.roles_de(u.id) as roles,
             (v_miembro and exists (select 1 from public.amistades a where a.usuario = v.id and a.amigo = u.id and a.mejor)) as mejor
        from public.usuarios u
       where not u.suspendida and not (v_miembro and privado.bloqueado_entre(v.id, u.id))
       order by coalesce(privado.en_linea(u.visto, u.saliendo, u.estado_manual)
                 and privado.ve_estado(u.id, u.visibilidades, u.visible_invitados, v.id, v_miembro), false) desc,
                lower(u.nombre), u.id
       limit 60) x), '[]'::jsonb));
end $$;

-- Solo los estados (ligero, para refrescar a menudo sin volver a bajar las fotos)
create or replace function public.estados_usuarios(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  v_miembro boolean;
begin
  v := privado.usuario_de_token(p_token);
  v_miembro := v.id is not null;
  if not v_miembro and p_token is not null and p_token <> '' then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'estados', coalesce((
    select jsonb_agg(jsonb_build_object('id', u.id,
             'estado', case
               when privado.en_linea(u.visto, u.saliendo, u.estado_manual)
                and privado.ve_estado(u.id, u.visibilidades, u.visible_invitados, v.id, v_miembro)
                 then 'online' else 'offline'
             end))
      from (select * from public.usuarios u0 where not u0.suspendida and not (v_miembro and privado.bloqueado_entre(v.id, u0.id)) order by lower(u0.nombre), u0.id limit 60) u), '[]'::jsonb));
end $$;

-- 6b) Sesiones activas de la cuenta
create or replace function public.mis_sesiones(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; v_h text := privado.hash_texto(coalesce(p_token, ''));
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'sesiones', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'dispositivo', s.dispositivo, 'ip', s.ip,
             'creada', s.creada, 'ultima', s.ultima, 'actual', s.token = v_h)
           order by (s.token = v_h) desc, s.ultima desc)
      from public.sesiones s
     where s.usuario_id = v.id and s.expira > now()), '[]'::jsonb));
end $$;

create or replace function public.cerrar_sesion(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  delete from public.sesiones
   where id = p_id and usuario_id = v.id and token <> privado.hash_texto(p_token);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'cerradas', n);
end $$;

create or replace function public.cerrar_otras_sesiones(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  delete from public.sesiones where usuario_id = v.id and token <> privado.hash_texto(p_token);
  get diagnostics n = row_count;
  if n > 0 then perform privado.anotar(v.id, 'cierre_otras'); end if;
  return jsonb_build_object('ok', true, 'cerradas', n);
end $$;

-- ---------------------------------------------------------------------
--  Panel de administración (rol "authenticated" + estar en `admins` + 2 pasos)
-- ---------------------------------------------------------------------

-- A) Comprobación de acceso
create or replace function public.admin_yo()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  if not exists (select 1 from public.auditoria
                  where actor = v_admin and accion = 'acceso_admin'
                    and cuando > now() - interval '10 minutes') then
    perform privado.auditar(v_admin, 'acceso_admin', null);
  end if;
  return jsonb_build_object('ok', true, 'user_id', v_admin, 'email', privado.correo_admin());
end $$;

-- B) Estado en vivo
create or replace function public.admin_estado()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object(
    'ok', true,
    'hora', now(),
    'version', current_setting('server_version'),
    'db_bytes', pg_database_size(current_database()),
    'usuarios', (select count(*) from public.usuarios),
    'sesiones_activas', (select count(*) from public.sesiones where expira > now()),
    'claves_sin_usar', (select count(*) from public.codigos where usado_en is null),
    'claves_usadas', (select count(*) from public.codigos where usado_en is not null),
    'bloqueos_activos', (select count(*) from public.intentos where hasta is not null and hasta > now()));
end $$;

-- C) Crear una clave (se devuelve completa UNA sola vez; en la base solo queda su huella)
drop function if exists public.admin_crear_clave(text);
create or replace function public.admin_crear_clave(p_nombre text, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin  uuid := privado.admin_id();
  v_nombre text := btrim(coalesce(p_nombre, ''));
  v_gen    jsonb;
  v_id     uuid;
  v_err    jsonb;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  if char_length(v_nombre) not between 2 and 80 or v_nombre !~ '[[:alpha:]]' then
    return jsonb_build_object('ok', false, 'error', 'nombre_formato');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);   -- crear una clave exige la contraseña maestra
  if v_err is not null then
    return v_err;
  end if;

  v_gen := privado.generar_clave(v_nombre);

  insert into public.codigos (hash, cifrada, rol, etiqueta, vista, creado_por_admin, creado_por_email)
  values (privado.hash_clave(v_gen ->> 'codigo'), privado.cifrar(v_gen ->> 'codigo'), 'miembro', v_nombre,
          v_gen ->> 'vista', v_admin, privado.correo_admin())
  returning id into v_id;

  perform privado.auditar(v_admin, 'crear_clave',
    jsonb_build_object('id', v_id, 'etiqueta', v_nombre));

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'etiqueta', v_nombre,
    'codigo', v_gen ->> 'codigo', 'vista', v_gen ->> 'vista');
end $$;

-- D) Listar todas las claves (sin la clave completa: esa no existe en la base)
create or replace function public.admin_listar_claves()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true, 'claves', coalesce((
    select jsonb_agg(x order by x.creado desc) from (
      select c.id, c.etiqueta, c.vista,
             case when c.usado_en is not null then 'usada' else 'sin_usar' end as estado,
             c.creado, c.usado_en, c.creado_por_email, coalesce(u.suspendida, false) as suspendida,
             coalesce(u.es_admin_web, false) as admin_web,
             coalesce(u.es_fundador, false) as fundador,
             privado.roles_de(u.id) as roles
        from public.codigos c
        left join public.usuarios u on u.id = c.usado_por
       order by c.creado desc
       limit 500) x), '[]'::jsonb));
end $$;

-- E) Ver una clave (el ojo de Perfiles): se descifra solo bajo petición y queda registrado
create or replace function public.admin_ver_clave(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v       public.codigos;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  select * into v from public.codigos where id = p_id;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_encontrada');
  end if;
  perform privado.auditar(v_admin, 'ver_clave', jsonb_build_object('id', v.id, 'etiqueta', v.etiqueta));
  return jsonb_build_object('ok', true, 'codigo', privado.descifrar(v.cifrada));
end $$;

-- F) Borrar una clave: si ya se usó, se borra TAMBIÉN la cuenta que la usó
--    (y sus sesiones se cierran, porque dependen de la cuenta).
drop function if exists public.admin_borrar_clave(uuid);
create or replace function public.admin_borrar_clave(p_id uuid, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin   uuid := privado.admin_id();
  v         public.codigos;
  v_usuario text;
  v_err     jsonb;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);   -- borrar exige la contraseña maestra
  if v_err is not null then
    return v_err;
  end if;
  delete from public.codigos where id = p_id returning * into v;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_encontrada');
  end if;
  if v.usado_por is not null then
    delete from public.usuarios where id = v.usado_por returning usuario into v_usuario;
  end if;
  perform privado.auditar(v_admin, 'borrar_clave',
    jsonb_build_object('id', p_id, 'etiqueta', v.etiqueta, 'cuenta_borrada', v_usuario));
  return jsonb_build_object('ok', true, 'cuenta_borrada', v_usuario);
end $$;

-- F2) Detalle de una clave (botón "Más información" de Perfiles)
create or replace function public.admin_detalle_clave(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v       public.codigos;
  u       public.usuarios;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  select * into v from public.codigos where id = p_id;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_encontrada');
  end if;
  if v.usado_por is not null then
    select * into u from public.usuarios where id = v.usado_por;
  end if;
  return jsonb_build_object(
    'ok', true, 'id', v.id, 'etiqueta', v.etiqueta, 'vista', v.vista,
    'estado', case when v.usado_en is not null then 'usada' else 'sin_usar' end,
    'creado', v.creado, 'usado_en', v.usado_en, 'creado_por_email', v.creado_por_email,
    'cuenta', case when u.id is null then null
                   else jsonb_build_object('usuario', u.usuario, 'nombre', u.nombre, 'avatar', u.avatar, 'suspendida', u.suspendida, 'suspendida_en', u.suspendida_en, 'admin_web', u.es_admin_web, 'fundador', u.es_fundador, 'roles', privado.roles_de(u.id),
      'pais_registro', (select h.pais from public.historial h where h.usuario_id = u.id and h.evento = 'registro' order by h.fecha limit 1),
      'paises', coalesce((select jsonb_agg(x.p order by x.n desc, x.p) from (
          select coalesce(upper(h.pais), '??') as p, count(*) as n from public.historial h
           where h.usuario_id = u.id and h.evento in ('ingreso', 'registro') group by 1) x), '[]'::jsonb)) end);
end $$;

-- F3) Restablecer la contraseña de la cuenta de una clave.
--     Exige la CONTRASEÑA MAESTRA, que solo se guarda (con bcrypt) en privado.secretos
--     y solo se puede fijar desde el SQL Editor de Supabase (ver el final de este archivo).
create or replace function public.admin_restablecer_clave(p_id uuid, p_maestra text, p_nueva text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  v       public.codigos;
  u       public.usuarios;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  if octet_length(coalesce(p_nueva, '')) < 8 or octet_length(p_nueva) > 72 then
    return jsonb_build_object('ok', false, 'error', 'clave_formato');
  end if;
  select * into v from public.codigos where id = p_id;
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_encontrada');
  end if;
  select * into u from public.usuarios where id = v.usado_por;
  if u.id is null then
    return jsonb_build_object('ok', false, 'error', 'sin_cuenta');
  end if;
  update public.usuarios set clave = extensions.crypt(p_nueva, extensions.gen_salt('bf', 10)) where id = u.id;
  delete from public.sesiones where usuario_id = u.id;
  perform privado.anotar(u.id, 'clave_restablecida');
  delete from public.intentos where clave = 'login:' || u.usuario;
  perform privado.auditar(v_admin, 'restablecer_clave', jsonb_build_object('etiqueta', v.etiqueta, 'usuario', u.usuario));
  return jsonb_build_object('ok', true);
end $$;

-- G) Registros (historial de acciones)
-- Suspender / reactivar la cuenta de una clave (exige la contraseña maestra; queda en el registro)
drop function if exists public.admin_suspender_cuenta(uuid, boolean);
create or replace function public.admin_suspender_cuenta(p_id uuid, p_suspender boolean, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_uid   uuid;
  v_user  text;
  v_n     int := 0;
  v_err   jsonb;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);   -- exige la contraseña maestra
  if v_err is not null then
    return v_err;
  end if;
  select usado_por into v_uid from public.codigos where id = p_id;
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'sin_cuenta');
  end if;
  update public.usuarios
     set suspendida = coalesce(p_suspender, false),
         suspendida_en = case when coalesce(p_suspender, false) then now() else null end
   where id = v_uid returning usuario into v_user;
  if coalesce(p_suspender, false) then
    delete from public.sesiones where usuario_id = v_uid;
    get diagnostics v_n = row_count;
  end if;
  perform privado.auditar(v_admin, case when p_suspender then 'suspender_cuenta' else 'reactivar_cuenta' end,
    jsonb_build_object('usuario', v_user, 'sesiones_cerradas', v_n));
  return jsonb_build_object('ok', true, 'suspendida', coalesce(p_suspender, false));
end $$;

-- Hacer o quitar administrador de la página principal a la cuenta de una clave (exige la contraseña maestra).
-- Los administradores llevan una insignia de verificado junto al nombre, visible para todos.
create or replace function public.admin_asignar_admin_web(p_id uuid, p_valor boolean, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_uid   uuid;
  v_user  text;
  v_err   jsonb;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  select usado_por into v_uid from public.codigos where id = p_id;
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'sin_cuenta');
  end if;
  update public.usuarios set es_admin_web = coalesce(p_valor, false) where id = v_uid returning usuario into v_user;
  perform privado.auditar(v_admin, case when coalesce(p_valor, false) then 'asignar_admin_web' else 'quitar_admin_web' end,
    jsonb_build_object('usuario', v_user));
  return jsonb_build_object('ok', true, 'admin_web', coalesce(p_valor, false));
end $$;

-- Roles (panel de administración). Todo lo que cambia roles exige la contraseña maestra y queda auditado.
create or replace function public.admin_listar_roles()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if privado.admin_id() is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true, 'roles', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre,
    'descripcion', r.descripcion, 'prioridad', r.prioridad, 'forma', r.forma, 'simbolo', r.simbolo, 'c1', r.color1, 'c2', r.color2, 'cs', r.color_simbolo, 'insignia', r.dias_antiguedad is not null,
    'sistema', r.sistema,
    'usuarios', case when r.id = 'fundador' then (select count(*) from public.usuarios where es_fundador)
                     when r.id = 'admin' then (select count(*) from public.usuarios where es_admin_web)
                     when r.dias_antiguedad is not null then (select count(*) from public.usuarios u
                        where floor(extract(epoch from (now() - u.creado)) / 86400) >= r.dias_antiguedad
                          and not exists (select 1 from public.roles r2 where r2.dias_antiguedad > r.dias_antiguedad
                                            and floor(extract(epoch from (now() - u.creado)) / 86400) >= r2.dias_antiguedad))
                     else (select count(*) from public.usuario_roles ur where ur.rol_id = r.id) end)
    order by r.prioridad, r.id) from public.roles r), '[]'::jsonb));
end $$;

-- Crear (p_id nulo) o editar un rol
drop function if exists public.admin_guardar_rol(text, text, text, int, text, text, text, text, text);
create or replace function public.admin_guardar_rol(p_id text, p_nombre text, p_descripcion text, p_prioridad int,
  p_forma text, p_simbolo text, p_c1 text, p_c2 text, p_cs text, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  v_id    text := nullif(btrim(coalesce(p_id, '')), '');
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  if v_id is null then
    if (select count(*) from public.roles) >= 40 then
      return jsonb_build_object('ok', false, 'error', 'demasiados_roles');
    end if;
    v_id := 'r' || substr(md5(random()::text || clock_timestamp()::text), 1, 10);
    insert into public.roles (id, nombre, descripcion, prioridad, forma, simbolo, color1, color2, color_simbolo)
    values (v_id, btrim(coalesce(p_nombre, '')), btrim(coalesce(p_descripcion, '')), coalesce(p_prioridad, 100),
            coalesce(p_forma, 'dentado'), coalesce(p_simbolo, 'palomita'), coalesce(p_c1, '#1d8cf8'), nullif(p_c2, ''), nullif(p_cs, ''));
    perform privado.auditar(v_admin, 'crear_rol', jsonb_build_object('rol', btrim(p_nombre)));
  else
    update public.roles set nombre = btrim(coalesce(p_nombre, '')), descripcion = btrim(coalesce(p_descripcion, '')),
           prioridad = coalesce(p_prioridad, 100), forma = coalesce(p_forma, 'dentado'), simbolo = coalesce(p_simbolo, 'palomita'),
           color1 = coalesce(p_c1, '#1d8cf8'), color2 = nullif(p_c2, ''), color_simbolo = nullif(p_cs, '')
     where id = v_id;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'no_existe');
    end if;
    perform privado.auditar(v_admin, 'editar_rol', jsonb_build_object('rol', btrim(p_nombre)));
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
exception
  when unique_violation then return jsonb_build_object('ok', false, 'error', 'rol_repetido');
  when check_violation then return jsonb_build_object('ok', false, 'error', 'rol_invalido');
end $$;

create or replace function public.admin_borrar_rol(p_id text, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  v_nom   text;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  if exists (select 1 from public.roles where id = p_id and sistema) then
    return jsonb_build_object('ok', false, 'error', 'rol_sistema');
  end if;
  delete from public.roles where id = p_id returning nombre into v_nom;
  if v_nom is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  perform privado.auditar(v_admin, 'borrar_rol', jsonb_build_object('rol', v_nom));
  return jsonb_build_object('ok', true);
end $$;

-- Dar o quitar un rol a la cuenta de una clave. «fundador» solo se asigna desde la consola.
create or replace function public.admin_asignar_rol(p_id uuid, p_rol text, p_valor boolean, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  v_uid   uuid;
  v_user  text;
  v_nom   text;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  select nombre into v_nom from public.roles where id = p_rol;
  if v_nom is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if p_rol = 'fundador' then
    return jsonb_build_object('ok', false, 'error', 'solo_consola');
  end if;
  if exists (select 1 from public.roles where id = p_rol and dias_antiguedad is not null) then
    return jsonb_build_object('ok', false, 'error', 'automatico');   -- las insignias de antigüedad se dan solas
  end if;
  select c.usado_por into v_uid from public.codigos c where c.id = p_id;
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'sin_cuenta');
  end if;
  select usuario into v_user from public.usuarios where id = v_uid;
  if p_rol = 'admin' then
    update public.usuarios set es_admin_web = coalesce(p_valor, false) where id = v_uid;
  elsif coalesce(p_valor, false) then
    insert into public.usuario_roles (usuario_id, rol_id) values (v_uid, p_rol) on conflict do nothing;
  else
    delete from public.usuario_roles where usuario_id = v_uid and rol_id = p_rol;
  end if;
  perform privado.auditar(v_admin, case when coalesce(p_valor, false) then 'asignar_rol' else 'quitar_rol' end,
    jsonb_build_object('usuario', v_user, 'rol', v_nom));
  return jsonb_build_object('ok', true, 'roles', privado.roles_de(v_uid));
end $$;

-- Registros de perfiles: lo que hace cada cuenta (ingresos, cambios, cierres), con país y hora
create or replace function public.admin_registros_perfiles(p_limite int default 200, p_antes bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_lim   int := greatest(1, least(coalesce(p_limite, 200), 500));
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true,
    'total', (select count(*) from public.historial),
    'registros', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'fecha', x.fecha, 'evento', x.evento, 'pais', upper(x.pais),
                                          'dispositivo', x.dispositivo, 'ip', x.ip, 'usuario', x.usuario, 'nombre', x.nombre)
                       order by x.id desc)
        from (select h.*, u.usuario, u.nombre
                from public.historial h join public.usuarios u on u.id = h.usuario_id
               where p_antes is null or h.id < p_antes
               order by h.id desc limit v_lim + 1) x
       where true), '[]'::jsonb));
end $$;

-- Borrar registros de perfiles (exige la contraseña maestra; el borrado queda en Registros)
create or replace function public.admin_borrar_registros_perfiles(p_ids bigint[], p_todos boolean, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  n       int := 0;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  if coalesce(p_todos, false) then
    delete from public.historial where true; -- «where true»: Supabase rechaza DELETE sin WHERE (safeupdate)
  elsif p_ids is not null and cardinality(p_ids) > 0 and cardinality(p_ids) <= 1000 then
    delete from public.historial where id = any (p_ids);
  else
    return jsonb_build_object('ok', false, 'error', 'nada_que_borrar');
  end if;
  get diagnostics n = row_count;
  perform privado.auditar(v_admin, 'borrar_registros_perfiles', jsonb_build_object('cantidad', n, 'todos', coalesce(p_todos, false)));
  return jsonb_build_object('ok', true, 'borrados', n);
end $$;


-- Borrar registros de la sección «Registros» (exige la contraseña maestra; el propio borrado queda anotado)
create or replace function public.admin_borrar_registros(p_ids bigint[], p_todos boolean, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  n       int := 0;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  if coalesce(p_todos, false) then
    delete from public.auditoria where true; -- «where true»: Supabase rechaza DELETE sin WHERE (safeupdate)
  elsif p_ids is not null and cardinality(p_ids) > 0 and cardinality(p_ids) <= 1000 then
    delete from public.auditoria where id = any (p_ids);
  else
    return jsonb_build_object('ok', false, 'error', 'nada_que_borrar');
  end if;
  get diagnostics n = row_count;
  perform privado.auditar(v_admin, 'borrar_registros', jsonb_build_object('cantidad', n, 'todos', coalesce(p_todos, false)));
  return jsonb_build_object('ok', true, 'borrados', n);
end $$;

-- Países desde donde se accede (según el historial de ingresos)
create or replace function public.admin_paises()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true,
    'total', (select count(*) from public.historial where evento in ('ingreso', 'registro')),
    'paises', coalesce((
      select jsonb_agg(jsonb_build_object('pais', t.pais, 'accesos', t.n, 'cuentas', t.c, 'ultimo', t.u) order by t.n desc, t.pais)
        from (select coalesce(upper(pais), '??') as pais, count(*) as n, count(distinct usuario_id) as c, max(fecha) as u
                from public.historial where evento in ('ingreso', 'registro')
               group by 1) t), '[]'::jsonb));
end $$;

-- Datos para las gráficas del Panel (últimos 14 días, en UTC)
create or replace function public.admin_graficas()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true,
    'dias', (
      select jsonb_agg(jsonb_build_object(
        'dia', d::date,
        'registros', (select count(*) from public.usuarios u where u.creado::date = d::date),
        'claves', (select count(*) from public.codigos c where c.creado::date = d::date),
        'ingresos', (select count(*) from public.historial h where h.fecha::date = d::date and h.evento in ('ingreso', 'registro')),
        'fallos', (select count(*) from public.historial h where h.fecha::date = d::date and h.evento in ('fallo', 'suspendida'))
      ) order by d)
      from generate_series(current_date - 13, current_date, interval '1 day') d),
    'claves_usadas', (select count(*) from public.codigos where usado_en is not null),
    'claves_sin_usar', (select count(*) from public.codigos where usado_en is null),
    'cuentas_activas', (select count(*) from public.usuarios where not suspendida),
    'cuentas_suspendidas', (select count(*) from public.usuarios where suspendida));
end $$;

create or replace function public.admin_registros(p_limite int default 200)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true, 'registros', coalesce((
    select jsonb_agg(x order by x.id desc) from (
      select id, cuando, actor_email, accion, detalle
        from public.auditoria
       order by id desc
       limit greatest(1, least(coalesce(p_limite, 200), 500))) x), '[]'::jsonb));
end $$;

-- H) Red: intentos fallidos y bloqueos
create or replace function public.admin_red()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object(
    'ok', true,
    'tu_ip', privado.ip(),
    'bloqueos_activos', (select count(*) from public.intentos where hasta is not null and hasta > now()),
    'intentos', coalesce((
      select jsonb_agg(x order by x.actualizado desc) from (
        select split_part(clave, ':', 1) as tipo,
               substr(clave, position(':' in clave) + 1) as objetivo,
               n as fallos,
               (hasta is not null and hasta > now()) as bloqueado,
               hasta, actualizado
          from public.intentos
         where actualizado > now() - interval '7 days'
         order by actualizado desc
         limit 200) x), '[]'::jsonb));
end $$;

create or replace function public.admin_desbloquear(p_tipo text, p_objetivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  if p_tipo not in ('cod', 'ip', 'login') then
    return jsonb_build_object('ok', false, 'error', 'no_encontrada');
  end if;
  delete from public.intentos where clave = p_tipo || ':' || coalesce(p_objetivo, '');
  perform privado.auditar(v_admin, 'desbloquear', jsonb_build_object('tipo', p_tipo, 'objetivo', p_objetivo));
  return jsonb_build_object('ok', true);
end $$;

-- I) Consola: solo comandos predefinidos (no hay SQL libre)
create or replace function public.admin_consola(p_linea text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_linea text := btrim(coalesce(p_linea, ''));
  v_cmd   text;
  v_arg   text;
  v_out   text[] := '{}';
  v_n     int;
  r       record;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  if char_length(v_linea) > 100 then
    return jsonb_build_object('ok', true, 'lineas', jsonb_build_array('Comando demasiado largo.'));
  end if;
  v_cmd := lower(split_part(v_linea, ' ', 1));
  v_arg := btrim(substr(v_linea, char_length(v_cmd) + 1));

  if v_cmd = '' then
    v_out := array['Escribe un comando. "ayuda" muestra la lista.'];
  elsif v_cmd = 'ayuda' then
    v_out := array[
      'ayuda                 muestra esta lista',
      'estado                resumen del sistema',
      'claves                cuántas claves hay por estado',
      'usuarios              lista las cuentas registradas',
      'sesiones              sesiones activas por cuenta',
      'cerrar <usuario>      cierra las sesiones de una cuenta',
      'cerrar-todas          cierra TODAS las sesiones de la web',
      'fundador <usuario>    asigna el rol de Fundador (solo si @yauyo no existe y no hay fundador)',
      'liberar               quita todos los bloqueos por intentos fallidos',
      'limpiar               borra sesiones caducadas e intentos antiguos'];
  elsif v_cmd = 'estado' then
    v_out := array[
      'Base de datos: PostgreSQL ' || current_setting('server_version'),
      'Cuentas: ' || (select count(*) from public.usuarios),
      'Sesiones activas: ' || (select count(*) from public.sesiones where expira > now()),
      'Bloqueos activos: ' || (select count(*) from public.intentos where hasta is not null and hasta > now())];
  elsif v_cmd = 'claves' then
    v_out := array[
      'Sin usar: ' || (select count(*) from public.codigos where usado_en is null),
      'Usadas: ' || (select count(*) from public.codigos where usado_en is not null)];
  elsif v_cmd = 'usuarios' then
    for r in select usuario, nombre, creado from public.usuarios order by creado desc limit 100 loop
      v_out := v_out || (r.usuario || '  (' || r.nombre || ')  creado ' || to_char(r.creado, 'YYYY-MM-DD HH24:MI'));
    end loop;
    if cardinality(v_out) = 0 then v_out := array['No hay cuentas.']; end if;
  elsif v_cmd = 'sesiones' then
    for r in select u.usuario, count(*) as n from public.sesiones s
               join public.usuarios u on u.id = s.usuario_id
              where s.expira > now() group by u.usuario order by u.usuario limit 100 loop
      v_out := v_out || (r.usuario || ': ' || r.n);
    end loop;
    if cardinality(v_out) = 0 then v_out := array['No hay sesiones activas.']; end if;
  elsif v_cmd = 'fundador' then
    if v_arg !~ '^[a-z0-9._-]{3,20}$' then
      v_out := array['Uso: fundador <usuario>'];
    elsif exists (select 1 from public.usuarios where usuario = 'yauyo') then
      v_out := array['No se puede: la cuenta @yauyo existe. El rol de Fundador es solo suyo.'];
    elsif exists (select 1 from public.usuarios where es_fundador) then
      v_out := array['No se puede: ya hay un Fundador.'];
    elsif not exists (select 1 from public.usuarios where usuario = lower(v_arg)) then
      v_out := array['No existe la cuenta @' || lower(v_arg) || '.'];
    else
      update public.usuarios set es_fundador = true where usuario = lower(v_arg);
      perform privado.auditar(v_admin, 'asignar_fundador', jsonb_build_object('usuario', lower(v_arg)));
      v_out := array['@' || lower(v_arg) || ' ahora es Fundador.'];
    end if;
  elsif v_cmd = 'cerrar' then
    if v_arg !~ '^[a-z0-9._-]{3,20}$' then
      v_out := array['Uso: cerrar <usuario>'];
    else
      delete from public.sesiones where usuario_id = (select id from public.usuarios where usuario = lower(v_arg));
      get diagnostics v_n = row_count;
      v_out := array[v_n || ' sesión(es) cerrada(s) de ' || lower(v_arg) || '.'];
      perform privado.auditar(v_admin, 'consola', jsonb_build_object('comando', 'cerrar', 'usuario', lower(v_arg), 'sesiones', v_n));
    end if;
  elsif v_cmd = 'cerrar-todas' then
    delete from public.sesiones where true; -- «where true»: Supabase rechaza DELETE sin WHERE (safeupdate)
    get diagnostics v_n = row_count;
    v_out := array[v_n || ' sesión(es) cerrada(s).'];
    perform privado.auditar(v_admin, 'consola', jsonb_build_object('comando', 'cerrar-todas', 'sesiones', v_n));
  elsif v_cmd = 'liberar' then
    delete from public.intentos where hasta is not null and hasta > now();
    get diagnostics v_n = row_count;
    v_out := array[v_n || ' bloqueo(s) liberado(s).'];
    perform privado.auditar(v_admin, 'consola', jsonb_build_object('comando', 'liberar', 'bloqueos', v_n));
  elsif v_cmd = 'limpiar' then
    delete from public.sesiones where expira < now();
    get diagnostics v_n = row_count;
    v_out := array[v_n || ' sesión(es) caducada(s) borrada(s).'];
    delete from public.intentos where actualizado < now() - interval '7 days' and (hasta is null or hasta < now());
    get diagnostics v_n = row_count;
    v_out := v_out || (v_n || ' intento(s) antiguo(s) borrado(s).');
    perform privado.auditar(v_admin, 'consola', jsonb_build_object('comando', 'limpiar'));
  else
    v_out := array['Comando desconocido. Escribe "ayuda".'];
  end if;
  return jsonb_build_object('ok', true, 'lineas', to_jsonb(v_out));
end $$;

-- ---------------------------------------------------------------------
--  Permisos
-- ---------------------------------------------------------------------
-- Web pública: solo estas funciones (clave anon)
-- ---------------------------------------------------------------------
--  Perfil ampliado, bloqueos y solicitudes (reportes, eliminación de cuenta, recuperación)
-- ---------------------------------------------------------------------
create or replace function public.guardar_perfil(p_token text, p_estado_texto text, p_cumple text, p_youtube text, p_spotify text, p_roblox text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  t text;
  d date;
  yt text := nullif(btrim(coalesce(p_youtube, '')), '');
  sp text := nullif(btrim(coalesce(p_spotify, '')), '');
  rb text := nullif(btrim(coalesce(p_roblox, '')), '');
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  t := btrim(regexp_replace(coalesce(p_estado_texto, ''), '[\x00-\x1F\x7F]', '', 'g'));
  if char_length(t) > 60 then
    return jsonb_build_object('ok', false, 'error', 'estado_largo');
  end if;
  if nullif(btrim(coalesce(p_cumple, '')), '') is not null then
    if btrim(p_cumple) !~ '^\d{4}-\d{2}-\d{2}$' then
      return jsonb_build_object('ok', false, 'error', 'cumple');
    end if;
    begin
      d := btrim(p_cumple)::date;
    exception when others then
      return jsonb_build_object('ok', false, 'error', 'cumple');
    end;
    if d > current_date or d < date '1900-01-01' then
      return jsonb_build_object('ok', false, 'error', 'cumple');
    end if;
  end if;
  if not privado.enlace_valido(yt, 'youtube') then return jsonb_build_object('ok', false, 'error', 'enlace_youtube'); end if;
  if not privado.enlace_valido(sp, 'spotify') then return jsonb_build_object('ok', false, 'error', 'enlace_spotify'); end if;
  if not privado.enlace_valido(rb, 'roblox')  then return jsonb_build_object('ok', false, 'error', 'enlace_roblox'); end if;
  update public.usuarios
     set estado_texto = case when p_estado_texto is null then estado_texto else nullif(t, '') end, cumple = d, link_youtube = yt, link_spotify = sp, link_roblox = rb
   where id = v.id;
  return jsonb_build_object('ok', true, 'estado_texto', (select estado_texto from public.usuarios where id = v.id), 'cumple', to_char(d, 'YYYY-MM-DD'),
                            'link_youtube', yt, 'link_spotify', sp, 'link_roblox', rb);
end $$;

create or replace function public.cambiar_banner(p_token text, p_banner text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  b text := nullif(p_banner, '');
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if not privado.banner_valido(b) then
    return jsonb_build_object('ok', false, 'error', 'banner_formato');
  end if;
  update public.usuarios set banner = b, banner_pos = null where id = v.id;
  return jsonb_build_object('ok', true, 'banner', b);
end $$;

-- Posición de la imagen del banner (0–100 % en horizontal y vertical)
create or replace function public.cambiar_banner_pos(p_token text, p_x int, p_y int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; pos text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_x is null or p_y is null or p_x not between 0 and 100 or p_y not between 0 and 100 then
    return jsonb_build_object('ok', false, 'error', 'banner_pos');
  end if;
  pos := p_x || ' ' || p_y;
  update public.usuarios set banner_pos = pos where id = v.id;
  return jsonb_build_object('ok', true, 'banner_pos', pos);
end $$;

-- Cambiar solo el estado personalizado (desde la burbuja del perfil)
create or replace function public.cambiar_estado_texto(p_token text, p_texto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  t := btrim(regexp_replace(coalesce(p_texto, ''), '[\x00-\x1F\x7F]', '', 'g'));
  if char_length(t) > 60 then
    return jsonb_build_object('ok', false, 'error', 'estado_largo');
  end if;
  update public.usuarios set estado_texto = nullif(t, '') where id = v.id;
  return jsonb_build_object('ok', true, 'estado_texto', nullif(t, ''));
end $$;

-- Datos propios del perfil ampliado (para el formulario de Configuración)
create or replace function public.mi_perfil_extra(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'estado_texto', v.estado_texto, 'cumple', to_char(v.cumple, 'YYYY-MM-DD'),
    'link_youtube', v.link_youtube, 'link_spotify', v.link_spotify, 'link_roblox', v.link_roblox, 'banner', v.banner, 'banner_pos', v.banner_pos);
end $$;

-- Bloquear / desbloquear
create or replace function public.bloquear(p_token text, p_id uuid, p_valor boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_id is null or p_id = v.id then
    return jsonb_build_object('ok', false, 'error', 'propio');
  end if;
  if not exists (select 1 from public.usuarios where id = p_id) then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if coalesce(p_valor, true) then
    if not exists (select 1 from public.bloqueos where de = v.id and a = p_id)
       and (select count(*) from public.bloqueos where de = v.id) >= 200 then
      return jsonb_build_object('ok', false, 'error', 'limite');
    end if;
    insert into public.bloqueos (de, a) values (v.id, p_id) on conflict do nothing;
    delete from public.seguimientos where (seguidor = v.id and seguido = p_id) or (seguidor = p_id and seguido = v.id);
    delete from public.amistades where (usuario = v.id and amigo = p_id) or (usuario = p_id and amigo = v.id);
    delete from public.solicitudes_amistad where (de = v.id and para = p_id) or (de = p_id and para = v.id);
  else
    delete from public.bloqueos where de = v.id and a = p_id;
  end if;
  return jsonb_build_object('ok', true, 'bloqueado', coalesce(p_valor, true));
end $$;

create or replace function public.mis_bloqueados(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  return jsonb_build_object('ok', true, 'usuarios', coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre, 'usuario', x.usuario, 'avatar', x.avatar) order by b.creado desc, x.id)
      from public.bloqueos b join public.usuarios x on x.id = b.a
     where b.de = v.id), '[]'::jsonb));
end $$;

-- Solicitudes que llegan al panel de administración: reportes de usuarios, pedidos de eliminar cuenta y recuperación de cuenta
create table if not exists public.solicitudes (
  id             uuid primary key default gen_random_uuid(),
  tipo           text not null check (tipo in ('reporte', 'eliminacion', 'recuperacion')),
  de             uuid references public.usuarios (id) on delete set null,
  contra         uuid references public.usuarios (id) on delete set null,
  de_usuario     text,
  contra_usuario text,
  usuario_txt    text,
  texto          text not null check (char_length(texto) between 1 and 600),
  estado         text not null default 'pendiente' check (estado in ('pendiente', 'resuelta', 'descartada')),
  ip             text,
  creado         timestamptz not null default now(),
  cerrada_en     timestamptz,
  cerrada_por    uuid
);
alter table public.solicitudes add column if not exists imagenes jsonb not null default '[]'::jsonb;
alter table public.solicitudes add column if not exists correo   text;
alter table public.solicitudes add column if not exists telefono text;
create index if not exists solicitudes_idx on public.solicitudes (tipo, estado, creado desc);
alter table public.solicitudes enable row level security;
revoke all on table public.solicitudes from public, anon, authenticated;

-- Limpia el texto de una solicitud (sin caracteres de control; máx. 600). Devuelve null si queda vacío.
create or replace function privado.texto_solicitud(p text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(coalesce(p, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g')), '')
$$;

drop function if exists public.reportar_usuario(text, uuid, text);
create or replace function public.reportar_usuario(p_token text, p_id uuid, p_motivo text, p_imagenes jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  u public.usuarios;
  t text := privado.texto_solicitud(p_motivo);
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if p_id is null or p_id = v.id then
    return jsonb_build_object('ok', false, 'error', 'propio');
  end if;
  select * into u from public.usuarios where id = p_id;
  if u.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if t is null then
    return jsonb_build_object('ok', false, 'error', 'vacio');
  end if;
  if char_length(t) > 600 then
    return jsonb_build_object('ok', false, 'error', 'larga');
  end if;
  if not privado.imagenes_validas(coalesce(p_imagenes, '[]'::jsonb), 3) then
    return jsonb_build_object('ok', false, 'error', 'imagenes');
  end if;
  if exists (select 1 from public.solicitudes where tipo = 'reporte' and de = v.id and contra = p_id and estado = 'pendiente') then
    return jsonb_build_object('ok', false, 'error', 'ya_reportado');
  end if;
  if (select count(*) from public.solicitudes where tipo = 'reporte' and de = v.id and creado > now() - interval '1 day') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'demasiadas');
  end if;
  insert into public.solicitudes (tipo, de, contra, de_usuario, contra_usuario, texto, ip, imagenes)
  values ('reporte', v.id, u.id, v.usuario, u.usuario, t, privado.ip(), coalesce(p_imagenes, '[]'::jsonb));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.solicitar_eliminacion(p_token text, p_razon text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.usuarios;
  t text := privado.texto_solicitud(p_razon);
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  if t is null then
    return jsonb_build_object('ok', false, 'error', 'vacio');
  end if;
  if char_length(t) > 600 then
    return jsonb_build_object('ok', false, 'error', 'larga');
  end if;
  if exists (select 1 from public.solicitudes where tipo = 'eliminacion' and de = v.id and estado = 'pendiente') then
    return jsonb_build_object('ok', false, 'error', 'ya_pendiente');
  end if;
  insert into public.solicitudes (tipo, de, de_usuario, texto, ip)
  values ('eliminacion', v.id, v.usuario, t, privado.ip());
  return jsonb_build_object('ok', true, 'pendiente', true);
end $$;

create or replace function public.mi_solicitud_eliminacion(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; r public.solicitudes;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  select * into r from public.solicitudes where tipo = 'eliminacion' and de = v.id and estado = 'pendiente' order by creado desc limit 1;
  return jsonb_build_object('ok', true, 'pendiente', r.id is not null, 'creado', r.creado);
end $$;

create or replace function public.cancelar_eliminacion(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then
    return jsonb_build_object('ok', false, 'error', 'sesion');
  end if;
  delete from public.solicitudes where tipo = 'eliminacion' and de = v.id and estado = 'pendiente';
  return jsonb_build_object('ok', true, 'pendiente', false);
end $$;

-- Recuperación de cuenta: la envía alguien sin sesión. La respuesta es siempre la misma exista o no la cuenta
-- (no revela qué usuarios existen). Máx. 3 por hora desde la misma IP y una sola pendiente por usuario.
drop function if exists public.solicitar_recuperacion(text, text);
create or replace function public.solicitar_recuperacion(p_usuario text, p_texto text, p_correo text default null, p_telefono text default null, p_imagenes jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n   text := lower(btrim(coalesce(p_usuario, '')));
  t   text := privado.texto_solicitud(p_texto);
  c   text := nullif(btrim(coalesce(p_correo, '')), '');
  f   text := nullif(btrim(coalesce(p_telefono, '')), '');
  v_ip text := privado.ip();
  u   uuid;
begin
  n := ltrim(n, '@');
  if n !~ '^[a-z0-9._-]{3,20}$' then
    return jsonb_build_object('ok', false, 'error', 'usuario');
  end if;
  if t is null then
    return jsonb_build_object('ok', false, 'error', 'vacio');
  end if;
  if char_length(t) > 600 then
    return jsonb_build_object('ok', false, 'error', 'larga');
  end if;
  if c is null or char_length(c) > 120 or c !~ '^[^@\s<>"'']+@[^@\s<>"'']+\.[^@\s<>"'']+$' then
    return jsonb_build_object('ok', false, 'error', 'correo');
  end if;
  if f is null or f !~ '^\+?[0-9 ()-]{6,24}$' or char_length(regexp_replace(f, '\D', '', 'g')) < 6 then
    return jsonb_build_object('ok', false, 'error', 'telefono');
  end if;
  if not privado.imagenes_validas(coalesce(p_imagenes, '[]'::jsonb), 3) then
    return jsonb_build_object('ok', false, 'error', 'imagenes');
  end if;
  if (select count(*) from public.solicitudes where tipo = 'recuperacion' and ip = v_ip and creado > now() - interval '1 hour') >= 3 then
    return jsonb_build_object('ok', false, 'error', 'demasiadas');
  end if;
  if exists (select 1 from public.solicitudes where tipo = 'recuperacion' and usuario_txt = n and estado = 'pendiente') then
    return jsonb_build_object('ok', true);                      -- ya hay una pendiente: no se duplica
  end if;
  select id into u from public.usuarios where usuario = n;
  insert into public.solicitudes (tipo, de, de_usuario, usuario_txt, texto, ip, correo, telefono, imagenes)
  values ('recuperacion', u, null, n, t, v_ip, c, f, coalesce(p_imagenes, '[]'::jsonb));
  return jsonb_build_object('ok', true);
end $$;

-- Panel: lista de solicitudes. p_tipo: null/'reporte'/'eliminacion'/'recuperacion'; p_estado: 'pendiente' o 'cerradas' (otro = todas)
create or replace function public.admin_listar_solicitudes(p_tipo text default null, p_estado text default 'pendiente', p_limite int default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := privado.admin_id();
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  return jsonb_build_object('ok', true,
    'pendientes', jsonb_build_object(
      'reporte',      (select count(*) from public.solicitudes where tipo = 'reporte' and estado = 'pendiente'),
      'eliminacion',  (select count(*) from public.solicitudes where tipo = 'eliminacion' and estado = 'pendiente'),
      'recuperacion', (select count(*) from public.solicitudes where tipo = 'recuperacion' and estado = 'pendiente')),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'tipo', s.tipo, 'estado', s.estado, 'texto', s.texto, 'creado', s.creado, 'cerrada_en', s.cerrada_en,
               'de_usuario', coalesce(s.de_usuario, s.usuario_txt), 'de_nombre', x.nombre, 'de_existe', x.id is not null,
               'contra_usuario', s.contra_usuario, 'contra_nombre', y.nombre, 'contra_existe', y.id is not null,
               'ip', s.ip, 'correo', s.correo, 'telefono', s.telefono, 'n_imagenes', jsonb_array_length(s.imagenes)) order by s.creado desc)
        from (select * from public.solicitudes q
               where (p_tipo is null or q.tipo = p_tipo)
                 and case when p_estado = 'pendiente' then q.estado = 'pendiente'
                          when p_estado = 'cerradas' then q.estado <> 'pendiente' else true end
               order by q.creado desc limit greatest(least(coalesce(p_limite, 100), 300), 1)) s
        left join public.usuarios x on x.id = s.de
        left join public.usuarios y on y.id = s.contra), '[]'::jsonb));
end $$;

-- Imágenes adjuntas de una solicitud (se piden aparte para que la lista sea ligera)
create or replace function public.admin_imagenes_solicitud(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v jsonb;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  select imagenes into v from public.solicitudes where id = p_id;
  if v is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  return jsonb_build_object('ok', true, 'imagenes', v);
end $$;

create or replace function public.admin_cerrar_solicitud(p_id uuid, p_estado text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  r public.solicitudes;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  if p_estado is null or p_estado not in ('resuelta', 'descartada') then
    return jsonb_build_object('ok', false, 'error', 'estado');
  end if;
  update public.solicitudes set estado = p_estado, cerrada_en = now(), cerrada_por = v_admin
   where id = p_id and estado = 'pendiente' returning * into r;
  if r.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  perform privado.auditar(v_admin, 'cerrar_solicitud',
    jsonb_build_object('tipo', r.tipo, 'estado', p_estado, 'usuario', coalesce(r.de_usuario, r.usuario_txt), 'contra', r.contra_usuario));
  return jsonb_build_object('ok', true, 'estado', p_estado);
end $$;

-- Atiende una solicitud de eliminación borrando la cuenta (exige la contraseña maestra; queda en Registros)
create or replace function public.admin_eliminar_cuenta(p_id uuid, p_maestra text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid := privado.admin_id();
  v_err   jsonb;
  r public.solicitudes;
begin
  if v_admin is null then
    return jsonb_build_object('ok', false, 'error', 'no_autorizado');
  end if;
  v_err := privado.verificar_maestra(v_admin, p_maestra);
  if v_err is not null then
    return v_err;
  end if;
  select * into r from public.solicitudes where id = p_id and tipo = 'eliminacion' and estado = 'pendiente';
  if r.id is null then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if r.de is null then
    return jsonb_build_object('ok', false, 'error', 'sin_cuenta');
  end if;
  if exists (select 1 from public.usuarios where id = r.de and es_fundador) then
    return jsonb_build_object('ok', false, 'error', 'fundador');
  end if;
  update public.solicitudes set estado = 'resuelta', cerrada_en = now(), cerrada_por = v_admin where id = r.id;
  delete from public.usuarios where id = r.de;
  perform privado.auditar(v_admin, 'eliminar_cuenta', jsonb_build_object('usuario', r.de_usuario));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.guardar_perfil(text, text, text, text, text, text) from public, anon, authenticated;
-- ---------------------------------------------------------------------
--  Panel de administración de la página principal y mensajes globales
-- ---------------------------------------------------------------------
-- Pueden usarlo los usuarios con el rango «Administrador» y la cuenta @yauyo
create or replace function privado.puede_panel(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.usuarios u
                  where u.id = p_uid and not u.suspendida
                    and (u.es_admin_web or lower(u.usuario) = 'yauyo'))
$$;

create table if not exists public.mensajes_globales (
  id     uuid primary key default gen_random_uuid(),
  de     uuid not null references public.usuarios (id) on delete cascade,
  texto  text not null check (char_length(texto) between 1 and 500),
  creado timestamptz not null default now()
);
create index if not exists mensajes_globales_creado_idx on public.mensajes_globales (creado desc);
alter table public.mensajes_globales enable row level security;
create table if not exists public.mensajes_vistos (
  usuario uuid not null references public.usuarios (id) on delete cascade,
  mensaje uuid not null references public.mensajes_globales (id) on delete cascade,
  primary key (usuario, mensaje)
);
alter table public.mensajes_vistos enable row level security;

create or replace function public.enviar_mensaje_global(p_token text, p_texto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text; n uuid;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_panel(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  t := btrim(regexp_replace(coalesce(p_texto, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'mensaje_vacio'); end if;
  if char_length(t) > 500 then return jsonb_build_object('ok', false, 'error', 'mensaje_largo'); end if;
  if (select count(*) from public.mensajes_globales m where m.de = v.id and m.creado > now() - interval '1 minute') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'demasiados');
  end if;
  insert into public.mensajes_globales (de, texto) values (v.id, t) returning id into n;
  perform privado.evento('mensaje_global', jsonb_build_object('usuario', v.usuario));
  return jsonb_build_object('ok', true, 'id', n);
end $$;

-- Mensajes que esta persona aún no ha cerrado (solo de los últimos 3 días y posteriores a su registro)
create or replace function public.mensajes_pendientes(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(x order by x_creado) from (
      select jsonb_build_object('id', m.id, 'texto', m.texto, 'creado', m.creado,
               'de', jsonb_build_object('id', u.id, 'nombre', u.nombre, 'avatar', u.avatar, 'usuario', u.usuario,
                       'admin', u.es_admin_web, 'fundador', u.es_fundador, 'roles', privado.roles_de(u.id))) as x,
             m.creado as x_creado
        from public.mensajes_globales m
        join public.usuarios u on u.id = m.de
       where m.creado > now() - interval '3 days' and m.creado >= v.creado
         and not exists (select 1 from public.mensajes_vistos mv where mv.usuario = v.id and mv.mensaje = m.id)
       order by m.creado limit 5) q), '[]'::jsonb));
end $$;

-- Para invitados (sin cuenta): solo los mensajes de los últimos 10 minutos
create or replace function public.mensajes_publicos()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(x order by x_creado) from (
      select jsonb_build_object('id', m.id, 'texto', m.texto, 'creado', m.creado,
               'de', jsonb_build_object('id', u.id, 'nombre', u.nombre, 'avatar', u.avatar, 'usuario', u.usuario,
                       'admin', u.es_admin_web, 'fundador', u.es_fundador, 'roles', privado.roles_de(u.id))) as x,
             m.creado as x_creado
        from public.mensajes_globales m
        join public.usuarios u on u.id = m.de
       where m.creado > now() - interval '10 minutes'
       order by m.creado desc limit 3) q), '[]'::jsonb))
$$;

create or replace function public.descartar_mensaje(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  insert into public.mensajes_vistos (usuario, mensaje)
  select v.id, m.id from public.mensajes_globales m where m.id = p_id
  on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- Historial para quienes administran (con cuántas personas ya lo cerraron)
create or replace function public.mensajes_enviados(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_panel(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  return jsonb_build_object('ok', true, 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'texto', m.texto, 'creado', m.creado, 'de_usuario', u.usuario, 'de_nombre', u.nombre,
             'vistos', (select count(*) from public.mensajes_vistos mv where mv.mensaje = m.id)) order by m.creado desc)
      from (select * from public.mensajes_globales order by creado desc limit 10) m
      join public.usuarios u on u.id = m.de), '[]'::jsonb));
end $$;

-- Retirar un mensaje (deja de mostrarse a quien aún no lo ha visto)
create or replace function public.retirar_mensaje_global(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_panel(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.mensajes_globales where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function privado.puede_panel(uuid) from public, anon, authenticated;
revoke all on function public.enviar_mensaje_global(text, text) from public, anon, authenticated;
revoke all on function public.mensajes_pendientes(text) from public, anon, authenticated;
revoke all on function public.descartar_mensaje(text, uuid) from public, anon, authenticated;
revoke all on function public.mensajes_publicos() from public, anon, authenticated;
revoke all on function public.mensajes_enviados(text) from public, anon, authenticated;
revoke all on function public.retirar_mensaje_global(text, uuid) from public, anon, authenticated;
grant execute on function public.enviar_mensaje_global(text, text) to anon, authenticated;
grant execute on function public.mensajes_pendientes(text) to anon, authenticated;
grant execute on function public.descartar_mensaje(text, uuid) to anon, authenticated;
grant execute on function public.mensajes_publicos() to anon, authenticated;
grant execute on function public.mensajes_enviados(text) to anon, authenticated;
grant execute on function public.retirar_mensaje_global(text, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
--  Anuncios: los publican fundadores y administradores; los ve todo el mundo
-- ---------------------------------------------------------------------
create or replace function privado.puede_anunciar(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select privado.puede_panel(p_uid)
      or exists (select 1 from public.usuarios u where u.id = p_uid and not u.suspendida and u.es_fundador)
$$;

create table if not exists public.anuncios (
  id     uuid primary key default gen_random_uuid(),
  de     uuid not null references public.usuarios (id) on delete cascade,
  titulo text not null check (char_length(titulo) between 1 and 80),
  texto  text not null check (char_length(texto) between 1 and 2000),
  creado timestamptz not null default now()
);
create index if not exists anuncios_creado_idx on public.anuncios (creado desc);
alter table public.anuncios enable row level security;

create or replace function public.publicar_anuncio(p_token text, p_titulo text, p_texto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; ti text; tx text; n uuid;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_anunciar(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  ti := btrim(regexp_replace(coalesce(p_titulo, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  tx := btrim(regexp_replace(coalesce(p_texto, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', '', 'g'));
  if ti = '' then return jsonb_build_object('ok', false, 'error', 'titulo_vacio'); end if;
  if char_length(ti) > 80 then return jsonb_build_object('ok', false, 'error', 'titulo_largo'); end if;
  if tx = '' then return jsonb_build_object('ok', false, 'error', 'mensaje_vacio'); end if;
  if char_length(tx) > 2000 then return jsonb_build_object('ok', false, 'error', 'mensaje_largo'); end if;
  if (select count(*) from public.anuncios a where a.de = v.id and a.creado > now() - interval '5 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'demasiados');
  end if;
  insert into public.anuncios (de, titulo, texto) values (v.id, ti, tx) returning id into n;
  perform privado.evento('anuncio', jsonb_build_object('usuario', v.usuario));
  return jsonb_build_object('ok', true, 'id', n);
end $$;

-- Lista pública (también para invitados); con sesión válida indica si esa persona puede publicar
create or replace function public.listar_anuncios(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; puede boolean := false;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is not null then puede := privado.puede_anunciar(v.id); end if;
  return jsonb_build_object('ok', true, 'puede', puede, 'items', coalesce((
    select jsonb_agg(x order by x_creado desc) from (
      select jsonb_build_object('id', a.id, 'titulo', a.titulo, 'texto', a.texto, 'creado', a.creado,
               'de', jsonb_build_object('id', u.id, 'nombre', u.nombre, 'avatar', u.avatar, 'usuario', u.usuario,
                       'admin', u.es_admin_web, 'fundador', u.es_fundador, 'roles', privado.roles_de(u.id))) as x,
             a.creado as x_creado
        from public.anuncios a
        join public.usuarios u on u.id = a.de
       order by a.creado desc limit 50) q), '[]'::jsonb));
end $$;

create or replace function public.borrar_anuncio(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_anunciar(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.anuncios where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;


-- Fecha del anuncio más reciente (para el punto «hay novedades» de la barra)
create or replace function public.ultimo_anuncio()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object('ok', true, 'ultimo', (select max(creado) from public.anuncios));
end $$;

revoke all on function privado.puede_anunciar(uuid) from public, anon, authenticated;
revoke all on function public.publicar_anuncio(text, text, text) from public, anon, authenticated;
revoke all on function public.listar_anuncios(text) from public, anon, authenticated;
revoke all on function public.borrar_anuncio(text, uuid) from public, anon, authenticated;
revoke all on function public.ultimo_anuncio() from public, anon, authenticated;
grant execute on function public.publicar_anuncio(text, text, text) to anon, authenticated;
grant execute on function public.listar_anuncios(text) to anon, authenticated;
grant execute on function public.borrar_anuncio(text, uuid) to anon, authenticated;
grant execute on function public.ultimo_anuncio() to anon, authenticated;

-- ---------------------------------------------------------------------
--  Encuestas (las crea el panel de administración; votan los usuarios)
-- ---------------------------------------------------------------------
create table if not exists public.encuestas (
  id       uuid primary key default gen_random_uuid(),
  de       uuid not null references public.usuarios (id) on delete cascade,
  pregunta text not null check (char_length(pregunta) between 1 and 200),
  anonima  boolean not null default false,
  creado   timestamptz not null default now()
);
alter table public.encuestas add column if not exists cierra timestamptz;
alter table public.encuestas add column if not exists finalizada_admin boolean not null default false;
create index if not exists encuestas_creado_idx on public.encuestas (creado desc);
alter table public.encuestas enable row level security;
create table if not exists public.encuesta_opciones (
  id       uuid primary key default gen_random_uuid(),
  encuesta uuid not null references public.encuestas (id) on delete cascade,
  texto    text not null check (char_length(texto) between 1 and 100),
  orden    int  not null
);
create index if not exists encuesta_opciones_enc_idx on public.encuesta_opciones (encuesta, orden);
alter table public.encuesta_opciones enable row level security;
create table if not exists public.encuesta_votos (
  encuesta uuid not null references public.encuestas (id) on delete cascade,
  usuario  uuid not null references public.usuarios (id) on delete cascade,
  opcion   uuid not null references public.encuesta_opciones (id) on delete cascade,
  creado   timestamptz not null default now(),
  primary key (encuesta, usuario)
);
create index if not exists encuesta_votos_opcion_idx on public.encuesta_votos (opcion);
alter table public.encuesta_votos enable row level security;

-- p_opciones: lista JSON de textos (2 a 10, sin repetir)
drop function if exists public.publicar_encuesta(text, text, jsonb, boolean);
drop function if exists public.publicar_encuesta(text, text, jsonb, boolean, int);
create or replace function public.publicar_encuesta(p_token text, p_pregunta text, p_opciones jsonb, p_anonima boolean default false, p_segundos int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; q text; ops text[] := '{}'; o text; n uuid; i int := 0;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_panel(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  q := btrim(regexp_replace(coalesce(p_pregunta, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if q = '' then return jsonb_build_object('ok', false, 'error', 'pregunta_vacia'); end if;
  if char_length(q) > 200 then return jsonb_build_object('ok', false, 'error', 'pregunta_larga'); end if;
  if p_opciones is null or jsonb_typeof(p_opciones) <> 'array' then return jsonb_build_object('ok', false, 'error', 'opciones'); end if;
  for o in select jsonb_array_elements_text(p_opciones) loop
    o := btrim(regexp_replace(coalesce(o, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
    if o = '' then return jsonb_build_object('ok', false, 'error', 'opcion_vacia'); end if;
    if char_length(o) > 100 then return jsonb_build_object('ok', false, 'error', 'opcion_larga'); end if;
    if lower(o) = any (select lower(x) from unnest(ops) x) then return jsonb_build_object('ok', false, 'error', 'opcion_repetida'); end if;
    ops := ops || o;
  end loop;
  if coalesce(array_length(ops, 1), 0) < 2 then return jsonb_build_object('ok', false, 'error', 'pocas_opciones'); end if;
  if array_length(ops, 1) > 10 then return jsonb_build_object('ok', false, 'error', 'muchas_opciones'); end if;
  if p_segundos is not null and (p_segundos < 1 or p_segundos > 604800) then return jsonb_build_object('ok', false, 'error', 'duracion'); end if;
  if (select count(*) from public.encuestas e where e.de = v.id and e.creado > now() - interval '10 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'demasiados');
  end if;
  insert into public.encuestas (de, pregunta, anonima, cierra) values (v.id, q, coalesce(p_anonima, false), case when p_segundos is null then null else now() + make_interval(secs => p_segundos) end) returning id into n;
  foreach o in array ops loop
    i := i + 1;
    insert into public.encuesta_opciones (encuesta, texto, orden) values (n, o, i);
  end loop;
  perform privado.evento('encuesta', jsonb_build_object('usuario', v.usuario));
  return jsonb_build_object('ok', true, 'id', n);
end $$;

-- Lista pública (también invitados). Con voto anónimo NO se devuelve quién votó.
create or replace function public.listar_encuestas(p_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  return jsonb_build_object('ok', true,
    'puede_votar', v.id is not null,
    'puede_gestionar', v.id is not null and privado.puede_panel(v.id),
    'items', coalesce((
      select jsonb_agg(x order by x_creado desc) from (
        select jsonb_build_object(
                 'id', e.id, 'pregunta', e.pregunta, 'anonima', e.anonima, 'creado', e.creado,
                 'cierra', e.cierra, 'finalizada_admin', e.finalizada_admin, 'cerrada', e.cierra is not null and e.cierra <= now(), 'ahora', now(),
                 'mi_voto', (select ev.opcion from public.encuesta_votos ev where ev.encuesta = e.id and ev.usuario = v.id),
                 'total', (select count(*) from public.encuesta_votos ev where ev.encuesta = e.id),
                 'de', jsonb_build_object('id', u.id, 'nombre', u.nombre, 'avatar', u.avatar, 'usuario', u.usuario,
                         'admin', u.es_admin_web, 'fundador', u.es_fundador, 'roles', privado.roles_de(u.id)),
                 'opciones', (
                   select jsonb_agg(jsonb_build_object(
                            'id', op.id, 'texto', op.texto,
                            'votos', (select count(*) from public.encuesta_votos ev where ev.opcion = op.id),
                            'votantes', case when e.anonima then '[]'::jsonb else coalesce((
                               select jsonb_agg(jsonb_build_object('id', vu.id, 'nombre', vu.nombre, 'usuario', vu.usuario, 'avatar', vu.avatar) order by vt)
                                 from (select ev.usuario, ev.creado as vt from public.encuesta_votos ev where ev.opcion = op.id
                                        order by ev.creado desc limit 4) ult
                                 join public.usuarios vu on vu.id = ult.usuario), '[]'::jsonb) end
                          ) order by op.orden)
                     from public.encuesta_opciones op where op.encuesta = e.id)
               ) as x, e.creado as x_creado
          from public.encuestas e
          join public.usuarios u on u.id = e.de
         order by e.creado desc limit 5) q), '[]'::jsonb));
end $$;

-- Votar (o cambiar el voto)
create or replace function public.votar_encuesta(p_token text, p_encuesta uuid, p_opcion uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not exists (select 1 from public.encuesta_opciones op where op.id = p_opcion and op.encuesta = p_encuesta) then
    return jsonb_build_object('ok', false, 'error', 'no_existe');
  end if;
  if exists (select 1 from public.encuestas e where e.id = p_encuesta and e.cierra is not null and e.cierra <= now()) then
    return jsonb_build_object('ok', false, 'error', 'cerrada');
  end if;
  insert into public.encuesta_votos (encuesta, usuario, opcion) values (p_encuesta, v.id, p_opcion)
  on conflict (encuesta, usuario) do update set opcion = excluded.opcion, creado = now();
  return jsonb_build_object('ok', true);
end $$;

-- Un administrador da por terminada una encuesta en vivo (queda con sus resultados)
create or replace function public.finalizar_encuesta(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_panel(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  if not exists (select 1 from public.encuestas where id = p_id) then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  update public.encuestas set cierra = now(), finalizada_admin = true where id = p_id and (cierra is null or cierra > now());
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'cerrada'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.retirar_encuesta(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_panel(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.encuestas where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Encuesta más reciente que esta persona aún no ha votado (para avisarle); solo cuentas, de los últimos 3 días
create or replace function public.encuesta_sin_votar(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; e public.encuestas;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into e from public.encuestas x
   where (x.cierra is null or x.cierra > now()) and x.creado > now() - interval '3 days' and x.creado >= v.creado
     and not exists (select 1 from public.encuesta_votos ev where ev.encuesta = x.id and ev.usuario = v.id)
   order by x.creado desc limit 1;
  return jsonb_build_object('ok', true, 'id', e.id);
end $$;


revoke all on function public.publicar_encuesta(text, text, jsonb, boolean, int) from public, anon, authenticated;
revoke all on function public.listar_encuestas(text) from public, anon, authenticated;
revoke all on function public.votar_encuesta(text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.retirar_encuesta(text, uuid) from public, anon, authenticated;
revoke all on function public.finalizar_encuesta(text, uuid) from public, anon, authenticated;
revoke all on function public.encuesta_sin_votar(text) from public, anon, authenticated;
grant execute on function public.publicar_encuesta(text, text, jsonb, boolean, int) to anon, authenticated;
grant execute on function public.listar_encuestas(text) to anon, authenticated;
grant execute on function public.votar_encuesta(text, uuid, uuid) to anon, authenticated;
grant execute on function public.retirar_encuesta(text, uuid) to anon, authenticated;
grant execute on function public.finalizar_encuesta(text, uuid) to anon, authenticated;
grant execute on function public.encuesta_sin_votar(text) to anon, authenticated;

-- =====================================================================
--  Eventos → Temporizadores (cuenta regresiva hasta una fecha)
--  Los crean solo los fundadores y @yauyo; los ven todas las cuentas.
-- =====================================================================
create or replace function privado.puede_eventos(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.usuarios u
                  where u.id = p_uid and not u.suspendida
                    and (u.es_fundador or lower(u.usuario) = 'yauyo'))
$$;

create table if not exists public.temporizadores (
  id          uuid primary key default gen_random_uuid(),
  de          uuid not null references public.usuarios (id) on delete cascade,
  nombre      text not null check (char_length(nombre) between 1 and 60),
  descripcion text not null default '' check (char_length(descripcion) <= 500),
  fin         timestamptz not null,
  -- a lo sumo una imagen: [{ d: data URL, x: 0..100, y: 0..100 }] (x, y = punto de enfoque)
  imagenes    jsonb not null default '[]'::jsonb,
  creado      timestamptz not null default now()
);
create index if not exists temporizadores_fin_idx on public.temporizadores (fin);
-- «Evento importante»: dos días antes del final la página muestra partículas y destellos de fondo
alter table public.temporizadores add column if not exists importante boolean not null default false;
alter table public.temporizadores enable row level security;

drop function if exists public.crear_temporizador(text, text, timestamptz, text, jsonb);
create or replace function public.crear_temporizador(p_token text, p_nombre text, p_fin timestamptz, p_descripcion text default '', p_imagenes jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; nom text; des text; imgs jsonb := '[]'::jsonb; e jsonb; n uuid; px int; py int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  nom := btrim(regexp_replace(coalesce(p_nombre, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if nom = '' then return jsonb_build_object('ok', false, 'error', 'nombre_vacio'); end if;
  if char_length(nom) > 60 then return jsonb_build_object('ok', false, 'error', 'nombre_largo'); end if;
  des := btrim(regexp_replace(coalesce(p_descripcion, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', ' ', 'g'));
  if char_length(des) > 500 then return jsonb_build_object('ok', false, 'error', 'descripcion_larga'); end if;
  if p_fin is null or p_fin <= now() then return jsonb_build_object('ok', false, 'error', 'fecha_pasada'); end if;
  if p_fin > now() + interval '10 years' then return jsonb_build_object('ok', false, 'error', 'fecha_lejana'); end if;
  if p_imagenes is null or jsonb_typeof(p_imagenes) <> 'array' then return jsonb_build_object('ok', false, 'error', 'imagen_formato'); end if;
  if jsonb_array_length(p_imagenes) > 1 then return jsonb_build_object('ok', false, 'error', 'muchas_imagenes'); end if;
  for e in select jsonb_array_elements(p_imagenes) loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'd') <> 'string'
       or (e ->> 'd') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
       or char_length(e ->> 'd') > 150000 then
      return jsonb_build_object('ok', false, 'error', 'imagen_formato');
    end if;
    px := 50; py := 50;
    if jsonb_typeof(e -> 'x') = 'number' then px := greatest(0, least(100, round((e ->> 'x')::numeric)::int)); end if;
    if jsonb_typeof(e -> 'y') = 'number' then py := greatest(0, least(100, round((e ->> 'y')::numeric)::int)); end if;
    imgs := imgs || jsonb_build_array(jsonb_build_object('d', e ->> 'd', 'x', px, 'y', py));
  end loop;
  if (select count(*) from public.temporizadores t where t.de = v.id and t.creado > now() - interval '10 minutes') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'demasiados');
  end if;
  if (select count(*) from public.temporizadores) >= 200 then return jsonb_build_object('ok', false, 'error', 'limite_temporizadores'); end if;
  insert into public.temporizadores (de, nombre, descripcion, fin, imagenes) values (v.id, nom, des, p_fin, imgs) returning id into n;
  perform privado.evento('temporizador', jsonb_build_object('usuario', v.usuario));
  return jsonb_build_object('ok', true, 'id', n);
end $$;

-- Lista (sin descripción; solo la imagen de portada). Primero los que aún corren, por cercanía; luego los terminados.
create or replace function public.listar_temporizadores(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'ahora', now(), 'puede_crear', privado.puede_eventos(v.id),
    'items', coalesce((
      select jsonb_agg(x order by o1, o2) from (
        select jsonb_build_object('id', t.id, 'nombre', t.nombre, 'fin', t.fin, 'creado', t.creado, 'importante', t.importante,
                 'portada', case when jsonb_array_length(t.imagenes) > 0 then t.imagenes -> 0 else null end) as x,
               (t.fin <= now()) as o1,
               case when t.fin <= now() then -extract(epoch from t.fin) else extract(epoch from t.fin) end as o2
          from public.temporizadores t order by o1, o2 limit 60) q), '[]'::jsonb));
end $$;

create or replace function public.obtener_temporizador(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t public.temporizadores; u public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into t from public.temporizadores where id = p_id;
  if t.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select * into u from public.usuarios where id = t.de;
  return jsonb_build_object('ok', true, 'ahora', now(), 'puede_borrar', privado.puede_eventos(v.id),
    'item', jsonb_build_object('id', t.id, 'nombre', t.nombre, 'descripcion', t.descripcion, 'fin', t.fin, 'creado', t.creado, 'importante', t.importante,
              'imagenes', t.imagenes, 'de', jsonb_build_object('nombre', u.nombre, 'usuario', u.usuario)));
end $$;

create or replace function public.borrar_temporizador(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.temporizadores where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function privado.puede_eventos(uuid) from public, anon, authenticated;
revoke all on function public.crear_temporizador(text, text, timestamptz, text, jsonb) from public, anon, authenticated;
revoke all on function public.listar_temporizadores(text) from public, anon, authenticated;
revoke all on function public.obtener_temporizador(text, uuid) from public, anon, authenticated;
revoke all on function public.borrar_temporizador(text, uuid) from public, anon, authenticated;
grant execute on function public.crear_temporizador(text, text, timestamptz, text, jsonb) to anon, authenticated;
grant execute on function public.listar_temporizadores(text) to anon, authenticated;
grant execute on function public.obtener_temporizador(text, uuid) to anon, authenticated;
grant execute on function public.borrar_temporizador(text, uuid) to anon, authenticated;

drop function if exists public.editar_temporizador(text, uuid, text, timestamptz, text, jsonb);
create or replace function public.editar_temporizador(p_token text, p_id uuid, p_nombre text, p_fin timestamptz, p_descripcion text default '', p_imagenes jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; nom text; des text; imgs jsonb := '[]'::jsonb; e jsonb; px int; py int; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  nom := btrim(regexp_replace(coalesce(p_nombre, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if nom = '' then return jsonb_build_object('ok', false, 'error', 'nombre_vacio'); end if;
  if char_length(nom) > 60 then return jsonb_build_object('ok', false, 'error', 'nombre_largo'); end if;
  des := btrim(regexp_replace(coalesce(p_descripcion, ''), '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]', ' ', 'g'));
  if char_length(des) > 500 then return jsonb_build_object('ok', false, 'error', 'descripcion_larga'); end if;
  if p_fin is null then return jsonb_build_object('ok', false, 'error', 'fecha_pasada'); end if;
  if p_fin > now() + interval '10 years' then return jsonb_build_object('ok', false, 'error', 'fecha_lejana'); end if;
  if p_imagenes is null or jsonb_typeof(p_imagenes) <> 'array' then return jsonb_build_object('ok', false, 'error', 'imagen_formato'); end if;
  if jsonb_array_length(p_imagenes) > 1 then return jsonb_build_object('ok', false, 'error', 'muchas_imagenes'); end if;
  for e in select jsonb_array_elements(p_imagenes) loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'd') <> 'string'
       or (e ->> 'd') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
       or char_length(e ->> 'd') > 150000 then
      return jsonb_build_object('ok', false, 'error', 'imagen_formato');
    end if;
    px := 50; py := 50;
    if jsonb_typeof(e -> 'x') = 'number' then px := greatest(0, least(100, round((e ->> 'x')::numeric)::int)); end if;
    if jsonb_typeof(e -> 'y') = 'number' then py := greatest(0, least(100, round((e ->> 'y')::numeric)::int)); end if;
    imgs := imgs || jsonb_build_array(jsonb_build_object('d', e ->> 'd', 'x', px, 'y', py));
  end loop;
  update public.temporizadores set nombre = nom, descripcion = des, fin = p_fin, imagenes = imgs where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.editar_temporizador(text, uuid, text, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function public.editar_temporizador(text, uuid, text, timestamptz, text, jsonb) to anon, authenticated;

-- =====================================================================
--  Música de espera: suena mientras hay un «Evento importante» a menos de 2 días.
--  La configuración y la lista las manejan solo fundadores y @yauyo; la oyen todas las cuentas.
-- =====================================================================
create table if not exists public.musica_config (
  id     boolean primary key default true check (id),
  activa boolean not null default false,
  ritmo  text not null default 'normal' check (ritmo in ('normal', 'personalizado'))
);
insert into public.musica_config (id) values (true) on conflict do nothing;
create table if not exists public.musica_espera (
  id     uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(nombre) between 1 and 60),
  audio  text not null check (char_length(audio) <= 8000000),
  marcas jsonb not null default '[]'::jsonb,   -- segundos de la pista en que cae un latido (modo «personalizado»)
  creado timestamptz not null default now()
);
-- subir el límite si la tabla ya existía con el anterior (3 000 000)
alter table public.musica_espera drop constraint if exists musica_espera_audio_check;
alter table public.musica_espera add constraint musica_espera_audio_check check (char_length(audio) <= 8000000);
-- reproducción: orden de la lista y, si se elige, una sola pista en bucle
alter table public.musica_espera add column if not exists prioridad boolean not null default false;
alter table public.musica_config add column if not exists orden text not null default 'secuencial';
alter table public.musica_config drop constraint if exists musica_config_orden_check;
alter table public.musica_config add constraint musica_config_orden_check check (orden in ('secuencial', 'aleatorio'));
alter table public.musica_config add column if not exists bucle uuid references public.musica_espera(id) on delete set null;
-- Cola de música propuesta por cualquier cuenta: un administrador la aprueba y suena una vez (máx. 5 entre pendientes y aprobadas)
create table if not exists public.musica_cola (
  id         uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  nombre     text not null check (char_length(nombre) between 1 and 60),
  audio      text not null check (char_length(audio) <= 8000000),
  estado     text not null default 'pendiente' check (estado in ('pendiente', 'aprobada')),
  creado     timestamptz not null default now()
);
alter table public.musica_cola add column if not exists anonimo boolean not null default false;
alter table public.musica_espera add column if not exists proponente uuid references public.usuarios(id) on delete set null;
alter table public.musica_espera add column if not exists anonimo boolean not null default false;
alter table public.musica_cola enable row level security;
revoke all on table public.musica_cola from public, anon, authenticated;
-- las que estaban «aprobadas» en la cola pasan a la lista de música (con prioridad)
insert into public.musica_espera (nombre, audio, prioridad) select nombre, audio, true from public.musica_cola where estado = 'aprobada' order by creado;
delete from public.musica_cola where estado = 'aprobada';

alter table public.musica_config enable row level security;
alter table public.musica_espera enable row level security;
revoke all on table public.musica_config, public.musica_espera from public, anon, authenticated;

-- Configuración y lista (sin el audio) tal como la necesita el cliente
create or replace function privado.musica_resumen()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('activa', c.activa, 'ritmo', c.ritmo, 'orden', c.orden, 'bucle', c.bucle, 'pistas', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'marcas', m.marcas, 'prioridad', m.prioridad, 'propuesto', case when m.proponente is null or m.anonimo then null else (select u.nombre from public.usuarios u where u.id = m.proponente) end) order by m.creado) from public.musica_espera m), '[]'::jsonb))
  from public.musica_config c where c.id
$$;
revoke all on function privado.musica_resumen() from public, anon, authenticated;

create or replace function public.musica_obtener(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'puede_editar', privado.puede_eventos(v.id)) || privado.musica_resumen();
end $$;

create or replace function public.musica_guardar_config(p_token text, p_activa boolean, p_ritmo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  if p_ritmo is null or p_ritmo not in ('normal', 'personalizado') then return jsonb_build_object('ok', false, 'error', 'ritmo'); end if;
  update public.musica_config set activa = coalesce(p_activa, false), ritmo = p_ritmo where id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.musica_guardar_reproduccion(p_token text, p_orden text, p_bucle uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  if p_orden is null or p_orden not in ('secuencial', 'aleatorio') then return jsonb_build_object('ok', false, 'error', 'ritmo'); end if;
  if p_bucle is not null and not exists (select 1 from public.musica_espera where id = p_bucle) then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  update public.musica_config set orden = p_orden, bucle = p_bucle where id;
  return jsonb_build_object('ok', true);
end $$;

-- ---- Cola de propuestas ----
-- La cola solo guarda propuestas pendientes (máx. 5). Al aprobarse pasan a la lista de música con prioridad:
-- suenan una sola vez tras la canción actual (o enseguida si no suena ninguna) y después se borran.
create or replace function public.musica_cola_listar(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; adm boolean;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  adm := privado.puede_eventos(v.id);
  return jsonb_build_object('ok', true, 'puede_editar', adm, 'total', (select count(*) from public.musica_cola), 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', q.id, 'nombre', q.nombre, 'estado', q.estado, 'anonimo', q.anonimo,
      'de', case when q.anonimo then null else u.nombre end, 'usuario', case when q.anonimo then null else u.usuario end, 'avatar', case when q.anonimo then null else u.avatar end, 'mia', q.usuario_id = v.id) order by q.creado)
      from public.musica_cola q join public.usuarios u on u.id = q.usuario_id), '[]'::jsonb));
end $$;

drop function if exists public.musica_cola_agregar(text, text, text);
create or replace function public.musica_cola_agregar(p_token text, p_nombre text, p_audio text, p_anonimo boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; nom text; n uuid; adm boolean;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  adm := privado.puede_eventos(v.id);
  nom := btrim(regexp_replace(coalesce(p_nombre, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if nom = '' then return jsonb_build_object('ok', false, 'error', 'nombre_vacio'); end if;
  if char_length(nom) > 60 then nom := left(nom, 60); end if;
  if p_audio is null or char_length(p_audio) > 8000000 then return jsonb_build_object('ok', false, 'error', 'audio_grande'); end if;
  if left(p_audio, 80) !~ '^data:audio/(mpeg|mp3|mp4|x-m4a|aac|ogg|wav|x-wav|webm);base64,'
     or substr(p_audio, position(',' in p_audio) + 1) ~ '[^A-Za-z0-9+/=]' then
    return jsonb_build_object('ok', false, 'error', 'audio_formato');
  end if;
  if adm then   -- la de un administrador pasa directo a la lista de música
    if (select count(*) from public.musica_espera) >= 10 then return jsonb_build_object('ok', false, 'error', 'limite_musica'); end if;
    insert into public.musica_espera (nombre, audio, prioridad, proponente, anonimo) values (nom, p_audio, true, v.id, coalesce(p_anonimo, false)) returning id into n;
    return jsonb_build_object('ok', true, 'id', n, 'estado', 'aprobada');
  end if;
  if (select count(*) from public.musica_cola) >= 5 then return jsonb_build_object('ok', false, 'error', 'cola_llena'); end if;
  insert into public.musica_cola (usuario_id, nombre, audio, anonimo) values (v.id, nom, p_audio, coalesce(p_anonimo, false)) returning id into n;
  return jsonb_build_object('ok', true, 'id', n, 'estado', 'pendiente');
end $$;

create or replace function public.musica_cola_decidir(p_token text, p_id uuid, p_aprobar boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; q public.musica_cola;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  select * into q from public.musica_cola where id = p_id;
  if q.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if coalesce(p_aprobar, false) then
    if (select count(*) from public.musica_espera) >= 10 then return jsonb_build_object('ok', false, 'error', 'limite_musica'); end if;
    insert into public.musica_espera (nombre, audio, prioridad, proponente, anonimo) values (q.nombre, q.audio, true, q.usuario_id, q.anonimo);
  end if;
  delete from public.musica_cola where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Quitar: su dueño o un administrador
create or replace function public.musica_cola_quitar(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  delete from public.musica_cola where id = p_id and (usuario_id = v.id or privado.puede_eventos(v.id));
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Audio de una propuesta pendiente: su dueño o un administrador (para revisarla)
create or replace function public.musica_cola_audio(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; a text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select q.audio into a from public.musica_cola q where q.id = p_id and (q.usuario_id = v.id or privado.puede_eventos(v.id));
  if a is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true, 'audio', a);
end $$;

-- Una pista aprobada desde la cola suena una sola vez: al terminar se borra de la lista de música
create or replace function public.musica_cola_reproducida(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  delete from public.musica_espera where id = p_id and prioridad;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.musica_cola_listar(text), public.musica_cola_agregar(text, text, text, boolean), public.musica_cola_decidir(text, uuid, boolean),
  public.musica_cola_quitar(text, uuid), public.musica_cola_audio(text, uuid), public.musica_cola_reproducida(text, uuid) from public, anon, authenticated;
grant execute on function public.musica_cola_listar(text), public.musica_cola_agregar(text, text, text, boolean), public.musica_cola_decidir(text, uuid, boolean),
  public.musica_cola_quitar(text, uuid), public.musica_cola_audio(text, uuid), public.musica_cola_reproducida(text, uuid) to anon, authenticated;

create or replace function public.musica_agregar(p_token text, p_nombre text, p_audio text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; nom text; n uuid;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  nom := btrim(regexp_replace(coalesce(p_nombre, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if nom = '' then return jsonb_build_object('ok', false, 'error', 'nombre_vacio'); end if;
  if char_length(nom) > 60 then nom := left(nom, 60); end if;
  if p_audio is null or char_length(p_audio) > 8000000 then return jsonb_build_object('ok', false, 'error', 'audio_grande'); end if;
  if left(p_audio, 80) !~ '^data:audio/(mpeg|mp3|mp4|x-m4a|aac|ogg|wav|x-wav|webm);base64,'
     or substr(p_audio, position(',' in p_audio) + 1) ~ '[^A-Za-z0-9+/=]' then
    return jsonb_build_object('ok', false, 'error', 'audio_formato');
  end if;
  if (select count(*) from public.musica_espera) >= 10 then return jsonb_build_object('ok', false, 'error', 'limite_musica'); end if;
  insert into public.musica_espera (nombre, audio) values (nom, p_audio) returning id into n;
  return jsonb_build_object('ok', true, 'id', n);
end $$;

create or replace function public.musica_borrar(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.musica_espera where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.musica_audio(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; a text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select audio into a from public.musica_espera where id = p_id;
  if a is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true, 'audio', a);
end $$;

create or replace function public.musica_guardar_marcas(p_token text, p_id uuid, p_marcas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; e jsonb; lista numeric[] := '{}'; x numeric; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  if p_marcas is null or jsonb_typeof(p_marcas) <> 'array' or jsonb_array_length(p_marcas) > 1000 then return jsonb_build_object('ok', false, 'error', 'marcas'); end if;
  for e in select jsonb_array_elements(p_marcas) loop
    if jsonb_typeof(e) <> 'number' then return jsonb_build_object('ok', false, 'error', 'marcas'); end if;
    x := round((e #>> '{}')::numeric, 3);
    if x < 0 or x > 7200 then return jsonb_build_object('ok', false, 'error', 'marcas'); end if;
    lista := lista || x;
  end loop;
  update public.musica_espera set marcas = coalesce((select jsonb_agg(z order by z) from unnest(lista) z), '[]'::jsonb) where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.musica_obtener(text), public.musica_guardar_config(text, boolean, text), public.musica_agregar(text, text, text),
  public.musica_borrar(text, uuid), public.musica_audio(text, uuid), public.musica_guardar_marcas(text, uuid, jsonb), public.musica_guardar_reproduccion(text, text, uuid) from public, anon, authenticated;
grant execute on function public.musica_obtener(text), public.musica_guardar_config(text, boolean, text), public.musica_agregar(text, text, text),
  public.musica_borrar(text, uuid), public.musica_audio(text, uuid), public.musica_guardar_marcas(text, uuid, jsonb), public.musica_guardar_reproduccion(text, text, uuid) to anon, authenticated;

-- Solo los «Evento importante» que terminan en menos de 2 días (ligero: lo consulta cada página para el efecto de fondo)
create or replace function public.temporizadores_importantes(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'ahora', now(), 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'fin', t.fin) order by t.fin)
      from public.temporizadores t where t.importante and t.fin > now() and t.fin < now() + interval '2 days'), '[]'::jsonb),
    'musica', (select case when c.activa then privado.musica_resumen() else null end from public.musica_config c where c.id));
end $$;
revoke all on function public.temporizadores_importantes(text) from public, anon, authenticated;
grant execute on function public.temporizadores_importantes(text) to anon, authenticated;

drop function if exists public.marcar_temporizador_importante(text, uuid, boolean);
create or replace function public.marcar_temporizador_importante(p_token text, p_id uuid, p_valor boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  update public.temporizadores set importante = coalesce(p_valor, false) where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true, 'importante', coalesce(p_valor, false));
end $$;
revoke all on function public.marcar_temporizador_importante(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.marcar_temporizador_importante(text, uuid, boolean) to anon, authenticated;

revoke all on function public.cambiar_banner(text, text) from public, anon, authenticated;
revoke all on function public.cambiar_banner_pos(text, int, int) from public, anon, authenticated;
revoke all on function public.cambiar_estado_texto(text, text) from public, anon, authenticated;
revoke all on function public.mi_perfil_extra(text) from public, anon, authenticated;
revoke all on function public.bloquear(text, uuid, boolean) from public, anon, authenticated;
revoke all on function public.mis_bloqueados(text) from public, anon, authenticated;
revoke all on function public.reportar_usuario(text, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.solicitar_eliminacion(text, text) from public, anon, authenticated;
revoke all on function public.mi_solicitud_eliminacion(text) from public, anon, authenticated;
revoke all on function public.cancelar_eliminacion(text) from public, anon, authenticated;
revoke all on function public.solicitar_recuperacion(text, text, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.admin_listar_solicitudes(text, text, int) from public, anon, authenticated;
revoke all on function public.admin_cerrar_solicitud(uuid, text) from public, anon, authenticated;
revoke all on function public.admin_imagenes_solicitud(uuid) from public, anon, authenticated;
revoke all on function privado.imagenes_validas(jsonb, int) from public, anon, authenticated;
revoke all on function public.admin_eliminar_cuenta(uuid, text) from public, anon, authenticated;
revoke all on function privado.registrar_dispositivo(uuid) from public, anon, authenticated;
revoke all on function privado.banner_valido(text) from public, anon, authenticated;
revoke all on function privado.enlace_valido(text, text) from public, anon, authenticated;
revoke all on function privado.texto_solicitud(text) from public, anon, authenticated;
grant execute on function public.guardar_perfil(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.cambiar_banner(text, text) to anon, authenticated;
grant execute on function public.cambiar_banner_pos(text, int, int) to anon, authenticated;
grant execute on function public.cambiar_estado_texto(text, text) to anon, authenticated;
grant execute on function public.mi_perfil_extra(text) to anon, authenticated;
grant execute on function public.bloquear(text, uuid, boolean) to anon, authenticated;
grant execute on function public.mis_bloqueados(text) to anon, authenticated;
grant execute on function public.reportar_usuario(text, uuid, text, jsonb) to anon, authenticated;
grant execute on function public.solicitar_eliminacion(text, text) to anon, authenticated;
grant execute on function public.mi_solicitud_eliminacion(text) to anon, authenticated;
grant execute on function public.cancelar_eliminacion(text) to anon, authenticated;
grant execute on function public.solicitar_recuperacion(text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.admin_listar_solicitudes(text, text, int) to authenticated;
grant execute on function public.admin_cerrar_solicitud(uuid, text) to authenticated;
grant execute on function public.admin_imagenes_solicitud(uuid) to authenticated;
grant execute on function public.admin_eliminar_cuenta(uuid, text) to authenticated;

revoke all on function public.verificar_codigo(text)               from public, anon, authenticated;
revoke all on function public.registrar(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.cambiar_avatar(text, text)           from public, anon, authenticated;
revoke all on function public.entrar(text, text)                   from public, anon, authenticated;
revoke all on function public.yo(text)                             from public, anon, authenticated;
revoke all on function public.cambiar_nombre(text, text)           from public, anon, authenticated;
revoke all on function public.salir(text)                          from public, anon, authenticated;
revoke all on function public.mis_sesiones(text)                   from public, anon, authenticated;
revoke all on function public.latido(text)                          from public, anon, authenticated;
revoke all on function public.mi_visibilidad(text)                  from public, anon, authenticated;
revoke all on function public.guardar_estado(text, text)            from public, anon, authenticated;
revoke all on function public.desconectando(text)                   from public, anon, authenticated;
revoke all on function public.seguir(text, uuid, boolean)           from public, anon, authenticated;
revoke all on function public.amistad(text, uuid, text)             from public, anon, authenticated;
revoke all on function public.guardar_descripcion(text, text)       from public, anon, authenticated;
revoke all on function public.notificaciones_cantidad(text)         from public, anon, authenticated;
revoke all on function public.notificaciones(text)                  from public, anon, authenticated;
revoke all on function public.descartar_notificacion(text, uuid)    from public, anon, authenticated;
revoke all on function privado.estado_amistad(uuid, uuid)           from public, anon, authenticated;
revoke all on function public.perfil_usuario(text, uuid)            from public, anon, authenticated;
revoke all on function public.guardar_visibilidad(text, text[], boolean) from public, anon, authenticated;
revoke all on function public.guardar_visibilidad_seguim(text, text[]) from public, anon, authenticated;
revoke all on function public.lista_seguimiento(text, uuid, text)   from public, anon, authenticated;
revoke all on function public.lista_usuarios(text)                  from public, anon, authenticated;
revoke all on function public.estados_usuarios(text)                from public, anon, authenticated;
revoke all on function public.admin_borrar_registros(bigint[], boolean, text) from public, anon, authenticated;
revoke all on function public.mis_preferencias(text)               from public, anon, authenticated;
revoke all on function public.guardar_preferencias(text, jsonb)    from public, anon, authenticated;
revoke all on function public.admin_paises()                       from public, anon, authenticated;
revoke all on function public.admin_registros_perfiles(int, bigint) from public, anon, authenticated;
revoke all on function public.admin_borrar_registros_perfiles(bigint[], boolean, text) from public, anon, authenticated;
revoke all on function public.admin_suspender_cuenta(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.admin_asignar_admin_web(uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.admin_listar_roles() from public, anon, authenticated;
revoke all on function public.admin_guardar_rol(text, text, text, int, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_borrar_rol(text, text) from public, anon, authenticated;
revoke all on function public.admin_asignar_rol(uuid, text, boolean, text) from public, anon, authenticated;
revoke all on function public.lista_roles() from public, anon, authenticated;
revoke all on function public.admin_graficas()                      from public, anon, authenticated;
revoke all on function public.cerrar_sesion(text, uuid)            from public, anon, authenticated;
revoke all on function public.cerrar_otras_sesiones(text)          from public, anon, authenticated;

grant execute on function public.verificar_codigo(text)            to anon, authenticated;
grant execute on function public.registrar(text, text, text, text, text) to anon, authenticated;
grant execute on function public.cambiar_avatar(text, text)        to anon, authenticated;
grant execute on function public.entrar(text, text)                to anon, authenticated;
grant execute on function public.yo(text)                          to anon, authenticated;
grant execute on function public.cambiar_nombre(text, text)        to anon, authenticated;
grant execute on function public.salir(text)                       to anon, authenticated;
grant execute on function public.mis_sesiones(text)                to anon, authenticated;
grant execute on function public.latido(text)                       to anon, authenticated;
grant execute on function public.mi_visibilidad(text)               to anon, authenticated;
grant execute on function public.guardar_estado(text, text)         to anon, authenticated;
grant execute on function public.desconectando(text)                to anon, authenticated;
grant execute on function public.seguir(text, uuid, boolean)        to anon, authenticated;
grant execute on function public.amistad(text, uuid, text)          to anon, authenticated;
grant execute on function public.guardar_descripcion(text, text)    to anon, authenticated;
grant execute on function public.notificaciones_cantidad(text)      to anon, authenticated;
grant execute on function public.notificaciones(text)               to anon, authenticated;
grant execute on function public.descartar_notificacion(text, uuid) to anon, authenticated;
grant execute on function public.perfil_usuario(text, uuid)         to anon, authenticated;
grant execute on function public.guardar_visibilidad(text, text[], boolean) to anon, authenticated;
grant execute on function public.guardar_visibilidad_seguim(text, text[]) to anon, authenticated;
grant execute on function public.lista_seguimiento(text, uuid, text)  to anon, authenticated;
grant execute on function public.lista_usuarios(text)               to anon, authenticated;
grant execute on function public.estados_usuarios(text)             to anon, authenticated;
grant execute on function public.admin_borrar_registros(bigint[], boolean, text) to authenticated;
grant execute on function public.mis_preferencias(text)            to anon, authenticated;
grant execute on function public.guardar_preferencias(text, jsonb) to anon, authenticated;
grant execute on function public.cerrar_sesion(text, uuid)         to anon, authenticated;
grant execute on function public.cerrar_otras_sesiones(text)       to anon, authenticated;

-- Panel de administración: SOLO "authenticated" (y aun así exigen ser admin + 2 pasos)
revoke all on function public.admin_yo()                           from public, anon, authenticated;
revoke all on function public.admin_estado()                       from public, anon, authenticated;
revoke all on function public.admin_crear_clave(text, text)        from public, anon, authenticated;
revoke all on function public.admin_listar_claves()                from public, anon, authenticated;
revoke all on function public.admin_borrar_clave(uuid, text)       from public, anon, authenticated;
revoke all on function public.admin_ver_clave(uuid)                from public, anon, authenticated;
revoke all on function public.admin_detalle_clave(uuid)            from public, anon, authenticated;
revoke all on function public.admin_restablecer_clave(uuid, text, text) from public, anon, authenticated;
revoke all on function public.cambiar_clave(text, text, text)      from public, anon, authenticated;
revoke all on function public.admin_registros(int)                 from public, anon, authenticated;
revoke all on function public.admin_red()                          from public, anon, authenticated;
revoke all on function public.admin_desbloquear(text, text)        from public, anon, authenticated;
revoke all on function public.admin_consola(text)                  from public, anon, authenticated;

grant execute on function public.admin_yo()                        to authenticated;
grant execute on function public.admin_estado()                    to authenticated;
grant execute on function public.admin_crear_clave(text, text)     to authenticated;
grant execute on function public.admin_listar_claves()             to authenticated;
grant execute on function public.admin_borrar_clave(uuid, text)    to authenticated;
grant execute on function public.admin_ver_clave(uuid)             to authenticated;
grant execute on function public.admin_detalle_clave(uuid)         to authenticated;
grant execute on function public.admin_restablecer_clave(uuid, text, text) to authenticated;
grant execute on function public.cambiar_clave(text, text, text)   to anon, authenticated;
grant execute on function public.admin_registros(int)              to authenticated;
grant execute on function public.admin_suspender_cuenta(uuid, boolean, text) to authenticated;
grant execute on function public.admin_asignar_admin_web(uuid, boolean, text) to authenticated;
grant execute on function public.admin_listar_roles() to authenticated;
grant execute on function public.admin_guardar_rol(text, text, text, int, text, text, text, text, text, text) to authenticated;
grant execute on function public.admin_borrar_rol(text, text) to authenticated;
grant execute on function public.admin_asignar_rol(uuid, text, boolean, text) to authenticated;
grant execute on function public.lista_roles() to anon, authenticated;
grant execute on function public.admin_graficas()                   to authenticated;
grant execute on function public.admin_paises()                    to authenticated;
grant execute on function public.admin_registros_perfiles(int, bigint) to authenticated;
grant execute on function public.admin_borrar_registros_perfiles(bigint[], boolean, text) to authenticated;
grant execute on function public.admin_red()                       to authenticated;
grant execute on function public.admin_desbloquear(text, text)     to authenticated;
grant execute on function public.admin_consola(text)               to authenticated;

-- ---------------------------------------------------------------------
--  AUTORIZAR AL ADMINISTRADOR DEL PANEL (se hace a mano, una sola vez)
--  1) Entra al panel con GitHub: te mostrará tu "ID de usuario" (un UUID).
--  2) Ejecuta esto en el SQL Editor con TU ID y TU correo (no los subas al repositorio):
--
--     insert into public.admins (user_id, email)
--     values ('00000000-0000-0000-0000-000000000000', 'tu-correo@gmail.com');
--
--  Para quitar el acceso a alguien:
--     delete from public.admins where user_id = '...';
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
--  CONTRASEÑA MAESTRA (solo tú). Fíjala UNA vez, desde el SQL Editor, cambiando el texto:
--
--    insert into privado.secretos (nombre, valor)
--    values ('maestra', extensions.crypt('ESCRIBE-AQUI-TU-CONTRASEÑA', extensions.gen_salt('bf', 12)))
--    on conflict (nombre) do update set valor = excluded.valor;
--
--  Se guarda cifrada con bcrypt (nadie, ni tú, puede leerla después). Para cambiarla,
--  ejecuta lo mismo con otro texto. Después borra esa consulta del historial del editor.
-- ---------------------------------------------------------------------


-- =====================================================================
--  PROYECTOS (Eventos → Proyectos)
--  Los ve cualquier cuenta con sesión; solo fundadores y @yauyo (privado.puede_eventos) crean, editan o borran.
--  Cada proyecto: título, descripción, categoría y etapas (nombre, progreso 0-100 e icono: de ejemplo o un .ico).
-- =====================================================================
create table if not exists public.proyectos (
  id          uuid primary key default gen_random_uuid(),
  titulo      text not null check (char_length(titulo) between 1 and 80),
  descripcion text not null default '' check (char_length(descripcion) <= 1000),
  categoria   text not null check (categoria in ('completado', 'en_proceso', 'pendiente', 'en_pausa')),
  etapas      jsonb not null default '[]'::jsonb,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
alter table public.proyectos add column if not exists imagen text not null default '';
alter table public.proyectos add column if not exists imagen_ajuste jsonb not null default '{"x":50,"y":50,"zoom":100}'::jsonb;
alter table public.proyectos add column if not exists fecha_fin date;
alter table public.proyectos add column if not exists tipo jsonb;
alter table public.proyectos add column if not exists tipos jsonb not null default '[]'::jsonb;
-- el antiguo tipo único pasa a ser el primer elemento de la lista de tipos
update public.proyectos set tipos = jsonb_build_array(tipo) where tipo is not null and tipos = '[]'::jsonb;
update public.proyectos set tipo = null where tipo is not null;
alter table public.proyectos drop constraint if exists proyectos_imagen_check;
alter table public.proyectos add constraint proyectos_imagen_check check (char_length(imagen) <= 250000);
alter table public.proyectos enable row level security;
revoke all on table public.proyectos from public, anon, authenticated;

-- Valida la fecha aproximada de finalización: '' = sin fecha; formato AAAA-MM-DD entre 2000 y 2100; error → true en el segundo campo
create or replace function privado.limpiar_fecha(p text, out valida boolean, out fecha date)
language plpgsql immutable set search_path = '' as $f$
begin
  valida := true; fecha := null;
  if p is null or btrim(p) = '' then return; end if;
  if p !~ '^\d{4}-\d{2}-\d{2}$' then valida := false; return; end if;
  begin fecha := p::date; exception when others then valida := false; fecha := null; return; end;
  if fecha < date '2000-01-01' or fecha > date '2100-12-31' then valida := false; fecha := null; end if;
end $f$;

-- Valida el tipo de proyecto {nombre, icono}: '{}' = sin tipo; devuelve null si no es válido
create or replace function privado.limpiar_tipo(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $f$
declare nom text; ico text;
begin
  if p is null or p = '{}'::jsonb then return '{}'::jsonb; end if;
  if jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'nombre') <> 'string' then return null; end if;
  nom := btrim(regexp_replace(p->>'nombre', '[\x00-\x1F\x7F]', ' ', 'g'));
  if nom = '' then return '{}'::jsonb; end if;
  if char_length(nom) > 30 then return null; end if;
  ico := case when jsonb_typeof(p->'icono') = 'string' then p->>'icono' else 'plataforma' end;
  if ico !~ '^[a-z]{1,12}$' and not (
       char_length(ico) <= 150000
       and left(ico, 60) ~ '^data:image/(x-icon|vnd\.microsoft\.icon|png);base64,'
       and substr(ico, position(',' in ico) + 1) !~ '[^A-Za-z0-9+/=]') then
    return null;
  end if;
  return jsonb_build_object('nombre', nom, 'icono', ico);
end $f$;

-- Valida el icono de un evento: '' (sin icono), clave de ejemplo [a-z]{1,12} o data URL ico/png; devuelve null si no es válido
create or replace function privado.limpiar_icono(p text)
returns text language sql immutable set search_path = '' as $f$
  select case when p is null or p = '' then ''
              when p ~ '^[a-z]{1,12}$' then p
              when char_length(p) <= 150000
                   and left(p, 60) ~ '^data:image/(x-icon|vnd\.microsoft\.icon|png);base64,'
                   and substr(p, position(',' in p) + 1) !~ '[^A-Za-z0-9+/=]' then p
              else null end
$f$;

-- Valida la lista de tipos (máx. 8, sin nombres repetidos); devuelve null si algo no es válido
create or replace function privado.limpiar_tipos(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $f$
declare e jsonb; t jsonb; out jsonb := '[]'::jsonb; vistos text[] := '{}';
begin
  if p is null then return '[]'::jsonb; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 8 then return null; end if;
  for e in select * from jsonb_array_elements(p) loop
    t := privado.limpiar_tipo(e);
    if t is null then return null; end if;
    if t = '{}'::jsonb then continue; end if;
    if lower(t->>'nombre') = any(vistos) then continue; end if;
    vistos := vistos || lower(t->>'nombre');
    out := out || jsonb_build_array(t);
  end loop;
  return out;
end $f$;

-- Valida el encuadre de la imagen: x e y (0-100, posición) y zoom (100-300); devuelve null si no es válido
create or replace function privado.limpiar_ajuste(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $f$
declare g numeric := 0;
begin
  if p is null then return '{"x":50,"y":50,"zoom":100,"giro":0}'::jsonb; end if;
  if jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'x') <> 'number' or jsonb_typeof(p->'y') <> 'number' or jsonb_typeof(p->'zoom') <> 'number' then return null; end if;
  if (p->>'x')::numeric not between 0 and 100 or (p->>'y')::numeric not between 0 and 100 or (p->>'zoom')::numeric not between 100 and 300 then return null; end if;
  if p ? 'giro' then
    if jsonb_typeof(p->'giro') <> 'number' or (p->>'giro')::numeric not between 0 and 360 then return null; end if;
    g := round((p->>'giro')::numeric) % 360;
  end if;
  return jsonb_build_object('x', round((p->>'x')::numeric), 'y', round((p->>'y')::numeric), 'zoom', round((p->>'zoom')::numeric), 'giro', g);
end $f$;

-- Valida la imagen de portada: '' (sin imagen) o data URL jpeg/png/webp; devuelve null si no es válida
create or replace function privado.limpiar_imagen(p text)
returns text language sql immutable set search_path = '' as $f$
  select case when p is null or p = '' then ''
              when char_length(p) <= 250000
                   and left(p, 40) ~ '^data:image/(jpeg|png|webp);base64,'
                   and substr(p, position(',' in p) + 1) !~ '[^A-Za-z0-9+/=]' then p
              else null end
$f$;

-- Limpia y valida las etapas: devuelve null si algo no es válido
create or replace function privado.limpiar_etapas(p jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare e jsonb; out jsonb := '[]'::jsonb; nom text; prog numeric; ico text; cat text;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 20 then return null; end if;
  for e in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(e) <> 'object' then return null; end if;
    if jsonb_typeof(e->'nombre') <> 'string' or jsonb_typeof(e->'progreso') <> 'number' then return null; end if;
    nom := btrim(regexp_replace(e->>'nombre', '[\x00-\x1F\x7F]', ' ', 'g'));
    if nom = '' or char_length(nom) > 40 then return null; end if;
    prog := (e->>'progreso')::numeric;
    if prog < 0 or prog > 100 then return null; end if;
    ico := case when jsonb_typeof(e->'icono') = 'string' then e->>'icono' else 'lista' end;
    if ico !~ '^[a-z]{1,12}$' and not (
         char_length(ico) <= 150000
         and left(ico, 60) ~ '^data:image/(x-icon|vnd\.microsoft\.icon|png);base64,'
         and substr(ico, position(',' in ico) + 1) !~ '[^A-Za-z0-9+/=]') then
      return null;
    end if;
    -- categoría de la etapa; si no viene, se deduce del progreso
    cat := case when jsonb_typeof(e->'categoria') = 'string' then e->>'categoria'
                when prog >= 100 then 'completado' when prog > 0 then 'en_proceso' else 'pendiente' end;
    if cat not in ('completado', 'en_proceso', 'pendiente', 'en_pausa') then return null; end if;
    out := out || jsonb_build_array(jsonb_build_object('nombre', nom, 'progreso', round(prog), 'icono', ico, 'categoria', cat,
                                                       'importante', coalesce(e->'importante' = 'true'::jsonb, false)));
  end loop;
  return out;
end $$;

create or replace function public.listar_proyectos(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'puede_crear', privado.puede_eventos(v.id), 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'titulo', p.titulo, 'descripcion', p.descripcion, 'categoria', p.categoria, 'etapas', p.etapas, 'imagen', p.imagen, 'ajuste', p.imagen_ajuste, 'fecha_fin', p.fecha_fin, 'tipos', p.tipos, 'actualizado', p.actualizado)
                     order by p.creado desc) from public.proyectos p), '[]'::jsonb));
end $$;

drop function if exists public.crear_proyecto(text, text, text, text, jsonb);
drop function if exists public.crear_proyecto(text, text, text, text, jsonb, text);
drop function if exists public.crear_proyecto(text, text, text, text, jsonb, text, jsonb, text, jsonb);
drop function if exists public.editar_proyecto(text, uuid, text, text, text, jsonb, text, jsonb, text, jsonb);
drop function if exists public.crear_proyecto(text, text, text, text, jsonb, text, jsonb, text);
drop function if exists public.editar_proyecto(text, uuid, text, text, text, jsonb, text, jsonb, text);
drop function if exists public.crear_proyecto(text, text, text, text, jsonb, text, jsonb);
drop function if exists public.editar_proyecto(text, uuid, text, text, text, jsonb, text, jsonb);
drop function if exists public.editar_proyecto(text, uuid, text, text, text, jsonb, text);
drop function if exists public.editar_proyecto(text, uuid, text, text, text, jsonb);
create or replace function public.crear_proyecto(p_token text, p_titulo text, p_descripcion text, p_categoria text, p_etapas jsonb, p_imagen text default '', p_ajuste jsonb default null, p_fecha_fin text default null, p_tipos jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text; d text; et jsonb; n uuid; im text; aj jsonb; ff record; tp jsonb;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  t := btrim(regexp_replace(coalesce(p_titulo, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'titulo_vacio'); end if;
  if char_length(t) > 80 then return jsonb_build_object('ok', false, 'error', 'titulo_largo'); end if;
  d := btrim(coalesce(p_descripcion, ''));
  if char_length(d) > 1000 then return jsonb_build_object('ok', false, 'error', 'descripcion_larga'); end if;
  if p_categoria is null or p_categoria not in ('completado', 'en_proceso', 'pendiente', 'en_pausa') then return jsonb_build_object('ok', false, 'error', 'categoria'); end if;
  et := privado.limpiar_etapas(coalesce(p_etapas, '[]'::jsonb));
  if et is null then return jsonb_build_object('ok', false, 'error', 'etapas'); end if;
  im := privado.limpiar_imagen(p_imagen);
  if im is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  aj := privado.limpiar_ajuste(p_ajuste);
  if aj is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  ff := privado.limpiar_fecha(p_fecha_fin);
  if not ff.valida then return jsonb_build_object('ok', false, 'error', 'fecha'); end if;
  tp := privado.limpiar_tipos(p_tipos);
  if tp is null then return jsonb_build_object('ok', false, 'error', 'tipo'); end if;
  if (select count(*) from public.proyectos) >= 50 then return jsonb_build_object('ok', false, 'error', 'limite_proyectos'); end if;
  insert into public.proyectos (titulo, descripcion, categoria, etapas, imagen, imagen_ajuste, fecha_fin, tipos) values (t, d, p_categoria, et, im, aj, ff.fecha, tp) returning id into n;
  return jsonb_build_object('ok', true, 'id', n);
end $$;

create or replace function public.editar_proyecto(p_token text, p_id uuid, p_titulo text, p_descripcion text, p_categoria text, p_etapas jsonb, p_imagen text default null, p_ajuste jsonb default null, p_fecha_fin text default null, p_tipos jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text; d text; et jsonb; n int; im text; aj jsonb; ff record; tp jsonb;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  t := btrim(regexp_replace(coalesce(p_titulo, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'titulo_vacio'); end if;
  if char_length(t) > 80 then return jsonb_build_object('ok', false, 'error', 'titulo_largo'); end if;
  d := btrim(coalesce(p_descripcion, ''));
  if char_length(d) > 1000 then return jsonb_build_object('ok', false, 'error', 'descripcion_larga'); end if;
  if p_categoria is null or p_categoria not in ('completado', 'en_proceso', 'pendiente', 'en_pausa') then return jsonb_build_object('ok', false, 'error', 'categoria'); end if;
  et := privado.limpiar_etapas(coalesce(p_etapas, '[]'::jsonb));
  if et is null then return jsonb_build_object('ok', false, 'error', 'etapas'); end if;
  if p_imagen is not null then
    im := privado.limpiar_imagen(p_imagen);
    if im is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  end if;
  if p_ajuste is not null then
    aj := privado.limpiar_ajuste(p_ajuste);
    if aj is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  end if;
  ff := privado.limpiar_fecha(null); tp := '[]'::jsonb;
  if p_tipos is not null then
    tp := privado.limpiar_tipos(p_tipos);
    if tp is null then return jsonb_build_object('ok', false, 'error', 'tipo'); end if;
  end if;
  if p_fecha_fin is not null then
    ff := privado.limpiar_fecha(p_fecha_fin);
    if not ff.valida then return jsonb_build_object('ok', false, 'error', 'fecha'); end if;
  end if;
  update public.proyectos set titulo = t, descripcion = d, categoria = p_categoria, etapas = et,
         imagen = coalesce(im, imagen), imagen_ajuste = coalesce(aj, imagen_ajuste), fecha_fin = case when p_fecha_fin is null then fecha_fin else ff.fecha end, tipos = case when p_tipos is null then tipos else tp end, actualizado = now() where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.borrar_proyecto(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.proyectos where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.listar_proyectos(text), public.crear_proyecto(text, text, text, text, jsonb, text, jsonb, text, jsonb),
  public.editar_proyecto(text, uuid, text, text, text, jsonb, text, jsonb, text, jsonb), public.borrar_proyecto(text, uuid) from public, anon, authenticated;
grant execute on function public.listar_proyectos(text), public.crear_proyecto(text, text, text, text, jsonb, text, jsonb, text, jsonb),
  public.editar_proyecto(text, uuid, text, text, text, jsonb, text, jsonb, text, jsonb), public.borrar_proyecto(text, uuid) to anon, authenticated;


-- =====================================================================
--  EVENTOS (Eventos → Eventos)
--  Los ve cualquier cuenta con sesión; solo fundadores y @yauyo (privado.puede_eventos) crean, editan o borran.
--  Cada evento: título, descripción, imagen (con encuadre), categoría y fechas de inicio y fin (con hora).
-- =====================================================================
create table if not exists public.eventos (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (char_length(titulo) between 1 and 80),
  descripcion   text not null default '' check (char_length(descripcion) <= 1000),
  categoria     text not null check (categoria in ('proximamente', 'en_curso', 'finalizado', 'en_desarrollo', 'planificacion', 'en_evaluacion', 'suspendido')),
  inicio        timestamptz,
  fin           timestamptz,
  imagen        text not null default '' check (char_length(imagen) <= 250000),
  imagen_ajuste jsonb not null default '{"x":50,"y":50,"zoom":100}'::jsonb,
  icono         text not null default '' check (char_length(icono) <= 150000),
  creado        timestamptz not null default now(),
  actualizado   timestamptz not null default now(),
  check (fin >= inicio)
);
alter table public.eventos add column if not exists icono text not null default '';
alter table public.eventos alter column inicio drop not null;
alter table public.eventos alter column fin drop not null;
alter table public.eventos enable row level security;
revoke all on table public.eventos from public, anon, authenticated;

create or replace function public.listar_eventos(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'puede_crear', privado.puede_eventos(v.id), 'items', coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'titulo', e.titulo, 'descripcion', e.descripcion, 'categoria', e.categoria,
                                        'inicio', e.inicio, 'fin', e.fin, 'imagen', e.imagen, 'ajuste', e.imagen_ajuste, 'icono', e.icono, 'actualizado', e.actualizado)
                     order by e.inicio desc nulls last, e.creado desc) from public.eventos e), '[]'::jsonb));
end $$;

drop function if exists public.crear_evento(text, text, text, text, timestamptz, timestamptz, text, jsonb);
drop function if exists public.editar_evento(text, uuid, text, text, text, timestamptz, timestamptz, text, jsonb);
create or replace function public.crear_evento(p_token text, p_titulo text, p_descripcion text, p_categoria text,
                                               p_inicio timestamptz, p_fin timestamptz, p_imagen text default '', p_ajuste jsonb default null, p_icono text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text; d text; im text; aj jsonb; ic text; n uuid;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  t := btrim(regexp_replace(coalesce(p_titulo, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'titulo_vacio'); end if;
  if char_length(t) > 80 then return jsonb_build_object('ok', false, 'error', 'titulo_largo'); end if;
  d := btrim(coalesce(p_descripcion, ''));
  if char_length(d) > 1000 then return jsonb_build_object('ok', false, 'error', 'descripcion_larga'); end if;
  if p_categoria is null or p_categoria not in ('proximamente', 'en_curso', 'finalizado', 'en_desarrollo', 'planificacion', 'en_evaluacion', 'suspendido') then
    return jsonb_build_object('ok', false, 'error', 'categoria'); end if;
  -- las fechas son opcionales, pero hay que dar las dos o ninguna
  if (p_inicio is null) <> (p_fin is null) or p_inicio < timestamptz '2000-01-01' or p_fin > timestamptz '2101-01-01' then
    return jsonb_build_object('ok', false, 'error', 'fecha'); end if;
  if p_fin < p_inicio then return jsonb_build_object('ok', false, 'error', 'fecha_orden'); end if;
  im := privado.limpiar_imagen(p_imagen);
  if im is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  aj := privado.limpiar_ajuste(p_ajuste);
  if aj is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  ic := privado.limpiar_icono(p_icono);
  if ic is null then return jsonb_build_object('ok', false, 'error', 'icono'); end if;
  if (select count(*) from public.eventos) >= 50 then return jsonb_build_object('ok', false, 'error', 'limite_eventos'); end if;
  insert into public.eventos (titulo, descripcion, categoria, inicio, fin, imagen, imagen_ajuste, icono) values (t, d, p_categoria, p_inicio, p_fin, im, aj, ic) returning id into n;
  return jsonb_build_object('ok', true, 'id', n);
end $$;

-- p_imagen: null = conservar, '' = quitar; p_ajuste: null = conservar
create or replace function public.editar_evento(p_token text, p_id uuid, p_titulo text, p_descripcion text, p_categoria text,
                                                p_inicio timestamptz, p_fin timestamptz, p_imagen text default null, p_ajuste jsonb default null, p_icono text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text; d text; im text; aj jsonb; ic text; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  t := btrim(regexp_replace(coalesce(p_titulo, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'titulo_vacio'); end if;
  if char_length(t) > 80 then return jsonb_build_object('ok', false, 'error', 'titulo_largo'); end if;
  d := btrim(coalesce(p_descripcion, ''));
  if char_length(d) > 1000 then return jsonb_build_object('ok', false, 'error', 'descripcion_larga'); end if;
  if p_categoria is null or p_categoria not in ('proximamente', 'en_curso', 'finalizado', 'en_desarrollo', 'planificacion', 'en_evaluacion', 'suspendido') then
    return jsonb_build_object('ok', false, 'error', 'categoria'); end if;
  -- las fechas son opcionales, pero hay que dar las dos o ninguna
  if (p_inicio is null) <> (p_fin is null) or p_inicio < timestamptz '2000-01-01' or p_fin > timestamptz '2101-01-01' then
    return jsonb_build_object('ok', false, 'error', 'fecha'); end if;
  if p_fin < p_inicio then return jsonb_build_object('ok', false, 'error', 'fecha_orden'); end if;
  if p_imagen is not null then
    im := privado.limpiar_imagen(p_imagen);
    if im is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  end if;
  if p_ajuste is not null then
    aj := privado.limpiar_ajuste(p_ajuste);
    if aj is null then return jsonb_build_object('ok', false, 'error', 'imagen'); end if;
  end if;
  if p_icono is not null then
    ic := privado.limpiar_icono(p_icono);
    if ic is null then return jsonb_build_object('ok', false, 'error', 'icono'); end if;
  end if;
  update public.eventos set titulo = t, descripcion = d, categoria = p_categoria, inicio = p_inicio, fin = p_fin,
         imagen = coalesce(im, imagen), imagen_ajuste = coalesce(aj, imagen_ajuste), icono = coalesce(ic, icono), actualizado = now() where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.borrar_evento(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; n int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.eventos where id = p_id;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.listar_eventos(text), public.crear_evento(text, text, text, text, timestamptz, timestamptz, text, jsonb, text),
  public.editar_evento(text, uuid, text, text, text, timestamptz, timestamptz, text, jsonb, text), public.borrar_evento(text, uuid) from public, anon, authenticated;
grant execute on function public.listar_eventos(text), public.crear_evento(text, text, text, text, timestamptz, timestamptz, text, jsonb, text),
  public.editar_evento(text, uuid, text, text, text, timestamptz, timestamptz, text, jsonb, text), public.borrar_evento(text, uuid) to anon, authenticated;

-- =====================================================================
--  Comunicación: mensajes privados (solo texto) entre cuentas.
--  Los invitados no tienen acceso (no tienen sesión). Cada cuenta elige quién le puede escribir
--  (mismas opciones que el estado). Los fundadores y @yauyo pueden ver y borrar mensajes (moderación).
--  Las tablas no tienen permisos: todo pasa por funciones que comprueban la sesión y la participación.
-- =====================================================================
alter table public.usuarios add column if not exists visibilidades_mensajes text[] not null default array['todos'];
alter table public.usuarios drop constraint if exists usuarios_visibilidades_mensajes_check;
alter table public.usuarios add constraint usuarios_visibilidades_mensajes_check
  check (cardinality(visibilidades_mensajes) between 1 and 6
         and visibilidades_mensajes <@ array['todos', 'amigos', 'mejores_amigos', 'seguidos', 'seguidores', 'nadie']);

-- Una conversación privada por pareja (a < b); leido_* = último mensaje que cada uno ha visto
create table if not exists public.conversaciones (
  id       uuid primary key default gen_random_uuid(),
  a        uuid not null references public.usuarios (id) on delete cascade,
  b        uuid not null references public.usuarios (id) on delete cascade,
  inicia   uuid not null references public.usuarios (id) on delete cascade,
  creado   timestamptz not null default now(),
  ultimo   timestamptz not null default now(),
  leido_a  bigint not null default 0,
  leido_b  bigint not null default 0,
  check (a < b),
  unique (a, b)
);
-- «Eliminar conversación» la oculta solo para quien la elimina: borrado_* = último mensaje que ya no verá. Vuelve a aparecer si llegan mensajes nuevos.
alter table public.conversaciones add column if not exists borrado_a bigint not null default 0;
alter table public.conversaciones add column if not exists borrado_b bigint not null default 0;
create index if not exists conversaciones_b_idx on public.conversaciones (b);
alter table public.conversaciones enable row level security;
revoke all on table public.conversaciones from public, anon, authenticated;

-- Ajustes por persona de cada conversación: silenciar (no cuenta en el contador), fijar arriba, y cuándo escribió por última vez (indicador «escribiendo…»)
alter table public.conversaciones add column if not exists silenciada_a boolean not null default false;
alter table public.conversaciones add column if not exists silenciada_b boolean not null default false;
alter table public.conversaciones add column if not exists fijada_a boolean not null default false;
alter table public.conversaciones add column if not exists fijada_b boolean not null default false;
alter table public.conversaciones add column if not exists archivada_a boolean not null default false;
alter table public.conversaciones add column if not exists archivada_b boolean not null default false;
alter table public.conversaciones add column if not exists nol_a boolean not null default false;
alter table public.conversaciones add column if not exists nol_b boolean not null default false;
alter table public.conversaciones add column if not exists escribe_a timestamptz;
alter table public.conversaciones add column if not exists escribe_b timestamptz;

create table if not exists public.chat_mensajes (
  id      bigint generated always as identity primary key,
  conv    uuid not null references public.conversaciones (id) on delete cascade,
  de      uuid not null references public.usuarios (id) on delete cascade,
  texto   text not null check (char_length(texto) between 1 and 1000),
  creado  timestamptz not null default now(),
  editado timestamptz,
  responde bigint
);
alter table public.chat_mensajes add column if not exists editado timestamptz;
alter table public.chat_mensajes add column if not exists responde bigint;
alter table public.chat_mensajes add column if not exists reenviado boolean not null default false;
create index if not exists chat_mensajes_conv_idx on public.chat_mensajes (conv, id);
alter table public.chat_mensajes enable row level security;
revoke all on table public.chat_mensajes from public, anon, authenticated;

-- «Eliminar para mí»: el mensaje deja de verse solo para quien lo oculta
create table if not exists public.chat_ocultos (
  msg     bigint not null references public.chat_mensajes (id) on delete cascade,
  usuario uuid not null references public.usuarios (id) on delete cascade,
  primary key (msg, usuario)
);
alter table public.chat_ocultos enable row level security;
revoke all on table public.chat_ocultos from public, anon, authenticated;

-- Mensajes fijados de la conversación (los ven las dos personas; máximo 3)
create table if not exists public.chat_fijados (
  msg    bigint primary key references public.chat_mensajes (id) on delete cascade,
  conv   uuid not null references public.conversaciones (id) on delete cascade,
  por    uuid not null references public.usuarios (id) on delete cascade,
  creado timestamptz not null default now()
);
create index if not exists chat_fijados_conv_idx on public.chat_fijados (conv);
alter table public.chat_fijados enable row level security;
revoke all on table public.chat_fijados from public, anon, authenticated;

-- Reportes de mensajes para la moderación (guardan una copia del texto por si lo borran)
create table if not exists public.chat_reportes (
  id      bigint generated always as identity primary key,
  msg     bigint not null,
  conv    uuid not null references public.conversaciones (id) on delete cascade,
  autor   uuid not null references public.usuarios (id) on delete cascade,
  reporta uuid not null references public.usuarios (id) on delete cascade,
  motivo  text not null check (motivo in ('spam', 'acoso', 'inapropiado', 'otro')),
  detalle text not null default '' check (char_length(detalle) <= 200),
  texto   text not null check (char_length(texto) <= 1000),
  estado  text not null default 'pendiente' check (estado in ('pendiente', 'resuelto')),
  creado  timestamptz not null default now(),
  unique (msg, reporta)
);
create index if not exists chat_reportes_estado_idx on public.chat_reportes (estado, creado desc);
alter table public.chat_reportes enable row level security;
revoke all on table public.chat_reportes from public, anon, authenticated;

-- Reacciones: una por persona y mensaje (elegir otra cambia la anterior; repetir la quita)
create table if not exists public.chat_reacciones (
  msg     bigint not null references public.chat_mensajes (id) on delete cascade,
  usuario uuid not null references public.usuarios (id) on delete cascade,
  emoji   text not null check (emoji in ('👍', E'\u2764\uFE0F', '😂', '😮', '😢', '🙏')),
  creado  timestamptz not null default now(),
  primary key (msg, usuario)
);
alter table public.chat_reacciones enable row level security;
revoke all on table public.chat_reacciones from public, anon, authenticated;

-- ¿Puede «p_de» escribirle a «p_dest»? (cuenta activa, sin bloqueo entre ambos y según su ajuste «¿Quién te puede enviar mensajes?»)
create or replace function privado.puede_escribir(p_dest uuid, p_de uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_dest is not null and p_de is not null and p_dest <> p_de
     and exists (select 1 from public.usuarios u
                  where u.id = p_dest and not u.suspendida
                    and privado.ve_seguim(u.id, u.visibilidades_mensajes, p_de))
     and not privado.bloqueado_entre(p_dest, p_de)
$$;

-- Estado en línea tal como lo permite la privacidad de «p_u» hacia «p_v» (igual que en los perfiles)
create or replace function privado.chat_visible(p_msg bigint, p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.chat_ocultos o where o.msg = p_msg and o.usuario = p_uid)
$$;

create or replace function privado.chat_estado(p_u uuid, p_v uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case when privado.ve_estado(u.id, u.visibilidades, u.visible_invitados, p_v, true)
               and privado.en_linea(u.visto, u.saliendo, u.estado_manual) then 'online' else 'offline' end
    from public.usuarios u where u.id = p_u
$$;

create or replace function privado.chat_rx(p_id bigint, p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('e', t.e, 'n', t.n, 'yo', t.yo) order by t.n desc, t.e), '[]'::jsonb)
    from (select r.emoji e, count(*) n, bool_or(r.usuario = p_uid) yo from public.chat_reacciones r where r.msg = p_id group by r.emoji) t
$$;

-- Un mensaje tal como lo ve la página: texto, hora, «editado», a quién responde y sus reacciones
create or replace function privado.chat_msg_json(p_id bigint, p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', m.id, 'de', m.de, 'texto', m.texto, 'creado', m.creado, 'ed', m.editado, 'responde', m.responde, 're', m.reenviado,
           'rt', (select left(r.texto, 100) from public.chat_mensajes r where r.id = m.responde and r.conv = m.conv),
           'rde', (select r.de from public.chat_mensajes r where r.id = m.responde and r.conv = m.conv),
           'rx', privado.chat_rx(m.id, p_uid))
    from public.chat_mensajes m where m.id = p_id
$$;

create or replace function privado.chat_no_leidos(p_uid uuid)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce(sum(greatest((select count(*) from public.chat_mensajes m
                        where m.conv = c.id and m.de <> p_uid and privado.chat_visible(m.id, p_uid)
                          and m.id > case when c.a = p_uid then greatest(c.leido_a, c.borrado_a) else greatest(c.leido_b, c.borrado_b) end),
                       case when case when c.a = p_uid then c.nol_a else c.nol_b end then 1 else 0 end)), 0)::int
    from public.conversaciones c
   where (c.a = p_uid or c.b = p_uid)
     and not case when c.a = p_uid then c.silenciada_a else c.silenciada_b end
     and not case when c.a = p_uid then c.archivada_a else c.archivada_b end
     and not privado.bloqueado_entre(c.a, c.b)
$$;

-- Ajuste de privacidad
create or replace function public.guardar_visibilidad_mensajes(p_token text, p_modos text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; m text[];
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if p_modos is null or cardinality(p_modos) > 6
     or not (p_modos <@ array['todos', 'amigos', 'mejores_amigos', 'seguidos', 'seguidores', 'nadie']) then
    return jsonb_build_object('ok', false, 'error', 'visibilidad');
  end if;
  select coalesce(array_agg(x order by x), '{}') into m from (select distinct unnest(p_modos) x) t;
  if 'nadie' = any (m) or cardinality(m) = 0 then m := array['nadie']; end if;
  update public.usuarios set visibilidades_mensajes = m where id = v.id;
  return jsonb_build_object('ok', true, 'mensajes', to_jsonb(m));
end $$;

-- Contador de no leídos (la barra lateral lo consulta cada pocos segundos). Las conversaciones silenciadas no cuentan.
create or replace function public.chat_no_leidos(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'n', privado.chat_no_leidos(v.id), 'mod', privado.puede_eventos(v.id),
    'reportes', case when privado.puede_eventos(v.id) then (select count(*) from public.chat_reportes where estado = 'pendiente') else 0 end);
end $$;

-- Mis conversaciones: fijadas primero y luego la más reciente. «av» = huella de la foto (se pide aparte con chat_avatares).
create or replace function public.chat_conversaciones(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'mod', privado.puede_eventos(v.id), 'conversaciones', coalesce((
    select jsonb_agg(x.j order by x.fij desc, x.ultimo desc) from (
      select c.ultimo, (case when c.a = v.id then c.fijada_a else c.fijada_b end) fij, jsonb_build_object(
        'id', c.id,
        'otro', jsonb_build_object('id', o.id, 'nombre', o.nombre, 'usuario', o.usuario, 'av', case when o.avatar is null then null else md5(o.avatar) end,
                                   'estado', privado.chat_estado(o.id, v.id)),
        'texto', (select left(m.texto, 80) from public.chat_mensajes m where m.conv = c.id and privado.chat_visible(m.id, v.id) order by m.id desc limit 1),
        'de_mi', (select m.de = v.id from public.chat_mensajes m where m.conv = c.id and privado.chat_visible(m.id, v.id) order by m.id desc limit 1),
        'en', (select m.creado from public.chat_mensajes m where m.conv = c.id and privado.chat_visible(m.id, v.id) order by m.id desc limit 1),
        'no_leidos', (select count(*) from public.chat_mensajes m where m.conv = c.id and m.de <> v.id and privado.chat_visible(m.id, v.id)
                       and m.id > case when c.a = v.id then greatest(c.leido_a, c.borrado_a) else greatest(c.leido_b, c.borrado_b) end),
        'silenciada', case when c.a = v.id then c.silenciada_a else c.silenciada_b end,
        'fijada', case when c.a = v.id then c.fijada_a else c.fijada_b end,
        'archivada', case when c.a = v.id then c.archivada_a else c.archivada_b end,
        'no_leida', case when c.a = v.id then c.nol_a else c.nol_b end,
        'puede', privado.puede_escribir(o.id, v.id)) j
        from public.conversaciones c
        join public.usuarios o on o.id = case when c.a = v.id then c.b else c.a end
       where (c.a = v.id or c.b = v.id) and not o.suspendida
         and exists (select 1 from public.chat_mensajes m where m.conv = c.id and privado.chat_visible(m.id, v.id) and m.id > case when c.a = v.id then c.borrado_a else c.borrado_b end)
       order by 2 desc, c.ultimo desc limit 100) x), '[]'::jsonb));
end $$;

-- Fotos de perfil de otras cuentas (máximo 30 por llamada), solo de quienes tienen foto
create or replace function public.chat_avatares(p_token text, p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if p_ids is null or cardinality(p_ids) > 30 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
  return jsonb_build_object('ok', true, 'avatares', coalesce((
    select jsonb_agg(jsonb_build_object('id', u.id, 'av', md5(u.avatar), 'avatar', u.avatar))
      from public.usuarios u where u.id = any (p_ids) and u.avatar is not null and not u.suspendida), '[]'::jsonb));
end $$;

-- Buscar cuentas para empezar una conversación (por nombre o usuario; máximo 8)
create or replace function public.chat_buscar(p_token text, p_q text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; q text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  q := lower(btrim(regexp_replace(coalesce(p_q, ''), '[%_\\]', '', 'g')));
  if char_length(q) < 2 or char_length(q) > 30 then return jsonb_build_object('ok', true, 'usuarios', '[]'::jsonb); end if;
  return jsonb_build_object('ok', true, 'usuarios', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'usuario', t.usuario, 'av', t.av, 'puede', t.puede) order by t.nombre)
      from (select u.id, u.nombre, u.usuario, case when u.avatar is null then null else md5(u.avatar) end av, privado.puede_escribir(u.id, v.id) puede
              from public.usuarios u
             where u.id <> v.id and not u.suspendida and not privado.bloqueado_entre(u.id, v.id)
               and (lower(u.usuario) like q || '%' or lower(u.nombre) like '%' || q || '%')
             order by (lower(u.usuario) = q) desc, u.nombre limit 8) t), '[]'::jsonb));
end $$;

-- Mensajes de una conversación mía. p_desde = último id que ya tiene la página (0 = cargar los últimos 100).
-- «vivos» son los ids de los últimos 100 (para quitar los borrados), «meta» los cambios de esa ventana (editados y reacciones),
-- «visto» lo último que leyó la otra persona y «escribiendo» si ahora mismo está escribiendo. Al pedirlos quedan leídos.
create or replace function public.chat_mensajes(p_token text, p_conv uuid, p_desde bigint default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones; o public.usuarios; mx bigint; bo bigint; esc timestamptz;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into c from public.conversaciones where id = p_conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select * into o from public.usuarios where id = case when c.a = v.id then c.b else c.a end;
  bo := case when c.a = v.id then c.borrado_a else c.borrado_b end;
  esc := case when c.a = v.id then c.escribe_b else c.escribe_a end;
  select max(id) into mx from public.chat_mensajes where conv = c.id;
  update public.conversaciones set nol_a = case when a = v.id then false else nol_a end,
                                   nol_b = case when b = v.id then false else nol_b end
   where id = c.id and ((a = v.id and nol_a) or (b = v.id and nol_b));
  if mx is not null then
    update public.conversaciones set leido_a = greatest(leido_a, case when a = v.id then mx else 0 end),
                                     leido_b = greatest(leido_b, case when b = v.id then mx else 0 end)
     where id = c.id and ((a = v.id and leido_a < mx) or (b = v.id and leido_b < mx));
  end if;
  return jsonb_build_object('ok', true,
    'otro', jsonb_build_object('id', o.id, 'nombre', o.nombre, 'usuario', o.usuario, 'av', case when o.avatar is null then null else md5(o.avatar) end,
                               'estado', privado.chat_estado(o.id, v.id)),
    'puede', privado.puede_escribir(o.id, v.id),
    'visto', case when c.a = v.id then c.leido_b else c.leido_a end,
    'vacia', mx is null or mx <= bo,
    'completo', (select count(*) from public.chat_mensajes where conv = c.id and id > bo and privado.chat_visible(id, v.id)) <= 100,
    'escribiendo', esc is not null and esc > now() - interval '6 seconds',
    'silenciada', case when c.a = v.id then c.silenciada_a else c.silenciada_b end,
    'fijada', case when c.a = v.id then c.fijada_a else c.fijada_b end,
    'fijados', coalesce((select jsonb_agg(jsonb_build_object('id', fm.id, 'texto', left(fm.texto, 100), 'de', fm.de) order by f.creado desc)
                           from public.chat_fijados f join public.chat_mensajes fm on fm.id = f.msg
                          where f.conv = c.id and privado.chat_visible(fm.id, v.id)), '[]'::jsonb),
    'vivos', coalesce((select jsonb_agg(m.id order by m.id) from (select id from public.chat_mensajes where conv = c.id and id > bo and privado.chat_visible(id, v.id) order by id desc limit 100) m), '[]'::jsonb),
    'meta', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'texto', m.texto, 'ed', m.editado, 'rx', privado.chat_rx(m.id, v.id)) order by m.id)
                        from public.chat_mensajes m
                       where m.conv = c.id and m.id in (select id from public.chat_mensajes where conv = c.id and id > bo and privado.chat_visible(id, v.id) order by id desc limit 100)
                         and (m.editado is not null or exists (select 1 from public.chat_reacciones r where r.msg = m.id))), '[]'::jsonb),
    'mensajes', coalesce((select jsonb_agg(privado.chat_msg_json(m.id, v.id) order by m.id)
                            from (select id from public.chat_mensajes where conv = c.id and id > greatest(coalesce(p_desde, 0), bo) and privado.chat_visible(id, v.id)
                                   order by id desc limit 100) m), '[]'::jsonb));
end $$;

-- 50 mensajes anteriores a p_antes (para «ver anteriores» y para saltar a un resultado de la búsqueda)
create or replace function public.chat_antes(p_token text, p_conv uuid, p_antes bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones; bo bigint;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into c from public.conversaciones where id = p_conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  bo := case when c.a = v.id then c.borrado_a else c.borrado_b end;
  return jsonb_build_object('ok', true,
    'hay_mas', exists (select 1 from (select id from public.chat_mensajes where conv = c.id and id > bo and privado.chat_visible(id, v.id) and id < coalesce(p_antes, 0) order by id desc offset 50 limit 1) z),
    'mensajes', coalesce((select jsonb_agg(privado.chat_msg_json(m.id, v.id) order by m.id)
                            from (select id from public.chat_mensajes where conv = c.id and id > bo and privado.chat_visible(id, v.id) and id < coalesce(p_antes, 0) order by id desc limit 50) m), '[]'::jsonb));
end $$;

-- Buscar texto dentro de una conversación mía (máximo 30 resultados, los más recientes primero)
create or replace function public.chat_buscar_en(p_token text, p_conv uuid, p_q text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones; bo bigint; q text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into c from public.conversaciones where id = p_conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  q := btrim(coalesce(p_q, ''));
  if char_length(q) < 2 or char_length(q) > 50 then return jsonb_build_object('ok', true, 'resultados', '[]'::jsonb); end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  bo := case when c.a = v.id then c.borrado_a else c.borrado_b end;
  return jsonb_build_object('ok', true, 'resultados', coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'de', m.de, 'texto', left(m.texto, 140), 'creado', m.creado) order by m.id desc)
      from (select * from public.chat_mensajes where conv = c.id and id > bo and privado.chat_visible(id, v.id) and texto ilike '%' || q || '%' escape '\' order by id desc limit 30) m), '[]'::jsonb));
end $$;

-- «Escribiendo…»: la página lo avisa mientras escribes (caduca a los 6 s)
create or replace function public.chat_escribiendo(p_token text, p_conv uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  update public.conversaciones set escribe_a = case when a = v.id then now() else escribe_a end,
                                   escribe_b = case when b = v.id then now() else escribe_b end
   where id = p_conv and (a = v.id or b = v.id);
  return jsonb_build_object('ok', true);
end $$;

-- Enviar un mensaje a otra cuenta (crea la conversación si no existe); p_responde = id del mensaje al que responde
drop function if exists public.chat_enviar(text, uuid, text);
drop function if exists public.chat_enviar(text, uuid, text, bigint, boolean);
create or replace function public.chat_enviar(p_token text, p_dest uuid, p_texto text, p_responde bigint default null, p_reenviado boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; t text; c public.conversaciones; n bigint; x uuid; y uuid;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  t := btrim(regexp_replace(replace(coalesce(p_texto, ''), E'\r', ''), '[\x01-\x09\x0B-\x1F\x7F]', '', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'texto_vacio'); end if;
  if char_length(t) > 1000 then return jsonb_build_object('ok', false, 'error', 'texto_largo'); end if;
  if p_dest is null or p_dest = v.id or not exists (select 1 from public.usuarios where id = p_dest and not suspendida) then
    return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if not privado.puede_escribir(p_dest, v.id) then return jsonb_build_object('ok', false, 'error', 'no_puede'); end if;
  if (select count(*) from public.chat_mensajes where de = v.id and creado > now() - interval '60 seconds') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'rapido'); end if;
  x := least(v.id, p_dest); y := greatest(v.id, p_dest);
  select * into c from public.conversaciones where a = x and b = y;
  if c.id is null then
    if p_responde is not null then return jsonb_build_object('ok', false, 'error', 'responde'); end if;
    if (select count(*) from public.conversaciones where inicia = v.id and creado > now() - interval '1 hour') >= 10 then
      return jsonb_build_object('ok', false, 'error', 'limite_chats'); end if;
    insert into public.conversaciones (a, b, inicia) values (x, y, v.id) on conflict (a, b) do nothing;
    select * into c from public.conversaciones where a = x and b = y;
  end if;
  if p_responde is not null and not exists (select 1 from public.chat_mensajes where id = p_responde and conv = c.id) then
    return jsonb_build_object('ok', false, 'error', 'responde'); end if;
  insert into public.chat_mensajes (conv, de, texto, responde, reenviado) values (c.id, v.id, t, p_responde, coalesce(p_reenviado, false)) returning id into n;
  update public.conversaciones set ultimo = now(),
         leido_a = case when a = v.id then n else leido_a end,
         leido_b = case when b = v.id then n else leido_b end,
         escribe_a = case when a = v.id then null else escribe_a end,
         escribe_b = case when b = v.id then null else escribe_b end,
         archivada_a = false, archivada_b = false
   where id = c.id;
  -- se conservan los últimos 1000 mensajes de cada conversación
  delete from public.chat_mensajes where id in (select id from public.chat_mensajes where conv = c.id order by id desc offset 1000);
  return jsonb_build_object('ok', true, 'conv', c.id, 'id', n);
end $$;

-- Editar un mensaje propio (hasta 15 minutos después de enviarlo)
create or replace function public.chat_editar(p_token text, p_id bigint, p_texto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; m public.chat_mensajes; t text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into m from public.chat_mensajes where id = p_id;
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if m.de <> v.id then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  if m.creado < now() - interval '15 minutes' then return jsonb_build_object('ok', false, 'error', 'tiempo'); end if;
  t := btrim(regexp_replace(replace(coalesce(p_texto, ''), E'\r', ''), '[\x01-\x09\x0B-\x1F\x7F]', '', 'g'));
  if t = '' then return jsonb_build_object('ok', false, 'error', 'texto_vacio'); end if;
  if char_length(t) > 1000 then return jsonb_build_object('ok', false, 'error', 'texto_largo'); end if;
  if t <> m.texto then update public.chat_mensajes set texto = t, editado = now() where id = m.id; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Reaccionar con un emoji (repetir el mismo lo quita; otro distinto reemplaza al anterior)
create or replace function public.chat_reaccionar(p_token text, p_id bigint, p_emoji text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones; m public.chat_mensajes; previa text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into m from public.chat_mensajes where id = p_id;
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select * into c from public.conversaciones where id = m.conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if p_emoji is null or p_emoji not in ('👍', E'\u2764\uFE0F', '😂', '😮', '😢', '🙏') then
    return jsonb_build_object('ok', false, 'error', 'emoji'); end if;
  if privado.bloqueado_entre(c.a, c.b) then return jsonb_build_object('ok', false, 'error', 'no_puede'); end if;
  select emoji into previa from public.chat_reacciones where msg = m.id and usuario = v.id;
  if previa = p_emoji then
    delete from public.chat_reacciones where msg = m.id and usuario = v.id;
  else
    insert into public.chat_reacciones (msg, usuario, emoji) values (m.id, v.id, p_emoji)
      on conflict (msg, usuario) do update set emoji = excluded.emoji, creado = now();
  end if;
  return jsonb_build_object('ok', true, 'rx', privado.chat_rx(m.id, v.id));
end $$;

-- Silenciar (no cuenta en el contador) y fijar arriba (máximo 5). Null = no cambiar.
drop function if exists public.chat_ajustar(text, uuid, boolean, boolean, boolean, boolean);
create or replace function public.chat_ajustar(p_token text, p_conv uuid, p_silenciar boolean default null, p_fijar boolean default null,
                                               p_archivar boolean default null, p_no_leido boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into c from public.conversaciones where id = p_conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if p_fijar is true and not (case when c.a = v.id then c.fijada_a else c.fijada_b end) then
    if (select count(*) from public.conversaciones x where (x.a = v.id and x.fijada_a) or (x.b = v.id and x.fijada_b)) >= 5 then
      return jsonb_build_object('ok', false, 'error', 'limite_fijadas'); end if;
  end if;
  -- archivar la saca de las fijadas; fijar una archivada la devuelve a la lista
  update public.conversaciones set
    silenciada_a = case when a = v.id and p_silenciar is not null then p_silenciar else silenciada_a end,
    silenciada_b = case when b = v.id and p_silenciar is not null then p_silenciar else silenciada_b end,
    fijada_a = case when a = v.id then (case when p_archivar is true then false when p_fijar is not null then p_fijar else fijada_a end) else fijada_a end,
    fijada_b = case when b = v.id then (case when p_archivar is true then false when p_fijar is not null then p_fijar else fijada_b end) else fijada_b end,
    archivada_a = case when a = v.id then (case when p_fijar is true then false when p_archivar is not null then p_archivar else archivada_a end) else archivada_a end,
    archivada_b = case when b = v.id then (case when p_fijar is true then false when p_archivar is not null then p_archivar else archivada_b end) else archivada_b end,
    nol_a = case when a = v.id and p_no_leido is not null then p_no_leido else nol_a end,
    nol_b = case when b = v.id and p_no_leido is not null then p_no_leido else nol_b end
   where id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- Borrar un mensaje: el autor el suyo; la moderación (fundadores y @yauyo) cualquiera
create or replace function public.chat_borrar(p_token text, p_id bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; m public.chat_mensajes;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into m from public.chat_mensajes where id = p_id;
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if m.de <> v.id and not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  delete from public.chat_mensajes where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- Eliminar una conversación: solo desaparece para mí (la otra persona la conserva). Reaparece si llegan mensajes nuevos.
create or replace function public.chat_ocultar(p_token text, p_conv uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones; mx bigint;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into c from public.conversaciones where id = p_conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select coalesce(max(id), 0) into mx from public.chat_mensajes where conv = c.id;
  update public.conversaciones set borrado_a = case when a = v.id then mx else borrado_a end,
                                   borrado_b = case when b = v.id then mx else borrado_b end,
                                   fijada_a = case when a = v.id then false else fijada_a end,
                                   fijada_b = case when b = v.id then false else fijada_b end where id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- Mis amigos y mejores amigos (para escribirles de frente), mejores amigos primero
create or replace function public.chat_amigos(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  return jsonb_build_object('ok', true, 'amigos', coalesce((
    select jsonb_agg(jsonb_build_object('id', t.id, 'nombre', t.nombre, 'usuario', t.usuario, 'av', t.av, 'mejor', t.mejor, 'puede', t.puede, 'estado', t.estado) order by t.mejor desc, lower(t.nombre))
      from (select u.id, u.nombre, u.usuario, case when u.avatar is null then null else md5(u.avatar) end av, a.mejor, privado.puede_escribir(u.id, v.id) puede,
                   privado.chat_estado(u.id, v.id) estado
              from public.amistades a join public.usuarios u on u.id = a.amigo
             where a.usuario = v.id and not u.suspendida and not privado.bloqueado_entre(u.id, v.id)
             order by a.mejor desc, lower(u.nombre) limit 100) t), '[]'::jsonb));
end $$;

-- Datos básicos de una cuenta para abrir un chat desde su perfil
create or replace function public.chat_usuario(p_token text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; u public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into u from public.usuarios where id = p_id and not suspendida and id <> v.id;
  if u.id is null or privado.bloqueado_entre(u.id, v.id) then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  return jsonb_build_object('ok', true, 'usuario', jsonb_build_object('id', u.id, 'nombre', u.nombre, 'usuario', u.usuario,
    'av', case when u.avatar is null then null else md5(u.avatar) end, 'puede', privado.puede_escribir(u.id, v.id),
    'estado', privado.chat_estado(u.id, v.id)));
end $$;

-- Moderación (solo fundadores y @yauyo): todas las conversaciones y sus mensajes, sin marcarlos como leídos
create or replace function public.chat_mod_conversaciones(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  return jsonb_build_object('ok', true, 'conversaciones', coalesce((
    select jsonb_agg(x.j order by x.ultimo desc) from (
      select c.ultimo, jsonb_build_object('id', c.id, 'en', c.ultimo,
        'a', jsonb_build_object('id', ua.id, 'nombre', ua.nombre, 'usuario', ua.usuario),
        'b', jsonb_build_object('id', ub.id, 'nombre', ub.nombre, 'usuario', ub.usuario),
        'texto', (select left(m.texto, 80) from public.chat_mensajes m where m.conv = c.id order by m.id desc limit 1)) j
        from public.conversaciones c
        join public.usuarios ua on ua.id = c.a
        join public.usuarios ub on ub.id = c.b
       order by c.ultimo desc limit 200) x), '[]'::jsonb));
end $$;

create or replace function public.chat_mod_mensajes(p_token text, p_conv uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; c public.conversaciones; ua public.usuarios; ub public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  select * into c from public.conversaciones where id = p_conv;
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select * into ua from public.usuarios where id = c.a;
  select * into ub from public.usuarios where id = c.b;
  return jsonb_build_object('ok', true,
    'a', jsonb_build_object('id', ua.id, 'nombre', ua.nombre, 'usuario', ua.usuario),
    'b', jsonb_build_object('id', ub.id, 'nombre', ub.nombre, 'usuario', ub.usuario),
    'mensajes', coalesce((select jsonb_agg(privado.chat_msg_json(m.id, v.id) order by m.id)
                            from (select id from public.chat_mensajes where conv = c.id order by id desc limit 200) m), '[]'::jsonb));
end $$;


-- Fijar o desfijar un mensaje de la conversación (lo ven las dos personas; máximo 3)
create or replace function public.chat_fijar(p_token text, p_id bigint, p_fijar boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; m public.chat_mensajes; c public.conversaciones;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  select * into m from public.chat_mensajes where id = p_id;
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select * into c from public.conversaciones where id = m.conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if coalesce(p_fijar, false) then
    if not exists (select 1 from public.chat_fijados where msg = m.id) then
      if (select count(*) from public.chat_fijados where conv = c.id) >= 3 then
        return jsonb_build_object('ok', false, 'error', 'limite_fijados'); end if;
      insert into public.chat_fijados (msg, conv, por) values (m.id, c.id, v.id);
    end if;
  else
    delete from public.chat_fijados where msg = m.id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- «Eliminar para mí»: oculta mensajes (de la conversación en la que participo) solo para mí
create or replace function public.chat_ocultar_mensajes(p_token text, p_ids bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; k int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 100 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
  insert into public.chat_ocultos (msg, usuario)
    select m.id, v.id from public.chat_mensajes m join public.conversaciones c on c.id = m.conv
     where m.id = any (p_ids) and (c.a = v.id or c.b = v.id)
    on conflict do nothing;
  get diagnostics k = row_count;
  return jsonb_build_object('ok', true, 'n', k);
end $$;

-- «Eliminar para todos» varios mensajes: los propios (la moderación, cualquiera)
create or replace function public.chat_borrar_varios(p_token text, p_ids bigint[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; k int;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 100 then return jsonb_build_object('ok', false, 'error', 'limite'); end if;
  delete from public.chat_mensajes where id = any (p_ids) and (de = v.id or privado.puede_eventos(v.id));
  get diagnostics k = row_count;
  if k = 0 then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  return jsonb_build_object('ok', true, 'n', k);
end $$;

-- Reportar un mensaje de la otra persona (la moderación lo revisa)
create or replace function public.chat_reportar(p_token text, p_id bigint, p_motivo text, p_detalle text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; m public.chat_mensajes; c public.conversaciones; d text;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if p_motivo is null or p_motivo not in ('spam', 'acoso', 'inapropiado', 'otro') then return jsonb_build_object('ok', false, 'error', 'motivo'); end if;
  d := btrim(regexp_replace(coalesce(p_detalle, ''), '[\x00-\x1F\x7F]', ' ', 'g'));
  if char_length(d) > 200 then return jsonb_build_object('ok', false, 'error', 'detalle_largo'); end if;
  select * into m from public.chat_mensajes where id = p_id;
  if m.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  select * into c from public.conversaciones where id = m.conv and (a = v.id or b = v.id);
  if c.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  if m.de = v.id then return jsonb_build_object('ok', false, 'error', 'propio'); end if;
  if exists (select 1 from public.chat_reportes where msg = m.id and reporta = v.id) then
    return jsonb_build_object('ok', false, 'error', 'ya_reportado'); end if;
  if (select count(*) from public.chat_reportes where reporta = v.id and creado > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'error', 'limite_reportes'); end if;
  insert into public.chat_reportes (msg, conv, autor, reporta, motivo, detalle, texto) values (m.id, c.id, m.de, v.id, p_motivo, d, m.texto);
  return jsonb_build_object('ok', true);
end $$;

-- Moderación: reportes (pendientes primero) y resolverlos (opcionalmente borrando el mensaje)
create or replace function public.chat_mod_reportes(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  return jsonb_build_object('ok', true, 'reportes', coalesce((
    select jsonb_agg(x.j order by x.pend desc, x.creado desc) from (
      select r.creado, (r.estado = 'pendiente') pend, jsonb_build_object('id', r.id, 'msg', r.msg, 'conv', r.conv, 'motivo', r.motivo, 'detalle', r.detalle,
        'texto', r.texto, 'estado', r.estado, 'en', r.creado, 'existe', exists (select 1 from public.chat_mensajes m where m.id = r.msg),
        'autor', jsonb_build_object('id', ua.id, 'nombre', ua.nombre, 'usuario', ua.usuario),
        'reporta', jsonb_build_object('id', ur.id, 'nombre', ur.nombre, 'usuario', ur.usuario)) j
        from public.chat_reportes r join public.usuarios ua on ua.id = r.autor join public.usuarios ur on ur.id = r.reporta
       order by (r.estado = 'pendiente') desc, r.creado desc limit 100) x), '[]'::jsonb));
end $$;

create or replace function public.chat_mod_resolver(p_token text, p_id bigint, p_borrar boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.usuarios; r public.chat_reportes;
begin
  v := privado.usuario_de_token(p_token);
  if v.id is null then return jsonb_build_object('ok', false, 'error', 'sesion'); end if;
  if not privado.puede_eventos(v.id) then return jsonb_build_object('ok', false, 'error', 'no_autorizado'); end if;
  select * into r from public.chat_reportes where id = p_id;
  if r.id is null then return jsonb_build_object('ok', false, 'error', 'no_existe'); end if;
  update public.chat_reportes set estado = 'resuelto' where msg = r.msg;
  if coalesce(p_borrar, false) then delete from public.chat_mensajes where id = r.msg; end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function privado.chat_visible(bigint, uuid) from public, anon, authenticated;
revoke all on function privado.puede_escribir(uuid, uuid), privado.chat_no_leidos(uuid), privado.chat_estado(uuid, uuid),
  privado.chat_rx(bigint, uuid), privado.chat_msg_json(bigint, uuid) from public, anon, authenticated;
revoke all on function public.guardar_visibilidad_mensajes(text, text[]), public.chat_no_leidos(text), public.chat_conversaciones(text),
  public.chat_avatares(text, uuid[]), public.chat_buscar(text, text), public.chat_mensajes(text, uuid, bigint), public.chat_antes(text, uuid, bigint),
  public.chat_buscar_en(text, uuid, text), public.chat_escribiendo(text, uuid), public.chat_enviar(text, uuid, text, bigint, boolean),
  public.chat_editar(text, bigint, text), public.chat_reaccionar(text, bigint, text), public.chat_ajustar(text, uuid, boolean, boolean, boolean, boolean),
  public.chat_borrar(text, bigint), public.chat_ocultar(text, uuid), public.chat_amigos(text), public.chat_usuario(text, uuid),
  public.chat_mod_conversaciones(text), public.chat_mod_mensajes(text, uuid), public.chat_fijar(text, bigint, boolean), public.chat_ocultar_mensajes(text, bigint[]),
  public.chat_borrar_varios(text, bigint[]), public.chat_reportar(text, bigint, text, text), public.chat_mod_reportes(text), public.chat_mod_resolver(text, bigint, boolean) from public, anon, authenticated;
grant execute on function public.guardar_visibilidad_mensajes(text, text[]), public.chat_no_leidos(text), public.chat_conversaciones(text),
  public.chat_avatares(text, uuid[]), public.chat_buscar(text, text), public.chat_mensajes(text, uuid, bigint), public.chat_antes(text, uuid, bigint),
  public.chat_buscar_en(text, uuid, text), public.chat_escribiendo(text, uuid), public.chat_enviar(text, uuid, text, bigint, boolean),
  public.chat_editar(text, bigint, text), public.chat_reaccionar(text, bigint, text), public.chat_ajustar(text, uuid, boolean, boolean, boolean, boolean),
  public.chat_borrar(text, bigint), public.chat_ocultar(text, uuid), public.chat_amigos(text), public.chat_usuario(text, uuid),
  public.chat_mod_conversaciones(text), public.chat_mod_mensajes(text, uuid), public.chat_fijar(text, bigint, boolean), public.chat_ocultar_mensajes(text, bigint[]),
  public.chat_borrar_varios(text, bigint[]), public.chat_reportar(text, bigint, text, text), public.chat_mod_reportes(text), public.chat_mod_resolver(text, bigint, boolean) to anon, authenticated;
