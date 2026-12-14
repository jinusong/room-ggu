// 질문 주소를 곧바로 열거나 종이에 뽑을 때도 답변을 읽을 수 있게 한다.
const topics = [...document.querySelectorAll('main > section')];
const links = [...document.querySelectorAll('nav a')];
function showAnswer() {
  const item = document.getElementById(location.hash.slice(1));
  if (item?.matches('.question')) {
    item.open = true;
    item.scrollIntoView();
  }
}
function highlight() {
  const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
  const section = atEnd
    ? topics.at(-1)
    : (topics.filter((s) => s.getBoundingClientRect().top <= 100).pop() ?? topics[0]);
  for (const link of links) {
    if (link.hash === '#' + section.id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('hashchange', showAnswer);
window.addEventListener('scroll', highlight, { passive: true });
window.addEventListener('resize', highlight);
showAnswer();
highlight();

let folded = [];
window.addEventListener('beforeprint', () => {
  folded = [...document.querySelectorAll('.question:not([open])')];
  for (const question of folded) question.open = true;
});
window.addEventListener('afterprint', () => {
  for (const question of folded) question.open = false;
  folded = [];
});
