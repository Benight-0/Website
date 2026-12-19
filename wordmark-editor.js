const originalColors = { color: '#72c8fb', accent: '#2a166f' };
const originalInk = [65, 27, 19];
const colorFields = Object.keys(originalColors);
const positionFields = ['size', 'x', 'y'];
const fields = [...colorFields, ...positionFields];
const ribbon = document.querySelector('.ribbon');
const image = ribbon.querySelector('.ribbon-name img');

await image.decode();

const canvas = document.createElement('canvas');
canvas.className = 'wordmark-preview';
canvas.width = image.naturalWidth;
canvas.height = image.naturalHeight;
canvas.setAttribute('aria-hidden', 'true');
const context = canvas.getContext('2d');
context.drawImage(image, 0, 0);
const original = context.getImageData(0, 0, canvas.width, canvas.height);
const colored = context.createImageData(canvas.width, canvas.height);

const channels = color => color.slice(1).match(/../g).map(pair => parseInt(pair, 16));
const [originalFill, originalAccent] = colorFields.map(field => channels(originalColors[field]));
const [fillAxis, accentAxis] = [originalFill, originalAccent].map(color => color.map((value, channel) => value - originalInk[channel]));
const dot = (a, b) => a.reduce((total, value, channel) => total + value * b[channel], 0);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// Estimate each color's contribution to the antialiased pixels around the letterforms.
function pixelWeights(axis, otherAxis) {
  const otherLength = dot(otherAxis, otherAxis);
  const overlap = dot(axis, otherAxis);
  const determinant = dot(axis, axis) * otherLength - overlap ** 2;
  const coefficients = axis.map((value, channel) => (value * otherLength - otherAxis[channel] * overlap) / determinant);
  const inkProjection = dot(originalInk, coefficients);
  const weights = new Float32Array(canvas.width * canvas.height);
  for (let pixel = 0; pixel < weights.length; pixel++) {
    const index = pixel * 4;
    if (!original.data[index + 3]) continue;
    const projection = original.data[index] * coefficients[0] + original.data[index + 1] * coefficients[1]
      + original.data[index + 2] * coefficients[2];
    weights[pixel] = clamp(projection - inkProjection, 0, 1);
  }
  return weights;
}

const fillWeights = pixelWeights(fillAxis, accentAxis);
const accentWeights = pixelWeights(accentAxis, fillAxis);
let displayedFill = originalColors.color;
let displayedAccent = originalColors.accent;
function applyColors(fill, accent) {
  if (fill === displayedFill && accent === displayedAccent) return;
  const fillDelta = channels(fill).map((value, index) => value - originalFill[index]);
  const accentDelta = channels(accent).map((value, index) => value - originalAccent[index]);
  colored.data.set(original.data);
  for (let pixel = 0; pixel < fillWeights.length; pixel++) {
    const index = pixel * 4;
    for (let channel = 0; channel < 3; channel++) {
      colored.data[index + channel] += fillWeights[pixel] * fillDelta[channel] + accentWeights[pixel] * accentDelta[channel];
    }
  }
  context.putImageData(colored, 0, 0);
  displayedFill = fill;
  displayedAccent = accent;
}

const colorLabels = { color: 'Fill', accent: 'Secondary' };
const panel = document.createElement('section');
panel.className = 'wordmark-editor';
panel.setAttribute('aria-labelledby', 'wordmark-editor-heading');
panel.innerHTML = `
  <div class="wordmark-editor-header">
    <h2 id="wordmark-editor-heading">Wordmark preview</h2>
    <a class="wordmark-editor-close">Close</a>
  </div>
  ${colorFields.map(field => `
  <div class="wordmark-editor-field is-color">
    <label for="wordmark-${field}">${colorLabels[field]} hex</label>
    <input type="text" id="wordmark-${field}" autocomplete="off" autocapitalize="off" spellcheck="false"
      aria-describedby="wordmark-${field}-error">
    <input type="color" id="wordmark-${field}-picker" aria-label="Pick ${colorLabels[field].toLowerCase()} color">
    <p class="wordmark-editor-error" id="wordmark-${field}-error" hidden>Enter a hex value such as ${originalColors[field].toUpperCase()}.</p>
  </div>`).join('')}
  <div class="wordmark-editor-field">
    <label for="wordmark-size">Size</label>
    <output for="wordmark-size"></output>
    <input type="range" id="wordmark-size" min="80" max="920" step="1">
  </div>
  <div class="wordmark-editor-field">
    <label for="wordmark-x">Horizontal position</label>
    <output for="wordmark-x"></output>
    <input type="range" id="wordmark-x" min="0" step="1">
  </div>
  <div class="wordmark-editor-field">
    <label for="wordmark-y">Vertical position</label>
    <output for="wordmark-y"></output>
    <input type="range" id="wordmark-y" min="-48" max="160" step="1">
  </div>
  <div class="wordmark-editor-actions">
    <button type="button" class="wordmark-editor-copy">Copy link</button>
    <button type="button" class="wordmark-editor-reset">Reset</button>
    <span role="status"></span>
  </div>`;

const inputs = Object.fromEntries(fields.map(field => [field, panel.querySelector(`#wordmark-${field}`)]));
const outputs = Object.fromEntries(positionFields.map(field => [field, panel.querySelector(`output[for="wordmark-${field}"]`)]));
const pickers = Object.fromEntries(colorFields.map(field => [field, panel.querySelector(`#wordmark-${field}-picker`)]));
const errors = Object.fromEntries(colorFields.map(field => [field, panel.querySelector(`#wordmark-${field}-error`)]));
const status = panel.querySelector('[role="status"]');

function defaults() {
  const wordmark = image.getBoundingClientRect();
  const bar = ribbon.getBoundingClientRect();
  return {
    ...originalColors,
    size: Math.round(wordmark.width),
    x: Math.round(wordmark.left - bar.left),
    y: Math.round(wordmark.top - bar.top),
  };
}

let settings = defaults();
const parameters = new URLSearchParams(window.location.search);
function readHex(text, allowShort = false) {
  const value = text.trim().toLowerCase().replace(/^#/, '');
  if (/^[\da-f]{6}$/.test(value)) return `#${value}`;
  if (allowShort && /^[\da-f]{3}$/.test(value)) return `#${[...value].map(digit => digit.repeat(2)).join('')}`;
  return null;
}
for (const field of colorFields) {
  settings[field] = readHex(parameters.get(`wordmark-${field}`) ?? '', true) ?? settings[field];
}
for (const field of positionFields) {
  const value = parameters.get(`wordmark-${field}`);
  if (value !== null && /^-?\d+$/.test(value) && Number.isFinite(Number(value))) settings[field] = Number(value);
}

function previewURL() {
  const url = new URL(window.location.href);
  for (const field of fields) url.searchParams.delete(`wordmark-${field}`);
  return url;
}

function shareURL() {
  const url = previewURL();
  for (const field of fields) url.searchParams.set(`wordmark-${field}`, settings[field]);
  return url;
}

function remember() {
  window.history.replaceState(window.history.state, '', shareURL());
}

function updatePreview() {
  inputs.size.max = Math.max(80, Math.min(920, ribbon.clientWidth));
  settings.size = clamp(settings.size, Number(inputs.size.min), Number(inputs.size.max));
  inputs.x.max = Math.max(0, ribbon.clientWidth - settings.size);
  settings.x = clamp(settings.x, Number(inputs.x.min), Number(inputs.x.max));
  settings.y = clamp(settings.y, Number(inputs.y.min), Number(inputs.y.max));
  for (const field of positionFields) {
    const display = `${settings[field]} px`;
    inputs[field].value = settings[field];
    if (outputs[field].value !== display) outputs[field].value = display;
  }
  for (const field of colorFields) pickers[field].value = settings[field];
  canvas.style.width = `${settings.size}px`;
  canvas.style.left = `${settings.x}px`;
  canvas.style.top = `${settings.y}px`;
  applyColors(settings.color, settings.accent);
}

function markHexError(field, invalid) {
  errors[field].hidden = !invalid;
  if (invalid) inputs[field].setAttribute('aria-invalid', 'true');
  else inputs[field].removeAttribute('aria-invalid');
}

function syncHex(field) {
  inputs[field].value = settings[field].toUpperCase();
  markHexError(field, false);
}

function applyHex(field, commit = false) {
  const color = readHex(inputs[field].value, commit);
  markHexError(field, commit && !color);
  if (!color) return false;
  settings[field] = color;
  if (commit) syncHex(field);
  updatePreview();
  return true;
}

for (const field of colorFields) {
  syncHex(field);
  const commitHex = () => { if (applyHex(field, true)) remember(); };
  inputs[field].addEventListener('input', () => {
    status.textContent = '';
    applyHex(field);
  });
  inputs[field].addEventListener('change', commitHex);
  inputs[field].addEventListener('keydown', event => {
    if (event.key === 'Enter') commitHex();
  });
  pickers[field].addEventListener('input', () => {
    settings[field] = pickers[field].value;
    status.textContent = '';
    syncHex(field);
    updatePreview();
  });
  pickers[field].addEventListener('change', remember);
}

for (const field of positionFields) {
  inputs[field].addEventListener('input', () => {
    settings[field] = inputs[field].valueAsNumber;
    status.textContent = '';
    updatePreview();
  });
  inputs[field].addEventListener('change', remember);
}

const closeURL = previewURL();
closeURL.searchParams.delete('wordmark');
closeURL.hash = 'professional';
panel.querySelector('.wordmark-editor-close').href = closeURL;
panel.querySelector('.wordmark-editor-reset').addEventListener('click', () => {
  settings = defaults();
  for (const field of colorFields) syncHex(field);
  status.textContent = '';
  updatePreview();
  window.history.replaceState(window.history.state, '', previewURL());
});
panel.querySelector('.wordmark-editor-copy').addEventListener('click', async () => {
  const invalid = colorFields.find(field => !applyHex(field, true));
  if (invalid) {
    inputs[invalid].focus();
    return;
  }
  const url = shareURL();
  window.history.replaceState(window.history.state, '', url);
  try {
    await navigator.clipboard.writeText(url.href);
    status.textContent = 'Link copied';
  } catch {
    status.textContent = 'Copy the address bar link';
  }
});

let drag = null;
canvas.addEventListener('pointerdown', event => {
  if (event.button !== 0 || drag) return;
  drag = { id: event.pointerId, dx: event.clientX - settings.x, dy: event.clientY - settings.y };
  canvas.setPointerCapture(event.pointerId);
  status.textContent = '';
  event.preventDefault();
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  settings.x = Math.round(event.clientX - drag.dx);
  settings.y = Math.round(event.clientY - drag.dy);
  updatePreview();
});
canvas.addEventListener('lostpointercapture', event => {
  if (drag?.id !== event.pointerId) return;
  drag = null;
  remember();
});

ribbon.append(canvas);
document.querySelector('.career').append(panel);
updatePreview();
ribbon.classList.add('is-editing-wordmark');
new ResizeObserver(updatePreview).observe(ribbon);
