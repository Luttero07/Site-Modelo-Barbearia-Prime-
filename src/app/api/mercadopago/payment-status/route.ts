export const runtime = 'nodejs'

type PaymentStatusRequest = {
  paymentId?: string
}

function mercadoPagoStatusError(data: unknown) {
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

export async function POST(request: Request) {
  const token = process.env.MP_ACCESS_TOKEN
  const body = (await request.json().catch(() => ({}))) as PaymentStatusRequest

  if (!body.paymentId) {
    return Response.json({ message: 'Pagamento invalido.' }, { status: 400 })
  }

  if (!token) {
    return Response.json({ message: 'Configure MP_ACCESS_TOKEN para consultar o pagamento.' }, { status: 500 })
  }

  let response: Response

  try {
    response = await fetch(`https://api.mercadopago.com/v1/payments/${body.paymentId}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    })
  } catch {
    return Response.json({
      message: 'Nao foi possivel consultar o pagamento no Mercado Pago.',
    }, { status: 502 })
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    return Response.json({
      message: mercadoPagoStatusError(data) || 'Mercado Pago recusou a consulta do pagamento.',
      details: data,
    }, { status: response.status })
  }

  return Response.json({
    paymentId: data?.id ? String(data.id) : body.paymentId,
    status: data?.status,
    statusDetail: data?.status_detail,
  })
}
