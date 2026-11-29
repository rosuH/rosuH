export function audition(panel, pick) {
  const menu = panel.querySelector('select');
  const player = panel.querySelector('audio');
  const credit = panel.querySelector('#music-credit');
  const status = panel.querySelector('#music-status');
  panel.hidden = false;
  player.volume = .4;
  if ([...menu.options].some(option => option.value === pick)) menu.value = pick;

  async function playSelection() {
    const option = menu.selectedOptions[0];
    credit.href = 'https://incompetech.com/music/royalty-free/index.html?isrc=' + option.dataset.isrc;
    status.textContent = '';
    player.src = './assets/music/' + option.value + '.mp3';
    try {
      await player.play();
    } catch (error) {
      if (option !== menu.selectedOptions[0] || error.name === 'AbortError') return;
      status.textContent = error.name === 'NotAllowedError' ? '点播放开始试听' : '暂时无法播放这首曲子';
    }
  }
  player.addEventListener('playing', () => { status.textContent = ''; });
  player.addEventListener('ended', () => {
    menu.selectedIndex = (menu.selectedIndex + 1) % menu.options.length;
    playSelection();
  });
  menu.addEventListener('change', playSelection);
  playSelection();
}
