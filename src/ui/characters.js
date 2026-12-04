// The cast. Every face is a small SVG so it stays crisp at any size.
const PALETTES = {
  cat: { fur: '#40364e', dark: '#2b2436', light: '#d9c8d8', ear: '#7d6a86' },
  fox: { fur: '#d97843', dark: '#a24e21', light: '#f5cda6', ear: '#f0b089' },
  otter: { fur: '#7d5b45', dark: '#5a3f2f', light: '#dcbb99', ear: '#9a7259' },
  stag: { fur: '#c49a6c', dark: '#8f6842', light: '#f0d7b6', ear: '#d9b48a' },
  bear: { fur: '#8a6a4e', dark: '#634a35', light: '#e0c4a4', ear: '#a5825f' },
  pig: { fur: '#e6a2b2', dark: '#c07b8c', light: '#f8d2da', ear: '#f2bcc8' },
}

function ears(kind, p) {
  switch (kind) {
    case 'bear':
    case 'otter':
      return `
        <circle cx="30" cy="38" r="14" fill="${p.dark}"/>
        <circle cx="90" cy="38" r="14" fill="${p.dark}"/>
        <circle cx="30" cy="39" r="7" fill="${p.ear}"/>
        <circle cx="90" cy="39" r="7" fill="${p.ear}"/>`
    case 'stag':
      return `
        <path d="M42 34 q-9 -13 -17 -17 M33 25 q-2 -9 5 -12 M78 34 q9 -13 17 -17 M87 25 q2 -9 -5 -12"
              stroke="${p.dark}" stroke-width="4" fill="none" stroke-linecap="round"/>
        <ellipse cx="27" cy="44" rx="9" ry="12" fill="${p.dark}" transform="rotate(-24 27 44)"/>
        <ellipse cx="93" cy="44" rx="9" ry="12" fill="${p.dark}" transform="rotate(24 93 44)"/>`
    case 'pig':
      return `
        <path d="M28 48 L31 18 L54 35 Z" fill="${p.dark}"/>
        <path d="M92 48 L89 18 L66 35 Z" fill="${p.dark}"/>
        <path d="M33 44 L35 27 L50 38 Z" fill="${p.ear}"/>
        <path d="M87 44 L85 27 L70 38 Z" fill="${p.ear}"/>`
    default:
      return `
        <path d="M27 50 L30 12 L56 35 Z" fill="${p.dark}"/>
        <path d="M93 50 L90 12 L64 35 Z" fill="${p.dark}"/>
        <path d="M33 46 L35 24 L52 38 Z" fill="${p.ear}"/>
        <path d="M87 46 L85 24 L68 38 Z" fill="${p.ear}"/>`
  }
}

function eyes(mood) {
  const eye = (x) => {
    if (mood === 'happy') {
      return `<path d="M${x - 6} 62 q6 -8 12 0" stroke="#20161f" stroke-width="3.4" fill="none" stroke-linecap="round"/>`
    }
    if (mood === 'sad') {
      return `<circle cx="${x}" cy="63" r="3.4" fill="#20161f"/>
        <path d="M${x - 7} 54 q7 -5 13 1" stroke="#20161f" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
    }
    if (mood === 'smug') {
      return `<path d="M${x - 6} 60 h12" stroke="#20161f" stroke-width="3.2" stroke-linecap="round"/>
        <circle cx="${x + 2}" cy="64" r="1.9" fill="#20161f"/>`
    }
    return `<circle cx="${x}" cy="62" r="3.9" fill="#20161f"/>
      <circle cx="${x + 1.4}" cy="60.5" r="1.2" fill="#fff"/>`
  }
  return eye(47) + eye(73)
}

function mouth(mood) {
  if (mood === 'happy') return '<path d="M52 87 q8 8 16 0" stroke="#20161f" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
  if (mood === 'sad') return '<path d="M52 91 q8 -7 16 0" stroke="#20161f" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
  if (mood === 'smug') return '<path d="M51 88 q9 4 17 -2" stroke="#20161f" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
  return '<path d="M55 88 q5 5 10 0" stroke="#20161f" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
}

function accessories(list) {
  let out = ''
  for (const item of list) {
    if (item === 'bowtie') {
      out += `
        <path d="M59 108 l-14 -7 v14 z" fill="#e7c374"/>
        <path d="M61 108 l14 -7 v14 z" fill="#e7c374"/>
        <circle cx="60" cy="108" r="3.6" fill="#b98a3c"/>`
    }
    if (item === 'monocle') {
      out += `
        <circle cx="73" cy="62" r="10.5" stroke="#e7c374" stroke-width="2" fill="rgba(255,255,255,0.06)"/>
        <path d="M80 71 q7 8 4 17" stroke="#e7c374" stroke-width="1.5" fill="none"/>`
    }
    if (item === 'shades') {
      out += `
        <rect x="38" y="55" width="16" height="11" rx="4" fill="#1b141d"/>
        <rect x="66" y="55" width="16" height="11" rx="4" fill="#1b141d"/>
        <path d="M54 59 h12 M38 58 l-6 -2 M82 58 l6 -2" stroke="#1b141d" stroke-width="2.6"/>`
    }
    if (item === 'pearls') {
      out += `<g fill="#f6ecd9">${[42, 48, 54, 60, 66, 72, 78].map((x, i) => `<circle cx="${x}" cy="${102 + Math.abs(i - 3) * 1.4}" r="2.3"/>`).join('')}</g>`
    }
    if (item === 'flower') {
      out += `<g transform="translate(92 34)"><circle r="4" fill="#e58a9a"/><circle cx="-3" cy="-2" r="2.6" fill="#f3b6c1"/><circle cx="3" cy="-2" r="2.6" fill="#f3b6c1"/><circle cx="0" cy="3" r="2.6" fill="#f3b6c1"/></g>`
    }
  }
  return out
}

export function avatarSVG(kind = 'fox', mood = 'neutral', accessoryList = ['bowtie']) {
  const p = PALETTES[kind] ?? PALETTES.fox
  return `<svg viewBox="0 0 120 120" role="img" aria-hidden="true" focusable="false">
    ${ears(kind, p)}
    <ellipse cx="60" cy="66" rx="36" ry="33" fill="${p.fur}"/>
    <ellipse cx="60" cy="66" rx="36" ry="33" fill="none" stroke="rgba(0,0,0,0.16)" stroke-width="1.5"/>
    <ellipse cx="60" cy="82" rx="23" ry="17" fill="${p.light}"/>
    <ellipse cx="36" cy="74" rx="7.5" ry="4.5" fill="#e2727f" opacity="0.4"/>
    <ellipse cx="84" cy="74" rx="7.5" ry="4.5" fill="#e2727f" opacity="0.4"/>
    ${eyes(mood)}
    <ellipse cx="60" cy="76" rx="6.2" ry="4.6" fill="#2a1c24"/>
    ${mouth(mood)}
    ${accessories(accessoryList)}
  </svg>`
}

export function avatarHTML(kind, mood = 'neutral', accessoryList = ['bowtie'], extraClass = '') {
  return `<span class="avatar ${extraClass}" data-mood="${mood}">${avatarSVG(kind, mood, accessoryList)}</span>`
}
