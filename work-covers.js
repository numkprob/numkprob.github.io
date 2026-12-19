const works = document.querySelector('#works');
const picker = works.querySelector('.cover-picker');
const storageKey = 'portfolio.workCover';

function showCoverStyle(style) {
  works.dataset.workCover = style;
  picker.querySelector('[value="' + style + '"]').checked = true;
}

try {
  showCoverStyle(localStorage.getItem(storageKey) === 'mono' ? 'mono' : 'color');
} catch {
  showCoverStyle('color');
}

picker.addEventListener('change', event => {
  const style = event.target.value;
  showCoverStyle(style);
  try {
    localStorage.setItem(storageKey, style);
  } catch {
    // The selected style still applies when storage is unavailable.
  }
});
picker.hidden = false;
