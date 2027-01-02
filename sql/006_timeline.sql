alter table features add column created_at timestamptz not null default now();
alter table features add column start date;
alter table features add column done_at timestamptz;

-- Existing features: date them from their earliest commit or comment.
update features f set created_at = least(
  f.created_at,
  (select min(c.committed_at) from commits c
    where c.org_id = f.org_id and c.github_id = f.github_id and c.feature_ref = 'F-' || f.num),
  (select min(m.created_at) from comments m where m.org_id = f.org_id and m.feature_num = f.num)
);
