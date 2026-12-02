import sharp from 'sharp'
import pngToIco from 'png-to-ico'
import { mkdir, writeFile } from 'node:fs/promises'

await mkdir('build', { recursive: true })

const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="paper" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#FCFBF7"/>
      <stop offset="1" stop-color="#F2F5FB"/>
    </linearGradient>
    <linearGradient id="ink" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2E6BFF"/>
      <stop offset="1" stop-color="#1D49BA"/>
    </linearGradient>
    <clipPath id="squircle">
      <rect x="72" y="72" width="880" height="880" rx="216"/>
    </clipPath>
  </defs>
  <g clip-path="url(#squircle)">
    <rect x="72" y="72" width="880" height="880" fill="url(#paper)"/>
    <g stroke="#D9E5F6" stroke-width="7">
      ${Array.from({ length: 15 }, (_, i) => `<line x1="${72 + i * 63}" y1="72" x2="${72 + i * 63}" y2="952"/>`).join('')}
      ${Array.from({ length: 15 }, (_, i) => `<line x1="72" y1="${72 + i * 63}" x2="952" y2="${72 + i * 63}"/>`).join('')}
    </g>
    <g stroke="#C7D8EF" stroke-width="10">
      <line x1="387" y1="72" x2="387" y2="952"/>
      <line x1="702" y1="72" x2="702" y2="952"/>
      <line x1="72" y1="387" x2="952" y2="387"/>
      <line x1="72" y1="702" x2="952" y2="702"/>
    </g>
    <path d="M305 330 L305 730 M305 330 L695 330 M305 510 L610 510"
      fill="none" stroke="url(#ink)" stroke-width="92" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M672 654 C 748 590, 786 664, 716 706 C 654 744, 596 700, 652 648"
      fill="none" stroke="#1D222B" stroke-width="38" stroke-linecap="round" opacity="0.82"/>
    <circle cx="716" cy="690" r="16" fill="#1D222B" opacity="0.82"/>
  </g>
</svg>`

await sharp(Buffer.from(svg)).png().resize(1024, 1024).toFile('build/icon.png')

const sizes = [16, 24, 32, 48, 64, 128, 256]
const buffers = []
for (const size of sizes) {
  buffers.push(await sharp(Buffer.from(svg)).png().resize(size, size).toBuffer())
}
await writeFile('build/icon.ico', await pngToIco(buffers))
console.log('[fikr] Wrote build/icon.png and build/icon.ico')
