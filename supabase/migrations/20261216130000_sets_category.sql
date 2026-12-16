-- 87 Street: a "Sets" category, so matching top-and-bottom sets can be added
-- in the admin and shown under the Sets tab in Shop all.
insert into public.categories (id, label, position) values ('set', 'Sets', 7)
on conflict (id) do nothing;
