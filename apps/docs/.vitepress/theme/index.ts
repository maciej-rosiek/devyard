import { inBrowser, type Theme } from 'vitepress';
import DefaultTheme from 'vitepress/theme-without-fonts';
import { scrollToHashTargetOnceFontsLoad } from './hash-target.ts';
import './devyard.css';

export default {
  extends: DefaultTheme,
  enhanceApp() {
    if (inBrowser) {
      scrollToHashTargetOnceFontsLoad();
    }
  },
} satisfies Theme;
