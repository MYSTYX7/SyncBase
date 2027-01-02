-- Each user's connected GitHub account. Only the server may read it (no policy, no grant to users).
create table github_accounts (
  user_id uuid primary key references auth.users on delete cascade,
  login text not null,
  name text,
  avatar_url text,
  access_token text not null,  -- encrypted by the app
  refresh_token text,          -- encrypted by the app
  expires_at timestamptz
);
alter table github_accounts enable row level security;
grant all on github_accounts to service_role;

-- Repositories each user pinned to their home page.
create table pins (
  user_id uuid references auth.users on delete cascade,
  org_id uuid not null,
  github_id bigint not null,
  primary key (user_id, org_id, github_id),
  foreign key (org_id, github_id) references repositories on delete cascade
);
alter table pins enable row level security;
create policy r on pins for select using (user_id = auth.uid() and is_member(org_id));
grant select on pins to authenticated;
grant all on pins to service_role;
