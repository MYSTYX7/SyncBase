create table events (
  org_id uuid references organizations on delete cascade,
  github_id bigint not null,
  key text not null,
  feature_num int,
  message text not null,
  created_at timestamptz not null default now(),
  primary key (org_id, github_id, key)
);
alter table events enable row level security;
create policy r on events for select using (is_member(org_id));
grant select on events to authenticated;
grant all on events to service_role;
