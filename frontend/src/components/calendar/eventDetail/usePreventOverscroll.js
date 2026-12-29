import { useEffect } from 'react';

/**
 * Prevent pull-to-refresh and overscroll chaining while a modal is open:
 * touch moves past the scroll container's edges are cancelled and body
 * scroll is locked. `active` is typically "a modal is open".
 */
export function usePreventOverscroll(active, contentRef) {
  useEffect(() => {
    if (!active) return;

    let touchStartY = 0;

    const handleTouchStart = (e) => {
      touchStartY = e.touches[0].clientY;
    };

    const handleTouchMove = (e) => {
      const touchY = e.touches[0].clientY;
      const deltaY = touchY - touchStartY;
      const scrollEl = contentRef.current;

      // Pull-to-refresh at the top, overscroll at the bottom.
      if (deltaY > 0 && scrollEl && scrollEl.scrollTop <= 0) {
        e.preventDefault();
      }
      if (deltaY < 0 && scrollEl && scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight) {
        e.preventDefault();
      }
    };

    document.addEventListener('touchstart', handleTouchStart, { passive: true });
    document.addEventListener('touchmove', handleTouchMove, { passive: false });

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
      document.body.style.overflow = originalOverflow;
    };
  }, [active, contentRef]);
}
