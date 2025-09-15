
import request from 'supertest'
import { prisma } from '../src/prisma'
import '../src/server'
const base = 'http://localhost:4000'
let token = ''
let createdId = ''

beforeAll(async () => {
  await prisma.debt.deleteMany({})
  await prisma.user.deleteMany({})
  await request(base).post('/auth/register').send({ email: 'a@a.com', password: 'secret12' })
  const r = await request(base).post('/auth/login').send({ email: 'a@a.com', password: 'secret12' })
  token = r.body.token
})
afterAll(async () => {
  await prisma.$disconnect()
})

test('create debt', async () => {
  const r = await request(base).post('/debts').set('Authorization', 'Bearer ' + token).send({ title: 'X', amount: 10 })
  expect(r.status).toBe(200)
  createdId = r.body.id
})

test('cannot update paid debt', async () => {
  await request(base).post(`/debts/${createdId}/pay`).set('Authorization', 'Bearer ' + token).send()
  const r = await request(base).patch(`/debts/${createdId}`).set('Authorization', 'Bearer ' + token).send({ title: 'Y' })
  expect(r.status).toBe(409)
})
