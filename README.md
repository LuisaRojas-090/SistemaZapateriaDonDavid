# Información
- **Proyecto:** Zapatería "Don David"
- **Grupo:** GTI174 (Equipo 5)
- **Descripción:** Aplicación web de punto de venta, inventario multisucursal, apartados y catálogo público para una zapatería de botas vaqueras, guaraches y calzado de trabajo. Centraliza la operación de sus 4 sucursales (con alta ilimitada de nuevas), reemplaza el control manual en libreta y guarda las operaciones localmente para seguir vendiendo cuando falla el internet.

## Participantes
- [Luisa Rojas](https://github.com/LuisaRojas-090)
- [mari-gp](https://github.com/mari-gp)
- [1224100615jpnr-hub](https://github.com/1224100615jpnr-hub)
- [Celeste2206](https://github.com/Celeste2206)

## Especificaciones del proyecto
| Capa | Tecnologías / Herramientas |
| -- | -- |
| Frontend | EJS, HTML5, Bootstrap 5, Animate.css, Montserrat y Material Symbols (Google Fonts) |
| Backend | Node.js 20, Express, bcrypt, express-session |
| Base de datos | PostgreSQL 16 (`node-postgres / pg`) |
| Herramientas | Visual Studio Code, Git, Docker |

## Pasos para levantar la aplicación

### 1. Ejecuta 

npm install

### 2. Copia los archivos .env

Copy-Item .env.example .env

### 3. Elimina el contenido de .env y sustituyelo por lo siguiente

PUERTO=3000
NODE_ENV=development
MODO_DATOS=postgres

SECRETO_SESION=clave_secreta_local_larga_1234567890
CONTRASENA_SEMILLA=Admin12345!
WHATSAPP_GENERAL=4151234567
RUTA_FOTOS=almacen/fotos

#Variables que lee docker-compose.db.yml
PG_USUARIO=zapateria
PG_CONTRASENA=clave_local_postgres_123
PG_BASE=zapateria
PG_PUERTO=5432

#Deben coincidir exactamente con las variables PG_* de arriba
DATABASE_URL=postgres://zapateria:clave_local_postgres_123@localhost:5432/zapateria
DATABASE_URL_PRUEBAS=postgres://zapateria:clave_local_postgres_123@localhost:5432/zapateria_pruebas

### 4. Ejecuta el comando:

npm run levantar

### 5. Usuarios 

  usuario  |
-----------+
 admin     |
 encargado |
 vendedor  |

 La contraseña temporal de los usuarios es: Admin12345!