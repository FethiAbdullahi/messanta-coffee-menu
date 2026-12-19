import { TIP_PRESETS, tipNeedsWaiterName } from '../lib/tips'

interface TipPickerProps {
  waiterName: string
  onWaiterName: (value: string) => void
  tipAmount: number
  onTipAmount: (value: number) => void
  customTip: string
  onCustomTip: (value: string) => void
}

export default function TipPicker({
  waiterName,
  onWaiterName,
  tipAmount,
  onTipAmount,
  customTip,
  onCustomTip,
}: TipPickerProps) {
  const nameRequired = tipNeedsWaiterName(waiterName, tipAmount)
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-sora font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Waiter name {tipAmount > 0 ? '(required for a tip)' : '(only if you tip)'}
        </p>
        <input
          type="text"
          value={waiterName}
          onChange={(e) => onWaiterName(e.target.value)}
          placeholder="Waiter name"
          required={tipAmount > 0}
          aria-invalid={nameRequired}
          className={`w-full px-3 py-2.5 rounded-xl border text-sm font-sora focus:outline-none focus:ring-2 focus:ring-teal-500/30 ${
            nameRequired ? 'border-amber-500 bg-amber-50' : 'border-slate-200'
          }`}
        />
        {nameRequired && (
          <p className="mt-1 text-xs font-sora text-amber-800">
            Enter the waiter’s name before paying with a tip.
          </p>
        )}
      </div>
      <div className="grid grid-cols-5 gap-2">
        {TIP_PRESETS.map((amount) => {
          const active = tipAmount === amount && customTip.trim() === ''
          return (
            <button
              key={amount}
              type="button"
              onClick={() => {
                onCustomTip('')
                onTipAmount(active ? 0 : amount)
              }}
              className={`py-2 rounded-xl text-sm font-sora font-semibold border ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {amount}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => {
            onTipAmount(0)
            onCustomTip('')
          }}
          className={`py-2 rounded-xl text-xs font-sora font-semibold border ${
            tipAmount === 0 && customTip.trim() === ''
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200'
          }`}
        >
          No tip
        </button>
      </div>
      <input
        type="number"
        min={1}
        inputMode="decimal"
        value={customTip}
        onChange={(e) => {
          onCustomTip(e.target.value)
          const n = Number(e.target.value)
          onTipAmount(Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0)
        }}
        placeholder="Custom tip (birr)"
        className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-sora focus:outline-none focus:ring-2 focus:ring-teal-500/30"
      />
    </div>
  )
}
