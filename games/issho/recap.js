// Keep only a question index and the team's match flag. No individual answers.
export function recapMarkup(records, questions) {
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const group = (match, title) => {
    const rows = records.map(({question, unanimous}, index) => {
      if (unanimous !== match) return ''
      const [prompt, a, b] = questions[question].map(escape)
      return `<li><span>第${index + 1}問</span> ${prompt}<div>${a}　／　${b}</div><button class="issho-recap-open" type="button" data-recap-index="${index}">第${index + 1}問を開く</button></li>`
    }).filter(Boolean)
    const label = `${title}　${rows.length}問`
    if (!rows.length) return `<div class="recap-empty">${label}</div>`
    return `<details${records.length <= 3 ? ' open' : ''}><summary>${label}</summary><ul>${rows.join('')}</ul></details>`
  }
  return `<div class="recap">${group(true,'全員一致')}${group(false,'意見が割れたお題')}</div>`
}
