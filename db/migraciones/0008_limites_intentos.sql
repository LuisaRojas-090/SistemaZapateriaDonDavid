-- 0008 · Contadores del límite de intentos de inicio de sesión (backend/03 para backend/04, DB-17).
-- Almacén de express-rate-limit que sobrevive reinicios (D-05: 5 fallos por IP + usuario en 15 min).
-- `clave` = claveIntento(req) ("<ip>|<usuario>"). Operaciones del almacén (las escribe 04):
--   increment: INSERT … ON CONFLICT (clave) DO UPDATE SET intentos = CASE WHEN reinicia_en <= now()
--              THEN 1 ELSE limites_intentos.intentos + 1 END, reinicia_en = … RETURNING intentos, reinicia_en
--   decrement: UPDATE … SET intentos = greatest(intentos - 1, 0)
--   resetKey:  DELETE … WHERE clave = $1     · limpieza: DELETE … WHERE reinicia_en < now()
CREATE TABLE limites_intentos (
  clave       text        NOT NULL,
  intentos    integer     NOT NULL DEFAULT 0,
  reinicia_en timestamptz NOT NULL,
  CONSTRAINT limites_intentos_pkey PRIMARY KEY (clave),
  CONSTRAINT limites_intentos_intentos_check CHECK (intentos >= 0),
  CONSTRAINT limites_intentos_clave_check    CHECK (char_length(clave) BETWEEN 1 AND 200)
);

CREATE INDEX limites_intentos_reinicia_en_idx ON limites_intentos (reinicia_en);
