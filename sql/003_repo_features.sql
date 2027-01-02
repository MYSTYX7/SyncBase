alter table features add column github_id bigint;
alter table features add column done boolean not null default false;
alter table features add column issue_number int;
alter table comments add column gh_comment_id bigint;
alter table comments add constraint comments_gh unique (org_id, gh_comment_id);

-- Put each existing feature in the repository that mentions it most recently,
-- or in the organization's first repository if none does.
update features f set github_id = coalesce(
  (select c.github_id from commits c
    where c.org_id = f.org_id and c.feature_ref = 'F-' || f.num
    order by c.committed_at desc limit 1),
  (select p.github_id from pull_requests p
    where p.org_id = f.org_id and p.feature_ref = 'F-' || f.num limit 1),
  (select r.github_id from repositories r
    where r.org_id = f.org_id order by r.full_name limit 1)
);
