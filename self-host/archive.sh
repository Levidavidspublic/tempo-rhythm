# Run locally in the fixture, or inside the database service via db_tool.
save_data() {
  db_tool pg_dump --format=custom > "$2/database.dump" || return 1
  db_tool tar -C "$1" -cf - . > "$2/uploads.tar"
}

load_data() {
  db_tool pg_restore --clean --if-exists --single-transaction --exit-on-error -d "$PGDATABASE" < "$2/database.dump" || return 1
  db_tool tar -C "$1" -xf - < "$2/uploads.tar"
}
