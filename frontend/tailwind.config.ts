import type { Config } from 'tailwindcss';

// NPF brand palette (from the official NPF website). No red anywhere.
// Active UI = royal-blue icon/text on a soft amber tint; inactive = grey.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: '#FFFFFF',
      black: '#000000',
      navy: { DEFAULT: '#13174B', 50: '#EEF0FA', 100: '#D9DCF2', 200: '#B3B9E4', 600: '#20266B', 700: '#1B2066', 800: '#10143F', 900: '#0B0E30' },
      royal: { DEFAULT: '#0E0E80', 50: '#ECECFB', 100: '#DADAF6', 600: '#1A1AA0' },
      green: { DEFAULT: '#008042', 50: '#E5F4EC', 100: '#C9E9D7', 700: '#006634' },
      yellow: { DEFAULT: '#FEFE0B', 50: '#FFFFE0', 600: '#D9D900' },
      amber: { 50: '#FFFBEB', 100: '#FEF3C7', 200: '#FDE68A', 700: '#8A6100' },
      ink: '#020617',
      soft: { DEFAULT: '#7E91FF', 50: '#EEF1FF', 100: '#DDE3FF' },
      gray: { 25: '#FBFBFD', 50: '#F7F8FB', 100: '#EEF0F5', 200: '#DDE1EA', 300: '#C4CAD6', 400: '#8E97A8', 500: '#646D80', 600: '#474F60', 700: '#2E3442' },
    },
    extend: {
      // Sitewide type scale, about 6-7% smaller than Tailwind defaults (user request).
      fontSize: {
        xs: ['0.7rem', { lineHeight: '1rem' }],
        sm: ['0.82rem', { lineHeight: '1.2rem' }],
        base: ['0.9375rem', { lineHeight: '1.4rem' }],
        lg: ['1.05rem', { lineHeight: '1.6rem' }],
        xl: ['1.17rem', { lineHeight: '1.65rem' }],
        '2xl': ['1.4rem', { lineHeight: '1.9rem' }],
        '3xl': ['1.75rem', { lineHeight: '2.1rem' }],
        '4xl': ['2.1rem', { lineHeight: '2.4rem' }],
      },
      fontFamily: { sans: ['Inter Variable', 'Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
      borderRadius: { xl: '14px', '2xl': '18px' },
      boxShadow: {
        card: '0 1px 2px rgba(19,23,75,.04), 0 4px 16px -6px rgba(19,23,75,.08)',
        lift: '0 2px 4px rgba(19,23,75,.05), 0 14px 32px -12px rgba(19,23,75,.18)',
        pop: '0 12px 40px -8px rgba(11,14,48,.28)',
        ctrl: '0 1px 2px rgba(0,0,0,.08), 0 4px 12px rgba(19,23,75,.14)',
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-up': { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
        'scale-in': { from: { opacity: '0', transform: 'scale(.97)' }, to: { opacity: '1', transform: 'none' } },
        'slide-in-left': { from: { transform: 'translateX(-100%)' }, to: { transform: 'none' } },
        'from-rail': { from: { opacity: '0', transform: 'translateX(-10px)' }, to: { opacity: '1', transform: 'none' } },
        'sheet-up': { from: { opacity: '0', transform: 'translateY(24px)' }, to: { opacity: '1', transform: 'none' } },
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'none' } },
        'slide-up': { from: { transform: 'translateY(100%)' }, to: { transform: 'none' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        pulse2: { '0%,100%': { opacity: '1' }, '50%': { opacity: '.35' } },
      },
      animation: {
        'fade-in': 'fade-in .2s ease-out both',
        'fade-up': 'fade-up .28s cubic-bezier(.2,.7,.3,1) both',
        'scale-in': 'scale-in .18s cubic-bezier(.2,.7,.3,1) both',
        'slide-in-left': 'slide-in-left .24s cubic-bezier(.2,.7,.3,1) both',
        'from-rail': 'from-rail .22s cubic-bezier(.2,.7,.3,1) both',
        'sheet-up': 'sheet-up .24s cubic-bezier(.2,.7,.3,1) both',
        'slide-in-right': 'slide-in-right .24s cubic-bezier(.2,.7,.3,1) both',
        'slide-up': 'slide-up .26s cubic-bezier(.2,.7,.3,1) both',
        'live-dot': 'pulse2 2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
export default config;
