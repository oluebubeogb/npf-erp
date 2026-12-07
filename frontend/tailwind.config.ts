import type { Config } from 'tailwindcss';

// NPF brand palette (from the official NPF website). No red anywhere.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      white: '#FFFFFF',
      navy: { DEFAULT: '#13174B', 50: '#EEF0FA', 100: '#D9DCF2', 200: '#B3B9E4', 700: '#1B2066', 900: '#0B0E30' },
      royal: { DEFAULT: '#0E0E80', 50: '#ECECFB' },
      green: { DEFAULT: '#008042', 50: '#E5F4EC', 700: '#006634' },
      yellow: { DEFAULT: '#FEFE0B', 50: '#FFFFE0', 600: '#D9D900' },
      ink: '#020617',
      soft: { DEFAULT: '#7E91FF', 50: '#EEF1FF', 100: '#DDE3FF' },
      gray: { 50: '#F7F8FB', 100: '#EEF0F5', 200: '#DDE1EA', 300: '#C4CAD6', 400: '#8E97A8', 500: '#646D80', 600: '#474F60', 700: '#2E3442' },
    },
    extend: {
      fontFamily: { sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'] },
    },
  },
  plugins: [],
};
export default config;
