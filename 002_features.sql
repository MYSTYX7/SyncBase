create table features (
  org_id uuid references organizations on delete cascade,
  num int not null,
  title text not null check (length(title) between 1 and 120),
  description text not null default '',
  primary key (org_id, num)
);
create table comments (
  id bigint generated always as identity primary key,
  org_id uuid not null, feature_num int not null,
  author text not null,
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key (org_id, feature_num) references features on delete cascade
);

alter table features enable row level security;
alter table comments enable row level security;
create policy r on features for select using (is_member(org_id));
create policy r on comments for select using (is_member(org_id));

grant select on features, comments to authenticated;
grant all on features, comments to service_role;
