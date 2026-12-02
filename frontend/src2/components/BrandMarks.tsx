interface LogoProps {
  className?: string;
}

export function SpotifyLogo({ className = 'w-10 h-10' }: LogoProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="11" fill="#1DB954" />
      <path
        d="M17.28 10.67c-2.99-1.78-7.92-1.94-10.78-1.07a.85.85 0 0 1-.5-1.63c3.28-1 8.73-.8 12.18 1.24a.85.85 0 0 1-.9 1.46Zm-.1 2.75a.7.7 0 0 1-.97.23c-2.55-1.57-6.44-2.02-9.46-1.1a.7.7 0 1 1-.41-1.35c3.45-1.04 7.73-.54 10.61 1.24.33.2.43.64.23.98Zm-1.12 2.64a.56.56 0 0 1-.77.19c-2.16-1.32-4.88-1.62-8.08-.89a.56.56 0 1 1-.25-1.1c3.5-.8 6.51-.46 8.91 1.02.27.16.35.51.19.78Z"
        fill="#0B0B0D"
      />
    </svg>
  );
}

export function YouTubeLogo({ className = 'w-10 h-10' }: LogoProps) {
  return (
    <svg
      viewBox="0 0 28 20"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M27.42 3.12a3.52 3.52 0 0 0-2.48-2.49C22.75 0 14 0 14 0S5.25 0 3.06.63A3.52 3.52 0 0 0 .58 3.12C0 5.32 0 9.92 0 9.92s0 4.6.58 6.8a3.52 3.52 0 0 0 2.48 2.49C5.25 19.84 14 19.84 14 19.84s8.75 0 10.94-.63a3.52 3.52 0 0 0 2.48-2.49c.58-2.2.58-6.8.58-6.8s0-4.6-.58-6.8Z"
        fill="#E62117"
      />
      <path d="M11.2 14.16 18.48 9.92 11.2 5.68v8.48Z" fill="#FFFFFF" />
    </svg>
  );
}
