export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: { navy: { 50: '#EEF3FA', 100: '#D6E2F2', 600: '#17407A', 700: '#12335F', 800: '#0F2B52', 900: '#0B2545' } },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
      keyframes: { fadeIn: { from: { opacity: 0, transform: 'translateY(4px)' }, to: { opacity: 1, transform: 'none' } } },
      animation: { fadeIn: 'fadeIn .25s ease-out' },
    },
  },
  plugins: [],
};
