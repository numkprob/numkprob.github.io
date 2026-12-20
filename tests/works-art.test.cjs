const fs=require('fs'),a=require('node:assert/strict')
const cards=[...fs.readFileSync('index.html','utf8').matchAll(/<div class="card__media[^>]*>([^]*?)<\/div>/g)]
a.ok(cards.length>=16)
for(const [,art] of cards){
 const images=[...art.matchAll(/<img class="work-cover( solo-mono)?" src="([^"?]+)/g)]
 a.equal(images.filter(m=>!m[1]).length,1)
 a.equal(images.filter(m=>m[1]).length+(art.match(/<svg\b/g)||[]).length,1)
 for(const [, ,file] of images)a.ok(fs.existsSync(file),file)
 a.doesNotMatch(art,/grayscale\(|<image\b/)
}
