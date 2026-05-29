export const runtime = 'nodejs'

type CheckoutRequest = {
  referenceId?: string
  customer?: {
    name?: string
    phone?: string
    email?: string
  }
  serviceNames?: string[]
  amount?: number
}

function payerEmail(body: CheckoutRequest) {
  const customerEmail = body.customer?.email?.trim()
  const defaultEmail = process.env.MP_DEFAULT_PAYER_EMAIL?.trim()
  const testEmail = process.env.MP_TEST_PAYER_EMAIL?.trim()

  if (process.env.MP_ENVIRONMENT === 'production') {
    return customerEmail || defaultEmail || undefined
  }

  return testEmail || customerEmail || defaultEmail
}

function mercadoPagoError(data: unknown) {
  if (typeof data === 'object' && data !== null) {
    const value = data as {
      message?: string
      error?: string
      cause?: Array<{ description?: string; code?: string | number }>
    }
    const causeDescription = value.cause?.find(cause => cause.description)?.description

    if (value.message === 'invalid access token') {
      return 'Token do Mercado Pago invalido ou antigo no servidor. Confira MP_ACCESS_TOKEN e reinicie o npm run dev.'
    }
    if (value.message === 'Unauthorized use of live credentials') {
      return causeDescription || 'Use um Access Token de producao do Mercado Pago com permissao de pagamentos para cobrar clientes reais.'
    }

    return causeDescription || value.message || value.error
  }

  return undefined
}

export async function POST(request: Request) {
  const token = process.env.MP_ACCESS_TOKEN
  const body = (await request.json()) as CheckoutRequest

  if (!body.amount || body.amount <= 0) {
    return Response.json({ message: 'Valor do pagamento invalido.' }, { status: 400 })
  }

  if (!token) {
    return Response.json({
      message: 'Configure MP_ACCESS_TOKEN para gerar o checkout de cartao pelo Mercado Pago.',
    }, { status: 503 })
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  const notificationUrl = process.env.MP_NOTIFICATION_URL
  const email = payerEmail(body)
  const serviceName = body.serviceNames?.join(' + ') || 'Agendamento Barbearia Prime'

  const payload = {
    external_reference: body.referenceId || `barbearia-${Date.now()}`,
    items: [
      {
        id: body.referenceId || 'barbearia-prime',
        title: serviceName.slice(0, 255),
        description: serviceName.slice(0, 255),
        quantity: 1,
        currency_id: 'BRL',
        unit_price: Number(body.amount.toFixed(2)),
      },
    ],
    payer: {
      name: body.customer?.name || 'Cliente Barbearia Prime',
      ...(email ? { email } : {}),
    },
    back_urls: {
      success: siteUrl,
      pending: siteUrl,
      failure: siteUrl,
    },
    auto_return: 'approved',
    ...(notificationUrl ? { notification_url: notificationUrl } : {}),
  }

  let response: Response

  try {
    response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch {
    return Response.json({
      message: 'Nao foi possivel conectar ao Mercado Pago. Verifique o token, ambiente e conexao.',
    }, { status: 502 })
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    return Response.json({
      message: mercadoPagoError(data) || 'Mercado Pago recusou a criacao do checkout de cartao.',
      details: data,
    }, { status: response.status })
  }

  const isProduction = process.env.MP_ENVIRONMENT === 'production'

  return Response.json({
    url: isProduction ? data?.init_point : data?.sandbox_init_point || data?.init_point,
    preferenceId: data?.id,
  })
}
