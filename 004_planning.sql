alter table features add column rework boolean not null default false;
alter table features add column priority text not null default 'medium'
  check (priority in ('low','medium','high'));
alter table features add column owner text;
alter table features add column due date;
