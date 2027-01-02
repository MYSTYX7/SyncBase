-- Spec pages
create table docs (
  id bigint generated always as identity primary key,
  org_id uuid not null references organizations on delete cascade,
  github_id bigint not null,
  title text not null check (length(title) between 1 and 120),
  body text not null default '' check (length(body) <= 50000),
  updated_by text not null,
  updated_at timestamptz not null default now()
);
alter table features add column doc_id bigint references docs on delete set null;

-- Watching, history and attachments of a work item
create table watchers (
  org_id uuid, feature_num int, email text,
  primary key (org_id, feature_num, email),
  foreign key (org_id, feature_num) references features on delete cascade
);
create table history (
  id bigint generated always as identity primary key,
  org_id uuid not null, feature_num int not null,
  actor text not null, change text not null,
  created_at timestamptz not null default now(),
  foreign key (org_id, feature_num) references features on delete cascade
);
create table attachments (
  id bigint generated always as identity primary key,
  org_id uuid not null, feature_num int not null,
  name text not null, path text not null, size int not null,
  uploaded_by text not null,
  created_at timestamptz not null default now(),
  foreign key (org_id, feature_num) references features on delete cascade
);
-- Private file storage; files are only reachable through short-lived links.
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 4194304) on conflict (id) do nothing;

-- GitHub issue sync, CI checks and reviews
alter table repositories add column sync_issues boolean not null default false;
alter table pull_requests add column head_sha text;
create table checks (
  org_id uuid, github_id bigint, sha text, name text,
  state text not null check (state in ('pending','success','failure')),
  primary key (org_id, github_id, sha, name),
  foreign key (org_id, github_id) references repositories on delete cascade
);
create table reviews (
  org_id uuid, github_id bigint, number int, reviewer text,
  state text not null check (state in ('approved','changes_requested')),
  primary key (org_id, github_id, number, reviewer),
  foreign key (org_id, github_id) references repositories on delete cascade
);

alter table docs enable row level security;
alter table watchers enable row level security;
alter table history enable row level security;
alter table attachments enable row level security;
alter table checks enable row level security;
alter table reviews enable row level security;
create policy r on docs for select using (is_member(org_id));
create policy r on watchers for select using (is_member(org_id));
create policy r on history for select using (is_member(org_id));
create policy r on attachments for select using (is_member(org_id));
create policy r on checks for select using (is_member(org_id));
create policy r on reviews for select using (is_member(org_id));
grant select on docs, watchers, history, attachments, checks, reviews to authenticated;
grant all on docs, watchers, history, attachments, checks, reviews to service_role;
