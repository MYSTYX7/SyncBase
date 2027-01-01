-- Unread updates and email alerts
alter table events add column actor text;
alter table memberships add column email_alerts boolean not null default true;

create table seen (
  org_id uuid references organizations on delete cascade,
  github_id bigint not null,
  user_id uuid references auth.users on delete cascade,
  seen_at timestamptz not null default now(),
  primary key (org_id, github_id, user_id)
);
alter table seen enable row level security;
create policy r on seen for select using (user_id = auth.uid() and is_member(org_id));
grant select on seen to authenticated;
grant all on seen to service_role;

-- Milestones
create table milestones (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations on delete cascade,
  github_id bigint not null,
  title text not null check (length(title) between 1 and 80),
  due date
);
alter table milestones enable row level security;
create policy r on milestones for select using (is_member(org_id));
grant select on milestones to authenticated;
grant all on milestones to service_role;

alter table features add column milestone_id bigint references milestones on delete set null;
