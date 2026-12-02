import { useCallback, useEffect, useRef, useState } from 'react';

const NEAR_BOTTOM_PX = 48;

interface ScrollPosition {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export function isNearBottom({ scrollTop, scrollHeight, clientHeight }: ScrollPosition): boolean {
  return scrollHeight - scrollTop - clientHeight <= NEAR_BOTTOM_PX;
}

export function useFollowLatest() {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const followingNow = useRef(true);
  const [following, setFollowing] = useState(true);

  const scrollToLatest = useCallback(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, []);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      if (followingNow.current) scrollToLatest();
    });
    for (const element of [scroller.current, content.current]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [scrollToLatest]);

  const follow = (next: boolean) => {
    followingNow.current = next;
    setFollowing(next);
  };

  const onScroll = () => {
    if (scroller.current) follow(isNearBottom(scroller.current));
  };

  const jumpToLatest = () => {
    follow(true);
    scrollToLatest();
  };

  return { scroller, content, following, onScroll, jumpToLatest };
}
