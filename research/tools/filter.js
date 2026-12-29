{
  const $ = id => document.getElementById(id);
  const query = $('q'), type = $('category'), rows = [...document.querySelectorAll('article')];
  const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
  const corpus = rows.map(row => normalize(row.textContent + ' ' + row.dataset.note));
  const params = new URLSearchParams(location.search);
  const render = () => {
    const words = normalize(query.value.trim()).split(' ');
    let count = 0;
    rows.forEach((row, i) => {
      row.hidden = Boolean((type.value && row.dataset.kind !== type.value) ||
        words.some(word => !corpus[i].includes(word)));
      if (!row.hidden) count++;
      else row.querySelectorAll('audio').forEach(a => a.pause());
    });
    $('count').textContent = count ? count + ' / ' + rows.length : '没有匹配项。试试清除筛选。';
  };
  const reset = () => { query.value = type.value = ''; render(); };
  const reveal = target => {
    if (target?.hidden) {
      reset();
      target.scrollIntoView({block:'start'});
    }
  };
  query.value = params.get('q') || '';
  if ([...type.options].some(o => o.value === params.get('type'))) type.value = params.get('type');
  query.addEventListener('input', render);
  type.addEventListener('change', render);
  $('reset').onclick = () => { reset(); query.focus(); };
  addEventListener('hashchange', () => reveal($(location.hash.slice(1))));
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]');
    if (anchor) reveal($(anchor.hash.slice(1)));
  });
  render();
  reveal($(location.hash.slice(1)));
}
