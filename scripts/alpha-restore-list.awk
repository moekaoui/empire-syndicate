# Select durable app data from pg_restore --list and order parent rows first.
BEGIN {
  count = split("auth.users auth.identities public.player_profiles public.worlds public.world_members public.competitive_empires competitive_private.tender_rounds", parent, " ")
  for (i = 1; i <= count; ++i) position[parent[i]] = i
}
$4 == "TABLE" && $5 == "DATA" {
  key = $6 "." $7
  if (key in position) {
    entry[position[key]] = $0
  } else if (($6 == "public" && $7 != "schema_migrations") ||
             ($6 == "competitive_private" &&
              $7 !~ /^(rulesets|starter_plots|alpha_settings|alpha_rate_windows)$/)) {
    child[++children] = $0
  }
}
END {
  for (i = 1; i <= count; ++i) if (i in entry) print entry[i]
  for (i = 1; i <= children; ++i) print child[i]
}
