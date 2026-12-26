#!/bin/sh
# Runs in the "backup" container of docker-compose.prod.yml.
while true; do
  name="/backups/verityqa-$(date -u +%Y-%m-%dT%H-%M-%S).dump"
  # Only a complete file gets its final name.
  if pg_dump --format=custom --file="$name.part" && mv "$name.part" "$name"; then
    echo "Saved $name"
    find /backups -name 'verityqa-*.dump' -mtime "+$BACKUP_DAYS" -delete
  else
    echo "The backup failed" >&2
    rm -f "$name.part"
  fi
  sleep 86400
done
