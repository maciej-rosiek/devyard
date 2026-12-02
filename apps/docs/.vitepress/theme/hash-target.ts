import { getScrollOffset } from 'vitepress';

function scrollToHashTarget(): void {
  const target = location.hash === '' ? null : document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (target === null) {
    return;
  }
  const targetPadding = Number.parseInt(getComputedStyle(target).paddingTop, 10);
  window.scrollTo(0, window.scrollY + target.getBoundingClientRect().top - getScrollOffset() + targetPadding);
}

export function scrollToHashTargetOnceFontsLoad(): void {
  void document.fonts.ready.then(scrollToHashTarget);
}
