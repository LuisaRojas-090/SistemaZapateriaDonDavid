-- Se ejecuta UNA vez, al crear el volumen de docker-compose.db.yml (docker-entrypoint-initdb.d).
-- Crea la base de las pruebas de contrato, "<PG_BASE>_pruebas", con el mismo dueño (postgres.md §11:
-- el nombre debe contener "prueba"). SQL y no .sh para que un checkout con CRLF no lo rompa.
SELECT format('CREATE DATABASE %I OWNER %I', current_database() || '_pruebas', current_user)
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = current_database() || '_pruebas')
\gexec
