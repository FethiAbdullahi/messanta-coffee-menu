/** Load Chapa Inline.js once and create a checkout with phone prefilled. */

export type ChapaInlineOptions = {
  publicKey: string
  amount: string
  currency?: string
  mobile: string
  tx_ref: string
  callbackUrl: string
  returnUrl: string
  availablePaymentMethods?: string[]
  buttonText?: string
}

type ChapaCheckoutCtor = new (options: Record<string, unknown>) => {
  initialize: (containerId?: string) => void
}

declare global {
  interface Window {
    ChapaCheckout?: ChapaCheckoutCtor
  }
}

const SCRIPT_SRC = 'https://js.chapa.co/v1/inline.js'

function loadChapaScript(): Promise<void> {
  if (window.ChapaCheckout) return Promise.resolve()
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`)
  if (existing) {
    return new Promise((resolve, reject) => {
      if (window.ChapaCheckout) return resolve()
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('Failed to load Chapa Inline')))
    })
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Failed to load Chapa Inline'))
    document.head.appendChild(script)
  })
}

export async function mountChapaInline(
  containerId: string,
  options: ChapaInlineOptions
): Promise<void> {
  await loadChapaScript()
  if (!window.ChapaCheckout) {
    throw new Error('Chapa Inline failed to load')
  }

  const container = document.getElementById(containerId)
  if (container) container.innerHTML = ''

  const chapa = new window.ChapaCheckout({
    publicKey: options.publicKey,
    amount: options.amount,
    currency: options.currency || 'ETB',
    mobile: options.mobile,
    tx_ref: options.tx_ref,
    callbackUrl: options.callbackUrl,
    returnUrl: options.returnUrl,
    availablePaymentMethods: options.availablePaymentMethods || [
      'telebirr',
      'cbebirr',
      'ebirr',
      'mpesa',
      'chapa',
    ],
    showPaymentMethodsNames: true,
    customizations: {
      buttonText: options.buttonText || 'Pay now',
      styles: `
        .chapa-pay-button {
          background: linear-gradient(90deg, #facc15, #f59e0b) !important;
          color: #000 !important;
          font-weight: 700 !important;
          border-radius: 12px !important;
          padding: 14px !important;
        }
        .chapa-selected { background-color: #fef3c7 !important; box-shadow: 0 0 0 1px #f59e0b !important; }
      `,
    },
  })

  chapa.initialize(containerId)
}
