/* Picture gallery: opens a picture large, with keys, swipe, and loading and error states. Without it the links still open the files. */
(function () {
  const box = document.getElementById('pics-box');
  const links = [...document.querySelectorAll('.pics figure a')];
  if (!box || !box.showModal || !links.length) return;
  const img = box.querySelector('img'), title = box.querySelector('.t'), count = box.querySelector('.lb-count'),
        full = box.querySelector('.lb-pdf'), msg = box.querySelector('.msg');
  const fa = n => n.toLocaleString('fa-IR');
  let at = 0, turn = 0;

  function show(i) {
    at = (i + links.length) % links.length;
    const a = links[at], mine = ++turn, big = new Image();
    title.textContent = a.dataset.title;
    count.textContent = fa(at + 1) + ' از ' + fa(links.length);
    full.href = a.href;
    img.src = a.querySelector('img').src;          // the small copy at once, the large one when it is here
    img.alt = a.querySelector('img').alt;
    const t = a.querySelector('img');
    img.style.setProperty('--r', t.getAttribute('width') / t.getAttribute('height'));   // same size on screen for both copies
    box.classList.add('busy'); msg.textContent = 'در حال بارگذاری…';
    big.onload = () => { if (mine !== turn) return; img.src = big.src; box.classList.remove('busy'); msg.textContent = ''; };
    big.onerror = () => { if (mine !== turn) return; box.classList.remove('busy'); msg.textContent = 'تصویر بزرگ باز نشد؛ اتصال اینترنت را ببینید و دوباره امتحان کنید.'; };
    big.src = a.href;
  }

  links.forEach((a, i) => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); show(i); box.showModal();
  }));
  box.querySelector('.lb-prev').addEventListener('click', () => show(at - 1));
  box.querySelector('.lb-next').addEventListener('click', () => show(at + 1));
  box.querySelector('.lb-close').addEventListener('click', () => box.close());
  box.addEventListener('click', e => { if (e.target === box || e.target.tagName === 'FIGURE') box.close(); });
  // the page reads right to left: the next picture is on the left
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') show(at + 1);
    if (e.key === 'ArrowRight') show(at - 1);
  });
  let x0 = null;
  box.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  box.addEventListener('touchend', e => {
    if (x0 === null) return;
    const d = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(d) > 50) show(d > 0 ? at + 1 : at - 1);
  });
  box.addEventListener('close', () => { turn++; img.removeAttribute('src'); links[at].focus(); });
})();
