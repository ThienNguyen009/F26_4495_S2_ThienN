// App mark: a pulse line on a green gradient tile. Used in the navbar and on the auth pages.
export function AppLogo({ size = 30 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.27),
        color: '#fff',
        background: 'linear-gradient(135deg, var(--mantine-color-brand-6), var(--mantine-color-brand-8))',
        boxShadow: '0 2px 6px color-mix(in srgb, var(--mantine-color-brand-7) 35%, transparent)',
      }}
    >
      <svg
        width={size * 0.55}
        height={size * 0.55}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </svg>
    </span>
  )
}
