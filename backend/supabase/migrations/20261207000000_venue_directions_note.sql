-- "How to find it": the owner's own directions for the last stretch, for
-- venues Google doesn't know or where the pin only gets you to the road
-- ("Behind Shell Ngong Rd, blue gate, ask for Ali"). Shown to players next
-- to the Directions button.
alter table public.venues
  add column directions_note text check (directions_note is null or char_length(directions_note) <= 300);
