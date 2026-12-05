-- ============================================================
-- Migración 010: penales en los empates
-- Todos los empates (varonil y femenil) se definen en penales:
-- el ganador de la tanda suma 2 puntos y el perdedor 1 punto.
-- Los goles de penal NO cuentan para goles a favor/en contra ni goleo.
-- Pega esto en Supabase > SQL Editor > New query > Run (una sola vez).
-- No toca ningún partido existente: las columnas quedan vacías.
-- ============================================================

alter table partidos add column if not exists penales_local int check (penales_local is null or penales_local >= 0);
alter table partidos add column if not exists penales_visita int check (penales_visita is null or penales_visita >= 0);

comment on column partidos.penales_local is 'Goles en la tanda de penales del local (solo si el partido terminó empatado)';
comment on column partidos.penales_visita is 'Goles en la tanda de penales del visitante (solo si el partido terminó empatado)';
