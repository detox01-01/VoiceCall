/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#090d16',
        surface: '#111827',
      },
    },
  },
  plugins: [],
};
