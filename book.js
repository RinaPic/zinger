'use strict';

const $ = selector => document.querySelector(selector);
const pages = Array.from(document.querySelectorAll('.face'));
const leaves = Array.from(document.querySelectorAll('.leaf'));
const narrow = matchMedia('(max-width:760px), (max-aspect-ratio:4/5)');
const reduced = matchMedia('(prefers-reduced-motion:reduce)');
let page = 0;
let moving = false;
let pending = null;
let audio;
const sound = $('.sound');

// A short filtered rustle, generated locally only when sound is enabled.
function rustle() {
  if (!audio || sound.getAttribute('aria-pressed') !== 'true') return;
  const n = Math.round(audio.sampleRate * 0.55);
  const buffer = audio.createBuffer(1, n, audio.sampleRate);
  const channel = buffer.getChannelData(0);
  let noise = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    noise = 0.67 * noise + 0.33 * (Math.random() * 2 - 1);
    channel[i] = noise * (Math.sin(t * Math.PI) ** 2 * .14 + .13 * Math.exp(-800 * (t - .78) ** 2));
  }
  const src = audio.createBufferSource();
  src.buffer = buffer;
  src.connect(audio.destination);
  src.start();
}

sound.onclick = () => {
  const enabled = sound.getAttribute('aria-pressed') !== 'true';
  if (enabled) {
    audio ||= new AudioContext();
    audio.resume();
  }
  sound.setAttribute('aria-pressed', String(enabled));
  $('.sound span').textContent = enabled ? 'Sound on' : 'Sound off';
  rustle();
};
if (!window.AudioContext) sound.hidden = true;

const menu = $('#contents nav');
pages.forEach((face, n) => {
  face.dataset.n = n;
  const button = document.createElement('button');
  button.textContent = face.dataset.title || 'Front cover';
  button.dataset.page = n;
  button.dataset.label = n ? String(n).padStart(2,'0') : '✦';
  menu.append(button);
});

const last = pages.length - 1;
const next = $('#next');
const prev = $('#prev');
const position = $('#position');
const spread = p => Math.ceil(p/2);
let cleanup;

function show(requested, animate = true) {
  if (moving && animate) { pending = requested; return; }
  if (requested < 0 || requested > last) return;
  if (cleanup) cleanup();
  pending = null;
  const old = page;
  page = requested;
  const single = narrow.matches;
  const start = spread(old);
  const end = spread(page);
  const turn = animate && !reduced.matches && (single ? old !== page : start !== end);
  const visible = n => single ? n === page : spread(n) === end;
  const isLast = visible(last);
  const back = page < old;

  document.body.classList.toggle('reading', page !== 0);
  pages.forEach((face,n) => {
    face.inert = !visible(n);
    if (visible(n)) menu.children[n].setAttribute('aria-current','page');
    else menu.children[n].removeAttribute('aria-current');
  });

  // Each physical sheet has a front and a back. During the turn the moving
  // sheets sit above both stacks, in the order in which they leave the stack.
  const stack = () => leaves.forEach((leaf,i) => {
    leaf.style.zIndex = i < end ? i + 1 : leaves.length - i;
    leaf.style.transitionDelay = '';
    leaf.classList.remove('flipping');
  });
  stack();
  leaves.forEach((leaf,i) => {
    const rotates = (i < start) !== (i < end);
    leaf.style.transitionDuration = turn && rotates ? '' : '0s';
    if (turn && rotates && !single) {
      leaf.classList.add('flipping');
      leaf.style.zIndex = 20 + (back ? i : -i);
      leaf.style.transitionDelay = Math.abs((back ? start-1 : start) - i) * 55 + 'ms';
    }
    leaf.classList.toggle('turned', i < end);
  });
  if (turn) {
    moving = true;
    rustle();
    const movingFace = pages[back ? page : old];
    if (single) {
      if (back) pages[old].classList.add('under');
      movingFace.classList.add('turn');
      movingFace.classList.toggle('reverse',back);
    }
    const timer = setTimeout(() => {
      cleanup();
      if (pending !== null) show(pending);
    },single ? 610 : 870 + (Math.abs(end-start)-1)*55);
    cleanup = () => {
      clearTimeout(timer);
      movingFace.classList.remove('turn','reverse');
      pages[old].classList.remove('under');
      stack();
      moving = false;
      cleanup = null;
    };
  }
  prev.hidden = position.hidden = !page;
  $('#next span').textContent = !page ? 'Open the book' : isLast ? 'Close' : '';
  next.setAttribute('aria-label',!page ? 'Open the book' : isLast ? 'Close the book' : 'Next page');
  position.textContent = (single ? page : (2*end-1) + '–' + 2*end) + ' / ' + last;
  $('#status').textContent = pages.filter((_,i)=>visible(i)).map(p=>p.dataset.title || 'Front cover').join(', ');
  if (!page && document.activeElement === document.body && animate) next.focus({preventScroll:true});
}

function step(dir) {
  if (narrow.matches) return show(page + dir);
  const dest = spread(page) + dir;
  show(dest === 0 ? 0 : dest * 2 - 1);
}
next.onclick = () => page === last || (!narrow.matches && spread(page) === spread(last)) ? show(0) : step(1);
prev.onclick = () => step(-1);
narrow.addEventListener('change',()=>show(page,false));
show(0,false);

let swiped = false;
let touchStart;
const reader = $('main');
reader.addEventListener('touchstart',e=>{
  swiped = false;
  touchStart = e.touches.length === 1 ? e.touches[0] : null;
},{passive:true});
reader.addEventListener('touchend',e=>{
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.clientX;
  const dy = e.changedTouches[0].clientY - touchStart.clientY;
  if (Math.abs(dx) > Math.max(42, Math.abs(dy)*1.4)) {
    swiped = true;
    step(dx < 0 ? 1 : -1);
    setTimeout(()=>swiped=false,400);
  }
  touchStart = null;
},{passive:true});
document.addEventListener('click',e=>{
  const target = e.target;
  if (swiped && reader.contains(target)) return;
  if (target.matches('dialog') || target.closest('.close')) {
    target.closest('dialog').close();
    return;
  }
  const link = target.closest('[data-page]');
  if (link) {
    link.closest('dialog')?.close();
    if (moving) cleanup();
    show(Number(link.dataset.page));
    return;
  }
  const trigger = target.closest('[data-dialog]');
  if (trigger) {
    const dialog = document.getElementById(trigger.dataset.dialog);
    dialog.showModal();
    return;
  }
  if (!target.closest('.paper') || target.closest('button,a') || window.getSelection()?.toString()) return;
  const bounds = target.closest('.face').getBoundingClientRect();
  const x = (e.clientX-bounds.left)/bounds.width;
  if (x < .15) step(-1);
  if (x > .85) step(1);
});
document.addEventListener('keydown',e=>{
  if ($('dialog[open]') || e.ctrlKey || e.altKey || e.metaKey) return;
  switch(e.key) {
    case 'ArrowLeft': step(-1); break;
    case 'ArrowRight': step(1); break;
    case 'Escape': case 'Home': show(0); break;
    case 'End': show(last); break;
    default: return;
  }
  e.preventDefault();
});

// Prices are cents per word, only for directions with a published range.
const rates = [
  ['English','Hebrew', '...$$'],['Hebrew','English', '...$$'],
  ['English','Russian', '...$$'],['Russian','English', '...$$'],
  ['Russian','Hebrew', '...$$'],['Hebrew','Russian'],
  ['German','Hebrew'],['German','English'],['German','Russian'],
  ['Ukrainian','English'],['Ukrainian','Hebrew'],['French','Russian'],['French','English']
];
const form = $('#request');
const pair = $('#pair');
const words = $('#words');
const due = $('#deadline');
const manual = $('#manual');
const feedback = $('#feedback');
const recipient = $('#hint a').textContent;
const today = new Date();
due.min = new Date(today - today.getTimezoneOffset()*60000).toISOString().slice(0,10);
rates.forEach(([from,to])=>pair.add(new Option(from+' to '+to)));
const money = n => (n / 100).toLocaleString('en-US',{style:'currency',currency:'USD'});
function updatePrice(){
  const [,,low,high] = rates[pair.selectedIndex];
  const n = words.valueAsNumber;
  const range = count => typeof low === 'string' ? low : money(low*count)+' – '+money(high*count);
  $('#estimate').textContent = !low ? 'I’ll quote this direction after reviewing your file.' :
    n && words.validity.valid ? 'Estimated total: '+range(n)+' USD' :
    'Typical rate: '+range(1)+' USD per word';
  manual.hidden = true;
  feedback.textContent = '';
}
form.oninput = updatePrice;
updatePrice();
function draft(){
  return ['Hello Yevgeniy,','','Could you confirm your price and availability for this translation?',
    '','Direction: '+pair.value, 'Word count: '+(words.value || 'To be confirmed'),
    'Desired delivery: '+(due.value || 'Flexible'),'', $('#details').value.trim(),'','Thank you!'].join('\n');
}
form.onsubmit = e=>{
  e.preventDefault();
  const subject = 'Translation request — '+pair.value;
  location.href = 'mailto:'+recipient+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(draft());
  feedback.textContent = 'If no email app opens, copy the request and paste it into your email.';
};
$('#copy').onclick = async ()=>{
  if(!form.reportValidity()) return;
  const message = draft();
  try {
    await navigator.clipboard.writeText(message);
    feedback.textContent = 'Request copied. Paste it into an email to '+recipient+'.';
  } catch {
    manual.value = message;
    manual.hidden = false;
    manual.select();
    feedback.textContent = 'Copy the selected text into an email to '+recipient+'.';
  }
};
