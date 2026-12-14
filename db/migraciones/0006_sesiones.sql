-- 0006 · Sesiones de express-session con connect-pg-simple (backend/03; el almacén lo escribe 04).
-- Mismas columnas que la tabla de connect-pg-simple (sid, sess, expire) con el nombre `sesiones`
-- (tableName: 'sesiones'). `expire` es timestamptz (postgres.md §3); connect-pg-simple escribe con
-- to_timestamp(), que ya devuelve timestamptz. No se usa `createTableIfMissing`.
CREATE TABLE sesiones (
  sid    varchar     NOT NULL COLLATE "default",
  sess   json        NOT NULL,
  expire timestamptz NOT NULL,
  CONSTRAINT sesiones_pkey PRIMARY KEY (sid)
);

-- Limpieza periódica (DELETE … WHERE expire < now()).
CREATE INDEX sesiones_expire_idx ON sesiones (expire);
