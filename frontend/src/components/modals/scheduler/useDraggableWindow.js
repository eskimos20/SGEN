import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Floating/draggable window behavior for the scheduler modal: drag by
 * the header to detach from the centered layout, position reset when
 * the modal closes.
 */
export function useDraggableWindow(isOpen) {
  const [isDragging, setIsDragging] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isFloating, setIsFloating] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const dragRef = useRef(null);
  const dragStartPos = useRef({ x: 0, y: 0 });

  const handleDragStart = useCallback((e) => {
    if (e.target.closest('button')) return;
    setIsDragging(true);
    setIsFloating(true);
    dragStartPos.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y
    };
  }, [position]);

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDragging) return;
      setPosition({
        x: e.clientX - dragStartPos.current.x,
        y: e.clientY - dragStartPos.current.y
      });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  // Reset position when modal closes
  useEffect(() => {
    if (!isOpen) {
      setPosition({ x: 0, y: 0 });
      setIsFloating(false);
      setIsMinimized(false);
    }
  }, [isOpen]);

  const center = () => {
    setPosition({ x: 0, y: 0 });
    setIsFloating(false);
  };

  return { isDragging, position, isFloating, isMinimized, setIsMinimized,
           dragRef, handleDragStart, center };
}
