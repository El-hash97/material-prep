const v = name => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Palet 60/30/10: cast iron (halaman, sidebar) · lichen grey (card/tile) · signal orange (aksen).
      // Nilai ada di CSS variable (index.css) supaya .tile/.card/.lichen bisa membalik ramp ke lichen terang.
      colors: {
        iron: Object.fromEntries([950, 900, 850, 800, 750, 700, 600, 500].map(k => [k, v(`iron-${k}`)])),
        paper: v('paper'),
        steel: { DEFAULT: v('steel'), dim: v('steel-dim'), faint: v('steel-faint') },
        signal: v('signal'),
        danger: v('danger'),
        success: v('success'),
        info: v('info'),
        white: v('ink'), // garis tipis & tint: putih di atas besi, gelap di atas lichen
      },
      // Teks semantik pakai versi "ink" yang lolos kontras di permukaan masing-masing.
      textColor: {
        signal: v('signal-ink'),
        danger: v('danger-ink'),
        success: v('success-ink'),
        info: v('info-ink'),
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Plus Jakarta Sans"', 'ui-sans-serif', 'sans-serif'],
      },
      keyframes: {
        fadeInScale: {
          '0%': { opacity: '0', transform: 'scale(0.97)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
        slideInLeft: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        sweep: {
          '0%': { transform: 'translateX(-120%)' },
          '100%': { transform: 'translateX(220%)' },
        },
      },
      animation: {
        fadeInScale: 'fadeInScale 160ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        slideInLeft: 'slideInLeft 220ms cubic-bezier(0.2, 0.8, 0.2, 1)',
        sweep: 'sweep 2.8s cubic-bezier(0.4, 0, 0.2, 1) infinite',
      },
    },
  },
  plugins: [],
}
