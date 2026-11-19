import { Instagram } from 'lucide-react'

const INSTAGRAM_URL = 'https://www.instagram.com/unitedfurnitureaddis/'

const Footer = () => {
  return (
    <footer className="border-t border-cream-200 bg-cream-100">
      <div className="container mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-center justify-between gap-4">
        <p className="font-display text-xl text-espresso-900 tracking-wide">Messanta Coffee</p>
        <a
          href={INSTAGRAM_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 text-sm font-sans font-light text-espresso-600 hover:text-espresso-900 transition-colors"
        >
          <Instagram className="h-4 w-4" strokeWidth={1.5} />
          Instagram
        </a>
      </div>
    </footer>
  )
}

export default Footer
