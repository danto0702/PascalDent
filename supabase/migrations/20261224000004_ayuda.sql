begin;

-- Ayuda: qué tutoriales terminó cada persona y qué dudas se quedaron sin respuesta.
-- No llevan clínica: el avance es de la persona, y a la plataforma solo le interesa la duda y la pantalla, no quién la escribió.
create table pascaldent.help_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  guia text not null check (guia ~ '^[a-z][a-z0-9-]{1,39}$'),
  terminada_en timestamptz not null default now(),
  primary key (user_id, guia)
);
create table pascaldent.help_questions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  rol text,
  pantalla text not null check (char_length(pantalla) <= 80),
  texto text not null check (char_length(btrim(texto)) between 2 and 200),
  -- sin_respuesta: Flor no supo. no_sirvio: respondió, pero la persona dijo que no le sirvió (respuesta = cuál).
  motivo text not null check (motivo in ('sin_respuesta', 'no_sirvio')),
  respuesta text check (respuesta ~ '^[a-z][a-z0-9-]{1,39}$'),
  created_at timestamptz not null default now(),
  revisada_en timestamptz
);
create index help_questions_pendientes on pascaldent.help_questions (created_at desc) where revisada_en is null;
create index help_questions_usuario on pascaldent.help_questions (user_id, created_at desc);

alter table pascaldent.help_progress enable row level security;
alter table pascaldent.help_progress force row level security;
alter table pascaldent.help_questions enable row level security;
alter table pascaldent.help_questions force row level security;
revoke all on pascaldent.help_progress, pascaldent.help_questions from anon, authenticated;
grant select, insert on pascaldent.help_progress to authenticated;
grant select on pascaldent.help_questions to authenticated;
create policy help_progress_select on pascaldent.help_progress for select to authenticated using (user_id = (select auth.uid()));
create policy help_progress_insert on pascaldent.help_progress for insert to authenticated with check (user_id = (select auth.uid()));
create policy help_questions_select on pascaldent.help_questions for select to authenticated using ((select pascaldent.is_platform_admin()));

-- Guarda una duda. La base vuelve a tapar números largos y correos, y pone un tope por persona y día.
create function pascaldent.log_help_question(p_texto text, p_pantalla text, p_motivo text, p_respuesta text default null) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
declare v_texto text;
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  if (select count(*) from pascaldent.help_questions where user_id = auth.uid() and created_at > now() - interval '1 day') >= 40 then return; end if;
  v_texto := regexp_replace(coalesce(p_texto, ''), '\S+@\S+', '[correo]', 'g');
  v_texto := left(btrim(regexp_replace(v_texto, '\d([\s.-]?\d){4,}', '[número]', 'g')), 200);
  insert into pascaldent.help_questions (user_id, rol, pantalla, texto, motivo, respuesta)
  values (auth.uid(), (select r.code from pascaldent.profiles p join pascaldent.roles r on r.id = p.role_id where p.user_id = auth.uid()),
          left(regexp_replace(coalesce(p_pantalla, ''), '[0-9a-f]{8}-[0-9a-f-]{27}', '…', 'g'), 80), v_texto, p_motivo, p_respuesta);
end $$;
revoke all on function pascaldent.log_help_question(text, text, text, text) from public, anon;
grant execute on function pascaldent.log_help_question(text, text, text, text) to authenticated;

-- El super administrador marca como revisadas todas las que dicen lo mismo.
create function pascaldent.review_help_questions(p_ids uuid[]) returns void
language plpgsql security definer set search_path = pascaldent, pg_temp as $$
begin
  if not pascaldent.is_platform_admin() then raise exception 'solo la plataforma' using errcode = '42501'; end if;
  update pascaldent.help_questions set revisada_en = now() where id = any(p_ids) and revisada_en is null;
end $$;
revoke all on function pascaldent.review_help_questions(uuid[]) from public, anon;
grant execute on function pascaldent.review_help_questions(uuid[]) to authenticated;

commit;
