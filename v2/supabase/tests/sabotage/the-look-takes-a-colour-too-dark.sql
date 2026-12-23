-- Sabotage: the-look-takes-a-colour-too-dark
-- Breaks: sql:LOOK-01
-- Expect: the answer for #000000
-- Words in the accent cannot be read in Dark.
create or replace function core.accent_problem(p_color text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select case
    when p_color is null or p_color !~ '^#[0-9A-Fa-f]{6}$' then 'look.accent_not_a_colour'
    when core.hex_contrast('#ffffff', p_color) < 4.5
      or core.hex_contrast(core.hex_mix(p_color, '#000000', 10), '#f4f2ee') < 4.5 then 'look.accent_too_light'
   end
$$;
