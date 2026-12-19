/** @type {import('tailwindcss').Config} */
const v = (n) => `rgb(var(--${n}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        bg: v('bg'), panel: v('panel'), raised: v('raised'), line: v('line'),
        ink: v('ink'), dim: v('dim'), faint: v('faint'),
        accent: v('accent'), accent2: v('accent2'), fill: v('fill'), onfill: v('onfill'),
        good: v('good'), warn: v('warn'), bad: v('bad'), info: v('info'),
      },
      fontFamily: {
        head: ['"Barlow Condensed"', 'Arial Narrow', 'sans-serif'],
        body: ['Inter', '-apple-system', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
