
import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import morgan from 'morgan'
import { z } from 'zod'
import bcrypt from 'bcryptjs'
import { prisma } from './prisma'
import { signJwt, auth } from './auth'
import { cacheGet, cacheSet, cacheDel } from './cache'
import { stringify } from 'csv-stringify'

const app = express()
app.use(cors())
app.use(express.json())
app.use(morgan('dev'))

const registerSchema = z.object({ email: z.string().email(), password: z.string().min(6) })
app.post('/auth/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() })
  const exists = await prisma.user.findUnique({ where: { email: parsed.data.email } })
  if (exists) return res.status(409).json({ error: 'email_taken' })
  const hash = await bcrypt.hash(parsed.data.password, 10)
  const user = await prisma.user.create({ data: { email: parsed.data.email, password: hash } })
  return res.json({ id: user.id, email: user.email })
})

const loginSchema = z.object({ email: z.string().email(), password: z.string() })
app.post('/auth/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() })
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } })
  if (!user) return res.status(401).json({ error: 'invalid' })
  const ok = await bcrypt.compare(parsed.data.password, user.password)
  if (!ok) return res.status(401).json({ error: 'invalid' })
  const token = signJwt({ sub: user.id })
  return res.json({ token })
})

const createDebtSchema = z.object({
  title: z.string().min(1),
  amount: z.coerce.number().positive(),
  dueDate: z.string().datetime().optional()
})
app.post('/debts', auth, async (req, res) => {
  const parsed = createDebtSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() })
  const debt = await prisma.debt.create({ data: {
    userId: (req as any).userId,
    title: parsed.data.title,
    amount: parsed.data.amount,
    dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null
  }})
  await cacheDel(`debts:${(req as any).userId}:all`)
  return res.json(debt)
})

app.get('/debts', auth, async (req, res) => {
  const status = req.query.status as string | undefined
  const key = `debts:${(req as any).userId}:${status||'all'}`
  const cached = await cacheGet(key)
  if (cached) return res.type('json').send(cached)
  const where:any = { userId: (req as any).userId }
  if (status === 'pending') where.status = 'PENDING'
  if (status === 'paid') where.status = 'PAID'
  const debts = await prisma.debt.findMany({ where, orderBy: { createdAt: 'desc' } })
  const payload = JSON.stringify(debts)
  await cacheSet(key, payload, 30)
  return res.type('json').send(payload)
})

const idSchema = z.string().cuid()
app.get('/debts/:id', auth, async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'bad_id' })
  const debt = await prisma.debt.findFirst({ where: { id: req.params.id, userId: (req as any).userId } })
  if (!debt) return res.status(404).json({ error: 'not_found' })
  return res.json(debt)
})

const updateDebtSchema = z.object({
  title: z.string().min(1).optional(),
  amount: z.coerce.number().positive().optional(),
  dueDate: z.string().datetime().nullable().optional()
})
app.patch('/debts/:id', auth, async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'bad_id' })
  const existing = await prisma.debt.findFirst({ where: { id: req.params.id, userId: (req as any).userId } })
  if (!existing) return res.status(404).json({ error: 'not_found' })
  if (existing.status === 'PAID') return res.status(409).json({ error: 'immutable_paid' })
  const parsed = updateDebtSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() })
  const debt = await prisma.debt.update({ where: { id: existing.id }, data: {
    title: parsed.data.title ?? existing.title,
    amount: parsed.data.amount ?? Number(existing.amount),
    dueDate: parsed.data.dueDate === undefined ? existing.dueDate : parsed.data.dueDate ? new Date(parsed.data.dueDate) : null
  }})
  await cacheDel(`debts:${(req as any).userId}:all`)
  await cacheDel(`debts:${(req as any).userId}:pending`)
  await cacheDel(`debts:${(req as any).userId}:paid`)
  return res.json(debt)
})

app.delete('/debts/:id', auth, async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'bad_id' })
  const existing = await prisma.debt.findFirst({ where: { id: req.params.id, userId: (req as any).userId } })
  if (!existing) return res.status(404).json({ error: 'not_found' })
  await prisma.debt.delete({ where: { id: existing.id } })
  await cacheDel(`debts:${(req as any).userId}:all`)
  await cacheDel(`debts:${(req as any).userId}:pending`)
  await cacheDel(`debts:${(req as any).userId}:paid`)
  return res.status(204).end()
})

app.post('/debts/:id/pay', auth, async (req, res) => {
  if (!idSchema.safeParse(req.params.id).success) return res.status(400).json({ error: 'bad_id' })
  const existing = await prisma.debt.findFirst({ where: { id: req.params.id, userId: (req as any).userId } })
  if (!existing) return res.status(404).json({ error: 'not_found' })
  if (existing.status === 'PAID') return res.status(409).json({ error: 'already_paid' })
  const debt = await prisma.debt.update({ where: { id: existing.id }, data: { status: 'PAID', paidAt: new Date() } })
  await cacheDel(`debts:${(req as any).userId}:all`)
  await cacheDel(`debts:${(req as any).userId}:pending`)
  await cacheDel(`debts:${(req as any).userId}:paid`)
  return res.json(debt)
})

app.get('/debts/export', auth, async (req, res) => {
  const format = (req.query.format as string || 'json').toLowerCase()
  const debts = await prisma.debt.findMany({ where: { userId: (req as any).userId } })
  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv')
    res.setHeader('Content-Disposition', 'attachment; filename="debts.csv"')
    const s = stringify({ header: true, columns: ['id','title','amount','status','dueDate','paidAt','createdAt'] })
    debts.forEach(d => s.write([d.id, d.title, String(d.amount), d.status, d.dueDate?.toISOString()||'', d.paidAt?.toISOString()||'', d.createdAt.toISOString()]))
    s.pipe(res)
  } else {
    res.json(debts)
  }
})

app.get('/debts/aggregates', auth, async (req, res) => {
  const userId = (req as any).userId
  const [paid, pending] = await Promise.all([
    prisma.debt.aggregate({ where: { userId, status: 'PAID' }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.debt.aggregate({ where: { userId, status: 'PENDING' }, _sum: { amount: true }, _count: { _all: true } }),
  ])
  res.json({
    totalPaid: paid._sum.amount || 0,
    countPaid: paid._count._all,
    totalPending: pending._sum.amount || 0,
    countPending: pending._count._all
  })
})

const port = Number(process.env.PORT || 4000)
app.listen(port, () => {})
