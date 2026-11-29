-- ============================================================
-- Migración 009: en el link del capitán la CURP es obligatoria y se valida.
-- Revisa formato, clave de estado, dígito verificador oficial (RENAPO), que la fecha de nacimiento
-- coincida con la CURP y que la CURP no esté ya registrada con otro jugador activo de la liga.
-- Pega todo en Supabase > SQL Editor > New query > Run (una sola vez). No borra datos.
-- ============================================================

create or replace function curp_ok(c text) returns boolean
language plpgsql immutable set search_path = public as $$
declare dic text := '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'; s int := 0; i int;
begin
  if c is null or c !~ '^[A-Z]{4}[0-9]{6}[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[A-Z]{3}[0-9A-Z][0-9]$' then
    return false;
  end if;
  for i in 1..17 loop s := s + (strpos(dic, substr(c, i, 1)) - 1) * (19 - i); end loop;
  return (10 - s % 10) % 10 = substr(c, 18, 1)::int;
end $$;

-- Fecha que trae la CURP (el carácter 17 es dígito antes del 2000 y letra del 2000 en adelante).
create or replace function curp_fecha(c text) returns date
language plpgsql immutable set search_path = public as $$
begin
  return make_date((case when substr(c, 17, 1) ~ '[0-9]' then 1900 else 2000 end) + substr(c, 5, 2)::int,
                   substr(c, 7, 2)::int, substr(c, 9, 2)::int);
exception when others then return null;
end $$;

create or replace function link_agregar(t text, p_nombre text, p_numero int, p_fecha date, p_curp text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare eq uuid := link_equipo(t); nid uuid; cuota numeric; c text := upper(btrim(coalesce(p_curp, '')));
begin
  if eq is null then raise exception 'El link no es válido o ya está apagado.'; end if;
  p_nombre := btrim(coalesce(p_nombre, ''));
  if length(p_nombre) < 5 or length(p_nombre) > 80 then raise exception 'Escribe el nombre completo.'; end if;
  if not curp_ok(c) then raise exception 'La CURP no es válida. Revisa que esté bien escrita.'; end if;
  if p_fecha is null or curp_fecha(c) is distinct from p_fecha then raise exception 'La fecha de nacimiento no coincide con la CURP.'; end if;
  if p_fecha > current_date or p_fecha < date '1990-01-01' then raise exception 'Fecha de nacimiento no válida.'; end if;
  if p_numero is not null and (p_numero < 0 or p_numero > 999) then raise exception 'Número no válido.'; end if;
  if exists (select 1 from jugadores_privado p join jugadores j on j.id = p.id where upper(p.curp) = c and j.activo) then
    raise exception 'Esa CURP ya está registrada con otro jugador de la liga.'; end if;
  if (select count(*) from jugadores where equipo_id = eq and por_revisar) >= 30 then
    raise exception 'Hay demasiados jugadores por revisar. Espera a que la mesa los revise.'; end if;
  if exists (select 1 from jugadores where equipo_id = eq and activo and lower(nombre) = lower(p_nombre)) then
    raise exception 'Ese jugador ya está registrado en el equipo.'; end if;
  insert into jugadores (equipo_id, nombre, numero, activo, por_revisar, alta_capitan)
    values (eq, p_nombre, p_numero, true, true, true) returning id into nid;
  insert into jugadores_privado (id, curp, fecha_nac) values (nid, c, p_fecha)
    on conflict (id) do update set curp = excluded.curp, fecha_nac = excluded.fecha_nac;
  select tr.cuota_registro into cuota from equipos e join torneos tr on tr.id = e.torneo_id where e.id = eq;
  insert into pagos (jugador_id, concepto, monto, pagado, notas) values (nid, 'registro', coalesce(cuota, 50), false, 'Alta por link del capitán');
  return nid;
end $$;
grant execute on function link_agregar(text, text, int, date, text) to anon, authenticated;
