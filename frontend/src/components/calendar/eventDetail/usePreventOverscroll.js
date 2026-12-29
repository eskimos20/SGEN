import { useEffect } from 'react';

/**
 * Prevent pull-to-refresh and overscroll chaining while a modal is open:
 * touch moves past the scroll container's edges are cancelled. `active` is
 * typically "a modal is open". Body scroll locking is useLockBodyScroll's
 * job — touching it here as well double-restores body overflow, since the
 * two cleanups capture and reapply each other's transient state.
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

    return () => {
      document.removeEventListener('touchstart', handleTouchStart);
      document.removeEventListener('touchmove', handleTouchMove);
    };
  }, [active, contentRef]);
}
