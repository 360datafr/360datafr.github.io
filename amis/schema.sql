-- 360 data · Mes amis sur les pistes · base Supabase (région UE)
-- À coller dans Supabase > SQL Editor, une seule fois.
-- Principe : on ne voit la position que de ses amis acceptés, et seulement pendant la durée de partage choisie.
-- Les numéros de téléphone sont au format Supabase : chiffres sans « + » (ex. 33612345678).
-- Deux façons de se connecter : gratuite (connexion anonyme + lien d'invitation, le numéro sert seulement à être appelé)
-- ou par code SMS (numéro vérifié, invitation par numéro possible). Les deux marchent avec ce même fichier.

-- ---------- profils
create table public.profils (
  id uuid primary key references auth.users on delete cascade,
  prenom text not null check (char_length(prenom) between 1 and 30),
  couleur text not null default '#1d6fe0' check (couleur ~ '^#[0-9a-fA-F]{6}$'),
  tel text not null check (tel ~ '^\d{8,15}$'),   -- recopié du compte, pour que mes amis puissent m'appeler
  cree_le timestamptz not null default now()
);

-- ---------- demandes d'amitié (par numéro : l'ami n'a pas besoin d'avoir déjà un compte)
create table public.demandes (
  id bigint generated always as identity primary key,
  de uuid not null references auth.users on delete cascade,
  vers_tel text not null check (vers_tel ~ '^\d{8,15}$'),
  vers uuid references auth.users on delete cascade,      -- rempli à l'acceptation
  statut text not null default 'attente' check (statut in ('attente', 'acceptee')),
  cree_le timestamptz not null default now(),
  unique (de, vers_tel)
);
create index on public.demandes (vers_tel) where statut = 'attente';
create index on public.demandes (vers) where statut = 'acceptee';

-- deux personnes sont amies si une demande entre elles a été acceptée
create or replace function public.sont_amis(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from demandes
                 where statut = 'acceptee' and ((de = a and vers = b) or (de = b and vers = a)));
$$;

-- ---------- positions (une ligne par personne, écrasée à chaque envoi)
create table public.positions (
  id uuid primary key references auth.users on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  precision_m real,
  station text,
  maj timestamptz not null default now(),
  partage_jusqua timestamptz not null
);

-- ---------- règles d'accès (RLS) : rien n'est lisible sans règle
alter table public.profils enable row level security;
alter table public.demandes enable row level security;
alter table public.positions enable row level security;

create policy "mon profil et ceux de mes amis" on public.profils for select
  using (id = auth.uid() or public.sont_amis(auth.uid(), id)
         -- le prénom de qui m'invite, pour que je sache qui accepter
         or exists (select 1 from public.demandes d where d.de = profils.id and d.statut = 'attente'
                    and d.vers_tel = auth.jwt() ->> 'phone'));
create policy "je crée mon profil" on public.profils for insert
  with check (id = auth.uid() and (coalesce(auth.jwt() ->> 'phone', '') = '' or tel = auth.jwt() ->> 'phone'));
create policy "je modifie mon profil" on public.profils for update
  using (id = auth.uid()) with check (id = auth.uid() and (coalesce(auth.jwt() ->> 'phone', '') = '' or tel = auth.jwt() ->> 'phone'));

create policy "mes demandes, envoyées ou reçues" on public.demandes for select
  using (de = auth.uid() or vers = auth.uid() or vers_tel = auth.jwt() ->> 'phone');
create policy "j'annule ou je refuse" on public.demandes for delete
  using (de = auth.uid() or vers = auth.uid() or vers_tel = auth.jwt() ->> 'phone');
-- pas d'insert ni d'update direct : on passe par inviter() et accepter()

create policy "ma position, et celle de mes amis qui partagent" on public.positions for select
  using (id = auth.uid() or (public.sont_amis(auth.uid(), id) and partage_jusqua > now()));
create policy "j'envoie ma position" on public.positions for insert
  with check (id = auth.uid() and partage_jusqua <= now() + interval '24 hours');
create policy "je mets à jour ma position" on public.positions for update
  using (id = auth.uid()) with check (id = auth.uid() and partage_jusqua <= now() + interval '24 hours');
create policy "j'arrête de partager" on public.positions for delete using (id = auth.uid());

-- ---------- actions
-- inviter un numéro : ne dit jamais si ce numéro a un compte (pas de recherche de numéros possible)
create or replace function public.inviter(tel text) returns void
language plpgsql security definer set search_path = public as $$
declare t text := regexp_replace(tel, '\D', '', 'g');
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  -- tous les pays : l'appli envoie le numéro international complet (indicatif compris, ex. 34612345678)
  if t like '00%' then t := substr(t, 3); end if;
  if t !~ '^[1-9]\d{7,14}$' then raise exception 'numéro invalide : indicatif du pays requis'; end if;
  if t = auth.jwt() ->> 'phone' then raise exception 'c''est ton numéro'; end if;
  if (select count(*) from demandes where de = auth.uid() and cree_le > now() - interval '1 day') >= 20 then
    raise exception 'trop d''invitations aujourd''hui';
  end if;
  insert into demandes (de, vers_tel) values (auth.uid(), t) on conflict do nothing;
end $$;

-- accepter une demande reçue sur son propre numéro
create or replace function public.accepter(demande bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  update demandes set statut = 'acceptee', vers = auth.uid()
   where id = demande and statut = 'attente' and vers_tel = auth.jwt() ->> 'phone';
  if not found then raise exception 'demande introuvable'; end if;
end $$;

-- ---------- invitations par lien (gratuit, sans SMS) : un lien valable 7 jours, qu'on peut envoyer à tout un groupe
create table public.invitations (
  code text primary key default replace(gen_random_uuid()::text, '-', ''),
  de uuid not null references auth.users on delete cascade,
  cree_le timestamptz not null default now()
);
alter table public.invitations enable row level security;   -- aucune lecture directe : on passe par les fonctions

create or replace function public.creer_invitation() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  if (select count(*) from invitations where de = auth.uid() and cree_le > now() - interval '1 day') >= 20 then
    raise exception 'trop d''invitations aujourd''hui';
  end if;
  insert into invitations (de) values (auth.uid()) returning code into c;
  return c;
end $$;

-- ouvrir le lien d'un ami : on devient amis tout de suite (avoir le lien vaut accord de celui qui l'a envoyé)
create or replace function public.rejoindre(code text) returns text
language plpgsql security definer set search_path = public as $$
declare qui uuid; mon_tel text;
begin
  if auth.uid() is null then raise exception 'connexion requise'; end if;
  select de into qui from invitations i where i.code = rejoindre.code and i.cree_le > now() - interval '7 days';
  if qui is null then raise exception 'lien d''invitation expiré ou inconnu'; end if;
  if qui = auth.uid() then raise exception 'c''est ton propre lien : envoie-le à tes amis'; end if;
  select tel into mon_tel from profils where id = auth.uid();
  if mon_tel is null then raise exception 'crée d''abord ton profil'; end if;
  if not sont_amis(auth.uid(), qui) then
    delete from demandes where de = qui and vers_tel = mon_tel;
    insert into demandes (de, vers_tel, vers, statut) values (qui, mon_tel, auth.uid(), 'acceptee');
  end if;
  return (select prenom from profils where id = qui);
end $$;

-- retirer un ami : supprime le lien dans les deux sens
create or replace function public.retirer(ami uuid) returns void
language sql security definer set search_path = public as $$
  delete from demandes where statut = 'acceptee'
     and ((de = auth.uid() and vers = ami) or (de = ami and vers = auth.uid()));
$$;

-- supprimer son compte et tout ce qui va avec (profil, demandes, position : en cascade)
create or replace function public.supprimer_mon_compte() returns void
language sql security definer set search_path = public, auth as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.inviter(text), public.accepter(bigint), public.retirer(uuid), public.supprimer_mon_compte(), public.creer_invitation(), public.rejoindre(text) from public, anon;
grant execute on function public.inviter(text), public.accepter(bigint), public.retirer(uuid), public.supprimer_mon_compte(), public.creer_invitation(), public.rejoindre(text) to authenticated;
revoke all on function public.sont_amis(uuid, uuid) from public, anon;
grant execute on function public.sont_amis(uuid, uuid) to authenticated;

-- ---------- temps réel : les amis reçoivent les positions dès qu'elles changent (les règles ci-dessus s'appliquent)
alter publication supabase_realtime add table public.positions;

-- ---------- ménage automatique (extension pg_cron, à activer dans Database > Extensions)
-- positions effacées 24 h après le dernier envoi, demandes sans réponse effacées après 30 jours
select cron.schedule('amis-menage', '17 * * * *', $$
  delete from public.positions where maj < now() - interval '24 hours' or partage_jusqua < now() - interval '1 hour';
  delete from public.demandes where statut = 'attente' and cree_le < now() - interval '30 days';
  delete from public.invitations where cree_le < now() - interval '7 days';
$$);
