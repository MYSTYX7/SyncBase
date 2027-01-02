create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80)
);
create table memberships (
  org_id uuid references organizations on delete cascade,
  user_id uuid references auth.users on delete cascade,
  email text not null,
  role text not null check (role in ('admin','pm','engineer','viewer')),
  primary key (org_id, user_id)
);
create table invites (
  org_id uuid references organizations on delete cascade,
  email text not null,
  role text not null check (role in ('admin','pm','engineer','viewer')),
  primary key (org_id, email)
);
create table repositories (
  org_id uuid references organizations on delete cascade,
  github_id bigint not null,
  installation_id bigint not null,
  full_name text not null,
  primary key (org_id, github_id)
);
create table commits (
  org_id uuid, github_id bigint, sha text,
  message text not null, author text, committed_at timestamptz not null,
  branch text not null, feature_ref text,
  primary key (org_id, github_id, sha),
  foreign key (org_id, github_id) references repositories on delete cascade
);
create table pull_requests (
  org_id uuid, github_id bigint, number int,
  title text not null, summary text, state text not null,
  branch text not null, feature_ref text,
  primary key (org_id, github_id, number),
  foreign key (org_id, github_id) references repositories on delete cascade
);

-- Members can read their own organization's data. Only the server writes.
create function is_member(o uuid) returns boolean
language sql security definer stable set search_path = public as
$$ select exists (select 1 from memberships where org_id = o and user_id = auth.uid()) $$;

alter table organizations enable row level security;
alter table memberships enable row level security;
alter table invites enable row level security;
alter table repositories enable row level security;
alter table commits enable row level security;
alter table pull_requests enable row level security;

create policy r on organizations for select using (is_member(id));
create policy r on memberships for select using (is_member(org_id));
create policy r on invites for select using (is_member(org_id));
create policy r on repositories for select using (is_member(org_id));
create policy r on commits for select using (is_member(org_id));
create policy r on pull_requests for select using (is_member(org_id));

grant select on organizations, memberships, invites, repositories, commits, pull_requests to authenticated;
grant all on organizations, memberships, invites, repositories, commits, pull_requests to service_role;
