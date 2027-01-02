create table sprints (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations on delete cascade,
  github_id bigint not null,
  name text not null check (length(name) between 1 and 60),
  goal text not null default '',
  start date not null,
  finish date not null check (finish >= start),
  state text not null default 'planned' check (state in ('planned','active','closed')),
  done_points int, total_points int, done_items int, total_items int
);
-- Only one sprint can run at a time in a repository.
create unique index one_active_sprint on sprints (org_id, github_id) where state = 'active';

alter table features add column type text not null default 'feature' check (type in ('feature','bug','task'));
alter table features add column points int check (points between 0 and 100);
alter table features add column sprint_id bigint references sprints on delete set null;

create table subtasks (
  id bigint generated always as identity primary key,
  org_id uuid not null, feature_num int not null,
  title text not null check (length(title) between 1 and 160),
  done boolean not null default false,
  foreign key (org_id, feature_num) references features on delete cascade
);

create table dependencies (
  org_id uuid not null, feature_num int not null, blocker_num int not null,
  primary key (org_id, feature_num, blocker_num),
  check (feature_num <> blocker_num),
  foreign key (org_id, feature_num) references features on delete cascade,
  foreign key (org_id, blocker_num) references features on delete cascade
);

alter table sprints enable row level security;
alter table subtasks enable row level security;
alter table dependencies enable row level security;
create policy r on sprints for select using (is_member(org_id));
create policy r on subtasks for select using (is_member(org_id));
create policy r on dependencies for select using (is_member(org_id));
grant select on sprints, subtasks, dependencies to authenticated;
grant all on sprints, subtasks, dependencies to service_role;
