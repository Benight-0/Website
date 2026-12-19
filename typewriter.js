// The full text determines line breaks from the start. Only visibility
// changes as each keystroke lands. Screen readers get each sentence once.
export function typeGreeting(entry) {
  const signature = entry.querySelector('.signature');
  const message = entry.querySelector('.message');
  const choices = entry.querySelector('.choices');
  const letters = [];
  const original = message.cloneNode(true);
  entry.classList.add('typing');
  signature?.style.setProperty('--reveal','100%');
  for (const line of message.children) {
    line.setAttribute('aria-label',line.textContent);
    const walker = document.createTreeWalker(line,NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const chars = [...node.textContent].map(char => {
        const span = document.createElement('span');
        span.className = 'untyped';
        span.setAttribute('aria-hidden','true');
        span.textContent = char;
        letters.push(span);
        return span;
      });
      node.replaceWith(...chars);
    }
  }
  let timer, index = 0, done = false;
  function finish() {
    if (done) return;
    done = true;
    clearTimeout(timer);
    entry.classList.remove('typing');
    message.replaceWith(original);
    entry.removeEventListener('pointerdown',finish);
    choices.removeEventListener('focusin',finish);
  }
  function next() {
    if (index) letters[index-1].classList.remove('writing');
    if (index === letters.length) return finish();
    const letter = letters[index++];
    letter.className = 'writing';
    if (letter === signature?.lastChild) {
      signature.style.setProperty('--reveal','0%');
    }
    const duration = letter.textContent === '.' ? 245 : letter.textContent === ' ' ? 22 :
      (index < 20 ? 48 : 21) + (index * 17 % 13);
    timer = setTimeout(next,duration);
  }
  entry.addEventListener('pointerdown',finish);
  choices.addEventListener('focusin',finish);
  next();
  return finish;
}
