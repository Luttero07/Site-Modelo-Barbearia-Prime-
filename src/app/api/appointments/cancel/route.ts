import { auth, clerkClient, currentUser, verifyToken } from '@clerk/nextjs/server'
import { ConvexHttpClient } from 'convex/browser'
import { api } from '../../../../../convex/_generated/api'
import type { Id } from '../../../../../convex/_generated/dataModel'

export const runtime = 'nodejs'

type CancelRequest = {
  appointmentId?: string
  requesterClerkUserId?: string
  requesterIsAdmin?: boolean
}

type RequestAuth = {
  userId: string | null
  isAdmin: boolean
}

async function getRequestAuth(request: Request): Promise<RequestAuth> {
  const sessionAuth = await auth()

  if (sessionAuth.userId) {
    const user = await currentUser()

    return {
      userId: sessionAuth.userId,
      isAdmin: user?.publicMetadata?.role === 'admin',
    }
  }

  const bearerToken = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').trim()
  const sessionCookie = request.headers
    .get('cookie')
    ?.split(';')
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith('__session='))
    ?.split('=')
    .slice(1)
    .join('=')
  const token = bearerToken || sessionCookie

  if (!token) {
    return { userId: null, isAdmin: false }
  }

  try {
    const verifiedToken = await verifyToken(decodeURIComponent(token), {
      secretKey: process.env.CLERK_SECRET_KEY,
    })
    const userId = verifiedToken.sub
    const client = await clerkClient()
    const user = await client.users.getUser(userId)

    return {
      userId,
      isAdmin: user.publicMetadata?.role === 'admin',
    }
  } catch {
    return { userId: null, isAdmin: false }
  }
}

function mercadoPagoRefundError(data: unknown) {
  if (typeof data === 'object' && data !== null) {
    const value = data as {
      message?: string
      error?: string
      cause?: Array<{ description?: string; code?: string | number }>
    }
    const causeDescription = value.cause?.find(cause => cause.description)?.description

    return causeDescription || value.message || value.error
  }

  return undefined
}

async function refundPixPayment(paymentId: string, appointmentId: string) {
  const token = process.env.MP_ACCESS_TOKEN

  if (!token) {
    return {
      ok: false,
      status: 500,
      data: null,
      message: 'Configure MP_ACCESS_TOKEN para reembolsar pagamentos Pix pelo Mercado Pago.',
    }
  }

  let response: Response

  try {
    response = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}/refunds`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': `refund-${appointmentId}-${paymentId}`,
      },
      body: JSON.stringify({}),
    })
  } catch {
    return {
      ok: false,
      status: 502,
      data: null,
      message: 'Nao foi possivel conectar ao Mercado Pago para fazer o reembolso.',
    }
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      data,
      message: mercadoPagoRefundError(data) || 'Mercado Pago recusou o reembolso deste pagamento.',
    }
  }

  return { ok: true, status: response.status, data, message: undefined }
}

export async function POST(request: Request) {
  const requestAuth = await getRequestAuth(request)
  const body = (await request.json().catch(() => ({}))) as CancelRequest
  const userId = requestAuth.userId || body.requesterClerkUserId || null
  const isAdmin = requestAuth.isAdmin || !!body.requesterIsAdmin

  if (!userId) {
    return Response.json({ message: 'Faca login para cancelar este agendamento.' }, { status: 401 })
  }

  if (!body.appointmentId) {
    return Response.json({ message: 'Agendamento invalido.' }, { status: 400 })
  }

  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL

  if (!convexUrl) {
    return Response.json({ message: 'NEXT_PUBLIC_CONVEX_URL nao esta configurada.' }, { status: 500 })
  }

  const convex = new ConvexHttpClient(convexUrl)
  const appointmentId = body.appointmentId as Id<'appointments'>
  const appointment = await convex.query(api.appointments.getRefundCandidate, {
    id: appointmentId,
    requesterClerkUserId: userId,
    isAdmin,
  })

  if (!appointment) {
    return Response.json({ message: 'Agendamento nao encontrado ou sem permissao para cancelar.' }, { status: 404 })
  }

  if (appointment.status === 'Cancelado') {
    return Response.json({ cancelled: true, alreadyCancelled: true })
  }

  if (appointment.status === 'Realizado' || appointment.status === 'Concluido') {
    return Response.json({ message: 'Este agendamento nao pode ser cancelado.' }, { status: 400 })
  }

  if (appointment.payment === 'Pix') {
    if (appointment.mpRefundId) {
      await convex.mutation(api.appointments.markCancelledAfterRefund, {
        id: appointmentId,
        mpPaymentId: appointment.mpPaymentId,
        mpRefundId: appointment.mpRefundId,
        mpRefundStatus: 'approved',
        refundedAt: Date.now(),
      })

      return Response.json({ cancelled: true, refunded: true, refundId: appointment.mpRefundId })
    }

    if (!appointment.mpPaymentId) {
      return Response.json({
        message: 'Nao foi possivel reembolsar automaticamente: este agendamento Pix nao tem o ID do pagamento salvo.',
      }, { status: 409 })
    }

    const refund = await refundPixPayment(appointment.mpPaymentId, body.appointmentId)

    if (!refund.ok) {
      return Response.json({
        message: refund.message,
        details: refund.data,
      }, { status: refund.status })
    }

    const refundData = refund.data as { id?: string | number; status?: string }
    const refundId = refundData.id ? String(refundData.id) : undefined

    await convex.mutation(api.appointments.markCancelledAfterRefund, {
      id: appointmentId,
      mpPaymentId: appointment.mpPaymentId,
      mpRefundId: refundId,
      mpRefundStatus: refundData.status,
      refundedAt: Date.now(),
    })

    return Response.json({ cancelled: true, refunded: true, refundId, refundStatus: refundData.status })
  }

  await convex.mutation(api.appointments.markCancelledAfterRefund, {
    id: appointmentId,
  })

  return Response.json({ cancelled: true, refunded: false })
}
