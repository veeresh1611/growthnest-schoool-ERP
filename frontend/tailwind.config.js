/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7f2',
          100: '#d5ebdf',
          200: '#aed8c2',
          300: '#7bbd9d',
          400: '#499d77',
          500: '#267f5a',
          600: '#166445',
          700: '#0f4f36',
          800: '#0c3f2c',
          900: '#083324',
          950: '#041d14',
        },
        gold: {
          50: '#fdf9ec',
          100: '#f9eec9',
          200: '#f3db8f',
          300: '#ebc154',
          400: '#e2a82a',
          500: '#c88b18',
          600: '#a66b12',
          700: '#854e12',
          800: '#6e3f15',
          900: '#5c3416',
        },
        navy: {
          50: '#f1f5f9',
          100: '#e2e8f0',
          700: '#1e293b',
          800: '#132238',
          900: '#0c1829',
          950: '#070f1b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
