// npm run secreto   (backend/11)
// Imprime un secreto aleatorio de 48 bytes (64 caracteres base64url: letras, números, "-" y "_").
// Sirve para SECRETO_SESION y para POSTGRES_PASSWORD (es seguro dentro de una URL). Uno distinto para cada uno.
import crypto from 'node:crypto';

console.log(crypto.randomBytes(48).toString('base64url'));
