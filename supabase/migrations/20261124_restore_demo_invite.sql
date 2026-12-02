-- The original demo family predates the invite_code column. Restore the code
-- printed in the README without touching auth users, members or ledger rows.
update families
   set invite_code = 'F0008'
 where id = '600ac8e2-3ea2-ce26-72c5-bce83594a403'
   and invite_code is null;
