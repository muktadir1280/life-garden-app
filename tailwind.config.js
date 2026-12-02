/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./index.html', './js/**/*.js'],
  theme: { extend: { fontFamily: { sans: ['Nunito', 'ui-sans-serif', 'system-ui'] } } },
  plugins: [],
};
