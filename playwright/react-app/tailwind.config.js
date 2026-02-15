/** @type {import('tailwindcss').Config} */
export default {
    content: ['./index.html', './src/**/*.{ts,tsx}'],
    theme: {
        extend: {
            colors: {
                background: 'hsl(224 39% 8%)',
                foreground: 'hsl(224 100% 96%)',
                card: 'hsl(223 32% 14%)',
                cardForeground: 'hsl(224 100% 96%)',
                primary: 'hsl(222 100% 68%)',
                primaryForeground: 'hsl(225 100% 8%)',
                muted: 'hsl(224 24% 22%)',
                mutedForeground: 'hsl(224 40% 75%)',
                border: 'hsl(224 28% 30%)',
                ring: 'hsl(222 100% 70%)',
            },
            borderRadius: {
                lg: '0.75rem',
                md: '0.5rem',
                sm: '0.375rem',
            },
            boxShadow: {
                panel: '0 12px 40px rgba(4, 10, 32, 0.45)',
            },
        },
    },
    plugins: [],
}