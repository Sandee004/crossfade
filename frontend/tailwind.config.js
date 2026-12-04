/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'monospace'],
      },
      colors: {
        pitch: '#08080A',
        slatecard: '#111115',
        hairline: '#24242C',
        volt: '#D4FF00',
        newsprint: '#F2EFE9',
        signal: '#E63900',
        chalk: '#F7F7F5',
      },
      keyframes: {
        marquee: {
          '0%': { transform: 'translateX(0%)' },
          '100%': { transform: 'translateX(-50%)' },
        },
        scanline: {
          '0%': { top: '0%' },
          '50%': { top: '96%' },
          '100%': { top: '0%' },
        },
      },
      animation: {
        marquee: 'marquee 26s linear infinite',
        scanline: 'scanline 1.6s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
