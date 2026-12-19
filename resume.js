// Loaded on the first visit to #resume. Browser PDF plug-ins cannot be
// embedded under the preview's frame policy, so render the download itself.
const section = document.getElementById('resume');
const reader = section.querySelector('.resume-reader');
const pane = reader.querySelector('.pdf-scroll');
const controls = reader.querySelector('.pdf-controls');
const button = action => reader.querySelector('[data-pdf="' + action + '"]');
const expand = button('expand');
const levels = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const cssScale = 96 / 72;
let loading, observer;
const sheets = [...pane.querySelectorAll('.pdf-paper')].map(paper => ({
  paper, surface: paper.querySelector('img')
}));
function countPages() {
  const middle = pane.getBoundingClientRect().top + pane.clientHeight / 2;
  const current = 1 + sheets.slice(1).filter(s => s.paper.getBoundingClientRect().top <= middle).length;
  const counter = controls.querySelector('.pdf-pages');
  counter.textContent = current + ' / ' + sheets.length;
  counter.setAttribute('aria-label', 'Page ' + current + ' of ' + sheets.length);
}
pane.addEventListener('scroll', countPages, { passive: true });

function label(control, description) {
  control.title = description;
  control.setAttribute('aria-label', description);
}

function showText(error) {
  console.warn('Using the text version of the résumé.', error);
  observer?.disconnect();
  sheets.forEach(s => s.task?.cancel());
  loading?.destroy();
  controls.hidden = expand.hidden = true;
  section.classList.remove('reading');
}

function addLinks(paper, annotations, viewport) {
  for (const { url, rect } of annotations) {
    if (!url?.startsWith('https://') && !url?.startsWith('mailto:')) continue;
    const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1]);
    const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3]);
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.setAttribute('aria-label', url.replace(/^(https:\/\/|mailto:)/, ""));
    Object.assign(link.style, {
      left: Math.min(x1, x2) / viewport.width * 100 + '%',
      top: Math.min(y1, y2) / viewport.height * 100 + '%',
      width: Math.abs(x2 - x1) / viewport.width * 100 + '%',
      height: Math.abs(y2 - y1) / viewport.height * 100 + '%',
    });
    paper.append(link);
  }
}

async function loadPages() {
  const [pdf, data] = await Promise.all([
    import('./vendor/pdfjs/pdf.js'),
    fetch(reader.querySelector('[download]').href).then(response => {
      if (!response.ok) throw new Error('PDF unavailable');
      return response.arrayBuffer();
    }),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.js', import.meta.url).href;
  loading = pdf.getDocument({ data, useWasm: false });
  const doc = await loading.promise;
  await Promise.all(sheets.map(async (sheet, i) => {
    const page = await doc.getPage(i + 1);
    await prepare(sheet.paper, page, pdf);
    sheet.page = page;
  }));
}

async function prepare(paper, page, pdf) {
  const base = page.getViewport({ scale: cssScale });
  const text = document.createElement('div');
  text.className = 'pdf-text';
  const [content, links] = await Promise.all([page.getTextContent(), page.getAnnotations()]);
  const layer = new pdf.TextLayer({ textContentSource: content, container: text, viewport: base });
  await layer.render();
  paper.append(text);
  addLinks(paper, links, base);

}

async function start() {
  // The PDF and its initial preview come from the same A4 file.
  // Allow zooming and scrolling immediately, retaining the position on handoff.

  let base = { width: 210 / 25.4 * 96, height: 297 / 25.4 * 96 };
  let scale = 0;
  let mode = 'auto';
  let fitAction;


  async function draw(sheet, viewport) {
    const { page } = sheet;
    sheet.task?.cancel();
    const next = document.createElement('canvas');
    next.setAttribute('aria-hidden', 'true');
    // Bound memory use on high-DPI phones, even at the highest zoom.
    const density = Math.min(Math.max(1.5, window.devicePixelRatio),
      Math.sqrt(9_000_000 / (viewport.width * viewport.height)));
    next.width = Math.ceil(viewport.width * density);
    next.height = Math.ceil(viewport.height * density);
    const job = page.render({
      canvas: next, viewport,
      transform: [next.width / viewport.width, 0, 0, next.height / viewport.height, 0, 0],
    });
    sheet.task = job;
    try {
      await job.promise;
    } catch (error) {
      if (error.name !== 'RenderingCancelledException') throw error;
      return;
    }
    if (sheet.task !== job) return;
    sheet.task = null;
    sheet.surface.replaceWith(next);
    sheet.surface = next;
  }

  function layout() {
    if (!pane.clientWidth || !pane.clientHeight) return;
    const padding = 2 * parseFloat(getComputedStyle(pane).paddingLeft);
    const width = (pane.clientWidth - padding) / base.width;
    const fit = Math.min(width, (pane.clientHeight - padding) / base.height);
    const zoom = mode === 'page' ? fit : mode === 'width' ? width :
      mode === 'auto' ? Math.min(1, width) : mode;
    const percent = Math.round(zoom * 100);
    button('reset').textContent = percent + '%';
    label(button('reset'), percent + '% — Reset to 100%');
    button('out').disabled = zoom <= levels[0];
    button('in').disabled = zoom >= levels.at(-1);
    // On portrait phones the full page is already as wide as it can be.
    const fullPage = Math.abs(zoom - fit) < .001;
    fitAction = !fullPage ? 'page' : fit < width ? 'width' : 1;
    controls.classList.toggle('page-fit', fullPage);
    label(button('fit'), !fullPage ? 'Fit page' : fitAction === 1 ? 'Actual size' : 'Fit width');
    if (zoom === scale) return;

    const x = (pane.scrollLeft + pane.clientWidth / 2) / pane.scrollWidth;
    const y = pane.scrollTop / pane.scrollHeight;
    scale = zoom;
    for (const { paper } of sheets) {
      paper.style.width = base.width * zoom + 'px';
      paper.style.height = base.height * zoom + 'px';
      paper.style.setProperty('--total-scale-factor', cssScale * zoom);
    }
    pane.scrollLeft = x * pane.scrollWidth - pane.clientWidth / 2;
    pane.scrollTop = y * pane.scrollHeight;
    countPages();
    for (const sheet of sheets) {
      if (sheet.page) draw(sheet, sheet.page.getViewport({ scale: cssScale * zoom })).catch(showText);
    }
  }

  controls.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.pdf;
    if (action === 'fit') mode = fitAction;
    else if (action === 'reset') mode = 1;
    else if (action === 'in') mode = levels.find(z => z > scale + .001) ?? levels.at(-1);
    else if (action === 'out') mode = levels.findLast(z => z < scale - .001) ?? levels[0];
    else return;
    layout();
    if (mode === 1 && (action === 'fit' || action === 'reset')) pane.scrollLeft = 0;
  });

  controls.hidden = false;
  if (document.fullscreenEnabled) {
    expand.hidden = false;
    expand.addEventListener('click', async () => {
      try {
        if (document.fullscreenElement === reader) await document.exitFullscreen();
        else await reader.requestFullscreen();
      } catch {
        expand.hidden = true;
      }
    });
    reader.addEventListener('fullscreenchange', () => {
      label(expand, document.fullscreenElement === reader ? 'Exit full screen' : 'Full screen');
    });
  }
  observer = new ResizeObserver(layout);
  observer.observe(pane);
  layout();
  await loadPages();
  base = sheets[0].page.getViewport({ scale: cssScale });
  scale = 0;
  layout();
}

start().catch(showText);
