const ribbon = document.querySelector('.ribbon');
const career = ribbon.closest('.career');
const timeline = document.querySelector('.timeline');
const viewer = career.querySelector('.certificate-viewer');
const layout = timeline.closest('.layout');
const markers = Array.from(timeline.children);
const spine = document.querySelector('.timeline-spine');
const bulge = spine.querySelector('.spine-bulge');
const spineDots = markers.map(() => {
  const dot = document.createElement('span');
  dot.className = 'spine-dot';
  return dot;
});
spine.prepend(...spineDots);
const page = document.scrollingElement;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const hasScrollEnd = 'onscrollend' in document;
const markerCenterOffset = 11.5;

let snapOffsets = [];
let activeIndex = 0;
let awaitingSnap = false;
let snapTimer;
let snapFrame = null;
let lastSnapPosition = null;
let touchHeld = false;
let spineCenters = [];
let spineViewOffset = 0;
let bulgePosition = 0;
let bulgeFrame = null;
let bulgeTime = 0;
let openEvent = null;
let readingRange = null;
let positionedEvent = null;
let placementFrame = null;

function expansionOffset(event) {
  const headerBottom = ribbon.getBoundingClientRect().bottom;
  const firstPosition = markers[0].getBoundingClientRect().top + page.scrollTop + markerCenterOffset;
  const readingLine = Math.min(firstPosition, headerBottom + Math.min(96, (page.clientHeight - headerBottom) * 0.2));
  const markerPosition = event.row.getBoundingClientRect().top + page.scrollTop + markerCenterOffset;
  return Math.max(0, Math.round(markerPosition - readingLine));
}

function measureTimeline() {
  cancelSnap();
  awaitingSnap = false;
  if (career.hidden || layout.hidden) {
    if (viewer.open) viewer.close();
    cancelScrollAnimations();
    positionedEvent = null;
    return;
  }
  const ribbonHeight = ribbon.getBoundingClientRect().height;
  page.style.setProperty('--ribbon-height', `${ribbonHeight}px`);
  const height = page.clientHeight;
  const center = Math.min(height - 12, Math.max(height / 2, ribbonHeight + 20));
  const bounds = timeline.getBoundingClientRect();
  const pageTop = bounds.top + page.scrollTop;
  spineCenters = markers.map(marker => marker.getBoundingClientRect().top - bounds.top + markerCenterOffset);
  spine.style.height = `${bounds.height}px`;
  const contentBottom = layout.getBoundingClientRect().bottom + page.scrollTop;
  const endSpace = openEvent ? Math.max(0, Math.ceil(expansionOffset(openEvent) + height - contentBottom)) : 0;
  page.style.setProperty('--event-end-space', `${endSpace}px`);
  const range = page.scrollHeight - height;
  const centered = spineCenters.map(position => position + pageTop - center);
  const first = centered[0];
  const last = centered[centered.length - 1];
  const topBoundary = Math.min(range / 2, Math.max(height * 0.36, first + 1));
  const bottomBoundary = Math.max(range / 2, Math.min(range - height * 0.36, last - 1));

  // Ease the target away from the midpoint near the ends of the document.
  snapOffsets = centered.map((offset, index) => {
    if (index === 0 || range <= 0) return 0;
    if (index === centered.length - 1) return range;
    if (offset < topBoundary) return topBoundary * (offset - first) / (topBoundary - first);
    if (offset > bottomBoundary) return range - (range - bottomBoundary) * (last - offset) / (last - bottomBoundary);
    return offset;
  });
  // An expanded entry can be taller than the viewport. Let the reader pause
  // anywhere along it rather than pulling the certificates off screen.
  readingRange = null;
  if (openEvent) {
    const entry = openEvent.card.getBoundingClientRect();
    const offset = expansionOffset(openEvent);
    readingRange = {
      start: Math.min(offset, snapOffsets[openEvent.index]),
      end: Math.max(offset, entry.bottom + page.scrollTop - center),
    };
  }
  setActiveMarker(positionedEvent?.index ?? nearestMarker(page.scrollTop), false);

  const spineStart = spineCenters[0];
  const spineEnd = spineCenters[spineCenters.length - 1];
  spine.style.setProperty('--spine-line-start', `${spineStart}px`);
  spine.style.setProperty('--spine-line-length', `${spineEnd - spineStart}px`);
  spine.style.setProperty('--spine-view-height', `${Math.max(0, height - ribbonHeight)}px`);
  spineViewOffset = ribbonHeight - pageTop;
  positionSpineFade(page.scrollTop);
  spineDots.forEach((dot, index) => { dot.style.top = `${spineCenters[index]}px`; });
  if (bulgeFrame !== null) cancelAnimationFrame(bulgeFrame);
  bulgeFrame = null;
  bulgePosition = spineCenters[activeIndex];
  drawBulge(0);
  spine.hidden = false;
  timeline.classList.add('has-spine');
}

function positionSpineFade(scrollTop) {
  spine.style.setProperty('--spine-view-top', `${scrollTop + spineViewOffset}px`);
}

function drawBulge(stretch) {
  bulge.style.transform = `translate3d(-50%, ${bulgePosition - 5.5}px, 0) scale(${1 + 0.24 * stretch}, ${1 + 2 * stretch})`;
}

function glideBulge(time) {
  const target = spineCenters[activeIndex];
  const gap = target - bulgePosition;
  if (reducedMotion.matches || Math.abs(gap) < 0.5) {
    bulgeFrame = null;
    bulgePosition = target;
    drawBulge(0);
    return;
  }

  // Follow the latest marker in one animation, even when scrolling skips several.
  const elapsed = Math.min(40, Math.max(1, time - bulgeTime));
  const movement = gap * (1 - Math.exp(-elapsed / 44));
  bulgePosition += movement;
  bulgeTime = time;
  drawBulge(Math.min(1, Math.abs(movement) / elapsed / 1.5));
  bulgeFrame = requestAnimationFrame(glideBulge);
}

function readingEvent(position) {
  return readingRange && position >= readingRange.start && position <= readingRange.end;
}

function nearestMarker(position) {
  if (readingEvent(position)) return openEvent.index;
  return snapOffsets.findIndex((offset, index) => (
    index === snapOffsets.length - 1 || position <= (offset + snapOffsets[index + 1]) / 2
  ));
}

function setActiveMarker(index, animate = true) {
  if (index === activeIndex) return false;
  markers[activeIndex].removeAttribute('aria-current');
  markers[index].setAttribute('aria-current', 'true');
  activeIndex = index;
  if (animate && bulgeFrame === null) {
    bulgeTime = performance.now();
    if (reducedMotion.matches) glideBulge(bulgeTime);
    else bulgeFrame = requestAnimationFrame(glideBulge);
  }
  return true;
}

function cancelSnap() {
  clearTimeout(snapTimer);
  if (snapFrame !== null) {
    cancelAnimationFrame(snapFrame);
    snapFrame = null;
  }
}

function snapToMarker() {
  if (career.hidden || layout.hidden || viewer.open || !awaitingSnap || touchHeld || reducedMotion.matches) return;
  awaitingSnap = false;
  if (readingEvent(page.scrollTop)) return;
  moveToMarker(nearestMarker(page.scrollTop));
}

function moveToMarker(index) {
  const start = page.scrollTop;
  const target = Math.round(snapOffsets[index]);
  const distance = target - start;
  function place(position) {
    window.scrollTo(0, position);
    lastSnapPosition = page.scrollTop;
    positionSpineFade(lastSnapPosition);
    setActiveMarker(nearestMarker(lastSnapPosition));
  }
  if (reducedMotion.matches || Math.abs(distance) <= 1) {
    place(target);
    return;
  }

  const startTime = performance.now();
  const duration = Math.min(285, 150 + Math.abs(distance) * 0.9);
  const accelerationPhase = 0.62;
  function move(time) {
    const progress = Math.max(0, Math.min(1, (time - startTime) / duration));
    const displacement = progress < accelerationPhase
      ? progress ** 2 / accelerationPhase
      : 1 - (1 - progress) ** 2 / (1 - accelerationPhase);
    place(start + distance * displacement);
    if (progress < 1) {
      snapFrame = requestAnimationFrame(move);
    } else {
      snapFrame = null;
    }
  }
  snapFrame = requestAnimationFrame(move);
}

function queueSnap() {
  clearTimeout(snapTimer);
  if (awaitingSnap && !touchHeld) {
    snapTimer = setTimeout(snapToMarker, hasScrollEnd ? 75 : 150);
  }
}

function onScroll() {
  if (career.hidden || layout.hidden || viewer.open) return;
  const position = page.scrollTop;
  positionSpineFade(position);
  if (placementFrame !== null || snapFrame !== null || position === lastSnapPosition) return;
  positionedEvent = null;
  lastSnapPosition = null;
  setActiveMarker(nearestMarker(position));
  awaitingSnap = !readingEvent(position);
  clearTimeout(snapTimer);
  if (!hasScrollEnd) queueSnap();
}

function keepNavigationPosition() {
  cancelScrollAnimations();
  awaitingSnap = false;
  lastSnapPosition = page.scrollTop;
}

function makeEvent(row, index) {
  const children = Array.from(row.children);
  const heading = row.querySelector(':scope > h2');
  const headingIndex = children.indexOf(heading);
  const title = heading.textContent.trim();
  const description = children.slice(headingIndex + 1);
  const certificate = description.find(child => child.matches('.event-certificate'));
  const extras = description.filter(child => child.matches('.event-extra, .event-certificate'));

  if (!extras.length) {
    row.tabIndex = -1;
    return { row, index };
  }

  const card = document.createElement('div');
  card.className = 'timeline-event';
  if (certificate) card.classList.add('has-certificate');
  const frame = document.createElement('div');
  frame.className = 'event-frame';
  const body = document.createElement('div');
  body.className = 'event-body';
  body.id = `timeline-event-details-${index + 1}`;
  const content = document.createElement('div');
  content.className = 'event-content';
  const copy = document.createElement('div');
  copy.className = 'event-copy';
  copy.append(...description.filter(child => child !== certificate));
  content.append(copy);
  if (certificate) content.append(certificate);
  for (const extra of extras) extra.hidden = true;
  body.append(content);

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'event-toggle';
  button.setAttribute('aria-label', `Expand ${title}`);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', body.id);
  frame.append(button, body);
  card.append(...children.slice(0, headingIndex + 1), frame);
  row.append(card);
  return { row, index, card, body, button, title, extras, animation: null };
}

function resizeEvent(event, expanded, instant = false) {
  const start = event.body.getBoundingClientRect().height;
  event.animation?.cancel();
  event.animation = null;
  event.body.classList.remove('is-resizing');
  event.card.classList.toggle('is-expanded', expanded);
  event.button.setAttribute('aria-expanded', String(expanded));
  event.button.setAttribute('aria-label', `${expanded ? 'Collapse' : 'Expand'} ${event.title}`);
  // Materialize each preview once, before measuring the expanded height. Its
  // dimensions in the template reserve space even over a slow connection.
  if (expanded) {
    for (const source of event.card.querySelectorAll('.event-certificate template')) {
      source.replaceWith(source.content);
    }
  }
  for (const extra of event.extras) extra.hidden = !expanded;
  const end = event.body.getBoundingClientRect().height;
  if (instant || reducedMotion.matches || start === end) return;

  event.body.classList.add('is-resizing');
  const animation = event.body.animate([{ height: `${start}px` }, { height: `${end}px` }], {
    duration: 270, easing: 'cubic-bezier(.22,.68,.28,1)',
  });
  event.animation = animation;
  animation.onfinish = () => {
    if (event.animation !== animation) return;
    event.animation = null;
    event.body.classList.remove('is-resizing');
  };
}

function cancelScrollAnimations() {
  cancelSnap();
  if (placementFrame === null) return;
  cancelAnimationFrame(placementFrame);
  placementFrame = null;
  positionedEvent = null;
  page.classList.remove('is-positioning-event');
}

function toggleEvent(event, instant = false) {
  cancelScrollAnimations();
  const start = page.scrollTop;
  const previous = openEvent;
  const opening = previous !== event;
  openEvent = opening ? event : null;
  positionedEvent = openEvent;
  page.classList.add('is-positioning-event');
  if (previous?.extras.some(extra => extra.contains(document.activeElement))) {
    event.button.focus({ preventScroll: true });
  }
  if (previous) resizeEvent(previous, false, instant);
  if (opening) resizeEvent(event, true, instant);
  measureTimeline();

  const beginning = performance.now();
  function move(time) {
    const progress = instant || reducedMotion.matches ? 1 : Math.max(0, Math.min(1, (time - beginning) / 310));
    const target = openEvent ? expansionOffset(openEvent) : start;
    window.scrollTo(0, start + (target - start) * (1 - (1 - progress) ** 3));
    lastSnapPosition = page.scrollTop;
    positionSpineFade(lastSnapPosition);
    if (progress < 1) {
      placementFrame = requestAnimationFrame(move);
    } else {
      placementFrame = null;
      page.classList.remove('is-positioning-event');
    }
  }
  if (instant || reducedMotion.matches) move(beginning);
  else placementFrame = requestAnimationFrame(move);
}

const events = markers.map(makeEvent);
timeline.parentElement.classList.add('has-event-disclosures');

const viewerImage = viewer.querySelector('img');
const viewerCaption = viewer.querySelector('#certificate-caption');
const viewerFull = viewer.querySelector('.certificate-full');
const viewerPages = viewer.querySelector('.certificate-pages');
let gallery = [];
let currentImage = 0;

function showCertificate(index) {
  currentImage = (index + gallery.length) % gallery.length;
  const link = gallery[currentImage];
  viewerImage.src = link.href;
  viewerFull.href = link.href;
  viewerCaption.textContent = link.textContent.trim();
  viewerPages.hidden = gallery.length < 2;
  viewerPages.querySelector('span').textContent = `${currentImage + 1} / ${gallery.length}`;
}

viewer.addEventListener('click', click => {
  if (click.target === viewer || click.target.closest('.certificate-close')) viewer.close();
  const button = click.target.closest('[data-step]');
  if (button) showCertificate(currentImage + Number(button.dataset.step));
});
viewer.addEventListener('keydown', key => {
  if (key.altKey || key.ctrlKey || key.metaKey || key.shiftKey || viewerPages.hidden) return;
  if (key.key !== 'ArrowLeft' && key.key !== 'ArrowRight') return;
  key.preventDefault();
  showCertificate(currentImage + (key.key === 'ArrowLeft' ? -1 : 1));
});

timeline.addEventListener('click', click => {
  const card = click.target.closest('.timeline-event');
  if (!card || click.defaultPrevented) return;
  const preview = click.target.closest('.event-certificate a');
  if (preview) {
    if (!viewer.showModal || click.button || click.metaKey || click.ctrlKey || click.altKey || click.shiftKey) return;
    click.preventDefault();
    keepNavigationPosition();
    gallery = Array.from(card.querySelectorAll('.event-certificate a'));
    showCertificate(gallery.indexOf(preview));
    preview.focus({ preventScroll: true });
    viewer.showModal();
    return;
  }
  if (!click.target.closest('.event-toggle')) {
    if (click.target.closest('a, button, input, select, textarea, label, summary')) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && card.contains(selection.anchorNode)) return;
  }
  const event = events[markers.indexOf(card.parentElement)];
  toggleEvent(event);
});

window.addEventListener('scroll', onScroll, { passive: true });
if (hasScrollEnd) document.addEventListener('scrollend', queueSnap);
window.addEventListener('wheel', cancelScrollAnimations, { passive: true });
window.addEventListener('pointerdown', cancelScrollAnimations, { passive: true });
window.addEventListener('keydown', event => {
  if (career.hidden || layout.hidden || viewer.open) return;
  cancelScrollAnimations();
  if (event.key === 'Tab') requestAnimationFrame(keepNavigationPosition);
  // Chrome can drop a second jump while finishing the first native scroll.
  // Give bare Home and End the same interruptible motion as a normal snap.
  if (event.key !== 'Home' && event.key !== 'End') return;
  if (career.inert || event.defaultPrevented || event.altKey ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.target.isContentEditable ||
      event.target.closest?.('input, textarea, select, .wordmark-editor')) return;
  event.preventDefault();
  positionedEvent = null;
  awaitingSnap = false;
  moveToMarker(event.key === 'Home' ? 0 : markers.length - 1);
});
career.addEventListener('click', event => {
  if (event.target.closest('a[href^="#"]')) requestAnimationFrame(keepNavigationPosition);
});
window.addEventListener('touchstart', () => {
  touchHeld = true;
  cancelScrollAnimations();
}, { passive: true });
function releaseTouch(event) {
  touchHeld = event.touches.length > 0;
  if (!hasScrollEnd) queueSnap();
}
window.addEventListener('touchend', releaseTouch, { passive: true });
window.addEventListener('touchcancel', releaseTouch, { passive: true });
reducedMotion.addEventListener('change', () => {
  cancelSnap();
  if (reducedMotion.matches) {
    for (const event of events) event.animation?.finish();
  }
});
window.addEventListener('resize', measureTimeline);
const layoutObserver = new ResizeObserver(measureTimeline);
layoutObserver.observe(ribbon);
layoutObserver.observe(timeline);

export { measureTimeline };

// A result link should open directly at its entry, even far down the timeline.
export function showTimeline(route) {
  cancelScrollAnimations();
  if (openEvent) resizeEvent(openEvent, false, true);
  openEvent = positionedEvent = null;
  lastSnapPosition = null;
  const event = events.find(item => item.row.id === route);
  if (event?.button) {
    toggleEvent(event, true);
    event.button.focus({ preventScroll: true });
  } else {
    measureTimeline();
    if (event) {
      window.scrollTo(0, Math.round(snapOffsets[event.index]));
      event.row.focus({ preventScroll: true });
      keepNavigationPosition();
      measureTimeline();
    }
  }
}
