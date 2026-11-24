<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="2560" height="1280" viewBox="0 0 2560 1280">
  <!-- Todoku README banner ({{MODE}}). Render: node .github/assets/render-banner.mjs -->
  <defs>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Funnel+Display:wght@600&amp;family=Funnel+Sans:wght@500&amp;family=Geist+Mono:wght@500&amp;display=block');
      .display { font-family: 'Funnel Display', sans-serif; font-weight: 600; }
      .body { font-family: 'Funnel Sans', sans-serif; font-weight: 500; }
      .mono { font-family: 'Geist Mono', monospace; font-weight: 500; }
    </style>
    <pattern id="px" width="26" height="26" patternUnits="userSpaceOnUse">
      <rect x="9" y="9" width="7" height="7" fill="{{DOT}}" />
    </pattern>
    <radialGradient id="glow" cx="0.42" cy="1.05" r="0.75">
      <stop offset="0" stop-color="{{GLOW_CORE}}" stop-opacity="{{GLOW_A}}" />
      <stop offset="0.45" stop-color="{{GLOW_MID}}" stop-opacity="{{GLOW_B}}" />
      <stop offset="1" stop-color="{{BG}}" stop-opacity="0" />
    </radialGradient>
    <radialGradient id="fieldMask" cx="0.35" cy="1" r="0.95">
      <stop offset="0" stop-color="#fff" stop-opacity="1" />
      <stop offset="0.55" stop-color="#fff" stop-opacity="0.55" />
      <stop offset="1" stop-color="#fff" stop-opacity="0" />
    </radialGradient>
    <mask id="field"><rect width="2560" height="1280" fill="url(#fieldMask)" /></mask>
    <clipPath id="screen1"><rect x="1478" y="214" width="474" height="1026" rx="46" /></clipPath>
    <clipPath id="screen2"><rect x="1992" y="134" width="474" height="1026" rx="46" /></clipPath>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="30" stdDeviation="40" flood-color="#000" flood-opacity="{{SHADOW}}" />
    </filter>
  </defs>

  <rect width="2560" height="1280" fill="{{BG}}" />
  <rect width="2560" height="1280" fill="url(#glow)" />
  <rect width="2560" height="1280" fill="url(#px)" mask="url(#field)" opacity="{{DOT_A}}" />

  <!-- Wordmark -->
  <text x="160" y="214" class="display" font-size="84" letter-spacing="-3" fill="{{INK}}">todoku</text>
  <circle cx="438" cy="156" r="11" fill="#ff5a1f" />

  <!-- Hero pair, the same words as the landing page -->
  <text class="display" font-size="118" letter-spacing="-4.5" fill="{{INK}}">
    <tspan x="152" y="452">Buy Nigerian airtime,</tspan>
    <tspan x="152" y="580">data, power and TV</tspan>
    <tspan x="152" y="708">with QIE.</tspan>
  </text>
  <text x="156" y="826" class="display" font-size="72" letter-spacing="-2.5" fill="{{ACCENT}}">Delivered, or your money back.</text>
  <text x="158" y="912" class="body" font-size="38" fill="{{MUTED}}">An escrow on QIE holds every payment until the bill arrives.</text>

  <!-- The order strip from the landing hero -->
  <g transform="translate(152 990)">
    <rect width="1230" height="118" rx="59" fill="{{STRIP}}" stroke="{{STRIP_LINE}}" stroke-width="2" />
    <clipPath id="logo"><circle cx="66" cy="59" r="36" /></clipPath>
    <image x="30" y="23" width="72" height="72" href="../../public/logos/mtn.png" clip-path="url(#logo)" preserveAspectRatio="xMidYMid slice" />
    <text x="122" y="54" class="body" font-size="30" fill="{{INK}}">₦500 MTN airtime</text>
    <text x="122" y="90" class="body" font-size="24" fill="{{MUTED}}">Paid in QIE, held on QIE</text>
    <line x1="470" y1="59" x2="985" y2="59" stroke="{{STRIP_LINE}}" stroke-width="3" />
    <line x1="470" y1="59" x2="985" y2="59" stroke="#ff6a33" stroke-width="3" />
    <circle cx="470" cy="59" r="11" fill="#ff6a33" />
    <circle cx="740" cy="59" r="11" fill="#ff6a33" />
    <rect x="985" y="27" width="220" height="64" rx="32" fill="{{OK_BG}}" />
    <path d="M1012 60 l10 10 l20 -22" fill="none" stroke="{{OK_INK}}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    <text x="1054" y="70" class="body" font-size="28" fill="{{OK_INK}}">Delivered</text>
  </g>

  <!-- Two real screens: the price held for 60 seconds, and the receipt with both transactions -->
  <g filter="url(#shadow)">
    <rect x="1462" y="198" width="506" height="1058" rx="62" fill="{{BEZEL}}" />
    <image x="1478" y="214" width="474" height="1026" preserveAspectRatio="xMidYMin slice" clip-path="url(#screen1)" href="../../public/docs/shots/phone/pay-review.webp" />
  </g>
  <g filter="url(#shadow)">
    <rect x="1976" y="118" width="506" height="1058" rx="62" fill="{{BEZEL}}" />
    <image x="1992" y="134" width="474" height="1026" preserveAspectRatio="xMidYMin slice" clip-path="url(#screen2)" href="../../public/docs/shots/phone/order-delivered.webp" />
  </g>
</svg>
