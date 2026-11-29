-- ============================================================
-- Migración 008: link de registro para capitanes (sin cuenta).
-- Cada equipo puede tener un link secreto (myligateocal.com/#/registro/CODIGO) con el que el capitán:
--   * da de alta jugadores nuevos (entran "por revisar" y con el registro pendiente de pago),
--   * ve la lista de sus jugadores activos,
--   * reporta bajas (el administrador las aprueba o rechaza),
--   * descarga la credencial de cada jugador UNA sola vez (reposición).
-- Todo pasa por funciones que revisan el código del link; el capitán no puede leer ni cambiar nada más.
-- Pega todo en Supabase > SQL Editor > New query > Run (una sola vez). No borra datos.
-- ============================================================

-- Jugadores: alta por el capitán pendiente de revisión y descargas de credencial hechas por el capitán.
alter table jugadores add column if not exists por_revisar boolean not null default false;
alter table jugadores add column if not exists alta_capitan boolean not null default false;
alter table jugadores add column if not exists cred_descargas int not null default 0;

-- Links por equipo (privados: solo administrador).
create table if not exists equipo_links (
  id uuid primary key default gen_random_uuid(),
  equipo_id uuid not null unique references equipos(id) on delete cascade,
  token text not null unique,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table equipo_links enable row level security;
drop policy if exists "admin" on equipo_links;
create policy "admin" on equipo_links for all to authenticated using (es_admin()) with check (es_admin());

-- Solicitudes de baja que manda el capitán.
create table if not exists bajas (
  id uuid primary key default gen_random_uuid(),
  jugador_id uuid not null references jugadores(id) on delete cascade,
  equipo_id uuid not null references equipos(id) on delete cascade,
  motivo text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  created_at timestamptz not null default now()
);
create index if not exists bajas_equipo_idx on bajas(equipo_id);
alter table bajas enable row level security;
drop policy if exists "mesa lee" on bajas;
create policy "mesa lee" on bajas for select to authenticated using (tiene_rol(array['finanzas', 'captura']));
drop policy if exists "admin escribe" on bajas;
create policy "admin escribe" on bajas for all to authenticated using (es_admin()) with check (es_admin());

-- ---------- Funciones del link (las puede usar cualquiera que tenga el código) ----------
create or replace function link_equipo(t text) returns uuid
language sql stable security definer set search_path = public as $$
  select equipo_id from equipo_links where token = t and activo and length(coalesce(t, '')) >= 10;
$$;

-- Datos de la página del link: equipo, torneo y jugadores (sin CURP, fechas ni montos).
create or replace function link_info(t text) returns json
language plpgsql stable security definer set search_path = public as $$
declare eq uuid := link_equipo(t);
begin
  if eq is null then return null; end if;
  return (select json_build_object(
    'equipo', json_build_object('id', e.id, 'nombre', e.nombre),
    'torneo', json_build_object('id', tr.id, 'nombre', tr.nombre, 'categoria', tr.categoria, 'temporada', tr.temporada, 'cuota_registro', tr.cuota_registro),
    'jugadores', coalesce((select json_agg(json_build_object(
        'id', j.id, 'nombre', j.nombre, 'numero', j.numero, 'por_revisar', j.por_revisar, 'cred_descargas', j.cred_descargas,
        'registro_pagado', exists (select 1 from pagos g where g.jugador_id = j.id and g.concepto = 'registro' and g.pagado),
        'baja_pendiente', exists (select 1 from bajas b where b.jugador_id = j.id and b.estado = 'pendiente'))
      order by j.numero nulls last, j.nombre)
      from jugadores j where j.equipo_id = e.id and j.activo), '[]'::json))
    from equipos e join torneos tr on tr.id = e.torneo_id where e.id = eq);
end $$;

-- Alta de jugador por el capitán: entra "por revisar" y con el cargo de registro pendiente.
create or replace function link_agregar(t text, p_nombre text, p_numero int, p_fecha date, p_curp text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare eq uuid := link_equipo(t); nid uuid; cuota numeric;
begin
  if eq is null then raise exception 'El link no es válido o ya está apagado.'; end if;
  p_nombre := btrim(coalesce(p_nombre, ''));
  if length(p_nombre) < 5 or length(p_nombre) > 80 then raise exception 'Escribe el nombre completo.'; end if;
  if p_fecha is null or p_fecha > current_date or p_fecha < date '1990-01-01' then raise exception 'Fecha de nacimiento no válida.'; end if;
  if length(coalesce(p_curp, '')) > 18 then raise exception 'La CURP tiene 18 caracteres.'; end if;
  if p_numero is not null and (p_numero < 0 or p_numero > 999) then raise exception 'Número no válido.'; end if;
  if (select count(*) from jugadores where equipo_id = eq and por_revisar) >= 30 then
    raise exception 'Hay demasiados jugadores por revisar. Espera a que la mesa los revise.'; end if;
  if exists (select 1 from jugadores where equipo_id = eq and activo and lower(nombre) = lower(p_nombre)) then
    raise exception 'Ese jugador ya está registrado en el equipo.'; end if;
  insert into jugadores (equipo_id, nombre, numero, activo, por_revisar, alta_capitan)
    values (eq, p_nombre, p_numero, true, true, true) returning id into nid;
  insert into jugadores_privado (id, curp, fecha_nac) values (nid, nullif(upper(btrim(coalesce(p_curp, ''))), ''), p_fecha)
    on conflict (id) do update set curp = excluded.curp, fecha_nac = excluded.fecha_nac;
  select tr.cuota_registro into cuota from equipos e join torneos tr on tr.id = e.torneo_id where e.id = eq;
  insert into pagos (jugador_id, concepto, monto, pagado, notas) values (nid, 'registro', coalesce(cuota, 50), false, 'Alta por link del capitán');
  return nid;
end $$;

-- Reporte de baja: queda pendiente hasta que el administrador lo apruebe.
create or replace function link_baja(t text, p_jugador uuid, p_motivo text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare eq uuid := link_equipo(t); nid uuid;
begin
  if eq is null then raise exception 'El link no es válido o ya está apagado.'; end if;
  if not exists (select 1 from jugadores where id = p_jugador and equipo_id = eq and activo) then raise exception 'Jugador no encontrado.'; end if;
  if exists (select 1 from bajas where jugador_id = p_jugador and estado = 'pendiente') then raise exception 'Ya se reportó la baja de este jugador.'; end if;
  insert into bajas (jugador_id, equipo_id, motivo) values (p_jugador, eq, left(btrim(coalesce(p_motivo, '')), 300)) returning id into nid;
  return nid;
end $$;

-- Credencial: el capitán la puede descargar UNA vez por jugador. Devuelve el código del QR y el folio.
create or replace function link_credencial(t text, p_jugador uuid) returns json
language plpgsql volatile security definer set search_path = public as $$
declare eq uuid := link_equipo(t); j jugadores; tok text; f date; fol int;
begin
  if eq is null then raise exception 'El link no es válido o ya está apagado.'; end if;
  select * into j from jugadores where id = p_jugador and equipo_id = eq and activo;
  if j.id is null then raise exception 'Jugador no encontrado.'; end if;
  if j.cred_descargas >= 1 then raise exception 'La credencial de este jugador ya se descargó. Para otra reposición pídela a la mesa.'; end if;
  fol := j.folio;
  if fol is null then
    select coalesce(max(folio), 0) + 1 into fol from jugadores;
    update jugadores set folio = fol where id = j.id;
  end if;
  insert into jugadores_privado (id) values (j.id) on conflict (id) do nothing;
  update jugadores_privado set token = substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) where id = j.id and token is null;
  select token, fecha_nac into tok, f from jugadores_privado where id = j.id;
  update jugadores set cred_descargas = cred_descargas + 1 where id = j.id;
  return json_build_object('token', tok, 'folio', fol, 'diecisiete', coalesce(date_part('year', age(f)) >= 17, false));
end $$;

grant execute on function link_info(text) to anon, authenticated;
grant execute on function link_agregar(text, text, int, date, text) to anon, authenticated;
grant execute on function link_baja(text, uuid, text) to anon, authenticated;
grant execute on function link_credencial(text, uuid) to anon, authenticated;
revoke execute on function link_equipo(text) from anon, authenticated, public;
