-- The function owner can remove its dependent trigger without owning auth.users.
drop function public.access_first_verification() cascade;
