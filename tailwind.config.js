/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          50: '#fbf8f3',
          100: '#f5f0e8',
          200: '#ebe3d6',
          300: '#ddd2c0',
        },
        espresso: {
          50: '#f4f1ee',
          100: '#e4ddd6',
          200: '#c9bdb0',
          300: '#a89482',
          400: '#8a7260',
          500: '#6f5949',
          600: '#5a463a',
          700: '#46372e',
          800: '#2f241e',
          900: '#1c1512',
        },
        // Keep primary/secondary aliases for admin & legacy pages
        primary: {
          50: '#fbf8f3',
          100: '#f5f0e8',
          200: '#ebe3d6',
          300: '#ddd2c0',
          400: '#a89482',
          500: '#6f5949',
          600: '#5a463a',
          700: '#46372e',
          800: '#2f241e',
          900: '#1c1512',
        },
        secondary: {
          50: '#f8f5f0',
          100: '#ede6d8',
          200: '#dacbb0',
          300: '#c2a882',
          400: '#a88a5a',
          500: '#8b6f47',
          600: '#6d5638',
          700: '#56442e',
          800: '#463829',
          900: '#3b3024',
        },
        accent: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          200: '#bae6fd',
          300: '#7dd3fc',
          400: '#38bdf8',
          500: '#0ea5e9',
          600: '#0284c7',
          700: '#0369a1',
          800: '#075985',
          900: '#0c4a6e',
        },
      },
      fontFamily: {
        sans: ['Outfit', 'system-ui', 'sans-serif'],
        display: ['Cormorant Garamond', 'Georgia', 'serif'],
        sora: ['Outfit', 'system-ui', 'sans-serif'],
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-in-out',
        'slide-up': 'slideUp 0.5s ease-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
