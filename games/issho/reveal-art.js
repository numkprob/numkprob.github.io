const characters = [
  '<path d="M16 38Q6 39 6 28m49 11q10 0 11-12M26 52l-2 8h-5m26-8 5 8h4"/><path fill="#ffb28f" d="M12 42Q12 29 24 22Q32 16 35 11Q41 19 48 21Q60 26 60 41Q60 55 36 55T12 42Z"/><path d="M35 12Q21 9 26 5Q31 2 35 12Q42 2 47 6Q48 11 35 12M22 35q4-8 9 0m9 0q4-8 9 0"/><path fill="#fff8eb" d="M30 40q6 2 12 0q-5 15-12 0Z"/>',
  '<path d="M18 42Q10 53 6 44M54 35Q68 34 65 20M27 50l-2 10h-6m25-9q10 13 16 2"/><path fill="#82e0cf" d="M15 42L13 15Q13 7 25 18L42 15Q54 1 55 12L59 40Q62 51 46 53L28 55Q15 56 15 42Z"/><path d="M25 30v5m18-8 1 5M30 39q4 6 7-1q4 5 7-2M18 40l5-1m26-4 5-1"/>'
]

export const escapeText = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function mascot(index) {
  return '<svg class="issho-mascot" viewBox="0 0 72 66" aria-hidden="true" stroke="#22223d" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" fill="none">' +
    characters[index] + '</svg>'
}

export function choicesMarkup(choices, counts) {
  const cards = choices.map((text, index) =>
    '<div class="issho-choice issho-choice-' + index + '">' + mascot(index) +
    '<span class="issho-side">' + (index === 0 ? 'A' : 'B') + '</span>' +
    '<strong class="issho-choice-text">' + escapeText(text) + '</strong>' +
    (counts ? '<span class="issho-count">' + counts[index] + '票</span>' : '') + '</div>')
  return '<div class="issho-pair' + (counts ? ' issho-opening' : '') + '">' + cards.join('') + '</div>'
}

export const revealStyles = `
.issho-title-art { display:flex; justify-content:center; gap:12px; margin-bottom:8px }
.issho-pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; margin:16px 0; align-items:stretch }
.issho-choice { min-width:0; display:flex; flex-direction:column; align-items:center; gap:5px; padding:8px 6px 12px; border:2px solid #22223d; border-radius:17px; background:#ffe0cc }
.issho-choice-1 { background:#c3f4eb; border-radius:9px 20px 9px 20px }
#card .issho-mascot { display:block; width:min(70px,100%); height:auto; margin:0 }
.issho-side { font-size:.78rem; font-weight:800 }
.issho-choice-text { overflow-wrap:anywhere; font-size:clamp(.95rem,3vw,1.18rem); line-height:1.35 }
.issho-count { margin-top:auto; padding-top:4px; font-size:1.45rem; line-height:1; font-weight:800 }
.issho-opening .issho-mascot { animation:issho-pop 220ms ease-out both }
.issho-recap-open { margin:7px 0 0; min-height:44px; padding:6px 10px; width:auto; color:#22223d; background:#fff }
@keyframes issho-pop { from { transform:translateY(5px) scale(.93) } to { transform:translateY(0) scale(1) } }
@media (prefers-reduced-motion:reduce) { .issho-opening .issho-mascot { animation:none } }
`;

export const titleArt = '<div class="issho-title-art" aria-hidden="true">' + mascot(0) + mascot(1) + '</div>'
