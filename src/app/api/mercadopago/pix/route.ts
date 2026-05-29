export const runtime = 'nodejs'

type PixRequest = {
  referenceId?: string
  customer?: {
    name?: string
    phone?: string
    email?: string
  }
  serviceNames?: string[]
  amount?: number
}

function payerEmail(body: PixRequest) {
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
    if (causeDescription === 'Collector user without key enabled for QR render') {
      return 'Ative uma chave Pix na conta Mercado Pago que recebe os pagamentos para gerar QR Code.'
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
  const body = (await request.json()) as PixRequest

  if (!body.amount || body.amount <= 0) {
    return Response.json({ message: 'Valor do pagamento invalido.' }, { status: 400 })
  }

  if (!token) {
    return Response.json({
      setupRequired: true,
      qrCodeText: '',
      message: 'Configure MP_ACCESS_TOKEN para gerar o QR Code Pix real pelo Mercado Pago.',
    })
  }

  const email = payerEmail(body)

  if (!email) {
    const message = process.env.MP_ENVIRONMENT === 'production'
      ? 'Nao foi possivel obter o e-mail do cliente pelo login. Confira se o usuario do Clerk tem e-mail ou configure MP_DEFAULT_PAYER_EMAIL.'
      : 'Configure MP_TEST_PAYER_EMAIL no servidor para gerar Pix no sandbox.'

    return Response.json({
      message,
    }, { status: 400 })
  }

  const serviceName = body.serviceNames?.join(' + ') || 'Agendamento Barbearia Prime'
  const notificationUrl = process.env.MP_NOTIFICATION_URL
  const payload = {
    transaction_amount: Number(body.amount.toFixed(2)),
    description: serviceName.slice(0, 255),
    payment_method_id: 'pix',
    external_reference: body.referenceId || `barbearia-${Date.now()}`,
    payer: {
      email,
      first_name: body.customer?.name || 'Cliente Barbearia Prime',
    },
    ...(notificationUrl ? { notification_url: notificationUrl } : {}),
  }

  let response: Response

  try {
    response = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Idempotency-Key': body.referenceId || crypto.randomUUID(),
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
      message: mercadoPagoError(data) || 'Mercado Pago recusou a criacao do QR Code Pix.',
      details: data,
    }, { status: response.status })
  }

  const transactionData = data?.point_of_interaction?.transaction_data
  const qrCodeText = transactionData?.qr_code || ''
  const qrCodeBase64 = transactionData?.qr_code_base64

  return Response.json({
    orderId: data?.id ? String(data.id) : undefined,
    qrCodeText,
    qrCodeImage: qrCodeBase64 ? `data:image/jpeg;base64,${qrCodeBase64}` : undefined,
    ticketUrl: transactionData?.ticket_url,
  })
}
