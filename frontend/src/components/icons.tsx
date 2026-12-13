/** The page's one icon set: 20px strokes in `currentColor`, always decorative. */
function Icon({ d }: { d: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={d} />
    </svg>
  )
}

export const CloseIcon = () => <Icon d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
export const AlertIcon = () => <Icon d="M10 6.5v4.5M10 14h.01M10 2.5l8 14H2z" />
