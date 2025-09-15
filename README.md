# Debts API — Backend (Node + Express + Prisma + PostgreSQL)

## 🔎 Descripción
API para gestionar deudas entre amigos: registro/login de usuarios, CRUD de deudas, marcado como pagadas, exportación y agregados. Incluye validaciones de negocio y capa de caché.

## 🧱 Stack y librerías clave
- Runtime: **Node.js 18+**
- Web: **Express 4**
- ORM: **Prisma** con **PostgreSQL**
- Validación: **Zod**
- Auth: **JWT** (Bearer) + **bcryptjs** para hash de contraseñas
- Caché: **Redis** vía `ioredis` (si `REDIS_URL` no está definido, usa caché en memoria)
- Utilidades: `morgan` (logs), `csv-stringify` (export CSV), `dotenv` (env)

## 🗂️ Modelo de datos
- `User { id, email, password, createdAt }`
- `Debt { id, userId, title, amount, status, dueDate?, paidAt?, createdAt, updatedAt }`
- `DebtStatus = PENDING | PAID`

### Reglas de negocio
- `amount > 0`
- Una deuda **PAID** no se puede editar
- `dueDate` vacío (`""`) no rompe: el backend lo trata como `undefined`/`null`

## ⚙️ Configuración rápida
```bash
# Base de datos (Docker)
docker run --name debts-db -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=debts -p 5432:5432 -d postgres:15

# Backend
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run dev
```

### Variables de entorno
```
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/debts?schema=public"
JWT_SECRET="devsecret"
REDIS_URL=""
PORT=4000
```

## 🔐 Autenticación
`POST /auth/login` devuelve `{ token }`. En el front se envía `Authorization: Bearer <token>` para endpoints protegidos.

## 🛣️ Endpoints
### Auth
- `POST /auth/register` → body: `{ email, password }` (min 6). `409` si el email existe.
- `POST /auth/login` → body: `{ email, password }` → `{ token }`

### Debts (requiere Authorization)
- `GET /debts?status=pending|paid` → lista (cache 30s por usuario y filtro)
- `POST /debts` → `{ title, amount>0, dueDate?: ISOString }`
- `GET /debts/:id`
- `PATCH /debts/:id` → parcial `{ title?, amount?, dueDate?: ISO|null }` bloquea si `status=PAID`
- `DELETE /debts/:id`
- `POST /debts/:id/pay` → marca como pagada
- `GET /debts/export?format=json|csv` → export
- `GET /debts/aggregates` → `{ totalPaid, countPaid, totalPending, countPending }`

## 🧪 Ejemplos cURL
```bash
curl -X POST http://localhost:4000/auth/register -H "Content-Type: application/json" -d '{"email":"demo@demo.com","password":"secret123"}'
curl -X POST http://localhost:4000/auth/login -H "Content-Type: application/json" -d '{"email":"demo@demo.com","password":"secret123"}'
curl -X POST http://localhost:4000/debts -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" -d '{"title":"Almuerzo","amount":25000}'
```

## 🧠 Decisiones técnicas
- **Prisma** para velocidad de desarrollo, tipado y migraciones controladas
- **Zod** centraliza validaciones de entrada
- **JWT** stateless para escalar front/back por separado
- **Caché** de listas con TTL y **invalidation** tras mutaciones

## 🛠️ Scripts
```bash
npm run dev        # desarrollo (tsx watch)
npm run build      # compila TypeScript
npm start          # corre dist/
npm run prisma:generate
npm run prisma:migrate
```

## 🚑 Troubleshooting
- `ECONNREFUSED 5432`: revisa contenedor y `DATABASE_URL`
- `401`: token ausente/expirado
- `400` en fechas: envía ISO válido o deja `dueDate` vacío
- `prisma migrate` fallando: reinstala deps y `prisma generate`
