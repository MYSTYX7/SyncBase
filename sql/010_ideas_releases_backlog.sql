-- Idea inbox
create table ideas (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations on delete cascade,
  title text not null check (length(title) between 1 and 120),
  description text not null default '',
  source text not null default '',
  impact int not null default 3 check (impact between 1 and 5),
  effort int not null default 3 check (effort between 1 and 5),
  status text not null default 'new' check (status in ('new','planned','declined')),
  author text not null,
  github_id bigint,
  feature_num int,
  created_at timestamptz not null default now()
);
create table idea_votes (
  idea_id bigint references ideas on delete cascade,
  org_id uuid not null,
  user_id uuid references auth.users on delete cascade,
  primary key (idea_id, user_id)
);

-- Releases and the shared roadmap
create table releases (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations on delete cascade,
  github_id bigint not null,
  version text not null check (length(version) between 1 and 30),
  title text not null default '',
  notes text not null default '',
  released_on date,
  created_at timestamptz not null default now()
);
create table shares (
  org_id uuid references organizations on delete cascade,
  github_id bigint not null,
  token uuid not null default gen_random_uuid() unique,
  primary key (org_id, github_id)
);

-- Backlog order, labels and saved views
alter table features add column rank int;
alter table features add column labels text[] not null default '{}';
alter table features add column release_id bigint references releases on delete set null;

create table saved_views (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations on delete cascade,
  github_id bigint not null,
  user_id uuid not null references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 40),
  query text not null
);

alter table ideas enable row level security;
alter table idea_votes enable row level security;
alter table releases enable row level security;
alter table shares enable row level security;
alter table saved_views enable row level security;
create policy r on ideas for select using (is_member(org_id));
create policy r on idea_votes for select using (is_member(org_id));
create policy r on releases for select using (is_member(org_id));
create policy r on shares for select using (is_member(org_id));
create policy r on saved_views for select using (user_id = auth.uid() and is_member(org_id));
grant select on ideas, idea_votes, releases, shares, saved_views to authenticated;
grant all on ideas, idea_votes, releases, shares, saved_views to service_role;
