/** The corner square of a QR code, taken from the Restofy icon; only a decoration. */
export function QrMotif({ className }: Readonly<{ className: string }>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 240 200" className={`pointer-events-none ${className}`} fill="currentColor">
      <rect x="130" y="90" width="94" height="94" rx="28" fill="none" stroke="currentColor" strokeWidth="18" />
      <rect x="157" y="117" width="40" height="40" rx="11" className="fill-brand" />
      <rect x="86" y="84" width="24" height="24" rx="7" />
      <rect x="56" y="114" width="24" height="24" rx="7" />
      <rect x="86" y="144" width="24" height="24" rx="7" />
      <rect x="20" y="152" width="24" height="24" rx="7" className="fill-brand" />
      <rect x="126" y="44" width="24" height="24" rx="7" />
      <rect x="160" y="22" width="24" height="24" rx="7" className="fill-brand" />
      <rect x="194" y="50" width="24" height="24" rx="7" />
    </svg>
  );
}
