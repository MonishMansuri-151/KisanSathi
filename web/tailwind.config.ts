import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#EDF7EE',
          100: '#D8EEDB',
          600: '#216E27',
          700: '#1B5E20',
          800: '#144718',
        },
        surface: {
          page: '#F8F9F6',
          card: '#FFFFFF',
          muted: '#F1F3EE',
        },
        ink: {
          primary: '#171A16',
          secondary: '#4B5549',
          muted: '#6B7268',
        },
        border: {
          subtle: '#E2E6DF',
          strong: '#CBD2C7',
        },
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
