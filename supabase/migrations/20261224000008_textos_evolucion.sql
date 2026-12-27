begin;

-- Textos listos para la evolución: cada profesional guarda los suyos. Son redacciones para reutilizar, no historia clínica:
-- no apuntan a ningún paciente, solo los ve quien los creó y los puede borrar.
create table pascaldent.evolution_snippets (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default pascaldent.current_clinic_id() references pascaldent.clinics(id),
  user_id uuid not null default auth.uid(),
  titulo text not null check (char_length(btrim(titulo)) between 2 and 60),
  formato text not null check (formato in ('soap', 'libre')),
  subjetivo text not null default '' check (char_length(subjetivo) <= 4000),
  objetivo text not null default '' check (char_length(objetivo) <= 4000),
  analisis text not null default '' check (char_length(analisis) <= 4000),
  plan_manejo text not null default '' check (char_length(plan_manejo) <= 4000),
  nota_libre text not null default '' check (char_length(nota_libre) <= 4000),
  created_at timestamptz not null default clock_timestamp(),
  check (btrim(subjetivo || objetivo || analisis || plan_manejo || nota_libre) <> '')
);
create unique index evolution_snippets_titulo_uidx on pascaldent.evolution_snippets (clinic_id, user_id, lower(btrim(titulo)));

alter table pascaldent.evolution_snippets enable row level security;
alter table pascaldent.evolution_snippets force row level security;
revoke all on pascaldent.evolution_snippets from anon, authenticated;
grant select, insert, delete on pascaldent.evolution_snippets to authenticated;
create policy evolution_snippets_select on pascaldent.evolution_snippets for select to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and user_id = (select auth.uid()));
create policy evolution_snippets_insert on pascaldent.evolution_snippets for insert to authenticated
  with check (clinic_id = (select pascaldent.current_clinic_id()) and user_id = (select auth.uid()) and (select pascaldent.can_write_history())
    and (select pascaldent.feature_enabled(clinic_id, (select auth.uid()), 'evoluciones')));
create policy evolution_snippets_delete on pascaldent.evolution_snippets for delete to authenticated
  using (clinic_id = (select pascaldent.current_clinic_id()) and user_id = (select auth.uid()));
create trigger aa_solo_consulta before insert or update or delete on pascaldent.evolution_snippets
  for each statement execute function pascaldent.solo_consulta_guard();

create function pascaldent.evolution_snippets_tope() returns trigger
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if (select count(*) from pascaldent.evolution_snippets where user_id = new.user_id and clinic_id = new.clinic_id) >= 40 then
    raise exception 'máximo 40 textos por persona' using errcode = '23514', hint = 'tope_textos';
  end if;
  return new;
end $$;
revoke all on function pascaldent.evolution_snippets_tope() from public, anon, authenticated;
create trigger evolution_snippets_tope before insert on pascaldent.evolution_snippets
  for each row execute function pascaldent.evolution_snippets_tope();

commit;
