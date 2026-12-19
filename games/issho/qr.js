// Fixed QR version 4-L, byte mode, mask 0. All invitation URLs are ASCII.
// Render locally so the invitation never goes to an image service.
export function qrMatrix(url) {
  const bytes = new TextEncoder().encode(url)
  if (bytes.length>78) throw Error('Invitation URL too long')
  const words = [0x40 | bytes.length>>4]
  let tail = bytes.length<<4
  for (const b of bytes) {
    words.push((tail & 255) | b>>4)
    tail = b<<4
  }
  words.push(tail & 255)
  for (let i=0;words.length<80;i++) words.push(i%2 ? 17 : 236)

  // One Reed-Solomon block with 20 error correction bytes.
  function mul(x,y) {
    let result = 0
    for (;y;y>>=1) {
      if (y&1) result ^= x
      x = (x<<1) ^ (x&128 ? 0x11d : 0)
    }
    return result
  }
  let polynomial = [1]
  for (let i=0,root=1;i<20;i++,root=mul(root,2)) {
    polynomial = [...polynomial,0].map((v,j)=>v ^ mul(polynomial[j-1]||0,root))
  }
  const check = Array(20).fill(0)
  for (const word of words) {
    const factor = word ^ check.shift()
    check.push(0)
    for (let i=0;i<20;i++) check[i] ^= mul(factor,polynomial[i+1])
  }
  words.push(...check,0)
  const grid = Array.from({length:33},()=>Array(33).fill(null))
  for (let i=0;i<33;i++) grid[6][i] = grid[i][6] = i%2===0
  for (const [x,y] of [[3,3],[29,3],[3,29],[26,26]]) {
    const size = x===26 ? 2 : 4
    for (let r=-size;r<=size;r++) for (let c=-size;c<=size;c++) {
      const d = Math.max(Math.abs(r),Math.abs(c))
      if (grid[y+r] && x+c>=0 && x+c<33)
        grid[y+r][x+c] = size===2 ? d!==1 : d!==2 && d!==4
    }
  }
  for (let i=0;i<15;i++) {
    const bit = Boolean(0x77c4 & (1<<i))
    grid[i<6?i:i<8?i+1:18+i][8] = bit
    grid[8][i<8?32-i:i===8?7:14-i] = bit
  }
  grid[25][8] = true
  let pos = 0, up = true
  for (let right=32;right>0;right-=2,up=!up) {
    if (right===6) right--
    for (let i=0;i<33;i++) {
      const y = up ? 32-i : i
      for (const x of [right,right-1]) if (grid[y][x]===null) {
        const bit = words[pos>>3] >> (7-pos%8) & 1
        grid[y][x] = Boolean(bit ^ ((x+y)%2===0))
        pos++
      }
    }
  }
  return grid
}

export function drawQr(canvas,url) {
  canvas.width = canvas.height = 410
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0,0,410,410)
  ctx.fillStyle = 'black'
  qrMatrix(url).forEach((row,y)=>row.forEach((dark,x)=>{
    if (dark) ctx.fillRect(40+x*10,40+y*10,10,10)
  }))
}
