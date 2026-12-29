{
  const cues = __TIMES__;
  const input = document.getElementById('spoken'), hits = document.getElementById('hits');
  const voice = document.getElementById('voice');
  const clean = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const show = () => {
    hits.replaceChildren();
    const term = clean(input.value);
    if (!term) return;
    const matches = cues.filter(cue => clean(cue[2]).includes(term));
    if (!matches.length) hits.textContent = '没有匹配的片段。可以试试单个人名。';
    for (const [seconds, label, text] of matches) {
      const button = document.createElement('button');
      button.textContent = label + '　' + text;
      button.addEventListener('click', () => {
        voice.currentTime = seconds;
        voice.play().catch(() => { voice.focus(); });
        hits.querySelectorAll('button').forEach(el => {el.classList.toggle('active', el === button)});
      });
      hits.append(button);
    }
  };
  input.addEventListener('input', show);
}
