-- Training (pillar 4): an exercise's own rep range. The goal sets the range for most exercises (12–15 to lose weight,
-- 8–12 to build muscle), but few people can do 12–15 chin-ups or pistol-style box squats, so the hard bodyweight
-- moves carry their own range, used in place of the goal's. Null on both: the goal's range.
-- Values from docs/training/exercises.json ("reps"); later seeds (build-exercise-seed.mjs) write both columns.

alter table public.exercises
  add column reps_low smallint,
  add column reps_high smallint,
  add constraint exercises_reps_range_check check (
    (reps_low is null and reps_high is null)
    or (reps_low between 1 and 50 and reps_high between reps_low and 50 and mode = 'reps')
  );

update public.exercises as e
set reps_low = v.lo, reps_high = v.hi
from (
  values
    ('negative-pull-up', 3, 5),
    ('chin-up', 5, 10),
    ('pull-up', 5, 10),
    ('single-leg-box-squat', 5, 8),
    ('pike-push-up', 8, 12),
    ('elevated-pike-push-up', 6, 10)
) as v (slug, lo, hi)
where e.slug = v.slug;
