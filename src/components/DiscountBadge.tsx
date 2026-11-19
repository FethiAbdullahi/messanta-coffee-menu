import { DailyDiscount } from '../types/database'

interface DiscountBadgeProps {
  discount: DailyDiscount
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const DiscountBadge = ({ discount, size = 'md', className = '' }: DiscountBadgeProps) => {
  const sizeClasses = {
    sm: 'px-2 py-0.5 text-[10px]',
    md: 'px-2.5 py-1 text-xs',
    lg: 'px-3 py-1 text-sm',
  }

  const getDiscountText = () => {
    if (discount.discount_percentage) return `${discount.discount_percentage}% off`
    if (discount.discount_amount) return `${discount.discount_amount} ETB off`
    return 'Sale'
  }

  return (
    <span
      className={`
        inline-flex items-center font-sans font-medium
        bg-espresso-800/90 text-cream-50 rounded-md
        ${sizeClasses[size]}
        ${className}
      `}
    >
      {getDiscountText()}
    </span>
  )
}

interface SpecialBadgeProps {
  label: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export const SpecialBadge = ({ label, size = 'md', className = '' }: SpecialBadgeProps) => {
  const sizeClasses = {
    sm: 'px-2 py-0.5 text-[10px]',
    md: 'px-2.5 py-1 text-xs',
    lg: 'px-3 py-1 text-sm',
  }

  return (
    <span
      className={`
        inline-flex items-center font-sans font-medium
        bg-cream-50/95 text-espresso-800 rounded-md border border-cream-200
        ${sizeClasses[size]}
        ${className}
      `}
    >
      {label}
    </span>
  )
}

export default DiscountBadge
