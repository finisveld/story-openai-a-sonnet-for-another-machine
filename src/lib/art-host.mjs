{
  const flower = $('[data-cafe-copy]');
  if (flower) flower.id='gp-watercolour';
  const sections=all('main > :not(style, script, template)');
  const copies=all('.cover-group, [data-motion="petalglass"], .aw-trip, .flower-post');
  for (const use of all('use[href="#gp-watercolour"]')) {
    const block=use.closest('figure, section');
    if(block)copies.push(block);
  }
  const stop=watchArt([...sections,...copies], root=>{
    if(root.parentElement===document.querySelector('main')) root.setAttribute('data-art-ready','');
    if (root.matches('.cover-group')) {
      const source=root.querySelector('a > img');
      for(const copy of root.querySelectorAll('.cover-part img')) copy.src=source.src;
    }
    if (flower && !flower.hasAttribute('href') &&
        (root.matches('[data-motion="petalglass"]') || root.querySelector('use[href="#gp-watercolour"]'))) {
      const original=$('[data-motion="petalread"] .original img');
      if (original) flower.setAttribute('href',original.getAttribute('src'));
    }
  });
  window.addEventListener('pagehide',event=>{if(!event.persisted)stop()});
}