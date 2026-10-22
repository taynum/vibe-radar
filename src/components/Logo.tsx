interface Props {
  size?: number; // height in px
  className?: string;
}

export default function Logo({ size = 40, className }: Props) {
  return (
    <svg
      viewBox="60 20 280 340"
      height={size}
      width={(size * 280) / 340}
      role="img"
      aria-label="vibe/radar logo"
      className={className}
    >
      {/* chef hat, tilted slightly like the original */}
      <g transform="rotate(-6 200 150)" fill="#dff902">
        <circle cx="200" cy="85" r="52" />
        <circle cx="127" cy="122" r="46" />
        <circle cx="273" cy="120" r="48" />
        <path d="M112 130 H292 V215 Q292 221 286 221 H118 Q112 221 112 215 Z" />

        {/* v/v marks */}
        <g fill="none" stroke="#0c0f08" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M138 150 L151 171 L164 150" />
          <path d="M187 173 L203 146" />
          <path d="M230 150 L246 171 L262 148" />
        </g>
      </g>

      {/* eyes */}
      <circle cx="152" cy="270" r="14" fill="#dff902" />
      <circle cx="242" cy="268" r="14" fill="#dff902" />

      {/* smile */}
      <path d="M133 320 Q205 360 268 313" fill="none" stroke="#dff902" strokeWidth="14" strokeLinecap="round" />

      {/* monocle over the right eye */}
      <circle cx="242" cy="268" r="29" fill="rgba(223,249,2,0.10)" stroke="#dff902" strokeWidth="5" />
      <path d="M225 256 A19 19 0 0 1 240 248" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.8" />

      {/* monocle chain */}
      <path d="M263 289 Q300 300 296 345" fill="none" stroke="#dff902" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}